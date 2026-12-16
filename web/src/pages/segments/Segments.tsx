import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { App, Button, Card, Drawer, Flex, Grid, Input, Progress, Table, Tooltip, Typography } from 'antd';
import {
  AimOutlined, ArrowRightOutlined, BarChartOutlined, BulbOutlined, CalendarOutlined, CheckCircleFilled, CloseOutlined, CrownOutlined, DollarOutlined, EnvironmentOutlined, ExclamationCircleFilled,
  GoldOutlined, InfoCircleOutlined, ReloadOutlined, ShoppingCartOutlined, StopOutlined, SyncOutlined, TeamOutlined, UserAddOutlined, UserOutlined, WarningOutlined,
} from '@ant-design/icons';
import { PersonAvatar } from '../../components/PersonAvatar';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { RULE_TIER_LABEL, date, dateTime, shortVnd, type Tier } from '../../lib/labels';
import { SEGMENT_LABEL } from './segment.labels';
import { SegmentTag } from './SegmentTag';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { TierTag } from '../lead-scoring/LeadParts';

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
const GROUPS: { key: Group; label: string; sub: string; icon: ReactNode; segments: string[] }[] = [
  { key: 'high', label: 'VIP / Trung thành', sub: 'Giá trị cao, mua thường xuyên', icon: <CrownOutlined />, segments: ['vip', 'loyal'] },
  { key: 'lapsing', label: 'Cần giữ chân / Ngủ đông', sub: 'Từng mua, gần đây ít tương tác', icon: <SyncOutlined />, segments: ['at_risk', 'dormant'] },
  { key: 'recent', label: 'Khách mới / Mua một lần', sub: 'Mới mua hoặc mới phát sinh đơn', icon: <UserAddOutlined />, segments: ['new', 'one_time'] },
  { key: 'none', label: 'Chưa có đơn thành công', sub: 'Chưa từng mua hàng thành công', icon: <StopOutlined />, segments: ['prospect_hot', 'prospect_warm', 'prospect_cold'] },
];
const DEMAND_LABEL: Record<Demand, string> = { yes: 'Đang có nhu cầu mới', no: 'Chưa có nhu cầu mới' };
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

  const counts = GROUPS.flatMap((g) => (['yes', 'no'] as Demand[]).map((d) => matrix?.cells[`${g.key}:${d}`] ?? 0));
  const most = Math.max(1, ...counts);
  const cell = (g: Group, d: Demand) => {
    const n = matrix?.cells[`${g}:${d}`] ?? 0, active = group === g && demand === d;
    const level = 12 + Math.round((n / most) * 78); // share of the brand green in the cell
    return (
      <Tooltip title={ACTION[`${g}:${d}`]}>
        <button type="button" className={`care-heat${active ? ' on' : ''}`} aria-pressed={active}
          aria-label={`${GROUPS.find((x) => x.key === g)?.label}, ${DEMAND_LABEL[d].toLowerCase()}: ${n} khách. ${ACTION[`${g}:${d}`]}`}
          onClick={() => setFilter({ truc: active ? '' : g, 'nhu-cau': active ? '' : d, 'phan-khuc': '' })}
          style={{ background: `color-mix(in srgb, var(--chart-bar) ${level}%, var(--surface))`, color: level > 55 ? '#fff' : 'var(--text)' }}>
          {matrix ? n.toLocaleString('vi-VN') : '—'}
        </button>
      </Tooltip>
    );
  };

  const groupInfo = GROUPS.find((g) => g.key === group);
  const filterLabel = segment ? SEGMENT[segment]?.label : groupInfo ? `${groupInfo.label} × ${DEMAND_LABEL[demand as Demand] ?? ''}` : null;

  return (
    <>
      <PageHeader icon={<TeamOutlined />} title="Phân khúc khách hàng"
        description={saleId ? `Khách do ${saleName} phụ trách, gồm cả khách đã mua trước đây.` : 'Nhóm khách hàng theo giá trị (RFM) và nhu cầu hiện tại để ưu tiên nguồn lực chăm sóc.'}
        extra={['admin', 'boss', 'marketing'].includes(role ?? '') && (
          <Flex align="center" gap={10} wrap>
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

      <Card style={{ marginBottom: 16 }} styles={{ body: { paddingTop: 18 } }}>
        <div className="care-card-title" style={{ marginBottom: 2 }}>
          Ưu tiên chăm sóc theo hai trục
          <Tooltip title="Đang có nhu cầu mới = khách có lead ở trạng thái Chưa tiếp nhận hoặc Đang xử lý. Rê chuột lên một ô để xem cách chăm sóc gợi ý."><InfoCircleOutlined style={{ fontSize: 18, color: 'var(--muted)' }} /></Tooltip>
        </div>
        <Typography.Text type="secondary" italic>Trục dọc: Giá trị khách hàng (RFM) • Trục ngang: Nhu cầu hiện tại (lead đang mở)</Typography.Text>
        <div className="care-matrix" role="group" aria-label="Ma trận phân khúc">
          <div className="care-matrix-head">Phân khúc RFM</div>
          <div className="care-matrix-head center">{DEMAND_LABEL.yes}</div>
          <div className="care-matrix-head center">{DEMAND_LABEL.no}</div>
          {GROUPS.map((g) => (
            <div key={g.key} style={{ display: 'contents' }}>
              <div className="care-matrix-row">
                <span className="care-chip green">{g.icon}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{g.label}</div>
                  <Typography.Text type="secondary" italic style={{ fontSize: 13 }}>{g.sub}</Typography.Text>
                  <Flex gap={4} wrap style={{ marginTop: 4 }}>
                    {g.segments.map((sg) => (
                      <button type="button" key={sg} className={`care-mini-tag${segment === sg ? ' on' : ''}`} aria-pressed={segment === sg}
                        onClick={() => setFilter({ 'phan-khuc': segment === sg ? '' : sg, truc: '', 'nhu-cau': '' })}>
                        {SEGMENT[sg].label.replace('Chưa mua · ', '')} {(matrix?.segments[sg] ?? 0).toLocaleString('vi-VN')}
                      </button>
                    ))}
                  </Flex>
                </div>
              </div>
              {cell(g.key, 'yes')}
              {cell(g.key, 'no')}
            </div>
          ))}
        </div>
      </Card>

      <Card styles={{ body: { paddingTop: 16 } }}>
        <Flex wrap gap={12} align="center" justify="space-between" style={{ marginBottom: 12 }}>
          <Flex wrap gap={10} align="center">
            <span className="care-card-title" style={{ fontSize: 20 }}>{filterLabel ? 'Danh sách khách hàng trong phân khúc đã chọn' : 'Danh sách khách hàng'}</span>
            {filterLabel && (
              <span className="care-chip-filter">{filterLabel} <span className="num">({rows.length.toLocaleString('vi-VN')}{rows.length >= 300 ? '+' : ''} khách hàng)</span>
                <button type="button" aria-label="Bỏ lọc" onClick={() => setFilter({ truc: '', 'nhu-cau': '', 'phan-khuc': '' })}><CloseOutlined /></button>
              </span>
            )}
          </Flex>
          <Input.Search allowClear placeholder="Tên hoặc mã khách" value={text} onChange={(e) => setText(e.target.value)} onSearch={(v) => setFilter({ q: v.trim() })} style={{ width: 260 }} aria-label="Tìm khách hàng" />
        </Flex>
        {group && demand && <Typography.Paragraph type="secondary" style={{ marginTop: -4 }}><BulbOutlined style={{ color: 'var(--accent)' }} /> Gợi ý: {ACTION[`${group}:${demand}` as `${Group}:${Demand}`]}</Typography.Paragraph>}
        <Table<CustomerRow> rowKey="id" size="middle" loading={loading} dataSource={rows} pagination={{ pageSize: 20, showSizeChanger: false }} scroll={{ x: 980 }}
          locale={{ emptyText: <EmptyState compact title="Không có khách trong nhóm này" /> }}
          onRow={(r) => ({ onClick: () => setPeek(r), onKeyDown: (e) => { if (e.key === 'Enter') setPeek(r); }, tabIndex: 0, style: { cursor: 'pointer' } })}
          columns={[
            { title: 'Khách hàng', key: 'name', render: (_, r) => (
              <Flex gap={12} align="center"><PersonAvatar name={r.name} size={40} /><div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{r.name ?? '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.code}</Typography.Text></div></Flex>
            ) },
            { title: 'Phân khúc RFM', key: 'segment', render: (_, r) => <div><SegmentTag code={r.segment} />{r.kind === 'buyer' && <div style={{ fontSize: 12, marginTop: 4, color: 'var(--muted)' }}>R{r.r} · F{r.f} · M{r.m}</div>}</div> },
            { title: 'Đã mua', key: 'spend', align: 'right', render: (_, r) => (r.orders ? <div>{shortVnd(r.total_spend)}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.orders} đơn · đi gần nhất {date(r.last_trip)}</div></div> : <Typography.Text type="secondary">Chưa có</Typography.Text>) },
            { title: <Tooltip title="Chỉ tính cho khách chưa mua">Điểm quy tắc</Tooltip>, key: 'rule', align: 'center', render: (_, r) => (r.rule_score === null ? <Typography.Text type="secondary" aria-label="Không áp dụng">—</Typography.Text> : <span><b>{r.rule_score}</b>/100 <Typography.Text type="secondary">· {r.rule_tier ? RULE_TIER[r.rule_tier] : ''}</Typography.Text></span>) },
            { title: <Tooltip title="Chỉ tính cho lead đang mở">Khả năng đặt 90 ngày</Tooltip>, key: 'ml', align: 'center', render: (_, r) => (r.lead_id
              ? r.ml_score === null ? <Typography.Text type="secondary">Chưa đánh giá</Typography.Text> : <span className={`lead-score ${r.ml_tier ?? 'none'} pill`}>{r.ml_score}%</span>
              : <Typography.Text type="secondary">Không có lead mở</Typography.Text>) },
            ...(saleId ? [] : [{ title: 'Sale phụ trách', key: 'sale', render: (_: unknown, r: CustomerRow) => (r.sale_name ? <span><UserOutlined style={{ color: 'var(--muted)', marginRight: 8 }} />{r.sale_name}</span> : <Typography.Text type="secondary">—</Typography.Text>) }]),
          ]} />
      </Card>

      <CustomerDrawer row={peek} onClose={() => { setPeek(null); if (linked) setFilter({ khach: '' }); }} onOpenLead={(id) => setLead(id)} />
      <LeadDrawer leadId={lead} onClose={() => setLead(null)} onChanged={load} />
    </>
  );
}

function Section({ icon, title, extra, tone, children }: { icon: ReactNode; title: string; extra?: ReactNode; tone?: 'mint'; children: ReactNode }) {
  return (
    <section className={`care-cd-section${tone ? ` ${tone}` : ''}`}>
      <div className="care-cd-head"><span className="care-chip green">{icon}</span><span className="care-cd-title">{title}</span>{extra}</div>
      {children}
    </section>
  );
}

const CHURN: Record<string, string> = { high: 'Cao', medium: 'Trung bình', low: 'Thấp' };

/** One customer, the three numbers kept apart, each with where it comes from. */
function CustomerDrawer({ row, onClose, onOpenLead }: { row: CustomerRow | null; onClose: () => void; onOpenLead: (id: number) => void }) {
  const screens = Grid.useBreakpoint();
  const back = useRef<HTMLElement | null>(null);
  useEffect(() => { if (row && document.activeElement instanceof HTMLElement) back.current = document.activeElement; }, [row]);
  const points = (row?.reasons ?? []).filter((r) => /^[+-]\d/.test(r));
  const notes = (row?.reasons ?? []).filter((r) => !/^[+-]\d/.test(r) && !/^[RFM]=/.test(r));
  return (
    <Drawer open={!!row} onClose={onClose} width={screens.md ? 600 : '100%'} title={<span style={{ fontSize: 24, fontWeight: 700 }}>Chi tiết khách hàng</span>}
      afterOpenChange={(open) => { if (!open) back.current?.focus?.(); }} closable={false}
      extra={<Button type="text" size="large" icon={<CloseOutlined style={{ fontSize: 20 }} />} aria-label="Đóng chi tiết khách hàng" onClick={onClose} />}>
      {row && (
        <div style={{ display: 'grid', gap: 14 }}>
          <Flex gap={20} align="center">
            <PersonAvatar name={row.name} size={96} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>{row.name ?? '—'}</div>
              <Flex gap={10} align="center" wrap style={{ marginTop: 6 }}>
                <Typography.Text type="secondary" style={{ fontSize: 18 }}>{row.code}</Typography.Text>
                <span aria-hidden>•</span><SegmentTag code={row.segment} large />
              </Flex>
              {row.suggested_destination && <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}><EnvironmentOutlined /> Gợi ý điểm đến: {row.suggested_destination}</Typography.Text>}
            </div>
          </Flex>

          <Section icon={<AimOutlined />} title="Điểm quy tắc">
            {row.rule_score === null ? <Typography.Text type="secondary" italic>Không áp dụng cho khách đã mua: khách được xếp theo RFM, không tự cộng điểm vì từng mua nhiều.</Typography.Text> : (
              <>
                <div style={{ fontSize: 30, fontWeight: 700, marginBottom: 8 }} className="num">{row.rule_score}<span style={{ fontSize: 16, fontWeight: 500 }}>/100 · {row.rule_tier ? RULE_TIER[row.rule_tier] : ''}</span></div>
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

          <Section icon={<GoldOutlined />} title="Phân khúc RFM" extra={row.kind === 'buyer' ? <SegmentTag code={row.segment} /> : undefined}>
            {row.kind !== 'buyer' ? <Typography.Text type="secondary" italic>Không áp dụng: khách chưa có đơn thành công nên chưa gọi là VIP hay Trung thành.</Typography.Text> : (
              <>
                <div className="care-rfm">
                  <Tooltip title={`Chuyến đi gần nhất ${R_TEXT[row.r ?? 0]} trước`}><div><span>R · Gần đây</span><b>{row.r}/5</b></div></Tooltip>
                  <Tooltip title={`${F_TEXT[row.f ?? 0] ?? `${row.orders} đơn`} thành công`}><div><span>F · Tần suất</span><b>{row.f}/5</b></div></Tooltip>
                  <Tooltip title={`Nhóm ${row.m}/5 so với các khách đã mua khác`}><div><span>M · Chi tiêu</span><b>{row.m}/5</b></div></Tooltip>
                </div>
                <div className="care-cd-rows">
                  <div><CalendarOutlined /><span>Chuyến đi gần nhất</span><span className="care-pill green sm">{date(row.last_trip)}</span></div>
                  <div><ShoppingCartOutlined /><span>Đơn thành công</span><span className="care-pill green sm">{row.orders ?? 0} đơn</span></div>
                  <div><DollarOutlined /><span>Tổng chi</span><span className="care-pill green sm">{shortVnd(row.total_spend)}</span></div>
                  {row.churn_risk && row.churn_risk !== 'insufficient_history' && <div><WarningOutlined /><span>Nguy cơ rời bỏ</span><span className={`care-pill sm ${row.churn_risk === 'high' ? 'red' : row.churn_risk === 'medium' ? 'amber' : 'green'}`}>{CHURN[row.churn_risk] ?? row.churn_risk}</span></div>}
                </div>
              </>
            )}
          </Section>

          <Section icon={<BarChartOutlined />} title="Khả năng mua 90 ngày" tone="mint">
            {!row.lead_id ? <Typography.Text type="secondary" italic>Khách không có lead đang mở nên chưa có xác suất mua.</Typography.Text> : (
              <Flex align="center" gap={20} wrap>
                {row.ml_score === null
                  ? <div className="care-ring-empty">Chưa có điểm</div>
                  : <Progress type="circle" percent={row.ml_score} size={140} strokeWidth={9} strokeColor="var(--chart-bar)" trailColor="var(--chart-track)"
                      format={(v) => <span style={{ fontWeight: 700, fontSize: 32, color: 'var(--text)' }}>{v}%</span>} aria-label={`Khả năng mua 90 ngày ${row.ml_score}%`} />}
                <div className="care-ring-side">
                  <Typography.Text style={{ fontSize: 18 }}>Lead {row.lead_code} • <i>{row.lead_status}</i></Typography.Text>
                  {row.ml_tier && <div style={{ margin: '6px 0 12px' }}><TierTag tier={row.ml_tier} /></div>}
                  <Button type="primary" size="large" className="care-dark-btn" block onClick={() => onOpenLead(row.lead_id!)}>Mở lead <ArrowRightOutlined /></Button>
                </div>
              </Flex>
            )}
          </Section>

          {notes.length > 0 && (
            <Typography.Paragraph type="secondary" style={{ fontSize: 13, margin: 0 }}>
              <b>Ghi chú dữ liệu:</b> {notes.join(' · ')}
            </Typography.Paragraph>
          )}
        </div>
      )}
    </Drawer>
  );
}
