import { useEffect, useState, type ReactNode } from 'react';
import { Card, Col, Empty, Flex, Row, Skeleton, Table, Tabs, Typography } from 'antd';
import { CaretDownFilled, CaretUpFilled } from '@ant-design/icons';
import { get } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { RULE_TIER_LABEL, TIER_LABEL, pct, type Tier } from '../../lib/labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { ScoreBadge, TierTag } from '../lead-scoring/LeadParts';
import type { LiftGroup } from '../lead-scoring/lead.api';

interface Cell { leads: number; bookings: number }
interface Disagreement {
  id: number; code: string; customer_name: string | null; sale_name: string | null; score: number; tier: Tier; rule_score: number;
  rule_points: { points: number; why: string }[]; model_only: { label: string; impact: number }[];
}
interface Report {
  test: { agreement: Record<string, Cell> | null; dataset: { test_leads: number; base_rate: number }; model_lift: LiftGroup[]; rule_lift: LiftGroup[]; model_auc: number | null; rule_auc: number | null } | null;
  open: { cells: Record<string, number>; total: number };
  rule_high: { count: number; leads: Disagreement[] };
  model_high: { count: number; leads: Disagreement[] };
}

const TIERS: Tier[] = ['hot', 'warm', 'cold'];
const sum = (cells: Cell[]) => cells.reduce((a, c) => ({ leads: a.leads + c.leads, bookings: a.bookings + c.bookings }), { leads: 0, bookings: 0 });
const rate = (c: Cell) => (c.leads ? c.bookings / c.leads : null);
const top = (lift: LiftGroup[], groups: number) => { const g = lift.slice(0, groups); return sum(g.map((x) => ({ leads: x.leads, bookings: x.bookings }))); };

function Insight({ title, value, children }: { title: string; value: ReactNode; children: ReactNode }) {
  return (
    <Card style={{ height: '100%' }}>
      <Typography.Text type="secondary">{title}</Typography.Text>
      <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.3, margin: '4px 0' }}>{value}</div>
      <Typography.Text>{children}</Typography.Text>
    </Card>
  );
}

/**
 * Rule level (rows) against model level (columns). With outcomes, each cell is shaded by the share
 * who booked (one hue, lighter = fewer); the diagonal, where both agree, is outlined.
 */
function Crosstab({ cell }: { cell: (rule: Tier, model: Tier) => { text: ReactNode; shade: number | null } }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 4, width: '100%', minWidth: 520 }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', fontWeight: 500, color: 'var(--text-secondary)' }}>Điểm quy tắc ↓ · Mô hình →</th>
            {TIERS.map((m) => <th key={m} style={{ fontWeight: 500 }}><TierTag tier={m} /></th>)}
          </tr>
        </thead>
        <tbody>
          {TIERS.map((r) => (
            <tr key={r}>
              <th style={{ textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{RULE_TIER_LABEL[r]}</th>
              {TIERS.map((m) => {
                const c = cell(r, m), strong = (c.shade ?? 0) > 0.55;
                return (
                  <td key={m} style={{
                    textAlign: 'center', padding: '10px 8px', borderRadius: 10,
                    background: c.shade === null ? 'var(--surface-2)' : `color-mix(in srgb, var(--c-model) ${Math.round(8 + c.shade * 80)}%, var(--surface))`,
                    color: strong ? '#fff' : 'var(--text)', outline: r === m ? '2px solid var(--text)' : 'none', outlineOffset: -2,
                  }}>{c.text}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DisagreementList({ items, onOpen }: { items: Disagreement[]; onOpen: (id: number) => void }) {
  if (!items.length) return <Empty description="Không có khách nào" />;
  return (
    <Table<Disagreement> rowKey="id" size="middle" pagination={false} scroll={{ x: 980 }} dataSource={items} onRow={(r) => ({ onClick: () => onOpen(r.id), style: { cursor: 'pointer' } })}
      columns={[
        { title: 'Khách', key: 'name', width: 190, render: (_, r) => <div><div style={{ fontWeight: 600 }}>{r.customer_name ?? '—'}</div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.code} · {r.sale_name}</Typography.Text></div> },
        { title: 'Điểm quy tắc', key: 'rule', width: 120, align: 'center', render: (_, r) => <span><b>{r.rule_score}</b>/100 <Typography.Text type="secondary">· {RULE_TIER_LABEL[r.rule_score >= 70 ? 'hot' : r.rule_score >= 40 ? 'warm' : 'cold']}</Typography.Text></span> },
        { title: 'Quy tắc cộng điểm vì', key: 'pts', render: (_, r) => <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.rule_points.map((p) => `+${p.points} ${p.why}`).join(' · ') || '—'}</Typography.Text> },
        { title: 'Mô hình', key: 'ml', width: 80, align: 'center', render: (_, r) => <ScoreBadge score={r.score} tier={r.tier} /> },
        { title: 'Mô hình thấy thêm', key: 'only', width: 300, render: (_, r) => (
          <Flex vertical gap={2} style={{ fontSize: 13 }}>
            {r.model_only.slice(0, 3).map((f) => (
              <span key={f.label}>{f.impact < 0 ? <CaretDownFilled style={{ color: 'var(--c-neg)' }} /> : <CaretUpFilled style={{ color: 'var(--c-model)' }} />} {f.label}</span>
            ))}
            {!r.model_only.length && <Typography.Text type="secondary">—</Typography.Text>}
          </Flex>
        ) },
      ]} />
  );
}

/** Rule score vs model: who ranks better, where they disagree, and who was right when they did. */
export function ComparePage() {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  useEffect(() => { get<Report>('/api/lead-scoring/compare').then(setData).catch((e) => setError((e as Error).message)); }, []);

  if (error) return <><PageHeader title="So sánh quy tắc và mô hình" /><Card><Empty description={error} /></Card></>;
  if (!data) return <><PageHeader title="So sánh quy tắc và mô hình" /><Skeleton active paragraph={{ rows: 12 }} /></>;

  const t = data.test, ag = t?.agreement ?? null;
  const at = (r: Tier, m: Tier): Cell => ag?.[`${r}:${m}`] ?? { leads: 0, bookings: 0 };
  const ruleHot = sum(TIERS.map((m) => at('hot', m)));
  const maxRate = ag ? Math.max(...Object.values(ag).map((c) => rate(c) ?? 0), 0.01) : 1;
  const m20 = t ? top(t.model_lift, 2) : null, r20 = t ? top(t.rule_lift, 2) : null;

  return (
    <>
      <PageHeader title="So sánh quy tắc và mô hình" description={t ? `Cùng ${t.dataset.test_leads} khách kiểm tra (mới hơn nhóm học, đã biết kết quả 90 ngày) và ${data.open.total} khách đang theo đuổi` : undefined} />
      <PageIntro id="compare">
        Trang này đặt <b>điểm quy tắc</b> (cộng trừ theo bảng trọng số, nóng ≥ 70, ấm 40–69, nguội &lt; 40) cạnh <b>mô hình</b> (khả năng mua 90 ngày) trên cùng những khách.
        Điểm quy tắc ở đây tính cho từng lead bằng cùng bảng trọng số, áp vào thông tin của lead tại ngày thứ 7.
      </PageIntro>

      {!t || !ag ? <Card style={{ marginBottom: 16 }}><Empty description="Lần học hiện tại chưa có số liệu so sánh. Học lại mô hình ở trang Hiệu quả đánh giá." /></Card> : (
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
            <Col xs={24} lg={8}>
              <Insight title="Xếp người mua lên trước người không mua" value={<>{pct(t.model_auc)} <span style={{ fontSize: 15, fontWeight: 500 }}>so với {pct(t.rule_auc)}</span></>}>
                Lấy ngẫu nhiên một khách đã mua và một khách không mua: mô hình xếp đúng người mua lên trước {pct(t.model_auc)} số lần, điểm quy tắc {pct(t.rule_auc)} (đoán mò là 50%).
              </Insight>
            </Col>
            <Col xs={24} lg={8}>
              <Insight title="Gọi 20% khách đầu danh sách" value={<>{pct(m20 ? rate(m20) : null)} <span style={{ fontSize: 15, fontWeight: 500 }}>so với {pct(r20 ? rate(r20) : null)}</span></>}>
                đã đặt tour khi xếp theo mô hình, so với xếp theo điểm quy tắc. Gọi không theo thứ tự: {pct(t.dataset.base_rate)}.
              </Insight>
            </Col>
            <Col xs={24} lg={8}>
              <Insight title="Khi hai cách bất đồng" value={<>{pct(rate(at('hot', 'cold')))} <span style={{ fontSize: 15, fontWeight: 500 }}>so với {pct(rate(sum([at('warm', 'hot'), at('cold', 'hot')])))}</span></>}>
                Khách điểm quy tắc nóng nhưng mô hình xếp "{TIER_LABEL.cold}" đặt tour {pct(rate(at('hot', 'cold')))}; khách mô hình xếp "{TIER_LABEL.hot}" mà quy tắc chưa chấm nóng đặt tour {pct(rate(sum([at('warm', 'hot'), at('cold', 'hot')])))}.
              </Insight>
            </Col>
          </Row>

          <Card title="Trên nhóm khách kiểm tra: đã đặt tour / số khách" style={{ marginBottom: 16 }}
            extra={<Typography.Text type="secondary" style={{ fontSize: 13 }}>Ô càng đậm, tỷ lệ đặt tour càng cao · viền đậm: hai cách đồng ý</Typography.Text>}>
            <Crosstab cell={(r, m) => {
              const c = at(r, m);
              return { text: c.leads ? <><b>{pct(rate(c))}</b><div style={{ fontSize: 12 }}>{c.bookings}/{c.leads} khách</div></> : '—', shade: c.leads ? (rate(c) ?? 0) / maxRate : null };
            }} />
            <Typography.Paragraph style={{ marginTop: 12, marginBottom: 0 }}>
              Điểm quy tắc chấm <b>{ruleHot.leads}/{t.dataset.test_leads} khách ({pct(ruleHot.leads / t.dataset.test_leads)}) là nóng</b>, quá nhiều để sale ưu tiên.
              Trong nhóm này, mô hình tách được người dễ mua ({pct(rate(at('hot', 'hot')))} đặt tour) khỏi người khó mua ({pct(rate(at('hot', 'cold')))}).
            </Typography.Paragraph>
          </Card>
        </>
      )}

      <Card title={`Trên ${data.open.total} khách đang theo đuổi: số khách`} style={{ marginBottom: 16 }}
        extra={<Typography.Text type="secondary" style={{ fontSize: 13 }}>Chưa biết kết quả, chỉ đếm số khách</Typography.Text>}>
        <Crosstab cell={(r, m) => { const n = data.open.cells[`${r}:${m}`] ?? 0; return { text: <b>{n}</b>, shade: null }; }} />
      </Card>

      <Card title="Những khách hai cách đánh giá khác nhau nhiều nhất" style={{ marginBottom: 16 }} styles={{ body: { paddingTop: 4 } }}>
        <Tabs items={[
          { key: 'rule', label: `Quy tắc chấm nóng, mô hình xếp thấp hơn (${data.rule_high.count})`, children: <DisagreementList items={data.rule_high.leads} onOpen={setPeek} /> },
          { key: 'model', label: `Mô hình xếp "${TIER_LABEL.hot}", quy tắc chưa chấm nóng (${data.model_high.count})`, children: <DisagreementList items={data.model_high.leads} onOpen={setPeek} /> },
        ]} />
      </Card>

      <Card title="Điểm mạnh và giới hạn của từng cách">
        <Table size="small" pagination={false} rowKey="k" dataSource={[
          { k: 'explain', what: 'Giải thích', rule: 'Từng điểm cộng trừ rõ ràng, ai cũng kiểm tra được', model: 'Giải thích bằng các yếu tố tăng/giảm, không cộng điểm cứng' },
          { k: 'data', what: 'Dữ liệu cần có', rule: 'Không cần lịch sử, dùng được ngay', model: 'Cần đủ lead cũ đã biết kết quả (ở đây hơn 3.000)' },
          { k: 'see', what: 'Thông tin xét đến', rule: 'Trạng thái, báo giá, tương tác, nguồn, email', model: 'Thêm tuổi lead, tốc độ phản hồi, ngân sách, thời điểm đi, mùa, khách cũ…' },
          { k: 'weights', what: 'Trọng số', rule: 'Do người đặt, chủ quan, cần chỉnh tay', model: 'Học từ dữ liệu, học lại khi có dữ liệu mới' },
          { k: 'use', what: 'Phù hợp khi', rule: 'Mới triển khai, dữ liệu ít hoặc chưa chuẩn', model: 'Dữ liệu đủ và đã được kiểm chứng trên nhóm khách mới' },
        ]} columns={[
          { title: '', dataIndex: 'what', width: 150, render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
          { title: 'Điểm quy tắc', dataIndex: 'rule' },
          { title: 'Mô hình', dataIndex: 'model' },
        ]} />
      </Card>

      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} />
    </>
  );
}
