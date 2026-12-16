import { EmptyState } from '../../components/EmptyState';
import { Typography } from 'antd';
import { pct, shortVnd } from '../../lib/labels';

export interface SourceRow {
  source_name: string; leads_180: number; matured: number; won: number; revenue_365: number; open_leads: number; hot: number;
}

/** Sources with too few finished leads are listed without a rate rather than with a noisy one. */
export const MIN_MATURED = 30;

/** Booking rate by lead source: one bar per source, value beside it, best first. */
export function SourceBars({ rows }: { rows: SourceRow[] }) {
  const rated = rows.filter((r) => r.matured >= MIN_MATURED).map((r) => ({ ...r, rate: r.won / r.matured })).sort((a, b) => b.rate - a.rate);
  if (!rated.length) return <EmptyState compact art="chart" title="Chưa đủ dữ liệu" />;
  const max = Math.max(...rated.map((r) => r.rate));
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 22%) 1fr 64px minmax(150px, 20%)', gap: 12 }}>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>Nguồn</Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>Tỷ lệ khách đặt tour</Typography.Text>
        <span />
        <Typography.Text type="secondary" style={{ fontSize: 13, textAlign: 'right' }}>Khách 6 tháng · doanh thu 12 tháng</Typography.Text>
      </div>
      {rated.map((r) => (
        <div key={r.source_name} title={`${r.won}/${r.matured} khách đặt tour (khách đến 3–15 tháng trước)`}
          style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 22%) 1fr 64px minmax(150px, 20%)', alignItems: 'center', gap: 12 }}>
          <Typography.Text ellipsis>{r.source_name}</Typography.Text>
          <div style={{ height: 10, borderRadius: 4, background: 'var(--chart-track)' }}>
            <div style={{ width: `${(r.rate / max) * 100}%`, height: '100%', borderRadius: 4, background: 'var(--chart-bar)' }} />
          </div>
          <Typography.Text strong style={{ textAlign: 'right' }}>{pct(r.rate)}</Typography.Text>
          <Typography.Text type="secondary" style={{ textAlign: 'right', fontSize: 13 }}>{r.leads_180} khách · {shortVnd(r.revenue_365)}</Typography.Text>
        </div>
      ))}
    </div>
  );
}
