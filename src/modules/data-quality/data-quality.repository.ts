// Data quality checks and anonymised CSV import batches (demo partition only).
import type { Pool, PoolClient } from 'pg';
import { LEAD_STATUS, OPEN_LEAD_TITLES, WON_ORDER_TITLES } from '../lead-scoring/lead-scoring.constants.js';
import type { ImportRow } from './data-quality.import.js';

export interface Check { key: string; area: 'Khách hàng' | 'Lead' | 'Đơn hàng'; label: string; affects: string; count: number; total: number; level: 'high' | 'medium' | 'low' }

const CHECKS: { key: string; area: Check['area']; label: string; affects: string; level: Check['level']; total: string; sql: string; list?: 'won' | 'open' }[] = [
  { key: 'won_no_order', list: 'won', area: 'Lead', level: 'high', label: 'Lead "Thành công" nhưng không có đơn hàng',
    affects: 'Mô hình học sai: lead bị coi là không mua', total: `SELECT count(*) FROM leads WHERE is_demo=$1 AND status_title='Thành công'`,
    sql: `SELECT count(*) FROM leads l WHERE l.is_demo=$1 AND l.status_title='Thành công' AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.is_demo=$1
      AND o.status_title=ANY($2::text[]) AND (o.lead_id=l.id OR (o.lead_id IS NULL AND o.customer_id=l.customer_id)))` },
  { key: 'response_before', area: 'Lead', level: 'high', label: 'Thời điểm phản hồi trước khi lead được tạo',
    affects: 'Sai thời gian phản hồi đầu (KPI) và yếu tố tốc độ phản hồi của mô hình', total: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND first_response_at IS NOT NULL',
    sql: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND first_response_at<created_at' },
  { key: 'open_no_sale', list: 'open', area: 'Lead', level: 'high', label: 'Lead đang mở chưa có sale phụ trách',
    affects: 'Không xuất hiện trong danh sách "Hôm nay" của ai', total: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND status_title=ANY($2::text[])',
    sql: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND status_title=ANY($2::text[]) AND sale_id IS NULL' },
  { key: 'no_contact', area: 'Khách hàng', level: 'high', label: 'Khách không có cả số điện thoại lẫn email',
    affects: 'Không liên hệ được; không được cộng điểm "đủ thông tin liên hệ"', total: 'SELECT count(*) FROM customers WHERE is_demo=$1',
    sql: `SELECT count(*) FROM customers WHERE is_demo=$1 AND COALESCE(btrim(phone_primary),'')='' AND COALESCE(btrim(email_primary),'')=''` },
  { key: 'dup_phone', area: 'Khách hàng', level: 'medium', label: 'Khách trùng số điện thoại với khách khác',
    affects: 'Một người bị tách thành nhiều khách: phân khúc RFM và "khách cũ" sai', total: `SELECT count(*) FROM customers WHERE is_demo=$1 AND COALESCE(btrim(phone_primary),'') NOT IN ('','(ẩn)')`,
    sql: `SELECT COALESCE(sum(n),0) AS count FROM (SELECT count(*) AS n FROM customers WHERE is_demo=$1 AND COALESCE(btrim(phone_primary),'') NOT IN ('','(ẩn)')
      GROUP BY regexp_replace(phone_primary,'\\D','','g') HAVING count(*)>1) d` },
  { key: 'dup_email', area: 'Khách hàng', level: 'medium', label: 'Khách trùng email với khách khác',
    affects: 'Như trên; email nuôi dưỡng có thể gửi hai lần', total: `SELECT count(*) FROM customers WHERE is_demo=$1 AND COALESCE(btrim(email_primary),'') NOT IN ('','(ẩn)')`,
    sql: `SELECT COALESCE(sum(n),0) AS count FROM (SELECT count(*) AS n FROM customers WHERE is_demo=$1 AND COALESCE(btrim(email_primary),'') NOT IN ('','(ẩn)')
      GROUP BY lower(btrim(email_primary)) HAVING count(*)>1) d` },
  { key: 'no_source', area: 'Lead', level: 'medium', label: 'Lead không ghi nguồn khách',
    affects: 'Mất yếu tố nguồn của điểm quy tắc và mô hình; báo cáo nguồn thiếu', total: 'SELECT count(*) FROM leads WHERE is_demo=$1',
    sql: `SELECT count(*) FROM leads WHERE is_demo=$1 AND COALESCE(btrim(source_name),'')=''` },
  { key: 'no_customer', area: 'Lead', level: 'medium', label: 'Lead không gắn với khách hàng',
    affects: 'Không biết khách cũ hay mới; không tính được đơn hàng sau đó', total: 'SELECT count(*) FROM leads WHERE is_demo=$1',
    sql: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND customer_id IS NULL' },
  { key: 'cancel_no_reason', area: 'Lead', level: 'low', label: 'Lead đã hủy không ghi lý do',
    affects: 'Không phân tích được vì sao mất khách', total: `SELECT count(*) FROM leads WHERE is_demo=$1 AND status_title='Đã hủy'`,
    sql: `SELECT count(*) FROM leads WHERE is_demo=$1 AND status_title='Đã hủy' AND COALESCE(btrim(lost_reason),'')=''` },
  { key: 'no_destination', area: 'Lead', level: 'low', label: 'Lead không ghi điểm đến',
    affects: 'Mất yếu tố "tour xa / trong nước"; email nuôi dưỡng không đúng điểm đến', total: 'SELECT count(*) FROM leads WHERE is_demo=$1',
    sql: `SELECT count(*) FROM leads WHERE is_demo=$1 AND COALESCE(btrim(destination),'')=''` },
  { key: 'no_budget', area: 'Lead', level: 'low', label: 'Lead không ghi ngân sách',
    affects: 'Mất yếu tố ngân sách của mô hình', total: 'SELECT count(*) FROM leads WHERE is_demo=$1',
    sql: 'SELECT count(*) FROM leads WHERE is_demo=$1 AND budget_per_pax IS NULL' },
  { key: 'order_zero', list: 'won', area: 'Đơn hàng', level: 'medium', label: 'Đơn thành công có giá trị bằng 0',
    affects: 'Sai giá trị chi tiêu (M) của phân khúc RFM', total: 'SELECT count(*) FROM orders WHERE is_demo=$1 AND status_title=ANY($2::text[])',
    sql: 'SELECT count(*) FROM orders WHERE is_demo=$1 AND status_title=ANY($2::text[]) AND COALESCE(total_amount,0)<=0' },
  { key: 'order_no_customer', area: 'Đơn hàng', level: 'medium', label: 'Đơn hàng không gắn với khách',
    affects: 'Đơn không được tính vào phân khúc của ai', total: 'SELECT count(*) FROM orders WHERE is_demo=$1',
    sql: 'SELECT count(*) FROM orders WHERE is_demo=$1 AND customer_id IS NULL' },
];

export function createDataQualityRepository(pool: Pool) {
  return {
    async checks(demo: boolean): Promise<{ checks: Check[]; latest_lead: string | null }> {
      const args = (c: (typeof CHECKS)[number]) => (c.list === 'won' ? [demo, WON_ORDER_TITLES] : c.list === 'open' ? [demo, OPEN_LEAD_TITLES] : [demo]);
      const fit = (sql: string, all: unknown[]) => all.slice(0, sql.includes('$2') ? 2 : 1);
      const checks = await Promise.all(CHECKS.map(async (c) => {
        const [count, total] = await Promise.all([pool.query(c.sql, fit(c.sql, args(c))), pool.query(c.total, fit(c.total, args(c)))]);
        return { key: c.key, area: c.area, label: c.label, affects: c.affects, level: c.level, count: Number(count.rows[0].count), total: Number(total.rows[0].count) };
      }));
      const latest = await pool.query('SELECT max(created_at) AS at FROM leads WHERE is_demo=$1', [demo]);
      return { checks, latest_lead: latest.rows[0].at };
    },

    async existingCodes(demo: boolean, codes: string[]) {
      const r = await pool.query<{ code: string }>('SELECT code FROM leads WHERE is_demo=$1 AND code=ANY($2::text[])', [demo, codes]);
      return new Set(r.rows.map((x) => x.code));
    },

    async batches(demo: boolean) {
      const r = await pool.query(`SELECT b.id::int,b.file_name,b.created_by,b.created_at,b.rows_total,b.rows_imported,b.rows_rejected,
          (SELECT count(*) FROM leads l WHERE l.import_batch_id=b.id)::int AS leads_now
        FROM import_batches b WHERE b.is_demo=$1 ORDER BY b.id DESC LIMIT 50`, [demo]);
      return r.rows;
    },

    /** One transaction: the batch, its anonymous customers, leads and won orders. */
    async insertBatch(demo: boolean, fileName: string, actor: string, total: number, rows: ImportRow[], rejected: number) {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        const batch = Number((await db.query<{ id: string }>(`INSERT INTO import_batches(file_name,created_by,rows_total,rows_imported,rows_rejected,is_demo)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, [fileName.slice(0, 200), actor, total, rows.length, rejected, demo])).rows[0]!.id);
        const sales = new Map((await db.query<{ name: string; id: string }>(
          'SELECT DISTINCT ON (sale_name) sale_name AS name,sale_id AS id FROM leads WHERE is_demo=$1 AND sale_id IS NOT NULL ORDER BY sale_name,id DESC', [demo])).rows.map((s) => [s.name, Number(s.id)]));
        const customers = new Map<string, number>();
        for (const row of rows) {
          const key = row.customer_code ?? `lead:${row.code}`;
          let customerId = customers.get(key);
          if (customerId === undefined) {
            const label = row.customer_code ?? row.code;
            customerId = Number((await db.query<{ customer_id: string }>(`INSERT INTO customers(code,name,phone_primary,email_primary,source_name,sale_id,sale_name,is_demo,demo_key,import_batch_id)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING customer_id`, [
              `NK${batch}-${label}`, `Khách nhập ${label}`, row.has_phone ? '(ẩn)' : null, row.has_email ? '(ẩn)' : null, row.source,
              row.sale ? sales.get(row.sale) ?? null : null, row.sale, demo, `import:${batch}:c:${label}`, batch,
            ])).rows[0]!.customer_id);
            customers.set(key, customerId);
          } else if (row.has_phone || row.has_email) {
            await db.query(`UPDATE customers SET phone_primary=COALESCE(phone_primary,$2),email_primary=COALESCE(email_primary,$3) WHERE customer_id=$1`,
              [customerId, row.has_phone ? '(ẩn)' : null, row.has_email ? '(ẩn)' : null]);
          }
          const status = Object.values(LEAD_STATUS).find((s) => s.title === row.status)!;
          const lead = Number((await db.query<{ id: string }>(`INSERT INTO leads(code,customer_id,status_code,status_title,source_name,quote_status,created_at,updated_at,
              sale_id,sale_name,is_demo,demo_key,destination,pax_count,budget_per_pax,travel_month,first_response_at,lost_reason,import_batch_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`, [
            row.code, customerId, status.code, status.title, row.source, row.quote_status, row.created_at, row.sale ? sales.get(row.sale) ?? null : null, row.sale,
            demo, `import:${batch}:l:${row.code}`, row.destination, row.pax, row.budget, row.travel_month, row.first_response_at, row.lost_reason, batch,
          ])).rows[0]!.id);
          if (row.status === 'Thành công') {
            await db.query(`INSERT INTO orders(code,customer_id,lead_id,status_code,status_title,order_at,total_amount,destination,sale_name,source_name,is_demo,demo_key,import_batch_id)
              VALUES($1,$2,$3,1,'Thành công',$4,$5,$6,$7,$8,$9,$10,$11)`, [
              `NK${batch}-${row.code}`, customerId, lead, row.won_at, row.revenue ?? 0, row.destination, row.sale, row.source, demo, `import:${batch}:o:${row.code}`, batch,
            ]);
          }
        }
        await db.query('COMMIT');
        return { batch, customers: customers.size };
      } catch (error) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { db.release(); }
    },

    /** Removes everything a batch created, including work logged on those leads afterwards. */
    async deleteBatch(demo: boolean, id: number) {
      const db: PoolClient = await pool.connect();
      try {
        await db.query('BEGIN');
        const found = await db.query('SELECT 1 FROM import_batches WHERE id=$1 AND is_demo=$2 FOR UPDATE', [id, demo]);
        if (!found.rowCount) { await db.query('ROLLBACK'); return false; }
        const leads = 'SELECT id FROM leads WHERE import_batch_id=$1', customers = 'SELECT customer_id FROM customers WHERE import_batch_id=$1';
        await db.query(`DELETE FROM activities WHERE lead_id IN (${leads}) OR customer_id IN (${customers})`, [id]);
        await db.query(`DELETE FROM care_tasks WHERE lead_id IN (${leads}) OR customer_id IN (${customers})`, [id]);
        for (const table of ['messages', 'surveys', 'passengers']) await db.query(`DELETE FROM ${table} WHERE customer_id IN (${customers})`, [id]);
        await db.query(`DELETE FROM orders WHERE import_batch_id=$1 OR lead_id IN (${leads}) OR customer_id IN (${customers})`, [id]);
        await db.query('DELETE FROM leads WHERE import_batch_id=$1', [id]);
        await db.query('DELETE FROM customers WHERE import_batch_id=$1', [id]);
        await db.query('DELETE FROM import_batches WHERE id=$1', [id]);
        await db.query('COMMIT');
        return true;
      } catch (error) {
        await db.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally { db.release(); }
    },
  };
}
