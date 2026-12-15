import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Card, Col, Empty, Flex, Input, Row, Statistic, Table, Typography } from 'antd';
import type { TableProps } from 'antd';
import { get } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { TIER_LABEL, date, pct, shortVnd, type Tier } from '../../lib/labels';
import { LeadDrawer } from './LeadDrawer';
import { ReasonList, ScoreBadge, TierTag } from './LeadParts';
import type { LeadRow, ModelRun, TierSummary } from './lead.api';

const TIERS: Tier[] = ['hot', 'warm', 'cold'];

/** Open leads ranked by the model's probability of booking within 90 days. */
export function LeadsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tier = (params.get('nhom') || '') as Tier | '';
  const q = params.get('q') || '';
  const peek = params.get('lead') ? Number(params.get('lead')) : null;
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [summary, setSummary] = useState<TierSummary[]>([]);
  const [model, setModel] = useState<ModelRun | null | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState(q);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: key === 'lead' ? false : true });
  };

  const load = useCallback(async () => {
    const query = new URLSearchParams({ limit: '400' });
    if (tier) query.set('tier', tier);
    if (q) query.set('q', q);
    const [data, m] = await Promise.all([
      get<{ leads: LeadRow[]; summary: TierSummary[] }>(`/api/lead-scoring/leads?${query}`),
      get<{ active: ModelRun | null }>('/api/lead-scoring/model'),
    ]);
    setRows(data.leads); setSummary(data.summary); setModel(m.active);
  }, [tier, q]);

  useEffect(() => { setLoading(true); load().finally(() => setLoading(false)); }, [load]);
  useEffect(() => setText(q), [q]);

  if (model === null) {
    return (
      <>
        <PageHeader title="Chấm điểm tiềm năng" />
        <Card><Empty description="Chưa có mô hình"><Button type="primary" onClick={() => navigate('/mo-hinh')}>Mở Mô hình dự đoán</Button></Empty></Card>
      </>
    );
  }

  const by = Object.fromEntries(summary.map((s) => [s.tier, s])) as Partial<Record<Tier, TierSummary>>;
  const columns: TableProps<LeadRow>['columns'] = [
    { title: 'Điểm', key: 'score', width: 84, sorter: (a, b) => a.score - b.score, defaultSortOrder: 'descend',
      render: (_, l) => <Flex vertical align="center" gap={4}><ScoreBadge score={l.score} tier={l.tier} /><TierTag tier={l.tier} /></Flex> },
    { title: 'Lead', key: 'lead', width: 220, render: (_, l) => (
      <div style={{ minWidth: 0 }}>
        <Typography.Text strong>{l.code}</Typography.Text>
        <div><Typography.Text ellipsis style={{ maxWidth: 200 }}>{l.customer_name || '—'}</Typography.Text></div>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>{l.status_title} · nhận {date(l.created_at)}</Typography.Text>
      </div>
    ) },
    { title: 'Nhu cầu', key: 'need', width: 170, render: (_, l) => (
      <div>{l.destination || '—'}<div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{l.pax_count ?? '–'} khách · {l.budget_per_pax ? `${shortVnd(l.budget_per_pax)}/khách` : 'chưa rõ ngân sách'}</Typography.Text></div></div>
    ) },
    { title: 'Nguồn · Sale', key: 'src', width: 170, render: (_, l) => (
      <div>{l.source_name || '—'}<div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{l.sale_name || 'Chưa phân sale'}</Typography.Text></div></div>
    ) },
    { title: 'Lý do chính', key: 'why', width: 270, render: (_, l) => <ReasonList factors={l.factors} /> },
    { title: 'Nên làm', dataIndex: 'next_action', width: 200 },
    { title: 'Doanh thu kỳ vọng', key: 'rev', width: 110, align: 'right', sorter: (a, b) => (a.expected_revenue ?? 0) - (b.expected_revenue ?? 0),
      render: (_, l) => shortVnd(l.expected_revenue) },
    { title: <span title="Điểm theo bảng quy tắc cũ, để so sánh">Quy tắc cũ</span>, dataIndex: 'rule_score', width: 84, align: 'right',
      render: (v: number | null) => <Typography.Text type="secondary">{v ?? '—'}</Typography.Text> },
  ];

  return (
    <>
      <PageHeader title="Chấm điểm tiềm năng"
        description={model ? `Mô hình #${model.id} · huấn luyện ${date(model.created_at)} · Nóng từ ${pct(model.thresholds.hot)}, Ấm từ ${pct(model.thresholds.warm)} khả năng đặt tour trong 90 ngày` : undefined} />

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        {TIERS.map((t) => (
          <Col key={t} xs={24} md={8}>
            <Card className={`tier-card${tier === t ? ' on' : ''}`} role="button" tabIndex={0} aria-pressed={tier === t}
              onClick={() => setParam('nhom', tier === t ? '' : t)} onKeyDown={(e) => { if (e.key === 'Enter') setParam('nhom', tier === t ? '' : t); }}>
              <Flex justify="space-between" align="start">
                <Statistic title={<span><span className={`lead-score ${t}`} style={{ width: 12, height: 12, borderRadius: 4, marginInlineEnd: 8, verticalAlign: -1 }} />{TIER_LABEL[t]}</span>}
                  value={by[t]?.leads ?? 0} suffix="lead" />
                <div style={{ textAlign: 'right' }}>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>Doanh thu kỳ vọng</Typography.Text>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{shortVnd(by[t]?.expected_revenue)}</div>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>Xác suất TB {pct(by[t]?.avg_probability)}</Typography.Text>
                </div>
              </Flex>
            </Card>
          </Col>
        ))}
      </Row>

      <Card styles={{ body: { padding: 0 } }}
        title={<Input.Search placeholder="Tìm mã lead, tên khách, điểm đến" allowClear value={text} onChange={(e) => setText(e.target.value)}
          onSearch={(v) => setParam('q', v.trim())} style={{ maxWidth: 380 }} />}
        extra={<Flex gap={12} align="center">
          <Typography.Text type="secondary">{rows.length} lead</Typography.Text>
          {(tier || q) && <Button onClick={() => setParams({}, { replace: true })}>Bỏ lọc</Button>}
        </Flex>}>
        <Table<LeadRow> className="care-flush" rowKey="id" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 1260 }}
          pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: true }}
          onRow={(l) => ({ onClick: () => setParam('lead', String(l.id)), style: { cursor: 'pointer' } })}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có lead phù hợp" /> }} />
      </Card>

      <LeadDrawer leadId={peek} onClose={() => setParam('lead', '')} onChanged={load} />
    </>
  );
}
