export const DEFAULT_WEIGHTS = {
  status_processing: 20,
  status_new: 10,
  status_cancelled: -30,
  has_quote: 15,
  quote_done: 10,
  touch_14d: 20,
  touch_30d: 10,
  source_referral: 15,
  source_ads: 5,
  has_phone_email: 10,
  opened_30d: 5,
  clicked_30d: 15,
  idle_90d: -20,
};

export type Weights = typeof DEFAULT_WEIGHTS;

/**
 * Rule-score formula history. A change makes new scores differ from scores shown in
 * earlier screenshots and in the report, so each change is dated here.
 * - v1: original scorecard.
 * - v2 (2026-12-15): has_phone_email (+10) is now applied when both phone and email exist;
 *   a text quote status ("Đã gửi báo giá", "Đã tính giá xong") counts as a quote when no
 *   structured quote record exists (never both).
 */
export const RULES_VERSION = 'transparent_rules_v2';
/** Rule-score levels from the report: nóng ≥ 70, ấm 40–69, nguội < 40. */
export const RULE_HOT = 70, RULE_WARM = 40;
export const ruleTier = (score: number) => (score >= RULE_HOT ? 'hot' : score >= RULE_WARM ? 'warm' : 'cold') as 'hot' | 'warm' | 'cold';
export const RULES_CHANGED = '2026-12-15';

export const CARE_SEGMENTS = {
  vip:{label:'VIP',kind:'buyer',desc:'Chi nhiều nhất, mua nhiều lần hoặc gần đây'},
  loyal:{label:'Trung thành',kind:'buyer',desc:'Mua từ 2 lần, vẫn còn gắn bó'},
  new:{label:'Khách mới',kind:'buyer',desc:'Mua lần đầu, gần đây'},
  at_risk:{label:'Cần giữ chân',kind:'buyer',desc:'Từng mua nhiều lần nhưng lâu chưa quay lại'},
  one_time:{label:'Mua một lần',kind:'buyer',desc:'Mới mua một lần, đã lâu'},
  dormant:{label:'Ngủ đông',kind:'buyer',desc:'Hơn 2 năm chưa mua'},
  hot:{label:'Tiềm năng nóng',kind:'lead',desc:'Chưa mua, điểm ≥ 70: sắp chốt'},
  warm:{label:'Tiềm năng ấm',kind:'lead',desc:'Chưa mua, điểm 40–69: cần nuôi dưỡng'},
  cold:{label:'Tiềm năng nguội',kind:'lead',desc:'Chưa mua, điểm < 40'},
} as const;
