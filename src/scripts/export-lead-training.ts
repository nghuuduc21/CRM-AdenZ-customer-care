import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pool } from '../db/pool.js';

const columns = [
  'snapshot_at','outcome_window_end','purchased_within_90d','lead_age_days','prior_leads_count',
  'prior_completed_orders','prior_total_spend','quote_count','days_since_last_activity','activities_14d',
  'activities_30d','email_opened_30d','email_clicked_30d','has_email','has_phone','lead_status',
  'lead_source','service_category','quote_status',
  'dataset_origin',
];

const csvCell = (value: unknown) => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const output = resolve(process.argv[2] ?? 'data/ml/lead_training.csv');

try {
  const result = await pool.query(`
    WITH snapshots AS (
      SELECT l.id,l.customer_id,l.created_at,COALESCE(l.updated_at,l.created_at) AS snapshot_at,
        l.status_title,l.source_name,l.service,l.quote_status,l.demo_scenario,c.source_name AS customer_source,
        c.email_primary,c.phone_primary
      FROM leads l JOIN customers c ON c.customer_id=l.customer_id
      WHERE l.is_demo=true AND c.is_demo=true AND l.customer_id IS NOT NULL
        AND COALESCE(l.updated_at,l.created_at) <= now()-interval '90 days'
    )
    SELECT s.snapshot_at::date::text AS snapshot_at,
      (s.snapshot_at+interval '90 days')::date::text AS outcome_window_end,
      EXISTS(SELECT 1 FROM orders o WHERE o.customer_id=s.customer_id AND o.is_demo=true
        AND o.status_title IN ('Thành công','Hoàn tất') AND o.order_at>=s.snapshot_at
        AND o.order_at<s.snapshot_at+interval '90 days')::int AS purchased_within_90d,
      GREATEST(0,floor(extract(epoch FROM (s.snapshot_at-s.created_at))/86400))::int AS lead_age_days,
      (SELECT count(*)::int FROM leads p WHERE p.customer_id=s.customer_id AND p.is_demo=true
        AND p.created_at<s.snapshot_at) AS prior_leads_count,
      (SELECT count(*)::int FROM orders o WHERE o.customer_id=s.customer_id AND o.is_demo=true
        AND o.status_title IN ('Thành công','Hoàn tất') AND o.order_at<s.snapshot_at) AS prior_completed_orders,
      (SELECT COALESCE(sum(COALESCE(o.total,o.total_amount)),0)::numeric FROM orders o
        WHERE o.customer_id=s.customer_id AND o.is_demo=true AND o.status_title IN ('Thành công','Hoàn tất')
          AND o.order_at<s.snapshot_at) AS prior_total_spend,
      CASE WHEN s.quote_status IS NULL OR btrim(s.quote_status)='' THEN 0 ELSE 1 END::int AS quote_count,
      (SELECT floor(extract(epoch FROM (s.snapshot_at-max(COALESCE(a.at,a.created_at))))/86400)::int
        FROM activities a WHERE a.customer_id=s.customer_id AND a.is_demo=true
          AND COALESCE(a.at,a.created_at)<=s.snapshot_at) AS days_since_last_activity,
      (SELECT count(*)::int FROM activities a WHERE a.customer_id=s.customer_id AND a.is_demo=true
        AND COALESCE(a.at,a.created_at)<=s.snapshot_at
        AND COALESCE(a.at,a.created_at)>=s.snapshot_at-interval '14 days') AS activities_14d,
      (SELECT count(*)::int FROM activities a WHERE a.customer_id=s.customer_id AND a.is_demo=true
        AND COALESCE(a.at,a.created_at)<=s.snapshot_at
        AND COALESCE(a.at,a.created_at)>=s.snapshot_at-interval '30 days') AS activities_30d,
      (SELECT count(*)::int FROM messages m WHERE m.customer_id=s.customer_id AND m.is_demo=true
        AND m.sent_at<=s.snapshot_at AND m.opened_at<=s.snapshot_at
        AND m.opened_at>=s.snapshot_at-interval '30 days') AS email_opened_30d,
      (SELECT count(*)::int FROM messages m WHERE m.customer_id=s.customer_id AND m.is_demo=true
        AND m.sent_at<=s.snapshot_at AND m.clicked_at<=s.snapshot_at
        AND m.clicked_at>=s.snapshot_at-interval '30 days') AS email_clicked_30d,
      (s.email_primary IS NOT NULL AND btrim(s.email_primary)<>'')::int AS has_email,
      (s.phone_primary IS NOT NULL AND btrim(s.phone_primary)<>'')::int AS has_phone,
      s.status_title AS lead_status,COALESCE(s.source_name,s.customer_source,'(unknown)') AS lead_source,
      COALESCE(s.service,'(unknown)') AS service_category,COALESCE(s.quote_status,'(unknown)') AS quote_status,
      COALESCE(s.demo_scenario,'demo_unspecified') AS dataset_origin
    FROM snapshots s
    WHERE s.snapshot_at+interval '90 days'<=now()
    ORDER BY s.snapshot_at,s.id
  `);

  await mkdir(dirname(output), { recursive: true });
  const lines = [columns.join(','), ...result.rows.map((row) => columns.map((column) => csvCell(row[column])).join(','))];
  await writeFile(output, `${lines.join('\r\n')}\r\n`, 'utf8');
  const positive = result.rows.filter((row) => Number(row.purchased_within_90d) === 1).length;
  console.log(JSON.stringify({
    output,
    mature_snapshots: result.rowCount ?? result.rows.length,
    positive_labels: positive,
    negative_labels: result.rows.length - positive,
    note: 'Synthetic demo data only; inspect label balance before training.',
  }));
} finally {
  await pool.end();
}
