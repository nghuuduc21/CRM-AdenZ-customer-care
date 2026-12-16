import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { App, Button, Card, Col, Flex, Row, Segmented, Skeleton, Tag, Typography } from 'antd';
import { PlusOutlined, TeamOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { EmptyState } from '../../components/EmptyState';
import { PageHeader } from '../../components/PageHeader';
import { STATUS, WRITERS, REVIEWERS, audienceText, rate, type Campaign, type Status } from './campaign.model';

const nf = new Intl.NumberFormat('vi-VN');
const date = (v: string | null) => (v ? new Date(v).toLocaleDateString('vi-VN') : '');
const FILTERS: (Status | 'all')[] = ['all', 'pending', 'draft', 'approved', 'sent'];

function Metric({ value, label }: { value: string; label: string }) {
  return <span><b style={{ fontSize: 18 }}>{value}</b> <Typography.Text type="secondary" style={{ fontSize: 13 }}>{label}</Typography.Text></span>;
}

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

  return (
    <>
      <PageHeader title="Chiến dịch" extra={writer && <Button type="primary" icon={<PlusOutlined />} onClick={create}>Tạo chiến dịch</Button>} />
      {!rows ? <Skeleton active paragraph={{ rows: 6 }} /> : !rows.length ? (
        <Card><EmptyState art="flow" title="Chưa có chiến dịch nào">{writer && <Button type="primary" icon={<PlusOutlined />} onClick={create}>Tạo chiến dịch</Button>}</EmptyState></Card>
      ) : (
        <>
          <Segmented style={{ marginBottom: 16 }} value={filter} onChange={(v) => setFilter(v as Status | 'all')}
            options={FILTERS.map((f) => ({ value: f, label: `${f === 'all' ? 'Tất cả' : STATUS[f].label} (${counts[f]})` }))} />
          {!shown.length ? <Card><EmptyState compact title="Không có chiến dịch ở trạng thái này" /></Card> : (
            <Row gutter={[16, 16]}>
              {shown.map((c) => (
                <Col key={c.id} xs={24} lg={12} xxl={8}>
                  <Card hoverable onClick={() => navigate(`/chien-dich/${c.id}`)} style={{ height: '100%', borderColor: c.status === 'pending' && reviewer ? 'var(--tier-warm)' : undefined }}>
                    <Flex justify="space-between" align="start" gap={8}>
                      <Typography.Title level={5} style={{ margin: 0 }}>{c.name}</Typography.Title>
                      <Tag color={STATUS[c.status].color} style={{ marginInlineEnd: 0 }}>{STATUS[c.status].label}</Tag>
                    </Flex>
                    <Typography.Paragraph type="secondary" ellipsis={{ rows: 1 }} style={{ margin: '6px 0 12px' }}><TeamOutlined /> {audienceText(c.audience)}</Typography.Paragraph>
                    {c.status === 'sent' ? (
                      <Flex gap={18} wrap>
                        <Metric value={nf.format(c.sent)} label="đã gửi" />
                        <Metric value={rate(c.opened, c.sent)} label="mở" />
                        <Metric value={rate(c.clicked, c.sent)} label="bấm link" />
                        <Metric value={nf.format(c.buyers)} label="đặt tour" />
                      </Flex>
                    ) : c.status === 'draft' && c.review_note ? (
                      <Typography.Text type="danger" style={{ fontSize: 13 }}>Bị trả lại: {c.review_note}</Typography.Text>
                    ) : (
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>{c.subject || 'Chưa có tiêu đề'}</Typography.Text>
                    )}
                    <div style={{ marginTop: 12, fontSize: 12, color: 'var(--faint)' }}>
                      {c.status === 'sent' ? `Gửi ${date(c.sent_at)}` : c.status === 'pending' ? `Gửi duyệt ${date(c.submitted_at)}${c.submitted_by ? ` · ${c.submitted_by}` : ''}`
                        : c.status === 'approved' ? `Duyệt ${date(c.approved_at)}${c.approved_by ? ` · ${c.approved_by}` : ''}` : `Cập nhật ${date(c.updated_at)}`}
                    </div>
                  </Card>
                </Col>
              ))}
            </Row>
          )}
        </>
      )}
    </>
  );
}
