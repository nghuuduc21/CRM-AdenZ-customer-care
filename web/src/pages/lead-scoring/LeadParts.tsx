import { useState, type ReactNode } from 'react';
import { Tooltip, Typography } from 'antd';
import { BellOutlined, CalendarOutlined, CheckCircleFilled, ExclamationCircleFilled, EyeOutlined, FileTextOutlined, FireOutlined, GoldOutlined, MailOutlined, PhoneOutlined, ScheduleOutlined } from '@ant-design/icons';
import { TIER_HINT, TIER_LABEL, type Tier } from '../../lib/labels';
import { versusAverage } from './lead.api';
import type { Factor } from './lead.api';

const TIER_ICON: Record<Tier, ReactNode> = { hot: <GoldOutlined />, warm: <FireOutlined />, cold: <EyeOutlined /> };
/** Model level as a labelled pill (colour + icon + words, never colour alone). */
export const TierTag = ({ tier }: { tier: Tier }) => (
  <Tooltip title={TIER_HINT[tier]}><span className={`care-tier ${tier}`}>{TIER_ICON[tier]}{TIER_LABEL[tier]}</span></Tooltip>
);
export const tierIcon = (tier: Tier) => TIER_ICON[tier];

/** Icon for a suggested next step, from its wording. */
export function actionIcon(text: string): ReactNode {
  const t = text.toLocaleLowerCase('vi');
  if (t.includes('báo giá')) return <FileTextOutlined />;
  if (t.includes('chốt') || t.includes('hẹn') || t.includes('giữ chỗ')) return <CalendarOutlined />;
  if (t.includes('email') || t.includes('ưu đãi')) return <MailOutlined />;
  if (t.includes('gọi')) return <PhoneOutlined />;
  if (t.includes('lịch trình')) return <ScheduleOutlined />;
  return <BellOutlined />;
}

/** The chance (in %) that the customer books a tour within 90 days, coloured by level. */
export function ScoreBadge({ score, tier, large }: { score: number | null; tier: Tier | null; large?: boolean }) {
  return (
    <Tooltip title={score === null ? 'Chưa đánh giá' : <>Khả năng đặt tour trong 90 ngày: {score}%{versusAverage(score) ? <><br />{versusAverage(score)}</> : null}</>}>
      <span className={`lead-score ${tier ?? 'none'}${large ? ' lg' : ''}`} aria-label={score === null ? 'Chưa đánh giá' : `${score}% khả năng đặt tour`}>
        {score === null ? '–' : <>{score}<small style={{ fontSize: '0.6em', fontWeight: 600 }}>%</small></>}
      </span>
    </Tooltip>
  );
}

const sentence = (s: string) => s.charAt(0).toLocaleUpperCase('vi') + s.slice(1);
/** "Nguồn khách: khách cũ quay lại, khách đã phản hồi lại": the two strongest reasons in one line. */
export const reasonLine = (factors: Factor[]) => {
  const plus = factors.filter((f) => f.impact > 0).slice(0, 2).map((f, i) => (i ? f.label.charAt(0).toLocaleLowerCase('vi') + f.label.slice(1) : f.label));
  return plus.length ? sentence(plus.join(', ')) : 'Chưa có điểm nổi bật';
};
export const concernLine = (factors: Factor[]) => {
  const minus = factors.find((f) => f.impact < 0);
  return minus ? sentence(minus.label) : null;
};

/** What raises and lowers this customer's chance, compared with an average lead. */
export function WhyList({ factors }: { factors: Factor[] }) {
  const plus = factors.filter((f) => f.impact > 0), minus = factors.filter((f) => f.impact < 0);
  if (!factors.length) return <Typography.Text type="secondary">Chưa đủ thông tin để giải thích.</Typography.Text>;
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {plus.map((f) => (
        <div key={f.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <CheckCircleFilled style={{ color: 'var(--c-model)', flex: 'none' }} /><span>{f.label}</span>
        </div>
      ))}
      {minus.map((f) => (
        <div key={f.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
          <ExclamationCircleFilled style={{ color: 'var(--c-neg)', flex: 'none' }} /><span>{f.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Shared hover tooltip for SVG charts. */
export function useVizTip() {
  const [tip, setTip] = useState<{ x: number; y: number; body: ReactNode } | null>(null);
  const show = (event: { clientX: number; clientY: number }, body: ReactNode) => setTip({ x: event.clientX, y: event.clientY, body });
  const hide = () => setTip(null);
  const node = tip ? (
    <div className="viz-tip" role="tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: tip.y + 14 }}>{tip.body}</div>
  ) : null;
  return { show, hide, node };
}
