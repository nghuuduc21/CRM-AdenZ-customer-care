/** Vietnamese labels and formatting shared by every screen (same conventions as AdenZ Care). */

export type Role = 'admin' | 'boss' | 'marketing' | 'sale';
export const ROLE_LABEL: Record<Role, string> = { admin: 'Quản trị', boss: 'Sếp', marketing: 'Marketing', sale: 'Sale' };

export type Tier = 'hot' | 'warm' | 'cold';
export const TIER_LABEL: Record<Tier, string> = { hot: 'Nóng', warm: 'Ấm', cold: 'Nguội' };
export const TIER_COLOR: Record<Tier, string> = { hot: 'volcano', warm: 'gold', cold: 'default' };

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
