import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { App, Button, Card, Skeleton, Tag, Typography } from 'antd';
import { CalendarOutlined, CheckCircleOutlined, CheckOutlined, ClockCircleOutlined, EditOutlined, MailOutlined, PlusOutlined, SelectOutlined, SendOutlined, ShoppingOutlined, StopOutlined, TeamOutlined } from '@ant-design/icons';
import { DestinationArt } from '../../components/DestinationArt';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { EmptyState } from '../../components/EmptyState';
import { PageHeader } from '../../components/PageHeader';
import { STATUS, WRITERS, REVIEWERS, audienceText, type Campaign, type Status } from './campaign.model';

const nf = new Intl.NumberFormat('vi-VN');
/** "04 tháng 12, 2026" */
const longDate = (v: string | null) => { if (!v) return '—'; const d = new Date(v); return `${String(d.getDate()).padStart(2, '0')} tháng ${d.getMonth() + 1}, ${d.getFullYear()}`; };
const FILTERS: (Status | 'all')[] = ['all', 'pending', 'draft', 'approved', 'sent'];

const STATUS_ICON: Record<Status, React.ReactNode> = { draft: <EditOutlined />, pending: <ClockCircleOutlined />, approved: <CheckOutlined />, sent: <CheckCircleOutlined />, cancelled: <StopOutlined /> };
const STATUS_TONE: Record<Status, string> = { draft: 'gray', pending: 'amber', approved: 'blue', sent: 'green', cancelled: 'gray' };

function Metric({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="care-camp-metric">
      <span className="care-camp-metric-label">{icon} {label}</span>
      <b>{value}</b>
      <span className="care-camp-metric-sub">{sub ?? '\u00a0'}</span>
    </div>
  );
}
const share = (n: number, d: number) => (d ? `${((n / d) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%` : undefined);

/** All campaigns, newest first; reviewers see what waits for them first. */
export function CampaignsPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { role } = useSession();
  const writer = WRITERS.includes(role ?? ''), reviewer = REVIEWERS.includes(role ?? '');
  const [rows, setRows] = useState<Campaign[] | null>(null);
  const [filter, setFilter] = useState<Status | 'all'>('all');
  useEffect(() => { get<Campaign[]>('/api/campaigns').then(setRows).catch((e) => { message.error((e as Error).message); setRows([]); }); }, [message]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f, rows?.filter((r) => f === 'all' || r.status === f).length ?? 0])), [rows]);
  useEffect(() => { if (reviewer && !writer && counts.pending) setFilter('pending'); }, [reviewer, writer, counts.pending]);
  const shown = (rows ?? []).filter((r) => filter === 'all' || r.status === filter);

  const create = async () => {
    try { const r = await post<{ id: number }>('/api/campaigns', { name: 'Chiến dịch mới', subject: '', body: '', audience: {} }); navigate(`/chien-dich/${r.id}`); }
    catch (e) { message.error((e as Error).message); }
  };
  const open = (id: number) => navigate(`/chien-dich/${id}`);

  return (
    <>
      <PageHeader icon={<MailOutlined />} title="Quản lý chiến dịch email" description="Tạo, duyệt, gửi mô phỏng và theo dõi hiệu quả các chiến dịch email quảng bá tour."
        extra={writer && <Button type="primary" size="large" icon={<PlusOutlined />} onClick={create}>Tạo chiến dịch</Button>} />
      {!rows ? <Skeleton active paragraph={{ rows: 6 }} /> : !rows.length ? (
        <Card><EmptyState art="flow" title="Chưa có chiến dịch nào">{writer && <Button type="primary" icon={<PlusOutlined />} onClick={create}>Tạo chiến dịch</Button>}</EmptyState></Card>
      ) : (
        <>
          <div className="care-filters" role="group" aria-label="Lọc theo trạng thái" style={{ marginBottom: 16 }}>
            {FILTERS.map((f) => (
              <button key={f} type="button" className={`care-filter${filter === f ? ' on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? 'Tất cả' : STATUS[f].label}<span className="care-filter-count">{counts[f]}</span>
              </button>
            ))}
            <Tag color="orange" style={{ marginLeft: 'auto' }}>Gửi mô phỏng · lượt mở và bấm được mô phỏng</Tag>
          </div>
          {!shown.length ? <Card><EmptyState compact title="Không có chiến dịch ở trạng thái này" /></Card> : (
            <Card styles={{ body: { padding: '6px 16px' } }}>
              {shown.map((c) => {
                const sent = c.status === 'sent';
                const when = sent ? c.sent_at : c.status === 'pending' ? c.submitted_at : c.status === 'approved' ? c.approved_at : c.updated_at;
                const who = c.status === 'pending' ? c.submitted_by : c.status === 'approved' ? c.approved_by : sent ? c.sent_by : null;
                return (
                  <div key={c.id} className={`care-camp${c.status === 'pending' && reviewer ? ' waiting' : ''}`} role="link" tabIndex={0} aria-label={`${c.name}, ${STATUS[c.status].label}`}
                    onClick={() => open(c.id)} onKeyDown={(e) => { if (e.key === 'Enter') open(c.id); }}>
                    <DestinationArt name={c.audience.destinations?.[0] ?? c.name} className="care-camp-art" />
                    <div className="care-camp-main">
                      <div className="care-camp-name">{c.name}</div>
                      <div className="care-camp-date"><CalendarOutlined /> {longDate(when)}{who ? ` · ${who}` : ''}</div>
                      <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 13, maxWidth: 320 }}><TeamOutlined /> {audienceText(c.audience)}</Typography.Text>
                      <span className={`care-pill sm ${STATUS_TONE[c.status]}`} style={{ marginTop: 6 }}>{STATUS_ICON[c.status]}&nbsp;{STATUS[c.status].label}</span>
                      {c.status === 'draft' && c.review_note && <Typography.Text type="danger" style={{ display: 'block', fontSize: 13, marginTop: 4 }}>Bị trả lại: {c.review_note}</Typography.Text>}
                    </div>
                    <div className="care-camp-metrics">
                      <Metric icon={<SendOutlined />} label="Đã gửi" value={sent ? nf.format(c.sent) : '–'} />
                      <Metric icon={<MailOutlined />} label="Mở email" value={sent ? nf.format(c.opened) : '–'} sub={sent ? share(c.opened, c.sent) : undefined} />
                      <Metric icon={<SelectOutlined />} label="Bấm link" value={sent ? nf.format(c.clicked) : '–'} sub={sent ? share(c.clicked, c.sent) : undefined} />
                      <Metric icon={<ShoppingOutlined />} label="Đặt tour 30 ngày" value={sent ? nf.format(c.buyers) : '–'} sub={sent ? share(c.buyers, c.sent) : undefined} />
                    </div>
                  </div>
                );
              })}
            </Card>
          )}
        </>
      )}
    </>
  );
}
