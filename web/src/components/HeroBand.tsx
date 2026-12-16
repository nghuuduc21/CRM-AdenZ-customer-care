import type { ReactNode } from 'react';
import { Illustration, type Art } from './Illustration';

const DAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}
export const todayLabel = (now = new Date()) => `${DAYS[now.getDay()]}, ${now.toLocaleDateString('vi-VN')}`;
/** "Sale Minh Anh" → "Minh Anh"; "Nguyễn Văn An" → "An". */
export const callName = (name: string) => (name.startsWith('Sale ') ? name.slice(5) : name.trim().split(/\s+/).pop() ?? name);

/** Page opener: date line, title, one sentence of today's numbers, illustration on the right. */
export function HeroBand({ kicker, title, children, extra, art = 'journey' }: { kicker?: ReactNode; title: ReactNode; children?: ReactNode; extra?: ReactNode; art?: Art }) {
  return (
    <section className="care-hero">
      <div className="care-hero-text">
        <div className="care-hero-kicker">{kicker ?? todayLabel()}</div>
        <h1 className="care-hero-title">{title}</h1>
        {children && <div className="care-hero-body">{children}</div>}
        {extra && <div style={{ marginTop: 16 }}>{extra}</div>}
      </div>
      <div className="care-hero-art"><Illustration art={art} width={230} /></div>
    </section>
  );
}
