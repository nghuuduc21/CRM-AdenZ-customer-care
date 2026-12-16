// Campaign storage, audience, sending (demo: recorded, never delivered) and results.
import type { Pool } from 'pg';
import { OPEN_LEAD_TITLES } from '../lead-scoring/lead-scoring.constants.js';
import { REST_DAYS, render, simulateEngagement, splitAudience, type Audience, type CampaignInput, type Recipient } from './campaign.audience.js';

/** Every customer with what an audience can filter on and why they might be left out. */
const RECIPIENTS = `
  SELECT c.customer_id::int AS id,c.name,COALESCE(lo.sale_name,c.sale_name) AS sale_name,i.segment_code AS segment,s.tier AS lead_tier,
    COALESCE(lo.destination,i.suggested_destination) AS destination,
    (COALESCE(btrim(c.email_primary),'')<>'') AS has_email,
    EXISTS(SELECT 1 FROM care_opt_outs o WHERE o.customer_id=c.customer_id AND o.channel='email') AS opted_out,
    EXISTS(SELECT 1 FROM messages m WHERE m.customer_id=c.customer_id AND m.marketing AND m.status='sent'
      AND m.sent_at>$3::timestamptz-make_interval(days=>${REST_DAYS}) AND m.sent_at<=$3::timestamptz) AS recent_marketing
  FROM customers c
  LEFT JOIN LATERAL (SELECT l.destination,l.sale_name,l.id FROM leads l WHERE l.customer_id=c.customer_id AND l.is_demo=$1 AND l.status_title=ANY($2::text[])
    ORDER BY l.created_at DESC LIMIT 1) lo ON true
  LEFT JOIN lead_scores s ON s.lead_id=lo.id
  LEFT JOIN customer_insights i ON i.customer_id=c.customer_id AND i.is_demo=c.is_demo
  WHERE c.is_demo=$1`;

/** Results: delivered, opened, clicked, and recipients who booked within 30 days of the send. */
const RESULTS = `
  LEFT JOIN LATERAL (SELECT count(*)::int AS sent,count(m.opened_at)::int AS opened,count(m.clicked_at)::int AS clicked
    FROM messages m WHERE m.campaign_id=c.id AND m.status='sent') r ON true
  LEFT JOIN LATERAL (SELECT count(DISTINCT o.customer_id)::int AS buyers,COALESCE(sum(o.total_amount),0)::float AS revenue
    FROM orders o WHERE c.sent_at IS NOT NULL AND o.is_demo=c.is_demo AND o.status_code<>2
      AND o.order_at>c.sent_at AND o.order_at<=c.sent_at+interval '30 days'
      AND o.customer_id IN (SELECT m.customer_id FROM messages m WHERE m.campaign_id=c.id AND m.status='sent')) b ON true`;
const COLUMNS = `c.id::int,c.name,c.goal,c.status,c.audience,c.subject,c.body,c.created_by,c.created_at,c.updated_at,c.submitted_by,c.submitted_at,
  c.approved_by,c.approved_at,c.review_note,c.sent_by,c.sent_at,c.recipients,c.excluded,
  r.sent,r.opened,r.clicked,b.buyers,b.revenue`;

export type Status = 'draft' | 'pending' | 'approved' | 'sent' | 'cancelled';

export function createCampaignRepository(pool: Pool) {
  const recipients = async (demo: boolean, at = new Date()): Promise<Recipient[]> =>
    (await pool.query(RECIPIENTS, [demo, OPEN_LEAD_TITLES, at.toISOString()])).rows;
  /** Moves a campaign between states only from the expected one; false when it was somewhere else. */
  const move = async (demo: boolean, id: number, from: Status[], set: string, values: unknown[] = []) =>
    (await pool.query(`UPDATE campaigns SET ${set},updated_at=now() WHERE id=$1 AND is_demo=$2 AND status=ANY($3::text[])`, [id, demo, from, ...values])).rowCount === 1;

  return {
    recipients,
    async audience(demo: boolean, a: Audience) {
      const split = splitAudience(a, await recipients(demo));
      return { ...split, eligible: split.eligible.length, sample: split.eligible.slice(0, 5).map(({ name, segment, lead_tier, destination, sale_name }) => ({ name, segment, lead_tier, destination, sale_name })) };
    },
    async destinations(demo: boolean) {
      return (await pool.query<{ destination: string }>(`SELECT destination FROM leads WHERE is_demo=$1 AND COALESCE(destination,'')<>''
        GROUP BY destination ORDER BY count(*) DESC LIMIT 40`, [demo])).rows.map((r) => r.destination);
    },
    async list(demo: boolean) {
      return (await pool.query(`SELECT ${COLUMNS} FROM campaigns c ${RESULTS} WHERE c.is_demo=$1 ORDER BY c.updated_at DESC, c.id DESC LIMIT 300`, [demo])).rows;
    },
    async get(demo: boolean, id: number) {
      return (await pool.query(`SELECT ${COLUMNS} FROM campaigns c ${RESULTS} WHERE c.id=$1 AND c.is_demo=$2`, [id, demo])).rows[0] ?? null;
    },
    async create(demo: boolean, c: CampaignInput, actor: string) {
      return Number((await pool.query<{ id: string }>(`INSERT INTO campaigns(name,goal,audience,channel,subject,body,status,created_by,is_demo)
        VALUES($1,$2,$3::jsonb,'email',$4,$5,'draft',$6,$7) RETURNING id`, [c.name, c.goal, JSON.stringify(c.audience), c.subject, c.body, actor, demo])).rows[0]!.id);
    },
    /** Editing a campaign waiting for approval sends it back to draft. */
    update: (demo: boolean, id: number, c: CampaignInput) =>
      move(demo, id, ['draft', 'pending'], `name=$4,goal=$5,audience=$6::jsonb,subject=$7,body=$8,status='draft',submitted_by=NULL,submitted_at=NULL`,
        [c.name, c.goal, JSON.stringify(c.audience), c.subject, c.body]),
    submit: (demo: boolean, id: number, actor: string) => move(demo, id, ['draft'], `status='pending',submitted_by=$4,submitted_at=now(),review_note=NULL`, [actor]),
    approve: (demo: boolean, id: number, actor: string) => move(demo, id, ['pending'], `status='approved',approved_by=$4,approved_at=now()`, [actor]),
    reject: (demo: boolean, id: number, note: string) => move(demo, id, ['pending'], `status='draft',review_note=$4,submitted_by=NULL,submitted_at=NULL`, [note]),
    cancel: (demo: boolean, id: number) => move(demo, id, ['approved'], `status='cancelled'`),
    async remove(demo: boolean, id: number) {
      return (await pool.query(`DELETE FROM campaigns c WHERE c.id=$1 AND c.is_demo=$2 AND c.status IN ('draft','pending','cancelled')
        AND NOT EXISTS(SELECT 1 FROM messages m WHERE m.campaign_id=c.id)`, [id, demo])).rowCount === 1;
    },
    async duplicate(demo: boolean, id: number, actor: string) {
      const r = await pool.query<{ id: string }>(`INSERT INTO campaigns(name,goal,audience,channel,subject,body,status,created_by,is_demo)
        SELECT name||' (bản sao)',goal,audience,channel,subject,body,'draft',$3,is_demo FROM campaigns WHERE id=$1 AND is_demo=$2 RETURNING id`, [id, demo, actor]);
      return r.rowCount ? Number(r.rows[0]!.id) : null;
    },

    /**
     * Sends an approved campaign. Demo data only: each email is recorded as sent with a simulated
     * open/click; nothing leaves the server. `at` lets the demo seed place a campaign in the past.
     */
    async send(demo: boolean, id: number, actor: string, at = new Date()) {
      if (!demo) throw new Error('Chưa cấu hình dịch vụ gửi email: chiến dịch dữ liệu thật không được gửi.');
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const found = await db.query('SELECT status,audience,subject,body FROM campaigns WHERE id=$1 AND is_demo=$2 FOR UPDATE', [id, demo]);
        const c = found.rows[0];
        if (!c) { await db.query('ROLLBACK'); return { error: 'Không tìm thấy chiến dịch.', status: 404 }; }
        if (c.status !== 'approved') { await db.query('ROLLBACK'); return { error: 'Chiến dịch cần được duyệt trước khi gửi.', status: 409 }; }
        const split = splitAudience(c.audience as Audience, (await db.query(RECIPIENTS, [demo, OPEN_LEAD_TITLES, at.toISOString()])).rows);
        if (!split.eligible.length) { await db.query('ROLLBACK'); return { error: 'Không còn khách nào đủ điều kiện nhận email.', status: 409 }; }
        const ids = split.eligible.map((r) => r.id);
        const history = new Map((await db.query(`SELECT customer_id::int AS id,count(*)::int AS sent,count(opened_at)::int AS opened,count(clicked_at)::int AS clicked
          FROM messages WHERE is_demo=$1 AND marketing AND status='sent' AND sent_at<$3 AND customer_id=ANY($2::bigint[]) GROUP BY 1`, [demo, ids, at])).rows.map((r) => [r.id, r]));
        const cols = { cid: [] as number[], subject: [] as string[], body: [] as string[], opened: [] as (string | null)[], clicked: [] as (string | null)[] };
        for (const r of split.eligible) {
          const e = simulateEngagement(id, r.id, history.get(r.id) ?? { sent: 0, opened: 0, clicked: 0 });
          const openAt = new Date(at.getTime() + e.minutes * 60_000);
          cols.cid.push(r.id); cols.subject.push(render(c.subject, r)); cols.body.push(render(c.body, r));
          cols.opened.push(e.opened ? openAt.toISOString() : null);
          cols.clicked.push(e.clicked ? new Date(openAt.getTime() + 3 * 60_000).toISOString() : null);
        }
        await db.query(`INSERT INTO messages(campaign_id,customer_id,journey,subject,text_body,marketing,status,created_at,sent_at,opened_at,clicked_at,channel,is_demo)
          SELECT $1,x.cid,'campaign',x.subject,x.body,true,'sent',$2,$2,x.opened,x.clicked,'email',$3
          FROM unnest($4::bigint[],$5::text[],$6::text[],$7::timestamptz[],$8::timestamptz[]) AS x(cid,subject,body,opened,clicked)`,
        [id, at, demo, cols.cid, cols.subject, cols.body, cols.opened, cols.clicked]);
        await db.query(`UPDATE campaigns SET status='sent',sent_at=$2,sent_by=$3,recipients=$4,excluded=$5::jsonb,updated_at=now() WHERE id=$1`,
          [id, at, actor, ids.length, JSON.stringify(split.excluded)]);
        await db.query('COMMIT');
        return { sent: ids.length, excluded: split.excluded };
      } catch (error) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { db.release(); }
    },
  };
}
