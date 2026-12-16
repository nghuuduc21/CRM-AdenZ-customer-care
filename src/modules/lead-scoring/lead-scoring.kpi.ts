// Operating KPIs from the report (section 6.2), computed on the demo partition.
// Definitions are kept next to the SQL so the screen and the report describe the same thing.
import type { Pool } from 'pg';
import { OUTCOME_DAYS, WON_ORDER_TITLES } from './lead-scoring.constants.js';

/**
 * - eligible: every lead except one cancelled before anyone answered it (spam, duplicates).
 * - accepted: a sale actually answered it (first_response_at).
 * - quoted: a quote record (quotes_source) or a quote status exists.
 * - booked: a successful order for that lead (or its customer, when the order has no lead) within 90 days.
 * - matured: created at least 90 days ago, so "booked" is final; only matured cohorts are converted.
 */
const BASE = `
  SELECT l.id,l.sale_id,l.sale_name,l.created_at,l.first_response_at,
    (l.status_title='Đã hủy' AND l.first_response_at IS NULL) AS dropped,
    ((jsonb_typeof(l.quotes_source)='array' AND jsonb_array_length(l.quotes_source)>0) OR l.quote_status IS NOT NULL) AS quoted,
    (l.created_at+make_interval(days=>$2)<=now()) AS matured,
    EXISTS(SELECT 1 FROM orders o WHERE o.is_demo=$1 AND o.status_title=ANY($3::text[])
      AND (o.lead_id=l.id OR (o.lead_id IS NULL AND o.customer_id=l.customer_id))
      AND o.order_at>=l.created_at AND o.order_at<l.created_at+make_interval(days=>$2)) AS booked,
    extract(epoch FROM l.first_response_at-l.created_at)/60 AS response_minutes
  FROM leads l WHERE l.is_demo=$1`;

const MEASURES = `
  count(*)::int AS leads,
  count(*) FILTER (WHERE NOT dropped)::int AS eligible,
  count(*) FILTER (WHERE NOT dropped AND first_response_at IS NOT NULL)::int AS accepted,
  count(*) FILTER (WHERE NOT dropped AND quoted)::int AS quoted,
  count(*) FILTER (WHERE first_response_at IS NOT NULL)::int AS responded,
  count(*) FILTER (WHERE response_minutes<=60)::int AS within_1h,
  (percentile_cont(0.5) WITHIN GROUP (ORDER BY response_minutes) FILTER (WHERE response_minutes IS NOT NULL))::float AS median_response,
  count(*) FILTER (WHERE matured)::int AS matured,
  count(*) FILTER (WHERE matured AND booked)::int AS booked`;

export function createLeadKpi(pool: Pool) {
  const args = (demo: boolean) => [demo, OUTCOME_DAYS, WON_ORDER_TITLES];
  return {
    async report(demo: boolean) {
      const [months, sales, tasks, taskSales] = await Promise.all([
        // the last 12 full months plus the current one
        pool.query(`WITH b AS (${BASE} AND l.created_at>=date_trunc('month',now())-interval '12 months')
          SELECT to_char(date_trunc('month',created_at),'YYYY-MM') AS month,${MEASURES} FROM b GROUP BY 1 ORDER BY 1`, args(demo)),
        // per sale: handling in the last 180 days; conversion on leads old enough to know (90 to 270 days)
        pool.query(`WITH b AS (${BASE} AND l.sale_id IS NOT NULL AND l.created_at>=now()-interval '270 days')
          SELECT sale_id::int AS id,min(sale_name) AS name,
            count(*) FILTER (WHERE created_at>=now()-interval '180 days')::int AS leads,
            count(*) FILTER (WHERE created_at>=now()-interval '180 days' AND NOT dropped)::int AS eligible,
            count(*) FILTER (WHERE created_at>=now()-interval '180 days' AND NOT dropped AND first_response_at IS NOT NULL)::int AS accepted,
            count(*) FILTER (WHERE created_at>=now()-interval '180 days' AND NOT dropped AND quoted)::int AS quoted,
            (percentile_cont(0.5) WITHIN GROUP (ORDER BY response_minutes) FILTER (WHERE created_at>=now()-interval '180 days' AND response_minutes IS NOT NULL))::float AS median_response,
            count(*) FILTER (WHERE matured)::int AS matured,
            count(*) FILTER (WHERE matured AND booked)::int AS booked
          FROM b GROUP BY sale_id ORDER BY 2`, args(demo)),
        // tasks that are due now: done (on time or late) or still open
        pool.query(`SELECT count(*) FILTER (WHERE due_at<=now())::int AS due,
            count(*) FILTER (WHERE due_at<now() AND status='open')::int AS overdue,
            count(*) FILTER (WHERE status='open')::int AS open
          FROM care_tasks WHERE is_demo=$1`, [demo]),
        pool.query(`SELECT COALESCE(t.sale_id,l.sale_id)::int AS id,
            count(*) FILTER (WHERE t.due_at<=now())::int AS due,count(*) FILTER (WHERE t.due_at<now() AND t.status='open')::int AS overdue
          FROM care_tasks t LEFT JOIN leads l ON l.id=t.lead_id
          WHERE t.is_demo=$1 AND COALESCE(t.sale_id,l.sale_id) IS NOT NULL GROUP BY 1`, [demo]),
      ]);
      const taskBySale = new Map(taskSales.rows.map((r) => [r.id as number, r]));
      return {
        months: months.rows,
        by_sale: sales.rows.map((s) => ({ ...s, tasks_due: taskBySale.get(s.id)?.due ?? 0, tasks_overdue: taskBySale.get(s.id)?.overdue ?? 0 })),
        tasks: tasks.rows[0],
        outcome_days: OUTCOME_DAYS,
      };
    },
  };
}
