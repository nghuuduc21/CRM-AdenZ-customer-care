import { get } from '../../api/client';
import type { Tier } from '../../lib/labels';

export interface Factor { key: string; label: string; impact: number }

export interface LeadRow {
  id: number; code: string; customer_id: number | null; customer_name: string | null; status_title: string;
  source_name: string | null; destination: string | null; pax_count: number | null; budget_per_pax: number | null;
  travel_month: number | null; created_at: string; sale_name: string | null;
  probability: number; score: number; tier: Tier; expected_revenue: number | null; rule_score: number | null;
  factors: Factor[]; next_action: string; scored_at: string;
}
export interface TierSummary { tier: Tier; leads: number; expected_revenue: number; avg_probability: number }

export interface LeadFacts {
  lead_id: number; code: string; customer_id: number | null; customer_name: string | null; sale_name: string | null; status_title: string; created_at: string;
  is_open: boolean; source_name: string | null; destination: string | null; pax_count: number | null; budget_per_pax: number | null;
  months_ahead: number | null; travel_month: number | null; response_minutes: number | null; touches: number; replies: number;
  quote_sent: boolean; meeting: boolean; email_opened: boolean; email_clicked: boolean; prior_orders: number; prior_spend: number;
}
export interface LeadScore { score: number; tier: Tier; probability: number; rule_score: number | null; factors: Factor[]; next_action: string; scored_at: string }
export interface LeadDetail { facts: LeadFacts; score: LeadScore | null; timeline: { activity_type: string; title: string; created_at: string; sale_name: string | null }[] }

export interface Baseline { base_rate: number | null; hot: number | null; warm: number | null }
export interface Options { sources: string[]; destinations: string[]; activity_types: Record<string, string>; lost_reasons: string[]; baseline: Baseline | null }

export interface LiftGroup { group: number; leads: number; bookings: number; rate: number; lift: number; captured: number }
export interface Evaluation {
  roc_auc: number | null; pr_auc: number | null; brier: number | null; top20: { precision: number; recall: number };
  lift: LiftGroup[]; calibration: { predicted: number; actual: number; leads: number }[];
  confusion_at_hot: { tp: number; fp: number; fn: number; tn: number; precision: number; recall: number };
}
export interface ModelRun {
  id: number; created_at: string; created_by: string; algorithm: string; thresholds: { hot: number; warm: number };
  metrics: {
    model: Evaluation; rules: Evaluation;
    dataset: { leads: number; base_rate: number; positives: number; snapshots: number; report_age: number; test_leads: number; train_leads: number; test_period: [string, string]; train_period: [string, string]; snapshot_ages: number[] };
    factors: { key: string; label: string; binary: boolean; weight: number; odds_ratio: number }[];
  };
}
export interface RunSummary { id: number; created_at: string; created_by: string; algorithm: string; is_active: boolean; roc_auc: number | null; rules_roc_auc: number | null; leads: number | null }

let options: Promise<Options> | null = null;
/** Sources, destinations, activity types and lost reasons rarely change: fetched once per page load. */
export const loadOptions = () => (options ??= get<Options>('/api/lead-scoring/options')
  .then((o) => { baseline = o.baseline; return o; })
  .catch((e) => { options = null; throw e; }));

/** Average booking rate of the active model, filled once the options load (the layout loads them at start). */
let baseline: Baseline | null = null;
/** "gấp 1,5 lần khách bình thường (25%)": a percentage read against the average, so 36% "Rất tiềm năng" makes sense. */
export const versusAverage = (score: number | null) => {
  const base = baseline?.base_rate;
  if (score === null || !base) return null;
  const times = score / 100 / base, avg = `${Math.round(base * 100)}%`;
  if (times >= 1.1) return `gấp ${times.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lần khách bình thường (${avg})`;
  if (times <= 0.9) return `thấp hơn khách bình thường (${avg})`;
  return `ngang khách bình thường (${avg})`;
};
