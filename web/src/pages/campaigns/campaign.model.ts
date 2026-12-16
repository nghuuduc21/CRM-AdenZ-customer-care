// Mirrors src/modules/campaigns (the web app does not import server code).
import { TIER_TEXT, type Tier } from '../automations/automation.model';
import { SEGMENT_LABEL } from '../segments/segment.labels';

export type Status = 'draft' | 'pending' | 'approved' | 'sent' | 'cancelled';
export interface Audience { segments?: string[]; tiers?: Tier[]; destinations?: string[] }
export type Reason = 'no_email' | 'opted_out' | 'recent';
export interface Campaign {
  id: number; name: string; goal: string | null; status: Status; audience: Audience; subject: string | null; body: string;
  created_by: string | null; created_at: string; updated_at: string; submitted_by: string | null; submitted_at: string | null;
  approved_by: string | null; approved_at: string | null; review_note: string | null; sent_by: string | null; sent_at: string | null;
  recipients: number | null; excluded: Record<Reason, number> | null; sent: number; opened: number; clicked: number; buyers: number; revenue: number;
}
export interface AudienceStats {
  matched: number; eligible: number; excluded: Record<Reason, number>;
  sample: { name: string; segment: string | null; lead_tier: Tier | null; destination: string | null; sale_name: string | null }[];
}

export const STATUS: Record<Status, { label: string; color: string }> = {
  draft: { label: 'Nháp', color: 'default' }, pending: { label: 'Chờ duyệt', color: 'gold' }, approved: { label: 'Đã duyệt', color: 'blue' },
  sent: { label: 'Đã gửi', color: 'green' }, cancelled: { label: 'Đã hủy', color: 'default' },
};
export const REASON: Record<Reason, string> = { no_email: 'Không có email', opted_out: 'Đã từ chối nhận email', recent: 'Đã nhận email quảng cáo trong 7 ngày' };
export const WRITERS = ['admin', 'marketing'], REVIEWERS = ['admin', 'boss'];

export const segmentLabel = (s: string) => SEGMENT_LABEL[s]?.label ?? s;
export function audienceText(a: Audience) {
  const parts = [
    a.segments?.length ? `Phân khúc ${a.segments.map(segmentLabel).join(', ')}` : '',
    a.tiers?.length ? `Mức ${a.tiers.map((t) => TIER_TEXT[t]).join(', ')}` : '',
    a.destinations?.length ? `Quan tâm ${a.destinations.join(', ')}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Chưa chọn người nhận';
}
export const render = (text: string, r: { name: string; destination: string | null; sale_name: string | null }) =>
  text.replace(/\{ten\}/g, r.name).replace(/\{diem_den\}/g, r.destination ?? 'điểm đến bạn quan tâm').replace(/\{sale\}/g, r.sale_name ?? 'AdenZ Travel');
export const rate = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : 'Chưa đo');
