import type { Pool } from 'pg';
import {
  DESTINATIONS, OPEN_LEAD_TITLES, OUTCOME_DAYS, SNAPSHOT_AGES, SOURCE_GROUP_LABEL, WON_ORDER_TITLES,
  sourceGroup, type SourceGroup,
} from './lead-scoring.constants.js';

// What the CRM knew about a lead at a point in time (as_of). Training uses
// several snapshots per lead (SNAPSHOT_AGES days after it arrived); live scoring
// uses one snapshot at "now", so every new activity changes the score.
export interface LeadFacts {
  lead_id: number;
  as_of: string;
  customer_id: number | null;
  code: string;
  customer_name: string | null;
  sale_name: string | null;
  status_title: string;
  created_at: string;
  observed_days: number;
  matured: boolean;
  booked_before: boolean;
  is_open: boolean;
  label: 0 | 1 | null;
  source_name: string | null;
  destination: string | null;
  pax_count: number | null;
  budget_per_pax: number | null;
  months_ahead: number | null;
  travel_month: number | null;
  response_minutes: number | null;
  touches: number;
  replies: number;
  quote_sent: boolean;
  meeting: boolean;
  email_opened: boolean;
  email_clicked: boolean;
  prior_orders: number;
  prior_spend: number;
  has_email: boolean;
  has_phone: boolean;
}

const factsSql = `
  WITH base AS (
    SELECT l.id,l.customer_id,l.code,l.status_title,l.created_at,l.source_name,l.destination,l.pax_count,
      l.budget_per_pax,l.travel_month,l.first_response_at,c.name AS customer_name,
      COALESCE(l.sale_name,c.sale_name) AS sale_name,COALESCE(l.source_name,c.source_name) AS any_source,
      c.email_primary,c.phone_primary,snap.as_of
    FROM leads l LEFT JOIN customers c ON c.customer_id=l.customer_id
    CROSS JOIN LATERAL (
      SELECT CASE WHEN $2::int[] IS NULL THEN now() ELSE l.created_at+make_interval(days=>age) END AS as_of
      FROM unnest(COALESCE($2::int[],ARRAY[NULL::int])) AS age
    ) snap
    WHERE l.is_demo=$1 AND ($3::bigint[] IS NULL OR l.id=ANY($3)) AND snap.as_of<=now()
      AND ($2::int[] IS NULL OR l.created_at+make_interval(days=>$4)<=now())
  )
  SELECT b.id::int AS lead_id,b.as_of::text,b.customer_id::int,b.code,b.customer_name,b.sale_name,b.status_title,
    b.created_at::text,
    GREATEST(0,extract(epoch FROM b.as_of-b.created_at)/86400)::float AS observed_days,
    (b.created_at+make_interval(days=>$4)<=now()) AS matured,
    (b.status_title=ANY($5::text[])) AS is_open,
    EXISTS(SELECT 1 FROM orders o WHERE o.is_demo=$1 AND o.status_title=ANY($6::text[])
      AND (o.lead_id=b.id OR (o.lead_id IS NULL AND o.customer_id=b.customer_id))
      AND o.order_at>=b.created_at AND o.order_at<b.created_at+make_interval(days=>$4)) AS booked,
    EXISTS(SELECT 1 FROM orders o WHERE o.is_demo=$1 AND o.status_title=ANY($6::text[])
      AND (o.lead_id=b.id OR (o.lead_id IS NULL AND o.customer_id=b.customer_id))
      AND o.order_at>=b.created_at AND o.order_at<b.as_of) AS booked_before,
    b.any_source AS source_name,
    COALESCE(b.destination,(SELECT d FROM unnest($7::text[]) d WHERE l2.service ILIKE '%'||d||'%' LIMIT 1)) AS destination,
    b.pax_count,b.budget_per_pax::float,
    CASE WHEN b.travel_month IS NULL THEN NULL
      ELSE (extract(year FROM b.travel_month)*12+extract(month FROM b.travel_month))
        -(extract(year FROM b.created_at)*12+extract(month FROM b.created_at)) END::int AS months_ahead,
    extract(month FROM b.travel_month)::int AS travel_month,
    CASE WHEN b.first_response_at IS NOT NULL AND b.first_response_at<=b.as_of
      THEN extract(epoch FROM b.first_response_at-b.created_at)/60
      ELSE (SELECT extract(epoch FROM min(a.created_at)-b.created_at)/60 FROM activities a
        WHERE a.is_demo=$1 AND (a.lead_id=b.id OR (a.lead_id IS NULL AND a.customer_id=b.customer_id))
          AND a.created_at>=b.created_at AND a.created_at<=b.as_of AND COALESCE(a.is_internal,false)=false
          AND a.activity_type<>'reply') END::float AS response_minutes,
    act.touches,act.replies,act.quote_sent,act.meeting,
    COALESCE(msg.opened,false) AS email_opened,COALESCE(msg.clicked,false) AS email_clicked,
    COALESCE(prior.n,0)::int AS prior_orders,COALESCE(prior.spend,0)::float AS prior_spend,
    (b.email_primary IS NOT NULL AND btrim(b.email_primary)<>'') AS has_email,
    (b.phone_primary IS NOT NULL AND btrim(b.phone_primary)<>'') AS has_phone
  FROM base b
  JOIN leads l2 ON l2.id=b.id
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE a.activity_type IN ('call','zalo','email','meeting','quote'))::int AS touches,
      count(*) FILTER (WHERE a.activity_type='reply')::int AS replies,
      COALESCE(bool_or(a.activity_type='quote'),false) OR ($2::int[] IS NULL AND l2.quote_status IS NOT NULL) AS quote_sent,
      COALESCE(bool_or(a.activity_type='meeting'),false) AS meeting
    FROM activities a
    WHERE a.is_demo=$1 AND (a.lead_id=b.id OR (a.lead_id IS NULL AND a.customer_id=b.customer_id))
      AND a.created_at>=b.created_at AND a.created_at<=b.as_of AND COALESCE(a.is_internal,false)=false
  ) act ON true
  LEFT JOIN LATERAL (
    SELECT bool_or(m.opened_at<=b.as_of) AS opened,bool_or(m.clicked_at<=b.as_of) AS clicked
    FROM messages m WHERE m.is_demo=$1 AND m.customer_id=b.customer_id AND m.sent_at>=b.created_at AND m.sent_at<=b.as_of
  ) msg ON true
  LEFT JOIN LATERAL (
    SELECT count(*) AS n,sum(COALESCE(o.total,o.total_amount)) AS spend FROM orders o
    WHERE o.is_demo=$1 AND o.customer_id=b.customer_id AND o.status_title=ANY($6::text[]) AND o.order_at<b.created_at
  ) prior ON true
  ORDER BY b.created_at,b.id,b.as_of`;

export async function loadLeadFacts(pool: Pool, demo: boolean, mode: 'training' | 'current', leadIds: number[] | null = null): Promise<LeadFacts[]> {
  const result = await pool.query(factsSql, [
    demo, mode === 'training' ? SNAPSHOT_AGES : null, leadIds, OUTCOME_DAYS, OPEN_LEAD_TITLES, WON_ORDER_TITLES, Object.keys(DESTINATIONS),
  ]);
  return result.rows.map((row) => ({
    ...row,
    quote_sent: Boolean(row.quote_sent),
    label: row.matured && !row.booked_before ? (row.booked ? 1 : 0) : null,
  }));
}

// ---------- numeric features ----------

export interface FeatureDef { key: string; label: string; binary: boolean; value: (f: LeadFacts) => number }

const flag = (b: boolean) => (b ? 1 : 0);
const group = (f: LeadFacts) => sourceGroup(f.source_name);
const budgetRatio = (f: LeadFacts) => {
  const price = f.destination ? DESTINATIONS[f.destination]?.price : undefined;
  return price && f.budget_per_pax ? f.budget_per_pax / price : null;
};
const sourceFeature = (g: SourceGroup): FeatureDef => ({
  key: `source_${g}`, label: `Nguồn khách: ${SOURCE_GROUP_LABEL[g]}`, binary: true, value: (f) => flag(group(f) === g),
});

export const FEATURES: FeatureDef[] = [
  sourceFeature('referral'), sourceFeature('returning'), sourceFeature('website'),
  sourceFeature('paid_ads'), sourceFeature('social'), sourceFeature('offline'),
  { key: 'age_0_3', label: 'Khách vừa để lại thông tin (≤ 3 ngày)', binary: true, value: (f) => flag(f.observed_days <= 3) },
  { key: 'age_15_30', label: 'Đã 15–30 ngày mà chưa chốt', binary: true, value: (f) => flag(f.observed_days > 14 && f.observed_days <= 30) },
  { key: 'age_30_plus', label: 'Đã hơn 30 ngày mà chưa chốt', binary: true, value: (f) => flag(f.observed_days > 30) },
  { key: 'response_15m', label: 'Được gọi lại trong 15 phút', binary: true, value: (f) => flag(f.response_minutes !== null && f.response_minutes <= 15) },
  { key: 'response_1h', label: 'Được gọi lại trong 15–60 phút', binary: true, value: (f) => flag(f.response_minutes !== null && f.response_minutes > 15 && f.response_minutes <= 60) },
  { key: 'response_late', label: 'Hơn 1 ngày mới được gọi lại', binary: true, value: (f) => flag(f.response_minutes !== null && f.response_minutes > 1440) },
  { key: 'no_response', label: 'Chưa được sale liên hệ', binary: true, value: (f) => flag(f.response_minutes === null) },
  { key: 'touches', label: 'Được chăm sóc nhiều lần', binary: false, value: (f) => Math.min(8, f.touches) },
  { key: 'replied', label: 'Khách đã phản hồi lại', binary: true, value: (f) => flag(f.replies > 0) },
  { key: 'quote_sent', label: 'Đã gửi báo giá', binary: true, value: (f) => flag(f.quote_sent) },
  { key: 'meeting', label: 'Đã hẹn gặp tư vấn', binary: true, value: (f) => flag(f.meeting) },
  { key: 'email_opened', label: 'Khách mở email tư vấn', binary: true, value: (f) => flag(f.email_opened) },
  { key: 'email_clicked', label: 'Khách bấm vào email tư vấn', binary: true, value: (f) => flag(f.email_clicked) },
  { key: 'prior_booking', label: 'Đã từng đặt tour', binary: true, value: (f) => flag(f.prior_orders > 0) },
  { key: 'budget_low', label: 'Ngân sách thấp hơn 70% giá tour', binary: true, value: (f) => { const r = budgetRatio(f); return flag(r !== null && r < 0.7); } },
  { key: 'budget_high', label: 'Ngân sách cao hơn 120% giá tour', binary: true, value: (f) => { const r = budgetRatio(f); return flag(r !== null && r > 1.2); } },
  { key: 'travel_1_3m', label: 'Dự định đi trong 1–3 tháng tới', binary: true, value: (f) => flag(f.months_ahead !== null && f.months_ahead >= 1 && f.months_ahead <= 3) },
  { key: 'travel_6m_plus', label: 'Dự định đi sau hơn 6 tháng', binary: true, value: (f) => flag(f.months_ahead !== null && f.months_ahead > 6) },
  { key: 'peak_season', label: 'Đi vào mùa cao điểm của điểm đến', binary: true, value: (f) => flag(!!f.destination && !!f.travel_month && !!DESTINATIONS[f.destination]?.peak.includes(f.travel_month)) },
  { key: 'group_10', label: 'Đoàn từ 10 khách', binary: true, value: (f) => flag((f.pax_count ?? 0) >= 10) },
  { key: 'long_haul', label: 'Tuyến xa (Úc, Âu, Trung Đông)', binary: true, value: (f) => flag(!!f.destination && DESTINATIONS[f.destination]?.region === 'long_haul') },
  { key: 'domestic', label: 'Tour nội địa', binary: true, value: (f) => flag(!!f.destination && DESTINATIONS[f.destination]?.region === 'domestic') },
  { key: 'has_phone', label: 'Có số điện thoại', binary: true, value: (f) => flag(f.has_phone) },
];

export const vectorize = (f: LeadFacts) => FEATURES.map((d) => d.value(f));
