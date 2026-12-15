import { pct, num } from '../../lib/labels';
import { useVizTip } from './LeadParts';
import type { LiftGroup, ModelRun } from './lead.api';

/*
 * Charts for the model card, drawn in SVG like the AdenZ Care charts: thin marks, recessive grid,
 * one axis, a hover tooltip on every mark, selective direct labels. Series colours (model green,
 * rule blue, negative orange) were validated for colour-vision deficiency in light and dark.
 */

/** Cumulative share of bookings captured when calling leads in score order. */
export function GainsChart({ model, rules }: { model: LiftGroup[]; rules: LiftGroup[] }) {
  const tip = useVizTip();
  const W = 560, H = 320, L = 52, R = 20, T = 16, B = 44, iw = W - L - R, ih = H - T - B;
  const x = (v: number) => L + v * iw, y = (v: number) => T + ih - v * ih;
  const pts = (lift: LiftGroup[]) => [[0, 0], ...lift.map((g, i) => [(i + 1) / lift.length, g.captured])] as [number, number][];
  const line = (p: [number, number][]) => p.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ');
  const pm = pts(model), pr = pts(rules);
  return (
    <div style={{ position: 'relative' }}>
      <div className="legend-row">
        <span><i style={{ background: 'var(--c-model)' }} />Theo đánh giá của hệ thống</span>
        <span><i style={{ background: 'var(--c-rule)' }} />Theo cách cộng điểm cũ</span>
        <span><i style={{ background: 'var(--c-random)' }} />Gọi không theo thứ tự</span>
      </div>
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Đường thu gom đơn: mô hình so với quy tắc cũ và ngẫu nhiên" onMouseLeave={tip.hide}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={L} x2={L + iw} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="ax">{v * 100}%</text>
            <text x={x(v)} y={T + ih + 18} textAnchor="middle" className="ax">{v * 100}%</text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--c-random)" strokeWidth={1.5} strokeDasharray="4 4" />
        <polyline points={line(pr)} fill="none" stroke="var(--c-rule)" strokeWidth={2} strokeLinejoin="round" />
        <polyline points={line(pm)} fill="none" stroke="var(--c-model)" strokeWidth={2} strokeLinejoin="round" />
        {pm.slice(1).map(([a, b]) => <circle key={a} cx={x(a)} cy={y(b)} r={4} fill="var(--c-model)" stroke="var(--surface)" strokeWidth={2} />)}
        <text x={x(pm[3]![0]) - 10} y={y(pm[3]![1]) - 10} textAnchor="end" className="lab">Hệ thống</text>
        <text x={x(pr[3]![0]) + 10} y={y(pr[3]![1]) + 18} className="lab">Cách cũ</text>
        <text x={x(0.66)} y={y(0.56)} className="ax">Không theo thứ tự</text>
        <text x={L + iw / 2} y={H - 4} textAnchor="middle" className="ax">Đã gọi bao nhiêu % khách (từ khả năng cao xuống)</text>
        <text transform={`translate(12 ${T + ih / 2}) rotate(-90)`} textAnchor="middle" className="ax">Gặp được bao nhiêu % người mua</text>
        {pm.slice(1).map(([a, b], i) => (
          <rect key={a} x={x(a) - iw / 20} y={T} width={iw / 10} height={ih} fill="transparent"
            onMouseMove={(e) => tip.show(e, <><b>Gọi {Math.round(a * 100)}% khách đầu danh sách</b><br />Theo hệ thống: gặp {pct(b)} người sẽ mua<br />Theo cách cũ: {pct(pr[i + 1]![1])}<br />Không theo thứ tự: {Math.round(a * 100)}%</>)} />
        ))}
      </svg>
      {tip.node}
    </div>
  );
}

/** Booking rate in each tenth of leads, best scores first, against the overall rate. */
export function DecileChart({ lift, base }: { lift: LiftGroup[]; base: number }) {
  const tip = useVizTip();
  const W = 560, H = 300, L = 48, R = 12, T = 20, B = 44, iw = W - L - R, ih = H - T - B;
  const max = Math.max(...lift.map((g) => g.rate), base) * 1.1, slot = iw / lift.length, bw = slot - 2 - slot * 0.3;
  const y = (v: number) => T + ih - (v / max) * ih;
  const bar = (bx: number, top: number, w: number, h: number) => {
    const r = Math.min(4, w / 2, h);
    return `M${bx},${top + h}V${top + r}Q${bx},${top} ${bx + r},${top}H${bx + w - r}Q${bx + w},${top} ${bx + w},${top + r}V${top + h}Z`;
  };
  return (
    <div style={{ position: 'relative' }}>
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tỷ lệ khách đặt tour theo nhóm" onMouseLeave={tip.hide}>
        {[0, 0.25, 0.5, 0.75].filter((v) => v <= max).map((v) => (
          <g key={v}><line x1={L} x2={L + iw} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="ax">{v * 100}%</text></g>
        ))}
        {lift.map((g, i) => {
          const bx = L + i * slot + (slot - bw) / 2, h = ih - (y(g.rate) - T);
          return (
            <g key={g.group}>
              {h > 0 && <path d={bar(bx, y(g.rate), bw, h)} fill="var(--c-model)" />}
              {(i === 0 || i === lift.length - 1) && <text x={bx + bw / 2} y={y(g.rate) - 6} textAnchor="middle" className="lab">{pct(g.rate)}</text>}
              <text x={bx + bw / 2} y={T + ih + 18} textAnchor="middle" className="ax">{g.group}</text>
              <rect x={L + i * slot} y={T} width={slot} height={ih} fill="transparent"
                onMouseMove={(e) => tip.show(e, <><b>Nhóm {g.group}</b><br />{g.bookings}/{g.leads} khách đã đặt tour: {pct(g.rate)}<br />Gấp {num(g.lift, 1)} lần mức trung bình</>)} />
            </g>
          );
        })}
        <line x1={L} x2={L + iw} y1={y(base)} y2={y(base)} stroke="var(--muted)" strokeDasharray="4 4" />
        <text x={L + iw} y={y(base) - 6} textAnchor="end" className="ax">Trung bình {pct(base)}</text>
        <text x={L + iw / 2} y={H - 4} textAnchor="middle" className="ax">Mỗi nhóm 10% khách, từ khả năng cao nhất (1) đến thấp nhất (10)</text>
      </svg>
      {tip.node}
    </div>
  );
}

/** "gấp 2,2 lần" or "giảm 45%": the odds ratio in words a sales team reads. */
export const effect = (ratio: number) => (ratio >= 1
  ? `gấp ${ratio.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lần`
  : `giảm ${Math.round((1 - ratio) * 100)}%`);

/** Odds ratio of each factor on a log scale, centred on "no effect". */
export function FactorChart({ factors, limit }: { factors: ModelRun['metrics']['factors']; limit?: number }) {
  const tip = useVizTip();
  // Longest bar first; bars leave room for their value label on the outer end.
  const rows = factors.filter((f) => Math.abs(Math.log(f.odds_ratio)) >= 0.05)
    .sort((a, b) => Math.abs(Math.log(b.odds_ratio)) - Math.abs(Math.log(a.odds_ratio)))
    .slice(0, limit ?? Infinity);
  const W = 900, rowH = 26, L = 270, R = 20, T = 6, iw = W - L - R, H = T + rows.length * rowH + 26;
  const max = Math.max(...rows.map((f) => Math.abs(Math.log(f.odds_ratio)))), mid = L + iw / 2, sx = (v: number) => (v / max) * (iw / 2 - 84);
  return (
    <div style={{ position: 'relative' }}>
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Mức ảnh hưởng của từng yếu tố đến khả năng chốt" onMouseLeave={tip.hide}
        style={{ maxWidth: W, margin: '0 auto' }}>
        <line x1={mid} x2={mid} y1={T} y2={H - 22} stroke="var(--border-strong)" />
        {rows.map((f, i) => {
          const v = Math.log(f.odds_ratio), w = Math.max(sx(Math.abs(v)), 2), yy = T + i * rowH;
          return (
            <g key={f.key}>
              <text x={L - 10} y={yy + 17} textAnchor="end" className="lab">{f.label}</text>
              <rect x={v >= 0 ? mid + 1 : mid - w - 1} y={yy + 6} width={w} height={14} rx={3} fill={v >= 0 ? 'var(--c-model)' : 'var(--c-neg)'} />
              <text x={v >= 0 ? mid + w + 6 : mid - w - 6} y={yy + 17} textAnchor={v >= 0 ? 'start' : 'end'} className="ax">{effect(f.odds_ratio)}</text>
              <rect x={0} y={yy} width={W} height={rowH} fill="transparent"
                onMouseMove={(e) => tip.show(e, <><b>{f.label}</b><br />{f.binary ? 'Khách có đặc điểm này' : 'Mỗi lần chăm sóc thêm'}: cơ hội đặt tour {effect(f.odds_ratio)} so với khách tương tự không có</>)} />
            </g>
          );
        })}
        <text x={mid - 8} y={H - 4} textAnchor="end" className="ax">◀ khó đặt tour hơn</text>
        <text x={mid + 8} y={H - 4} className="ax">dễ đặt tour hơn ▶</text>
      </svg>
      {tip.node}
    </div>
  );
}
