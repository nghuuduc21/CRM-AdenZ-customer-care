import type { Pool } from 'pg';
import { OPEN_LEAD_TITLES, WON_ORDER_TITLES } from './lead-scoring.constants.js';

/*
 * The lead workflow by role, on top of the scores:
 *   marketing brings leads in → the model scores them → sales call the promising ones ("today") →
 *   leads that are not ready go to marketing for nurturing → nurtured leads that show interest
 *   (opened or clicked an email) are handed back to their sale → managers watch the whole flow.
 */

const HANDOFF = 'lead_handoff';
/** Tasks created by a care automation flow (see automations module). */
export const AUTOMATION_TASK = 'automation';

export function createLeadWorkflow(pool: Pool) {
  return {
    /** Sales people with leads in the CRM, for the manager's view and the admin's "view as". */
    async sales(demo: boolean) {
      const r = await pool.query(`SELECT sale_id::int AS id,min(sale_name) AS name,
          count(*) FILTER (WHERE status_title = ANY($2))::int AS open_leads
        FROM leads WHERE is_demo=$1 AND sale_id IS NOT NULL GROUP BY sale_id
        HAVING count(*) FILTER (WHERE status_title = ANY($2)) > 0 ORDER BY 2`, [demo, OPEN_LEAD_TITLES]);
      return r.rows;
    },

    /** A sale's day: leads marketing handed back, then promising leads with their last contact. */
    async today(demo: boolean, saleId: number) {
      const [handoffs, leads, nurturing] = await Promise.all([
        pool.query(`SELECT t.id AS task_id,t.task_kind,t.title,t.detail,t.created_at AS handed_at,l.id,l.code,c.name AS customer_name,l.destination,
            l.pax_count,s.score,s.tier,s.probability::float,s.factors,s.next_action
          FROM care_tasks t JOIN leads l ON l.id=t.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
          LEFT JOIN lead_scores s ON s.lead_id=l.id
          WHERE t.is_demo=$1 AND t.task_kind=ANY($3::text[]) AND t.status='open' AND l.sale_id=$2
            AND (t.due_at IS NULL OR t.due_at<=now()+interval '1 day') ORDER BY t.due_at NULLS FIRST,t.created_at`, [demo, saleId, [HANDOFF, AUTOMATION_TASK]]),
        pool.query(`SELECT l.id,l.code,c.name AS customer_name,l.status_title,l.source_name,l.destination,l.pax_count,l.budget_per_pax::float,
            l.created_at,l.first_response_at,s.score,s.tier,s.probability::float,s.expected_revenue::float,s.factors,s.next_action,
            last.at AS last_contact_at
          FROM lead_scores s JOIN leads l ON l.id=s.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
          LEFT JOIN LATERAL (SELECT max(a.created_at) AS at FROM activities a
            WHERE a.is_demo=$1 AND a.lead_id=l.id AND a.activity_type IN ('call','zalo','email','quote','meeting')) last ON true
          WHERE s.is_demo=$1 AND l.sale_id=$2 AND s.tier IN ('hot','warm')
          ORDER BY (l.first_response_at IS NULL) DESC, s.score DESC LIMIT 40`, [demo, saleId]),
        pool.query(`SELECT count(*)::int AS n FROM lead_scores s JOIN leads l ON l.id=s.lead_id WHERE s.is_demo=$1 AND l.sale_id=$2 AND s.tier='cold'`, [demo, saleId]),
      ]);
      return { handoffs: handoffs.rows, leads: leads.rows, nurturing: nurturing.rows[0].n as number };
    },

    /** The manager's page: open pipeline, results, and how each sale is doing. */
    async overview(demo: boolean) {
      const [kpi, closed, revenue, bySale] = await Promise.all([
        pool.query(`SELECT count(*)::int AS open_leads,count(*) FILTER (WHERE s.tier='hot')::int AS hot,count(*) FILTER (WHERE s.tier='warm')::int AS warm,
            count(*) FILTER (WHERE s.tier='cold')::int AS cold,COALESCE(sum(s.expected_revenue),0)::float AS expected_revenue,
            count(*) FILTER (WHERE s.tier='hot' AND l.first_response_at IS NULL)::int AS hot_not_contacted,
            count(*) FILTER (WHERE s.tier='hot' AND l.quote_status IS NULL)::int AS hot_no_quote
          FROM lead_scores s JOIN leads l ON l.id=s.lead_id WHERE s.is_demo=$1`, [demo]),
        pool.query(`SELECT count(*) FILTER (WHERE status_title='Thành công')::int AS won,count(*) FILTER (WHERE status_title='Đã hủy')::int AS lost
          FROM leads WHERE is_demo=$1 AND status_title IN ('Thành công','Đã hủy') AND updated_at>=now()-interval '90 days'`, [demo]),
        pool.query(`SELECT count(*)::int AS orders,COALESCE(sum(total_amount),0)::float AS amount FROM orders
          WHERE is_demo=$1 AND lead_id IS NOT NULL AND status_title = ANY($2) AND order_at>=now()-interval '30 days'`, [demo, WON_ORDER_TITLES]),
        pool.query(`SELECT l.sale_id::int AS id,min(l.sale_name) AS name,
            count(s.lead_id)::int AS open_leads,count(*) FILTER (WHERE s.tier='hot')::int AS hot,
            count(*) FILTER (WHERE s.tier='hot' AND l.first_response_at IS NULL)::int AS hot_not_contacted,
            COALESCE(sum(s.expected_revenue),0)::float AS expected_revenue,
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM l.first_response_at-l.created_at)/60)
              FILTER (WHERE l.first_response_at IS NOT NULL AND l.created_at>=now()-interval '90 days'))::float AS median_response_minutes,
            count(*) FILTER (WHERE l.status_title='Thành công' AND l.updated_at>=now()-interval '90 days')::int AS won_90,
            count(*) FILTER (WHERE l.status_title IN ('Thành công','Đã hủy') AND l.updated_at>=now()-interval '90 days')::int AS closed_90
          FROM leads l LEFT JOIN lead_scores s ON s.lead_id=l.id
          WHERE l.is_demo=$1 AND l.sale_id IS NOT NULL GROUP BY l.sale_id
          HAVING count(s.lead_id)>0 ORDER BY 4 DESC,2`, [demo]),
      ]);
      return { ...kpi.rows[0], ...closed.rows[0], won_orders_30: revenue.rows[0].orders, won_revenue_30: revenue.rows[0].amount, by_sale: bySale.rows };
    },

    /** Marketing's page: which sources bring buyers, what to nurture, and who is warming up again. */
    async marketing(demo: boolean) {
      const [sources, nurture, signals] = await Promise.all([
        // Conversion only counts leads old enough for their 90-day outcome to be known.
        pool.query(`SELECT l.source_name,
            count(*) FILTER (WHERE l.created_at>=now()-interval '180 days')::int AS leads_180,
            count(*) FILTER (WHERE l.created_at<now()-interval '90 days' AND l.created_at>=now()-interval '455 days')::int AS matured,
            count(*) FILTER (WHERE l.status_title='Thành công' AND l.created_at<now()-interval '90 days' AND l.created_at>=now()-interval '455 days')::int AS won,
            COALESCE(sum(o.amount) FILTER (WHERE l.created_at>=now()-interval '365 days'),0)::float AS revenue_365,
            count(s.lead_id)::int AS open_leads,count(*) FILTER (WHERE s.tier='hot')::int AS hot
          FROM leads l LEFT JOIN lead_scores s ON s.lead_id=l.id
          LEFT JOIN LATERAL (SELECT sum(o.total_amount) AS amount FROM orders o WHERE o.lead_id=l.id AND o.status_title = ANY($2)) o ON true
          WHERE l.is_demo=$1 AND l.source_name IS NOT NULL GROUP BY l.source_name ORDER BY 2 DESC`, [demo, WON_ORDER_TITLES]),
        pool.query(`SELECT l.destination,count(*)::int AS leads,
            count(*) FILTER (WHERE NULLIF(btrim(c.email_primary),'') IS NOT NULL AND COALESCE(p.email_marketing_allowed,true))::int AS emailable
          FROM lead_scores s JOIN leads l ON l.id=s.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
          LEFT JOIN customer_contact_preferences p ON p.customer_id=l.customer_id
          WHERE s.is_demo=$1 AND s.tier='cold' GROUP BY l.destination ORDER BY 2 DESC`, [demo]),
        pool.query(`SELECT l.id,l.code,c.name AS customer_name,l.destination,l.sale_name,s.score,s.tier,m.last_at,m.clicked
          FROM lead_scores s JOIN leads l ON l.id=s.lead_id LEFT JOIN customers c ON c.customer_id=l.customer_id
          JOIN LATERAL (SELECT max(COALESCE(m.clicked_at,m.opened_at)) AS last_at,bool_or(m.clicked_at IS NOT NULL) AS clicked
            FROM messages m WHERE m.is_demo=$1 AND m.customer_id=l.customer_id
              AND COALESCE(m.clicked_at,m.opened_at)>=now()-interval '21 days' AND COALESCE(m.clicked_at,m.opened_at)<=now()) m ON m.last_at IS NOT NULL
          WHERE s.is_demo=$1 AND s.tier='cold'
            AND NOT EXISTS (SELECT 1 FROM care_tasks t WHERE t.lead_id=l.id AND t.task_kind=$2 AND t.status='open')
          ORDER BY m.clicked DESC,m.last_at DESC LIMIT 30`, [demo, HANDOFF]),
      ]);
      return { sources: sources.rows, nurture: nurture.rows, signals: signals.rows };
    },

    /** Marketing hands a warming-up lead back to its sale as a task on their "today" list. */
    async handoff(demo: boolean, leadId: number, actor: string, note: string) {
      const r = await pool.query(`INSERT INTO care_tasks(customer_id,lead_id,task_kind,priority,title,detail,due_at,status,sale_id,sale_name,dedupe_key,is_demo)
        SELECT customer_id,id,$2,'high','Marketing giao lại: khách vừa tương tác email',$3,now()+interval '1 day','open',sale_id,sale_name,
          'handoff:'||id||':'||to_char(now(),'YYYYMMDDHH24MISS'),$4
        FROM leads WHERE id=$1 AND is_demo=$4 AND status_title = ANY($5)
          AND NOT EXISTS (SELECT 1 FROM care_tasks t WHERE t.lead_id=$1 AND t.task_kind=$2 AND t.status='open')
        RETURNING id,sale_name`, [leadId, HANDOFF, note, demo, OPEN_LEAD_TITLES]);
      if (r.rowCount) await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'lead.handoff',$2::jsonb)`, [actor, JSON.stringify({ lead_id: leadId })]);
      return r.rows[0] ?? null;
    },

    /** Contacting the lead completes any hand-back task on it. */
    async completeHandoffs(leadId: number) {
      await pool.query(`UPDATE care_tasks SET status='done',completed_at=now() WHERE lead_id=$1 AND task_kind=ANY($2::text[]) AND status='open'
        AND (due_at IS NULL OR due_at<=now()+interval '1 day')`, [leadId, [HANDOFF, AUTOMATION_TASK]]);
    },
  };
}
