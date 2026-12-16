import type { ReactNode } from 'react';
import { useVizTip } from '../lead-scoring/LeadParts';

export interface MonthPoint { month: string; value: number | null; partial?: boolean; tip: ReactNode }

const short = (m: string) => `${Number(m.slice(5))}/${m.slice(2, 4)}`;

/**
 * One measure per month as thin bars. A month whose value is not final yet (current month,
 * or a cohort still inside its 90 days) is drawn hatched and says so in its tooltip.
 */
export function MonthBars({ points, format, max: fixedMax, label, color = 'var(--c-model)' }: { points: MonthPoint[]; format: (v: number) => string; max?: number; label: string; color?: string }) {
  const hatch = `kpi-hatch-${label.length}-${label.charCodeAt(0)}`;
  const tip = useVizTip();
  const W = 520, H = 150, L = 6, R = 6, T = 20, B = 22, iw = W - L - R, ih = H - T - B;
  const values = points.map((p) => p.value ?? 0);
  const max = fixedMax ?? (Math.max(...values, 0) * 1.15 || 1);
  const slot = iw / Math.max(points.length, 1), bw = Math.max(4, slot * 0.62);
  const y = (v: number) => T + ih - (v / max) * ih;
  const last = points.reduce((k, p, i) => (p.value !== null && !p.partial ? i : k), -1);
  const bar = (bx: number, top: number, w: number, h: number) => {
    const r = Math.min(4, w / 2, h);
    return `M${bx},${top + h}V${top + r}Q${bx},${top} ${bx + r},${top}H${bx + w - r}Q${bx + w},${top} ${bx + w},${top + r}V${top + h}Z`;
  };
  return (
    <div style={{ position: 'relative' }}>
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onMouseLeave={tip.hide}>
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--surface)" /><line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="2.5" />
          </pattern>
        </defs>
        <line x1={L} x2={L + iw} y1={T + ih} y2={T + ih} className="grid" />
        {points.map((p, i) => {
          const bx = L + i * slot + (slot - bw) / 2, v = p.value, h = v === null ? 0 : Math.max(1, ih - (y(v) - T));
          return (
            <g key={p.month}>
              {v !== null && h > 0 && <path d={bar(bx, y(v), bw, h)} fill={p.partial ? `url(#${hatch})` : color} fillOpacity={p.partial || i === last ? 1 : 0.55} stroke={p.partial ? color : 'none'} />}
              {i === last && v !== null && <text x={bx + bw / 2} y={y(v) - 6} textAnchor="middle" className="lab">{format(v)}</text>}
              {(i % 2 === points.length % 2 || points.length <= 7) && <text x={bx + bw / 2} y={H - 6} textAnchor="middle" className="ax">{short(p.month)}</text>}
              <rect x={L + i * slot} y={T} width={slot} height={ih} fill="transparent" onMouseMove={(e) => tip.show(e, p.tip)} />
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}
