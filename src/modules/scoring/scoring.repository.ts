// Reads for the "Khách hàng & phân khúc" screen: the RFM value axis crossed with current demand
// (report section 4.6), and the customers in each cell. Demo partition only.
import type { Pool } from 'pg';

export const VALUE_GROUPS = {
  high: ['vip', 'loyal'],
  lapsing: ['at_risk', 'dormant'],
  recent: ['new', 'one_time'],
  none: ['prospect_hot', 'prospect_warm', 'prospect_cold'],
} as const;
export type ValueGroup = keyof typeof VALUE_GROUPS;
const OPEN = ['Chưa tiếp nhận', 'Đang xử lý'];

const groupOf = (segment: string): ValueGroup | null =>
  (Object.keys(VALUE_GROUPS) as ValueGroup[]).find((g) => (VALUE_GROUPS[g] as readonly string[]).includes(segment)) ?? null;

export interface CustomerFilter { id?: number; group?: ValueGroup; demand?: boolean; segment?: string; query?: string; saleId: number | null; limit?: number }

export function createScoringRepository(pool: Pool) {
  // A sale's customers: those assigned to them, plus anyone with a lead they are working on now
  // (closed leads from years ago do not make a customer "theirs").
  const saleClause = (n: number) => `($${n}::text IS NULL OR c.sale_id::text=$${n}::text
    OR EXISTS(SELECT 1 FROM leads ls WHERE ls.customer_id=c.customer_id AND ls.is_demo=c.is_demo AND ls.sale_id::text=$${n}::text AND ls.status_title=ANY($3::text[])))`;

  return {
    async matrix(demo: boolean, saleId: number | null) {
      const r = await pool.query<{ segment: string; demand: boolean; n: number; method: string | null; at: Date | null }>(
        `SELECT i.segment_code AS segment,
            EXISTS(SELECT 1 FROM leads l WHERE l.customer_id=c.customer_id AND l.is_demo=c.is_demo AND l.status_title=ANY($3::text[])) AS demand,
            count(*)::int AS n,max(i.prediction_method) AS method,max(i.calculated_at) AS at
          FROM customers c JOIN customer_insights i ON i.customer_id=c.customer_id AND i.is_demo=c.is_demo
          WHERE c.is_demo=$1 AND ${saleClause(2)}
          GROUP BY 1,2`, [demo, saleId, OPEN]);
      const cells: Record<string, number> = {}, segments: Record<string, number> = {};
      let method: string | null = null, at: Date | null = null;
      for (const row of r.rows) {
        const g = groupOf(row.segment);
        if (g) cells[`${g}:${row.demand ? 'yes' : 'no'}`] = (cells[`${g}:${row.demand ? 'yes' : 'no'}`] ?? 0) + row.n;
        segments[row.segment] = (segments[row.segment] ?? 0) + row.n;
        method = row.method ?? method;
        if (row.at && (!at || row.at > at)) at = row.at;
      }
      return { cells, segments, method, calculated_at: at };
    },

    async customers(demo: boolean, f: CustomerFilter) {
      const where = [`c.is_demo=$1`, saleClause(2)], values: unknown[] = [demo, f.saleId, OPEN];
      const add = (sql: string, value: unknown) => { values.push(value); where.push(sql.replaceAll('?', `$${values.length}`)); };
      if (f.id) add('c.customer_id=?', f.id);
      if (f.group) add('i.segment_code=ANY(?::text[])', [...VALUE_GROUPS[f.group]]);
      if (f.segment) add('i.segment_code=?', f.segment);
      if (f.demand !== undefined) where.push(`${f.demand ? '' : 'NOT '}EXISTS(SELECT 1 FROM leads l WHERE l.customer_id=c.customer_id AND l.is_demo=c.is_demo AND l.status_title=ANY($3::text[]))`);
      if (f.query) add('(c.name ILIKE ? OR c.code ILIKE ?)', `%${f.query}%`);
      values.push(Math.min(Math.max(f.limit ?? 200, 1), 500));
      const r = await pool.query(
        `SELECT c.customer_id::int AS id,c.code,c.name,c.sale_name,i.customer_kind AS kind,i.segment_code AS segment,
            i.r_score AS r,i.f_score AS f,i.m_score AS m,i.potential_score AS rule_score,i.potential_tier AS rule_tier,
            i.score_reasons AS reasons,i.suggested_destination,i.churn_risk,
            COALESCE(o.spend,0)::float AS total_spend,o.orders,o.last_trip,
            ol.id AS lead_id,ol.code AS lead_code,ol.status_title AS lead_status,s.score AS ml_score,s.tier AS ml_tier
          FROM customers c JOIN customer_insights i ON i.customer_id=c.customer_id AND i.is_demo=c.is_demo
          LEFT JOIN LATERAL(SELECT sum(COALESCE(total,total_amount)) spend,count(*)::int orders,max(departure)::text last_trip
            FROM orders WHERE customer_id=c.customer_id AND is_demo=c.is_demo AND status_title IN ('Thành công','Hoàn tất')) o ON true
          LEFT JOIN LATERAL(SELECT id,code,status_title FROM leads WHERE customer_id=c.customer_id AND is_demo=c.is_demo
            AND status_title=ANY($3::text[]) ORDER BY COALESCE(updated_at,created_at) DESC,id DESC LIMIT 1) ol ON true
          LEFT JOIN lead_scores s ON s.lead_id=ol.id
          WHERE ${where.join(' AND ')}
          ORDER BY (ol.id IS NOT NULL) DESC,COALESCE(s.score,-1) DESC,COALESCE(i.potential_score,-1) DESC,i.m_score DESC NULLS LAST,o.spend DESC NULLS LAST
          LIMIT $${values.length}`, values);
      return r.rows;
    },
  };
}
