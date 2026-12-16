import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Card, Col, Flex, Input, Row, Table, Tooltip, Typography } from 'antd';
import type { TableProps } from 'antd';
import { get } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { TIER_HINT, TIER_LABEL, date, shortVnd, type Tier } from '../../lib/labels';
import { LeadDrawer } from './LeadDrawer';
import { LeadViewSwitch } from './LeadViewSwitch';
import { ScoreBadge, TierTag, concernLine, reasonLine } from './LeadParts';
import type { LeadRow, TierSummary } from './lead.api';

const TIERS: Tier[] = ['hot', 'warm', 'cold'];

/** Every open lead with its chance of booking; filter by level or search. */
export function LeadsPage() {
  const { role, saleId, saleName } = useSession();
  const [params, setParams] = useSearchParams();
  const tier = (params.get('nhom') || '') as Tier | '';
  const q = params.get('q') || '';
  const peek = params.get('lead') ? Number(params.get('lead')) : null;
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [summary, setSummary] = useState<TierSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState(q);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: key !== 'lead' });
  };

  const load = useCallback(async () => {
    const query = new URLSearchParams({ limit: '1000' });
    if (tier) query.set('tier', tier);
    if (q) query.set('q', q);
    if (saleId) query.set('sale_id', String(saleId));
    const data = await get<{ leads: LeadRow[]; summary: TierSummary[] }>(`/api/lead-scoring/leads?${query}`);
    setRows(data.leads); setSummary(data.summary);
  }, [tier, q, saleId]);

  useEffect(() => { setLoading(true); load().finally(() => setLoading(false)); }, [load]);
  useEffect(() => setText(q), [q]);

  const by = Object.fromEntries(summary.map((s) => [s.tier, s])) as Partial<Record<Tier, TierSummary>>;
  const columns: TableProps<LeadRow>['columns'] = [
    { title: 'Khách', key: 'who', width: 240, render: (_, l) => (
      <Flex gap={12} align="center">
        <ScoreBadge score={l.score} tier={l.tier} />
        <div style={{ minWidth: 0 }}>
          <Typography.Text strong ellipsis style={{ display: 'block', maxWidth: 170 }}>{l.customer_name || l.code}</Typography.Text>
          <TierTag tier={l.tier} />
        </div>
      </Flex>
    ) },
    { title: 'Quan tâm', key: 'need', width: 180, render: (_, l) => (
      <div>{l.destination || '—'}<div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{[l.pax_count ? `${l.pax_count} khách` : null, l.source_name].filter(Boolean).join(' · ')}</Typography.Text></div></div>
    ) },
    { title: 'Vì sao', key: 'why', width: 280, render: (_, l) => {
      const concern = concernLine(l.factors);
      return <div style={{ fontSize: 14 }}>{reasonLine(l.factors)}{concern && <div><Typography.Text type="secondary" style={{ fontSize: 13 }}>Lưu ý: {concern}</Typography.Text></div>}</div>;
    } },
    { title: 'Nên làm', dataIndex: 'next_action', width: 220 },
    ...(role === 'sale' || saleId ? [] : [{ title: 'Sale phụ trách', dataIndex: 'sale_name', width: 150 } as const]),
    { title: <Tooltip title="Giá trị tour × khả năng đặt tour">Doanh thu dự kiến</Tooltip>, key: 'rev', width: 120, align: 'right',
      sorter: (a, b) => (a.expected_revenue ?? 0) - (b.expected_revenue ?? 0), render: (_, l) => shortVnd(l.expected_revenue) },
    { title: 'Nhận lúc', dataIndex: 'created_at', width: 110, render: date },
  ];

  return (
    <>
      <PageHeader title="Khách tiềm năng" description={saleName ? `Khách của ${saleName}` : undefined} extra={<LeadViewSwitch value="list" />} />
      <PageIntro id="leads">
        Toàn bộ khách đang theo đuổi, xếp từ khả năng đặt tour cao đến thấp. Bấm một ô bên dưới để lọc theo mức, bấm một khách để xem chi tiết và ghi lại việc đã làm.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        {TIERS.map((t) => (
          <Col key={t} xs={24} md={8}>
            <Card className={`tier-card${tier === t ? ' on' : ''}`} role="button" tabIndex={0} aria-pressed={tier === t} style={{ height: '100%' }}
              onClick={() => setParam('nhom', tier === t ? '' : t)} onKeyDown={(e) => { if (e.key === 'Enter') setParam('nhom', tier === t ? '' : t); }}>
              <Flex justify="space-between" align="baseline">
                <Typography.Text strong style={{ fontSize: 16 }}><span className={`lead-score ${t}`} style={{ width: 12, height: 12, borderRadius: 4, marginInlineEnd: 8, verticalAlign: -1 }} />{TIER_LABEL[t]}</Typography.Text>
                <Typography.Text style={{ fontSize: 26, fontWeight: 600 }}>{by[t]?.leads ?? 0}<Typography.Text type="secondary" style={{ fontSize: 14, fontWeight: 400 }}> khách</Typography.Text></Typography.Text>
              </Flex>
              <Typography.Text type="secondary" style={{ fontSize: 13, display: 'block' }}>{TIER_HINT[t]}</Typography.Text>
              <Typography.Text style={{ fontSize: 13 }}>Doanh thu dự kiến {shortVnd(by[t]?.expected_revenue)}</Typography.Text>
            </Card>
          </Col>
        ))}
      </Row>

      <Card styles={{ body: { padding: 0 } }}
        title={<Input.Search placeholder="Tìm tên khách, mã, điểm đến" allowClear value={text} onChange={(e) => setText(e.target.value)}
          onSearch={(v) => setParam('q', v.trim())} style={{ maxWidth: 380 }} />}
        extra={<Flex gap={12} align="center">
          <Typography.Text type="secondary">{rows.length} khách</Typography.Text>
          {(tier || q) && <Button onClick={() => setParams({}, { replace: true })}>Bỏ lọc</Button>}
        </Flex>}>
        <Table<LeadRow> className="care-flush" rowKey="id" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 1150 }}
          pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: true }}
          onRow={(l) => ({ onClick: () => setParam('lead', String(l.id)), style: { cursor: 'pointer' } })}
          locale={{ emptyText: <EmptyState compact title="Không có khách phù hợp" /> }} />
      </Card>

      <LeadDrawer leadId={peek} onClose={() => setParam('lead', '')} onChanged={load} />
    </>
  );
}
