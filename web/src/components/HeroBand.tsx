import type { ReactNode } from 'react';
import { HaLongBanner } from './HaLong';

const DAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}
/** "Thứ Tư, 16 tháng 12, 2026" */
export const todayLabel = (now = new Date()) => `${DAYS[now.getDay()]}, ${now.getDate()} tháng ${now.getMonth() + 1}, ${now.getFullYear()}`;
/** "Sale Minh Anh" → "Minh Anh"; "Nguyễn Văn An" → "An". */
export const callName = (name: string) => (name.startsWith('Sale ') ? name.slice(5) : name.trim().split(/\s+/).pop() ?? name);

/** Page opener on the Hạ Long banner: big greeting, one line under it, optional controls. */
export function HeroBand({ kicker, title, children, extra }: { kicker?: ReactNode; title: ReactNode; children?: ReactNode; extra?: ReactNode; art?: string }) {
  return (
    <section className="care-hero">
      <HaLongBanner />
      <div className="care-hero-text">
        <h1 className="care-hero-title">{title}</h1>
        <div className="care-hero-kicker">{kicker ?? todayLabel()}</div>
        {children && <div className="care-hero-body">{children}</div>}
        {extra && <div className="care-hero-extra">{extra}</div>}
      </div>
    </section>
  );
}
