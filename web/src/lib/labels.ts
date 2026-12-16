/** Vietnamese labels and formatting shared by every screen (same conventions as AdenZ Care). */

export type Role = 'admin' | 'boss' | 'marketing' | 'sale';
export const ROLE_LABEL: Record<Role, string> = { admin: 'Quản trị', boss: 'Quản lý kinh doanh', marketing: 'Marketing', sale: 'Sale' };

export type Tier = 'hot' | 'warm' | 'cold';
/*
 * Glossary, used the same way on every screen:
 * - Khả năng mua 90 ngày (%), from the model, for open leads: Rất tiềm năng / Tiềm năng / Theo dõi thêm.
 * - Điểm quy tắc (0–100), from the rule scorecard, for customers who never bought: nóng / ấm / nguội.
 * - Phân khúc RFM, from past orders, for customers who bought: VIP, Trung thành, Khách mới, ...
 */
export const TIER_LABEL: Record<Tier, string> = { hot: 'Rất tiềm năng', warm: 'Tiềm năng', cold: 'Theo dõi thêm' };
export const TIER_HINT: Record<Tier, string> = {
  hot: 'Nhóm 20% khách có khả năng đặt tour cao nhất. Sale ưu tiên liên hệ ngay.',
  warm: 'Có nhu cầu, cần chăm sóc thêm để chốt.',
  cold: 'Chưa sẵn sàng mua. Marketing nuôi dưỡng bằng email.',
};
export const TIER_COLOR: Record<Tier, string> = { hot: 'volcano', warm: 'gold', cold: 'default' };
/** Rule-score levels (report wording); always shown after "Điểm quy tắc". */
export const RULE_TIER_LABEL: Record<Tier, string> = { hot: 'nóng', warm: 'ấm', cold: 'nguội' };

/** "hôm nay", "hôm qua", "5 ngày trước". */
export const daysAgo = (value: unknown) => {
  if (!value) return 'chưa có';
  const days = Math.floor((Date.now() - new Date(String(value)).getTime()) / 86_400_000);
  return days <= 0 ? 'hôm nay' : days === 1 ? 'hôm qua' : `${days} ngày trước`;
};

const money = new Intl.NumberFormat('vi-VN');
export const vnd = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? `${money.format(Math.round(number))} đ` : '—';
};
/** 1 250 000 000 → "1,25 tỷ"; 36 500 000 → "36,5 tr". */
export const shortVnd = (value: unknown) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e9) return `${(n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
  if (n >= 1e6) return `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  return `${money.format(Math.round(n))} đ`;
};
export const pct = (x: number | null | undefined, digits = 0) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'Chưa đo' : `${(x * 100).toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
export const num = (x: number | null | undefined, digits = 3) =>
  x === null || x === undefined || !Number.isFinite(x) ? 'Chưa đo' : x.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const date = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString('vi-VN');
};
export const dateTime = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
};
