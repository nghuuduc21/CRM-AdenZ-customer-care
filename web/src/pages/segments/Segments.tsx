import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { App, Button, Card, Descriptions, Drawer, Flex, Grid, Input, Table, Tag, Tooltip, Typography } from 'antd';
import { CheckCircleFilled, ExclamationCircleFilled, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { RULE_TIER_LABEL, date, dateTime, shortVnd, type Tier } from '../../lib/labels';
import { SEGMENT_LABEL } from './segment.labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { ScoreBadge } from '../lead-scoring/LeadParts';

type Group = 'high' | 'lapsing' | 'recent' | 'none';
type Demand = 'yes' | 'no';

interface Matrix { cells: Record<string, number>; segments: Record<string, number>; method: string | null; calculated_at: string | null }
interface CustomerRow {
  id: number; code: string | null; name: string | null; sale_name: string | null; kind: 'buyer' | 'prospect'; segment: string;
  r: number | null; f: number | null; m: number | null; rule_score: number | null; rule_tier: Tier | null; reasons: string[];
  suggested_destination: string | null; churn_risk: string | null; total_spend: number; orders: number | null; last_trip: string | null;
  lead_id: number | null; lead_code: string | null; lead_status: string | null; ml_score: number | null; ml_tier: Tier | null;
}

/** The value axis (RFM, from past orders) crossed with current demand (an open lead): report section 4.6. */
const GROUPS: { key: Group; label: string; segments: string[] }[] = [
  { key: 'high', label: 'VIP / Trung thành', segments: ['vip', 'loyal'] },
  { key: 'lapsing', label: 'Cần giữ chân / Ngủ đông', segments: ['at_risk', 'dormant'] },
  { key: 'recent', label: 'Khách mới / Mua một lần', segments: ['new', 'one_time'] },
  { key: 'none', label: 'Chưa có đơn thành công', segments: ['prospect_hot', 'prospect_warm', 'prospect_cold'] },
];
const ACTION: Record<`${Group}:${Demand}`, string> = {
  'high:yes': 'Ưu tiên theo nhu cầu cụ thể, tôn trọng lựa chọn của khách',
  'high:no': 'Chăm sóc định kỳ; không tự cộng điểm vì từng mua nhiều',
  'lapsing:yes': 'Xem lại bối cảnh, tư vấn lại khi khách chủ động quan tâm',
  'lapsing:no': 'Chiến dịch tái kết nối nếu khách đồng ý nhận tin',
  'recent:yes': 'Tư vấn chuyến tiếp theo dựa trên chuyến vừa đi',
  'recent:no': 'Hỏi thăm sau chuyến đi, gợi ý điểm đến tiếp theo',
  'none:yes': 'Ưu tiên phản hồi theo điểm quy tắc; chưa gọi là VIP',
  'none:no': 'Nuôi dưỡng nhu cầu hoặc dừng liên hệ theo chính sách',
};
const SEGMENT = SEGMENT_LABEL, RULE_TIER = RULE_TIER_LABEL;
const R_TEXT = ['', 'hơn 2 năm', '1–2 năm', '6–12 tháng', '3–6 tháng', 'dưới 3 tháng'];
const F_TEXT: Record<number, string> = { 1: '1 đơn', 3: '2 đơn', 4: '3 đơn', 5: 'từ 4 đơn' };

const SegmentTag = ({ code }: { code: string }) => <Tag color={SEGMENT[code]?.color} style={{ marginInlineEnd: 0 }}>{SEGMENT[code]?.label ?? code}</Tag>;

/** Customers by RFM segment and current demand, with the three scores kept apart. */
export function SegmentsPage() {
  const { role, saleId, saleName } = useSession();
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const group = (params.get('truc') || '') as Group | '';
  const demand = (params.get('nhu-cau') || '') as Demand | '';
  const segment = params.get('phan-khuc') || '';
  const q = params.get('q') || '';
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState(q);
  const [peek, setPeek] = useState<CustomerRow | null>(null);
  const [lead, setLead] = useState<number | null>(null);
  const linked = Number(params.get('khach')) || null;
  // Opened from a lead ("Xem phân khúc"): show that customer straight away.
  useEffect(() => {
    if (!linked) return;
    get<CustomerRow[]>(`/api/scoring/customers?id=${linked}`).then((r) => { if (r[0]) setPeek(r[0]); }).catch(() => undefined);
  }, [linked]);

  const setFilter = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };
  const scope = saleId ? `sale_id=${saleId}` : '';

  const load = useCallback(async () => {
    setLoading(true);
    const query = new URLSearchParams({ limit: '300' });
    if (group) query.set('group', group);
    if (demand) query.set('demand', demand);
    if (segment) query.set('segment', segment);
    if (q) query.set('q', q);
    if (saleId) query.set('sale_id', String(saleId));
    const [m, list] = await Promise.all([get<Matrix>(`/api/scoring/matrix?${scope}`), get<CustomerRow[]>(`/api/scoring/customers?${query}`)]);
    setMatrix(m); setRows(list); setLoading(false);
  }, [group, demand, segment, q, saleId, scope]);
  useEffect(() => { load(); }, [load]);

  const recompute = async () => {
    setBusy(true);
    try {
      const r = await post<{ scored: number; changed: number }>('/api/scoring/recompute');
      message.success(`Đã chấm lại ${r.scored.toLocaleString('vi-VN')} khách, ${r.changed} khách đổi phân khúc`);
      await load();
    } catch (e) { message.error((e as Error).message); } finally { setBusy(false); }
  };

  const cell = (g: Group, d: Demand) => {
    const n = matrix?.cells[`${g}:${d}`] ?? 0, active = group === g && demand === d;
    return (
      <button type="button" onClick={() => setFilter({ truc: active ? '' : g, 'nhu-cau': active ? '' : d, 'phan-khuc': '' })}
        style={{
          all: 'unset', cursor: 'pointer', display: 'block', boxSizing: 'border-box', width: '100%', padding: '10px 14px', borderRadius: 12,
          border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`, background: active ? 'var(--accent-soft)' : 'var(--surface)',
        }}>
        <div style={{ fontSize: 22, fontWeight: 700 }}>{n.toLocaleString('vi-VN')} <span style={{ fontSize: 13, fontWeight: 500 }}>khách</span></div>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>{ACTION[`${g}:${d}`]}</Typography.Text>
      </button>
    );
  };

  const filterLabel = segment ? SEGMENT[segment]?.label : group ? `${GROUPS.find((g) => g.key === group)?.label} · ${demand === 'yes' ? 'đang có nhu cầu mới' : 'chưa có nhu cầu mới'}` : null;

  return (
    <>
      <PageHeader title="Khách hàng"
        description={saleId ? `Khách do ${saleName} phụ trách, gồm cả khách đã mua trước đây` : 'Giá trị đã mua (RFM) và nhu cầu hiện tại, xem cùng lúc để chọn cách chăm sóc'}
        extra={['admin', 'boss', 'marketing'].includes(role ?? '') && (
          <Flex align="center" gap={10}>
            {matrix?.calculated_at && <Typography.Text type="secondary" style={{ fontSize: 13 }}>Chấm lúc {dateTime(matrix.calculated_at)}</Typography.Text>}
            <Button icon={<ReloadOutlined />} loading={busy} onClick={recompute}>Chấm điểm lại</Button>
          </Flex>
        )} />
      <PageIntro id="segments" steps={[
        <><b>Điểm quy tắc (0–100; nóng ≥ 70, ấm 40–69, nguội &lt; 40)</b>: chỉ cho khách chưa mua. Cộng trừ theo quy tắc rõ ràng (trạng thái, báo giá, tương tác, nguồn, email), bấm vào khách để xem từng điểm cộng.</>,
        <><b>Phân khúc RFM</b>: chỉ cho khách đã có đơn thành công. R = mới đi gần đây, F = số lần mua, M = mức chi tiêu.</>,
        <><b>Khả năng mua 90 ngày (%; Rất tiềm năng / Tiềm năng / Theo dõi thêm)</b>: chỉ cho lead đang mở, do mô hình học từ dữ liệu cũ ước tính.</>,
      ]}>
        Mỗi khách có tối đa <b>ba con số trả lời ba câu hỏi khác nhau</b>, không cộng gộp với nhau. Bảng dưới đặt giá trị đã mua cạnh nhu cầu hiện tại để chọn cách chăm sóc, bấm một ô để xem danh sách khách.
      </PageIntro>

      <Card title="Ưu tiên chăm sóc theo hai trục" style={{ marginBottom: 16 }}
        extra={<Tooltip title="Đang có nhu cầu mới = khách có lead ở trạng thái Chưa tiếp nhận hoặc Đang xử lý"><InfoCircleOutlined style={{ color: 'var(--text-secondary)' }} /></Tooltip>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(170px, 0.7fr) 1fr 1fr', gap: 10, alignItems: 'stretch' }}>
          <div />
          <Typography.Text strong>Đang có nhu cầu mới</Typography.Text>
          <Typography.Text strong>Chưa có nhu cầu mới</Typography.Text>
          {GROUPS.map((g) => (
            <div key={g.key} style={{ display: 'contents' }}>
              <div style={{ alignSelf: 'center' }}>
                <Typography.Text strong>{g.label}</Typography.Text>
                <Flex gap={4} wrap style={{ marginTop: 4 }}>
                  {g.segments.map((s) => (
                    <Tag key={s} color={segment === s ? 'green' : undefined} style={{ cursor: 'pointer', marginInlineEnd: 0 }}
                      onClick={() => setFilter({ 'phan-khuc': segment === s ? '' : s, truc: '', 'nhu-cau': '' })}>
                      {SEGMENT[s].label.replace('Chưa mua · ', '')} {(matrix?.segments[s] ?? 0).toLocaleString('vi-VN')}
                    </Tag>
                  ))}
                </Flex>
              </div>
              {cell(g.key, 'yes')}
              {cell(g.key, 'no')}
            </div>
          ))}
        </div>
      </Card>

      <Card title={filterLabel ? `Khách: ${filterLabel}` : 'Khách hàng'}
        extra={(
          <Flex gap={8}>
            {filterLabel && <Button onClick={() => setFilter({ truc: '', 'nhu-cau': '', 'phan-khuc': '' })}>Bỏ lọc</Button>}
            <Input.Search allowClear placeholder="Tên hoặc mã khách" value={text} onChange={(e) => setText(e.target.value)} onSearch={(v) => setFilter({ q: v.trim() })} style={{ width: 240 }} />
          </Flex>
        )}>
        <Table<CustomerRow> rowKey="id" size="middle" loading={loading} dataSource={rows} pagination={{ pageSize: 20, showSizeChanger: false }}
          locale={{ emptyText: <EmptyState compact title="Không có khách trong nhóm này" /> }}
          onRow={(r) => ({ onClick: () => setPeek(r), style: { cursor: 'pointer' } })}
          columns={[
            { title: 'Khách', key: 'name', render: (_, r) => <div><div style={{ fontWeight: 600 }}>{r.name ?? '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.code}{r.sale_name && !saleId ? ` · ${r.sale_name}` : ''}</Typography.Text></div> },
            { title: 'Phân khúc', key: 'segment', render: (_, r) => <div><SegmentTag code={r.segment} />{r.kind === 'buyer' && <div style={{ fontSize: 12, marginTop: 4, color: 'var(--text-secondary)' }}>R{r.r} · F{r.f} · M{r.m}</div>}</div> },
            { title: 'Đã mua', key: 'spend', align: 'right', render: (_, r) => (r.orders ? <div>{shortVnd(r.total_spend)}<div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.orders} đơn · đi gần nhất {date(r.last_trip)}</div></div> : <Typography.Text type="secondary">Chưa có</Typography.Text>) },
            { title: <Tooltip title="Chỉ tính cho khách chưa mua">Điểm quy tắc</Tooltip>, key: 'rule', align: 'center', render: (_, r) => (r.rule_score === null ? <Typography.Text type="secondary">—</Typography.Text> : <span><b>{r.rule_score}</b>/100 <Typography.Text type="secondary">· {r.rule_tier ? RULE_TIER[r.rule_tier] : ''}</Typography.Text></span>) },
            { title: <Tooltip title="Chỉ tính cho lead đang mở">Khả năng mua 90 ngày</Tooltip>, key: 'ml', align: 'center', render: (_, r) => (r.lead_id ? <ScoreBadge score={r.ml_score} tier={r.ml_tier} /> : <Typography.Text type="secondary">Không có lead mở</Typography.Text>) },
          ]} />
      </Card>

      <CustomerDrawer row={peek} onClose={() => { setPeek(null); if (linked) setFilter({ khach: '' }); }} onOpenLead={(id) => setLead(id)} />
      <LeadDrawer leadId={lead} onClose={() => setLead(null)} onChanged={load} />
    </>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <Card size="small" style={{ marginBottom: 12 }} title={<span>{title} <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 13 }}>· {hint}</Typography.Text></span>}>
      {children}
    </Card>
  );
}

/** One customer, the three numbers side by side, each with where it comes from. */
function CustomerDrawer({ row, onClose, onOpenLead }: { row: CustomerRow | null; onClose: () => void; onOpenLead: (id: number) => void }) {
  const screens = Grid.useBreakpoint();
  const points = (row?.reasons ?? []).filter((r) => /^[+-]\d/.test(r));
  const notes = (row?.reasons ?? []).filter((r) => !/^[+-]\d/.test(r) && !/^[RFM]=/.test(r));
  return (
    <Drawer open={!!row} onClose={onClose} width={screens.md ? 560 : '100%'} title={row ? <span>{row.name} <Typography.Text type="secondary" style={{ fontWeight: 400 }}>{row.code}</Typography.Text></span> : ''}>
      {row && (
        <>
          <Flex gap={8} align="center" style={{ marginBottom: 16 }}><SegmentTag code={row.segment} />{row.suggested_destination && <Typography.Text type="secondary">Gợi ý điểm đến: {row.suggested_destination}</Typography.Text>}</Flex>

          <Section title="Điểm quy tắc" hint="khách chưa mua, cộng trừ theo quy tắc">
            {row.rule_score === null ? <Typography.Text type="secondary">Không áp dụng: khách đã có đơn thành công nên được xếp theo RFM, không tự cộng điểm vì từng mua nhiều.</Typography.Text> : (
              <>
                <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 8 }}>{row.rule_score}<span style={{ fontSize: 15, fontWeight: 500 }}>/100 · {row.rule_tier ? RULE_TIER[row.rule_tier] : ''}</span></div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {points.map((p) => (
                    <Flex key={p} gap={8} align="start">
                      {p.startsWith('+') ? <CheckCircleFilled style={{ color: 'var(--c-model)', marginTop: 4 }} /> : <ExclamationCircleFilled style={{ color: 'var(--c-neg)', marginTop: 4 }} />}
                      <span><b>{p.split(' ')[0]}</b> {p.split(' ').slice(1).join(' ')}</span>
                    </Flex>
                  ))}
                  {!points.length && <Typography.Text type="secondary">Không có tín hiệu nào được cộng hay trừ.</Typography.Text>}
                </div>
                <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 8 }}>Nóng ≥ 70 · Ấm 40–69 · Nguội &lt; 40</Typography.Text>
              </>
            )}
          </Section>

          <Section title="Phân khúc RFM" hint="khách đã mua, theo lịch sử đơn">
            {row.kind !== 'buyer' ? <Typography.Text type="secondary">Không áp dụng: khách chưa có đơn thành công nên chưa gọi là VIP hay Trung thành.</Typography.Text> : (
              <Descriptions size="small" column={1} items={[
                { key: 'r', label: `R = ${row.r}`, children: `Chuyến đi gần nhất ${R_TEXT[row.r ?? 0]} trước (${date(row.last_trip)})` },
                { key: 'f', label: `F = ${row.f}`, children: `${F_TEXT[row.f ?? 0] ?? `${row.orders} đơn`} thành công` },
                { key: 'm', label: `M = ${row.m}`, children: `Tổng chi ${shortVnd(row.total_spend)}, nhóm ${row.m}/5 so với các khách đã mua khác` },
                ...(row.churn_risk && row.churn_risk !== 'insufficient_history' ? [{ key: 'c', label: 'Nguy cơ rời bỏ', children: ({ high: 'Cao', medium: 'Trung bình', low: 'Thấp' } as Record<string, string>)[row.churn_risk] ?? row.churn_risk }] : []),
              ]} />
            )}
          </Section>

          <Section title="Khả năng mua 90 ngày" hint="lead đang mở, mô hình ước tính">
            {!row.lead_id ? <Typography.Text type="secondary">Khách không có lead đang mở.</Typography.Text> : (
              <Flex align="center" gap={12}>
                <ScoreBadge score={row.ml_score} tier={row.ml_tier} large />
                <div style={{ flex: 1 }}>Lead {row.lead_code} · {row.lead_status}</div>
                <Button onClick={() => onOpenLead(row.lead_id!)}>Mở lead</Button>
              </Flex>
            )}
          </Section>

          {notes.length > 0 && (
            <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
              <b>Ghi chú dữ liệu:</b> {notes.join(' · ')}
            </Typography.Paragraph>
          )}
        </>
      )}
    </Drawer>
  );
}
