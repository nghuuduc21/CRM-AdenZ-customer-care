// One-off email campaigns: who receives it, who is left out and why, what the email says.
// Pure (no database), so the rules are tested directly.
import { SEGMENT_KEYS, type Tier } from '../automations/automation.engine.js';

/** Within a kind any value matches (OR); across kinds all must match (AND). At least one kind is required. */
export interface Audience { segments?: string[]; tiers?: Tier[]; destinations?: string[] }

export interface Recipient {
  id: number; name: string; sale_name: string | null; segment: string | null; lead_tier: Tier | null; destination: string | null;
  has_email: boolean; opted_out: boolean; recent_marketing: boolean;
}

/** Days a customer rests after a marketing email before the next one. */
export const REST_DAYS = 7;
export const REASONS = { no_email: 'Không có email', opted_out: 'Đã từ chối nhận email', recent: `Đã nhận email quảng cáo trong ${REST_DAYS} ngày` } as const;
export type Reason = keyof typeof REASONS;

export function matches(a: Audience, r: Recipient) {
  if (a.segments?.length && !(r.segment && a.segments.includes(r.segment))) return false;
  if (a.tiers?.length && !(r.lead_tier && a.tiers.includes(r.lead_tier))) return false;
  if (a.destinations?.length && !(r.destination && a.destinations.includes(r.destination))) return false;
  return true;
}

export function exclusion(r: Recipient): Reason | null {
  if (!r.has_email) return 'no_email';
  if (r.opted_out) return 'opted_out';
  if (r.recent_marketing) return 'recent';
  return null;
}

export function splitAudience(a: Audience, all: Recipient[]) {
  const matched = all.filter((r) => matches(a, r));
  const eligible: Recipient[] = [];
  const excluded: Record<Reason, number> = { no_email: 0, opted_out: 0, recent: 0 };
  for (const r of matched) { const why = exclusion(r); if (why) excluded[why] += 1; else eligible.push(r); }
  return { matched: matched.length, eligible, excluded };
}

/** {ten}, {diem_den}, {sale}. */
export const render = (text: string, r: Pick<Recipient, 'name' | 'destination' | 'sale_name'>) =>
  text.replace(/\{ten\}/g, r.name).replace(/\{diem_den\}/g, r.destination ?? 'điểm đến bạn quan tâm').replace(/\{sale\}/g, r.sale_name ?? 'AdenZ Travel');

export function cleanAudience(raw: unknown): Audience {
  const a = (raw ?? {}) as Record<string, unknown>;
  const list = (v: unknown, ok: (s: string) => boolean) => (Array.isArray(v) ? [...new Set(v.map(String).filter(ok))].slice(0, 50) : []);
  return {
    segments: list(a.segments, (s) => (SEGMENT_KEYS as readonly string[]).includes(s)),
    tiers: list(a.tiers, (s) => ['hot', 'warm', 'cold'].includes(s)) as Tier[],
    destinations: list(a.destinations, (s) => s.length > 0 && s.length <= 80),
  };
}

export interface CampaignInput { name: string; goal: string; subject: string; body: string; audience: Audience }
export function validateCampaign(raw: unknown): { value: CampaignInput; error: string | null } {
  const b = (raw ?? {}) as Record<string, unknown>;
  const value: CampaignInput = {
    name: String(b.name ?? '').trim().slice(0, 150), goal: String(b.goal ?? '').trim().slice(0, 500),
    subject: String(b.subject ?? '').trim(), body: String(b.body ?? ''), audience: cleanAudience(b.audience),
  };
  const error = !value.name ? 'Chiến dịch cần có tên.'
    : value.subject.length > 200 ? 'Tiêu đề tối đa 200 ký tự.'
    : value.body.length > 10000 ? 'Nội dung tối đa 10.000 ký tự.' : null;
  return { value, error };
}
/** What must be true before a campaign goes to approval. */
export function readyError(c: CampaignInput) {
  if (!c.subject) return 'Email cần có tiêu đề.';
  if (!c.body.trim()) return 'Email cần có nội dung.';
  if (!c.audience.segments?.length && !c.audience.tiers?.length && !c.audience.destinations?.length) return 'Chọn ít nhất một điều kiện người nhận.';
  return null;
}

/** Deterministic 0..1 from two integers (simulated engagement must not change between runs). */
export function unit(a: number, b: number) {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}
/**
 * Simulated open/click for demo data only: each customer's own history of opening and clicking
 * marketing email, smoothed toward an average reader (1 open in 4, 1 click in 3 opens).
 */
export function simulateEngagement(campaignId: number, customerId: number, history: { sent: number; opened: number; clicked: number }) {
  const pOpen = (history.opened + 1) / (history.sent + 4);
  const pClick = (history.clicked + 1) / (history.opened + 3);
  const opened = unit(campaignId, customerId) < pOpen;
  const clicked = opened && unit(customerId, campaignId * 7 + 1) < pClick;
  return { opened, clicked, minutes: 5 + Math.floor(unit(campaignId * 3, customerId) * 600) };
}
