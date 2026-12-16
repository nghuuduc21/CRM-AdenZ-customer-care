import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Card, Flex, Input, Table, Tooltip, Typography } from 'antd';
import { InfoCircleOutlined, SendOutlined, TeamOutlined } from '@ant-design/icons';
import { Person, PersonAvatar } from '../../components/PersonAvatar';
import type { TableProps } from 'antd';
import { get } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { TIER_HINT, TIER_LABEL, date, shortVnd, type Tier } from '../../lib/labels';
import { LeadDrawer } from './LeadDrawer';
import { LeadViewSwitch } from './LeadViewSwitch';
import { TierTag, actionIcon, concernLine, reasonLine, tierIcon } from './LeadParts';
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
  const total = summary.reduce((n, s) => n + s.leads, 0);
  const columns: TableProps<LeadRow>['columns'] = [
    { title: 'Khách tiềm năng', key: 'who', width: 230, render: (_, l) => (
      <Flex gap={12} align="center">
        <PersonAvatar name={l.customer_name} size={44} />
        <div style={{ minWidth: 0 }}>
          <Typography.Text strong ellipsis style={{ display: 'block', maxWidth: 160, fontSize: 15 }}>{l.customer_name || l.code}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>{l.code}{l.source_name ? ` · ${l.source_name}` : ''}</Typography.Text>
        </div>
      </Flex>
    ) },
    { title: <Tooltip title="Điểm đến và số khách khách hàng đang hỏi">Quan tâm <InfoCircleOutlined /></Tooltip>, key: 'need', width: 170, render: (_, l) => (
      <div style={{ fontSize: 14, lineHeight: 1.7 }}>
        <div><SendOutlined rotate={-30} style={{ color: 'var(--muted)', marginRight: 6 }} />{l.destination || '—'}</div>
        <div><TeamOutlined style={{ color: 'var(--muted)', marginRight: 6 }} />{l.pax_count ? `${l.pax_count} người` : '—'}</div>
      </div>
    ) },
    { title: <Tooltip title="Khả năng đặt tour trong 90 ngày, theo mô hình">Khả năng đặt</Tooltip>, key: 'score', width: 150, sorter: (a, b) => a.score - b.score,
      render: (_, l) => <div><div className="num" style={{ fontSize: 20, fontWeight: 700 }}>{l.score}%</div><TierTag tier={l.tier} /></div> },
    { title: 'Vì sao', key: 'why', width: 240, render: (_, l) => {
      const concern = concernLine(l.factors);
      return <div style={{ fontSize: 14 }}>{reasonLine(l.factors)}{concern && <div><Typography.Text type="secondary" style={{ fontSize: 13 }}>Lưu ý: {concern}</Typography.Text></div>}</div>;
    } },
    { title: <Tooltip title="Việc nên làm tiếp theo, gợi ý từ tình trạng của khách">Nên làm <InfoCircleOutlined /></Tooltip>, dataIndex: 'next_action', width: 230,
      render: (v: string) => <span className="care-action">{actionIcon(v)}<span>{v}</span></span> },
    ...(role === 'sale' || saleId ? [] : [{ title: 'Sale phụ trách', dataIndex: 'sale_name', width: 170, render: (v: string | null) => <Person name={v} size={34} /> } as const]),
    { title: <Tooltip title="Giá trị tour × khả năng đặt tour">Doanh thu dự kiến</Tooltip>, key: 'rev', width: 130, align: 'right',
      sorter: (a, b) => (a.expected_revenue ?? 0) - (b.expected_revenue ?? 0), render: (_, l) => shortVnd(l.expected_revenue) },
    { title: 'Nhận lúc', dataIndex: 'created_at', width: 110, render: date },
  ];
  const filters: { key: Tier | ''; label: string; count: number | undefined; icon?: React.ReactNode }[] = [
    { key: '', label: 'Tất cả', count: total },
    ...TIERS.map((t) => ({ key: t, label: TIER_LABEL[t], count: by[t]?.leads ?? 0, icon: tierIcon(t) })),
  ];

  return (
    <>
      <PageHeader icon={<TeamOutlined />} title="Khách tiềm năng"
        description={saleName ? `Khách của ${saleName}, xếp theo khả năng đặt tour.` : 'Quản lý và theo dõi các cơ hội khách hàng tiềm năng để tăng tỷ lệ đặt tour.'}
        extra={<LeadViewSwitch value="list" />} />
      <PageIntro id="leads">
        Toàn bộ khách đang theo đuổi, xếp từ khả năng đặt tour cao đến thấp. Bấm một nhóm bên dưới để lọc theo mức, bấm một khách để xem chi tiết và ghi lại việc đã làm.
      </PageIntro>

      <Flex wrap gap={12} justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <div className="care-filters" role="group" aria-label="Lọc theo mức">
          {filters.map((f) => (
            <Tooltip key={f.key || 'all'} title={f.key ? `${TIER_HINT[f.key]} Doanh thu dự kiến ${shortVnd(by[f.key]?.expected_revenue)}.` : undefined}>
              <button type="button" className={`care-filter${tier === f.key ? ' on' : ''}`} aria-pressed={tier === f.key} onClick={() => setParam('nhom', f.key)}>
                {f.icon}{f.label}<span className="care-filter-count">{f.count ?? '—'}</span>
              </button>
            </Tooltip>
          ))}
        </div>
        <Input.Search placeholder="Tìm tên khách, mã, điểm đến" allowClear value={text} onChange={(e) => setText(e.target.value)} aria-label="Tìm khách tiềm năng"
          onSearch={(v) => setParam('q', v.trim())} style={{ maxWidth: 340 }} />
      </Flex>

      <Card styles={{ body: { padding: '8px 16px 4px' } }}>
        <Table<LeadRow> rowKey="id" loading={loading} dataSource={rows} columns={columns} scroll={{ x: 1300 }}
          pagination={{ pageSize: 20, showSizeChanger: false, hideOnSinglePage: false, showTotal: (n, [a, b]) => `Hiển thị ${a} – ${b} trên ${n} khách tiềm năng` }}
          onRow={(l) => ({ onClick: () => setParam('lead', String(l.id)), onKeyDown: (e) => { if (e.key === 'Enter') setParam('lead', String(l.id)); }, tabIndex: 0, style: { cursor: 'pointer' } })}
          locale={{ emptyText: <EmptyState compact title="Không có khách phù hợp" >{(tier || q) && <Button onClick={() => setParams({}, { replace: true })}>Bỏ lọc</Button>}</EmptyState> }} />
      </Card>

      <LeadDrawer leadId={peek} onClose={() => setParam('lead', '')} onChanged={load} />
    </>
  );
}
