import { EmptyState } from '../../components/EmptyState';
import { useEffect, useState, type ReactNode } from 'react';
import { Card, Col, Flex, Row, Skeleton, Table, Tooltip, Typography } from 'antd';
import { AimOutlined, ArrowDownOutlined, ArrowUpOutlined, BlockOutlined, ClockCircleOutlined, FileTextOutlined, InfoCircleOutlined, TeamOutlined, WarningOutlined } from '@ant-design/icons';
import { Person } from '../../components/PersonAvatar';
import type { Tone } from '../../components/StatTile';
import { get } from '../../api/client';
import { PageIntro } from '../../components/PageIntro';
import { pct } from '../../lib/labels';
import type { LiftGroup, ModelRun } from '../lead-scoring/lead.api';
import { MonthBars, type MonthPoint } from './MonthBars';

interface Month {
  month: string; leads: number; eligible: number; accepted: number; quoted: number; responded: number; within_1h: number;
  median_response: number | null; matured: number; booked: number;
}
interface SaleKpi {
  id: number; name: string; leads: number; eligible: number; accepted: number; quoted: number; median_response: number | null;
  matured: number; booked: number; tasks_due: number; tasks_overdue: number;
}
interface Report { months: Month[]; by_sale: SaleKpi[]; tasks: { due: number; overdue: number; open: number }; outcome_days: number }

const MIN_LEADS = 10, MIN_TASKS = 5;
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const minutes = (m: number | null) => (m === null ? 'Chưa đo' : m < 60 ? `${Math.round(m)} phút` : `${(m / 60).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giờ`);
const monthName = (m: string) => `tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`;
const thisMonth = () => new Date().toISOString().slice(0, 7);
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
/** Top k% of a ranked list: share of those leads who booked. */
const precisionAt = (lift: LiftGroup[], groups: number) => {
  const top = lift.slice(0, groups);
  return ratio(top.reduce((a, g) => a + g.bookings, 0), top.reduce((a, g) => a + g.leads, 0));
};

/** Change against the previous full month: green when it moved the right way. */
function Delta({ now, prev, kind, lowerIsBetter }: { now: number | null; prev: number | null; kind: 'pct' | 'minutes'; lowerIsBetter?: boolean }) {
  if (now === null || prev === null || !Number.isFinite(now) || !Number.isFinite(prev) || (kind === 'minutes' && prev === 0)) return null;
  const diff = kind === 'pct' ? (now - prev) * 100 : ((now - prev) / prev) * 100;
  if (Math.abs(diff) < 0.05) return <div className="kpi-delta flat">Không đổi<small>so với tháng trước</small></div>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  const text = kind === 'pct' ? `${diff > 0 ? '+' : '−'}${Math.abs(diff).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} điểm %` : `${diff > 0 ? '+' : '−'}${Math.abs(Math.round(diff))}%`;
  return <div className={`kpi-delta ${good ? 'good' : 'bad'}`}>{diff > 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />} {text}<small>so với tháng trước</small></div>;
}

function KpiCard({ icon, tone, title, value, delta, note, definition, condition, children }: {
  icon: ReactNode; tone: Tone; title: ReactNode; value: ReactNode; delta?: ReactNode; note: ReactNode; definition: string; condition: string; children: ReactNode;
}) {
  return (
    <Card style={{ height: '100%' }} styles={{ body: { display: 'flex', flexDirection: 'column', gap: 6, height: '100%', padding: 20 } }}>
      <Flex align="center" gap={12}>
        <span className={`care-chip ${tone}`}>{icon}</span>
        <span style={{ fontSize: 17, fontWeight: 600, flex: 1, lineHeight: 1.3 }}>{title}</span>
        <Tooltip title={<><b>Cách đo:</b> {definition}<br /><b>Điều kiện:</b> {condition}</>}><InfoCircleOutlined style={{ fontSize: 18, color: 'var(--muted)' }} aria-label="Cách đo" tabIndex={0} /></Tooltip>
      </Flex>
      <Flex align="center" justify="space-between" gap={8} wrap>
        <div className="kpi-value">{value}</div>
        {delta}
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>{note}</Typography.Text>
      <div style={{ marginTop: 'auto' }}>{children}</div>
    </Card>
  );
}

/** The six operating KPIs of report section 6.2, monthly, with each definition one hover away. */
export function KpiPage() {
  const [data, setData] = useState<Report | null>(null);
  const [model, setModel] = useState<ModelRun | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    get<Report>('/api/lead-scoring/kpi').then(setData).catch((e) => setError((e as Error).message));
    get<{ active: ModelRun | null }>('/api/lead-scoring/model').then((r) => setModel(r.active)).catch(() => setModel(null));
  }, []);

  if (error) return <Card><EmptyState art="chart" title="Không tải được chỉ số">{error}</EmptyState></Card>;
  if (!data) return <Skeleton active paragraph={{ rows: 12 }} />;

  const now = thisMonth();
  // The current month is still filling up; the KPI headline uses the last full month.
  const full = data.months.filter((m) => m.month < now);
  const last = full.at(-1), prev = full.at(-2);
  const before = full.slice(-7, -1);
  // A cohort is final only once every lead in it is 90 days old.
  const cohorts = data.months.filter((m) => m.matured > 0);
  const lastCohort = [...cohorts].reverse().find((m) => m.matured === m.leads);

  const series = (value: (m: Month) => number | null, tip: (m: Month) => ReactNode, partial?: (m: Month) => boolean): MonthPoint[] =>
    data.months.map((m) => ({ month: m.month, value: value(m), partial: m.month === now || partial?.(m), tip: <><b>{monthName(m.month)}</b>{m.month === now ? ' (đang diễn ra)' : ''}<br />{tip(m)}</> }));

  const accept = (m: Month) => ratio(m.accepted, m.eligible), quote = (m: Month) => ratio(m.quoted, m.eligible), convert = (m: Month) => ratio(m.booked, m.matured);
  const ml = model?.metrics, sales = data.by_sale.filter((s) => s.leads >= MIN_LEADS), few = data.by_sale.filter((s) => s.leads < MIN_LEADS);
  const t = data.tasks;

  return (
    <>
      <PageIntro id="kpi">
        Sáu chỉ số theo dõi quy trình tiếp nhận và chăm sóc lead. Mỗi thẻ là một chỉ số trong kế hoạch đánh giá: con số lớn là <b>tháng đầy đủ gần nhất</b>, biểu đồ là 12 tháng qua (cột gạch chéo là tháng chưa đủ dữ liệu).
        Rê chuột lên <InfoCircleOutlined /> để xem cách đo và điều kiện của từng chỉ số. Số liệu là dữ liệu mô phỏng, không phải kết quả vận hành thật của AdenZ Travel.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<ClockCircleOutlined />} tone="blue" title="Thời gian phản hồi đầu" value={minutes(last?.median_response ?? null)}
            delta={<Delta kind="minutes" lowerIsBetter now={last?.median_response ?? null} prev={prev?.median_response ?? null} />}
            note={<>Trung vị, {last ? monthName(last.month) : ''} · {pct(last ? ratio(last.within_1h, last.responded) : null)} khách được gọi trong 1 giờ · trung bình 6 tháng trước {minutes(avg(before.map((m) => m.median_response)))}</>}
            definition="Thời điểm sale phản hồi thật trừ thời điểm tạo lead; lấy trung vị trong tháng." condition="Chỉ tính phản hồi do sale ghi nhận, không tính email tự động.">
            <MonthBars color="#1d7fe0" label="Thời gian phản hồi đầu theo tháng" format={minutes} points={series((m) => m.median_response, (m) => <>Trung vị {minutes(m.median_response)}<br />{m.within_1h}/{m.responded} khách được gọi trong 1 giờ</>)} />
          </KpiCard>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<TeamOutlined />} tone="green" title="Tỷ lệ lead được tiếp nhận" value={pct(last ? accept(last) : null)}
            delta={<Delta kind="pct" now={last ? accept(last) : null} prev={prev ? accept(prev) : null} />}
            note={<>{last?.accepted}/{last?.eligible} lead {last ? monthName(last.month) : ''} có sale phản hồi · trung bình 6 tháng trước {pct(avg(before.map(accept)))}</>}
            definition="Lead đủ điều kiện có sale phản hồi / lead đủ điều kiện." condition="Loại lead bị hủy trước khi có ai phản hồi (trùng, rác); tính theo tháng tạo lead.">
            <MonthBars color="#14a05a" label="Tỷ lệ lead được tiếp nhận theo tháng" format={(v) => pct(v)} max={1} points={series(accept, (m) => <>{m.accepted}/{m.eligible} lead có sale phản hồi: {pct(accept(m))}</>)} />
          </KpiCard>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<FileTextOutlined />} tone="amber" title="Độ đầy đủ báo giá" value={pct(last ? quote(last) : null)}
            delta={<Delta kind="pct" now={last ? quote(last) : null} prev={prev ? quote(prev) : null} />}
            note={<>{last?.quoted}/{last?.eligible} lead có bản ghi hoặc trạng thái báo giá · trung bình 6 tháng trước {pct(avg(before.map(quote)))}</>}
            definition="Lead có trạng thái và bản ghi báo giá / lead đủ điều kiện." condition="Cần chuẩn nhập liệu báo giá; số từ dữ liệu mô phỏng không dùng làm mốc cho CRM thật.">
            <MonthBars color="#f29a1a" label="Độ đầy đủ báo giá theo tháng" format={(v) => pct(v)} max={1} points={series(quote, (m) => <>{m.quoted}/{m.eligible} lead có báo giá: {pct(quote(m))}</>)} />
          </KpiCard>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<AimOutlined />} tone="purple" title={`Chuyển đổi ${data.outcome_days} ngày (cohort)`} value={pct(lastCohort ? convert(lastCohort) : null)}
            delta={(() => { const i = lastCohort ? cohorts.indexOf(lastCohort) : -1; const p = i > 0 && cohorts[i - 1]!.matured === cohorts[i - 1]!.leads ? cohorts[i - 1]! : null; return <Delta kind="pct" now={lastCohort ? convert(lastCohort) : null} prev={p ? convert(p) : null} />; })()}
            note={<>{lastCohort ? <>Lead tạo {monthName(lastCohort.month)}: {lastCohort.booked}/{lastCohort.matured} đặt tour trong {data.outcome_days} ngày</> : 'Chưa có cohort đủ 90 ngày'}</>}
            definition={`Lead tạo trong tháng có đơn thành công trong ${data.outcome_days} ngày / số lead tạo trong tháng đó.`} condition="Chỉ tính lead đã đủ 90 ngày; liên kết lead với đơn, loại đơn hủy.">
            <MonthBars color="#8a4fe0" label="Tỷ lệ chuyển đổi theo cohort" format={(v) => pct(v)} points={series((m) => (m.matured ? convert(m) : null),
              (m) => (m.matured ? <>{m.booked}/{m.matured} lead đặt tour trong {data.outcome_days} ngày: {pct(convert(m))}{m.matured < m.leads ? <><br />Mới có {m.matured}/{m.leads} lead đủ 90 ngày</> : null}</> : <>Chưa đủ 90 ngày để biết kết quả</>),
              (m) => m.matured < m.leads)} />
          </KpiCard>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<BlockOutlined />} tone="blue" title={<>Precision@K <Typography.Text type="secondary" style={{ fontWeight: 400 }}>(Top 20%)</Typography.Text></>} value={pct(ml ? precisionAt(ml.model.lift, 2) : null)}
            note={<>Trong 20% lead đứng đầu danh sách, tỷ lệ đã đặt tour (nhóm kiểm tra {ml?.dataset.test_leads ?? '—'} lead)</>}
            definition="Trong K lead xếp đầu, tỷ lệ có đơn thành công trong 90 ngày." condition="Tính trên nhóm lead kiểm tra mới hơn nhóm học (tách theo thời gian), tránh rò rỉ dữ liệu.">
            {ml ? (
              <Table size="small" pagination={false} rowKey="k" style={{ whiteSpace: 'nowrap' }} dataSource={[1, 2, 3].map((g) => ({ k: g, model: precisionAt(ml.model.lift, g), rule: precisionAt(ml.rules.lift, g) }))}
                columns={[
                  { title: 'K', dataIndex: 'k', render: (g: number) => `${g * 10}% đầu` },
                  { title: 'Mô hình', dataIndex: 'model', align: 'right', render: (v: number | null) => pct(v) },
                  { title: 'Quy tắc', dataIndex: 'rule', align: 'right', render: (v: number | null) => pct(v) },
                  { title: 'Ngẫu nhiên', key: 'base', align: 'right', render: () => pct(ml.dataset.base_rate) },
                ]} />
            ) : <Typography.Text type="secondary">Chưa có mô hình đang dùng</Typography.Text>}
          </KpiCard>
        </Col>
        <Col xs={24} md={12} xl={8}>
          <KpiCard icon={<WarningOutlined />} tone="red" title="Tác vụ quá hạn" value={t.due >= MIN_TASKS ? pct(ratio(t.overdue, t.due)) : 'Chưa đo'}
            note={t.due >= MIN_TASKS ? <>{t.overdue}/{t.due} tác vụ đã đến hạn vẫn chưa xong · {t.open} tác vụ đang mở</> : <>Mới có {t.due} tác vụ đến hạn, chưa đủ để tính</>}
            definition="Số tác vụ tồn quá hạn / số tác vụ đã đến hạn." condition="Cần quy ước hạn xử lý và ca làm việc; dữ liệu mô phỏng hiện có ít tác vụ.">
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>Tác vụ gồm việc chăm sóc tự động và khách marketing giao lại cho sale. Xem theo sale ở bảng dưới.</Typography.Text>
          </KpiCard>
        </Col>
      </Row>

      <Card title={<span className="care-card-title">Theo từng sale</span>} extra={<Typography.Text type="secondary" style={{ fontSize: 13 }}>Xử lý: lead 180 ngày qua · chuyển đổi: lead 90–270 ngày trước</Typography.Text>} styles={{ body: { padding: '0 16px 16px' } }}>
        <Table<SaleKpi> rowKey="id" pagination={false} dataSource={sales} scroll={{ x: 900 }}
          footer={() => (few.length ? <Typography.Text type="secondary" style={{ fontSize: 13 }}>Chưa đủ dữ liệu để so sánh (dưới {MIN_LEADS} lead): {few.map((s) => s.name).join(', ')}</Typography.Text> : null)}
          columns={[
            { title: 'Nhân viên', dataIndex: 'name', render: (v: string) => <Person name={v} size={40} /> },
            { title: 'Lead 180 ngày', dataIndex: 'leads', align: 'center' },
            { title: 'Phản hồi đầu (trung vị)', dataIndex: 'median_response', align: 'center', render: minutes, sorter: (a, b) => (a.median_response ?? 1e9) - (b.median_response ?? 1e9) },
            { title: 'Tiếp nhận', key: 'acc', align: 'center', render: (_, s) => pct(ratio(s.accepted, s.eligible)), sorter: (a, b) => (ratio(a.accepted, a.eligible) ?? 0) - (ratio(b.accepted, b.eligible) ?? 0) },
            { title: 'Đủ báo giá', key: 'quote', align: 'center', render: (_, s) => pct(ratio(s.quoted, s.eligible)), sorter: (a, b) => (ratio(a.quoted, a.eligible) ?? 0) - (ratio(b.quoted, b.eligible) ?? 0) },
            { title: 'Chuyển đổi 90 ngày', key: 'conv', align: 'center', render: (_, s) => <Tooltip title={`${s.booked}/${s.matured} lead`}>{pct(ratio(s.booked, s.matured))}</Tooltip>, sorter: (a, b) => (ratio(a.booked, a.matured) ?? 0) - (ratio(b.booked, b.matured) ?? 0) },
            { title: 'Tác vụ quá hạn', key: 'tasks', align: 'center', render: (_, s) => (s.tasks_due ? `${s.tasks_overdue}/${s.tasks_due}` : 'Chưa có') },
          ]} />
      </Card>
    </>
  );
}
