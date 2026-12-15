import { useState, type ReactNode } from 'react';
import { Empty, Tag, Typography } from 'antd';
import { CaretDownFilled, CaretUpFilled } from '@ant-design/icons';
import { TIER_COLOR, TIER_LABEL, type Tier } from '../../lib/labels';
import type { Factor } from './lead.api';

export const TierTag = ({ tier }: { tier: Tier }) => <Tag color={TIER_COLOR[tier]} style={{ marginInlineEnd: 0 }}>{TIER_LABEL[tier]}</Tag>;

export function ScoreBadge({ score, tier, large }: { score: number | null; tier: Tier | null; large?: boolean }) {
  return (
    <span className={`lead-score ${tier ?? 'none'}${large ? ' lg' : ''}`} title="Xác suất đặt tour trong 90 ngày, × 100" aria-label={score === null ? 'Chưa chấm' : `${score} điểm`}>
      {score ?? '–'}
    </span>
  );
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('vi-VN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;

/** Why the lead scores above or below the average lead: one bar per factor, centred on zero. */
export function FactorBars({ factors }: { factors: Factor[] }) {
  if (!factors.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa đủ thông tin" />;
  const max = Math.max(...factors.map((f) => Math.abs(f.impact)), 0.5);
  return (
    <div>
      {factors.map((f) => (
        <div key={f.key} className="factor-row" title={`${f.label}: ${signed(f.impact)} log-odds so với lead trung bình`}>
          <Typography.Text ellipsis>{f.label}</Typography.Text>
          <div className="factor-track">
            <i className={f.impact >= 0 ? 'pos' : 'neg'} style={{ width: `${(Math.abs(f.impact) / max) * 50}%`, ...(f.impact >= 0 ? { left: '50%' } : { right: '50%' }) }} />
          </div>
          <Typography.Text type="secondary" style={{ textAlign: 'right', fontSize: 13 }}>
            {f.impact >= 0 ? <CaretUpFilled style={{ color: 'var(--c-model)' }} /> : <CaretDownFilled style={{ color: 'var(--c-neg)' }} />} {signed(f.impact)}
          </Typography.Text>
        </div>
      ))}
    </div>
  );
}

/** Top reasons in a table cell: an arrow (direction) and the label (identity), never colour alone. */
export function ReasonList({ factors, limit = 3 }: { factors: Factor[]; limit?: number }) {
  return (
    <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
      {factors.slice(0, limit).map((f) => (
        <Typography.Text key={f.key} ellipsis={{ tooltip: f.label }} style={{ fontSize: 13 }}>
          {f.impact >= 0 ? <CaretUpFilled style={{ color: 'var(--c-model)' }} /> : <CaretDownFilled style={{ color: 'var(--c-neg)' }} />} {f.label}
        </Typography.Text>
      ))}
    </div>
  );
}

/** Shared hover tooltip for SVG charts: render <Tip/> once, call show/hide from the marks. */
export function useVizTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (event: { clientX: number; clientY: number }, body: ReactNode) => setTip({ x: event.clientX, y: event.clientY, body });
  const hide = () => setTip(null);
  const node = tip ? (
    <div className="viz-tip" role="tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: tip.y + 14 }}>{tip.body}</div>
  ) : null;
  return { show, hide, node };
}
