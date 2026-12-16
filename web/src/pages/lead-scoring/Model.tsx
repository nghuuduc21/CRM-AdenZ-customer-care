import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert, App, Button, Card, Checkbox, Col, Collapse, Flex, Form, Input, InputNumber, Popconfirm, Row, Segmented, Select, Skeleton, Space, Table, Tag, Tooltip, Typography,
} from 'antd';
import { AimOutlined, ApiOutlined, BlockOutlined, NodeIndexOutlined, ReloadOutlined, SafetyOutlined, SettingOutlined, UserAddOutlined } from '@ant-design/icons';
import type { Tone } from '../../components/StatTile';
import { del, get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { date, dateTime, num, pct } from '../../lib/labels';
import { ScoreBadge, TierTag, WhyList } from './LeadParts';
import { DecileChart, FactorChart, GainsChart, effect } from './ModelCharts';
import { loadOptions, type Factor, type ModelRun, type Options, type RunSummary } from './lead.api';
import type { Tier } from '../../lib/labels';

interface WhatIf { score: number; tier: Tier; probability: number; rule_score: number; next_action: string; factors: Factor[] }
interface ApiKey { id: number; label: string; key_prefix: string; scopes: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null }


function MetricTile({ icon, tone, label, value, hint }: { icon: React.ReactNode; tone: Tone; label: string; value: string; hint: string }) {
  return (
    <Tooltip title={hint}>
      <div className="care-stat side" tabIndex={0} aria-label={`${label}: ${value}. ${hint}`}>
        <span className={`care-chip lg ${tone}`}>{icon}</span>
        <div><div className="care-stat-label">{label}</div><div className="care-stat-value">{value}</div></div>
      </div>
    </Tooltip>
  );
}

/** How well the scoring works: headline metrics, charts from the active run, details one click away. */
export function ModelPage() {
  const { canTrain, isAdmin } = useSession();
  const { message } = App.useApp();
  const [data, setData] = useState<{ active: ModelRun | null; runs: RunSummary[] } | null>(null);
  const [training, setTraining] = useState(false);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [allFactors, setAllFactors] = useState(false);

  const load = useCallback(() => get<{ active: ModelRun | null; runs: RunSummary[] }>('/api/lead-scoring/model').then(setData), []);
  useEffect(() => { load(); }, [load]);

  const train = async () => {
    setTraining(true);
    try {
      const r = await post<{ run_id: number; scored: number }>('/api/lead-scoring/train');
      message.success(`Đã học lại từ dữ liệu mới (lần #${r.run_id}) và đánh giá lại ${r.scored} khách đang theo đuổi`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setTraining(false);
    }
  };

  const head = (extra?: React.ReactNode, algorithm?: string) => (
    <PageHeader icon={<NodeIndexOutlined />} title="Khả năng đặt tour trong 90 ngày" extra={extra}
      description={<span><BlockOutlined /> {!algorithm || algorithm.startsWith('logistic_regression') ? `Logistic Regression${algorithm?.includes('ridge') ? ' (Ridge)' : ''}` : algorithm}</span>} />
  );
  if (!data) return <>{head()}<Skeleton active paragraph={{ rows: 12 }} /></>;
  const active = data.active;
  if (!active) return <>{head()}<Card><EmptyState art="chart" title="Hệ thống chưa học từ dữ liệu">{canTrain && <Button type="primary" loading={training} onClick={train}>Học từ dữ liệu</Button>}</EmptyState></Card></>;

  const m = active.metrics, ds = m.dataset, mm = m.model, rr = m.rules, c = mm.confusion_at_hot;
  const top20 = (e: typeof mm) => e.lift[1]?.captured ?? null;
  const cal = mm.calibration[3];
  const per100 = (x: number) => Math.round(x * 100);
  const precisionTop = (lift: typeof mm.lift, groups: number) => {
    const top = lift.slice(0, groups), leads = top.reduce((a, g) => a + g.leads, 0);
    return leads ? top.reduce((a, g) => a + g.bookings, 0) / leads : null;
  };
  const retrain = canTrain ? (
    <Popconfirm title="Học lại từ dữ liệu mới?" description="Mô hình mới thay mô hình đang dùng và đánh giá lại mọi khách đang theo đuổi." okText="Học lại" cancelText="Không" onConfirm={train}>
      <Button type="primary" size="large" icon={<ReloadOutlined />} loading={training}>Học lại từ dữ liệu mới</Button>
    </Popconfirm>
  ) : undefined;

  return (
    <>
      {head(retrain, active.algorithm)}
      <PageIntro id="model">
        Trang này trả lời câu hỏi: <b>đánh giá của hệ thống có đáng tin không?</b> Hệ thống học từ khách cũ (đã biết ai mua, ai không),
        rồi được kiểm tra trên {ds.test_leads} khách mới hơn mà nó chưa từng thấy, và so với cách cộng điểm theo quy tắc.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} xl={6}><MetricTile icon={<AimOutlined />} tone="green" label="ROC-AUC" value={num(mm.roc_auc)} hint={`Khả năng xếp đúng thứ tự (0,5 = đoán mò). Quy tắc: ${num(rr.roc_auc)}`} /></Col>
        <Col xs={12} xl={6}><MetricTile icon={<BlockOutlined />} tone="blue" label="PR-AUC" value={num(mm.pr_auc)} hint={`Độ chính xác trên nhóm người mua (tỷ lệ nền ${pct(ds.base_rate)}). Quy tắc: ${num(rr.pr_auc)}`} /></Col>
        <Col xs={12} xl={6}><MetricTile icon={<AimOutlined />} tone="orange" label="Precision@20%" value={pct(precisionTop(mm.lift, 2))} hint={`Trong 20% khách xếp đầu, tỷ lệ đã đặt tour. Quy tắc: ${pct(precisionTop(rr.lift, 2))}`} /></Col>
        <Col xs={12} xl={6}><MetricTile icon={<SafetyOutlined />} tone="purple" label="Brier" value={num(mm.brier)} hint="Sai số của xác suất dự đoán, càng thấp càng tốt" /></Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={13}>
          <Card title={<span className="care-card-title">Tỷ lệ đặt tour theo nhóm</span>} style={{ height: '100%' }}>
            <DecileChart lift={mm.lift} base={ds.base_rate} />
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>Nhóm 1 là 10% khách hệ thống đánh giá cao nhất. Cột giảm dần nghĩa là hệ thống xếp đúng thứ tự.</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={11}>
          <Card title={<span className="care-card-title">Yếu tố ảnh hưởng</span>} style={{ height: '100%' }}
            extra={<Segmented size="small" value={view} onChange={(v) => setView(v as 'chart' | 'table')} options={[{ value: 'chart', label: 'Biểu đồ' }, { value: 'table', label: 'Bảng' }]} />}>
            <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>Hệ thống tự rút ra từ dữ liệu khách cũ. "Gấp 2 lần" nghĩa là khách có đặc điểm đó có cơ hội (odds) đặt tour gấp đôi khách tương tự không có.</Typography.Paragraph>
            {view === 'chart' ? (
              <>
                <FactorChart factors={m.factors} limit={allFactors ? undefined : 8} />
                <Button type="link" style={{ paddingInline: 0 }} onClick={() => setAllFactors(!allFactors)}>{allFactors ? 'Chỉ xem 8 đặc điểm ảnh hưởng nhiều nhất' : `Xem tất cả ${m.factors.length} đặc điểm`}</Button>
              </>
            ) : (
              <Table size="small" rowKey="key" pagination={false} dataSource={[...m.factors].sort((a, b) => b.odds_ratio - a.odds_ratio)} columns={[
                { title: 'Đặc điểm của khách', dataIndex: 'label' },
                { title: 'Hệ số (log-odds)', dataIndex: 'weight', align: 'right', render: (v: number) => num(v, 2) },
                { title: 'Cơ hội đặt tour', dataIndex: 'odds_ratio', align: 'right', render: (v: number) => effect(v) },
              ]} />
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={12}>
          <Card title={<span className="care-card-title">So với chấm điểm theo quy tắc</span>} style={{ height: '100%' }}>
            <GainsChart model={mm.lift} rules={rr.lift} />
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>Gọi theo thứ tự nào thì gặp nhiều người mua hơn. Đường càng cao càng tốt; rê chuột để xem từng mốc.</Typography.Text>
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Flex vertical gap={16} style={{ height: '100%' }}>
            <div className="care-model-fact"><b>{pct(top20(mm))}</b><span>người mua gặp được nếu chỉ kịp gọi 1/5 số khách theo thứ tự của hệ thống, so với {pct(top20(rr))} theo quy tắc và 20% nếu gọi không theo thứ tự.</span></div>
            <div className="care-model-fact"><b>{per100(c.precision)}/100</b><span>khách "Rất tiềm năng" đặt tour, so với trung bình {per100(ds.base_rate)} trên 100 khách bất kỳ.</span></div>
            <div className="care-model-fact"><b>{cal ? pct(cal.predicted) : '—'} → {cal ? pct(cal.actual) : '—'}</b><span>Nhóm khách hệ thống nói có khả năng khoảng {cal ? pct(cal.predicted) : '—'} thì thực tế có {cal ? pct(cal.actual) : '—'} đặt tour.</span></div>
          </Flex>
        </Col>
      </Row>

      <Collapse className="care-collapse" expandIconPosition="end" items={[
        { key: 'tech', label: <span className="care-collapse-label"><SettingOutlined /> Chi tiết kỹ thuật</span>, children: (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Typography.Text type="secondary">
              Hồi quy logistic · lần học #{active.id}, {dateTime(active.created_at)} bởi {active.created_by} · {ds.leads.toLocaleString('vi-VN')} khách, {ds.snapshots.toLocaleString('vi-VN')} mốc quan sát ·
              học trên {ds.train_leads} khách ({date(ds.train_period[0])}–{date(ds.train_period[1])}), kiểm tra trên {ds.test_leads} khách ({date(ds.test_period[0])}–{date(ds.test_period[1])}) ở ngày thứ {ds.report_age} ·
              ngưỡng "Rất tiềm năng" {pct(active.thresholds.hot)}, "Tiềm năng" {pct(active.thresholds.warm)}
            </Typography.Text>
            <Table size="small" pagination={false} rowKey="k" dataSource={[
              { k: 'auc', name: 'ROC-AUC (khả năng xếp thứ tự, 0,5 = đoán mò)', model: num(mm.roc_auc), rule: num(rr.roc_auc) },
              { k: 'pr', name: 'PR-AUC', model: num(mm.pr_auc), rule: num(rr.pr_auc) },
              { k: 'top', name: 'Tỷ lệ người mua trong 20% đầu (recall@20%)', model: pct(top20(mm)), rule: pct(top20(rr)) },
              { k: 'prec', name: 'Precision nhóm Rất tiềm năng', model: pct(c.precision), rule: '—' },
              { k: 'rec', name: 'Recall nhóm Rất tiềm năng', model: pct(c.recall), rule: '—' },
              { k: 'brier', name: 'Brier score (sai số xác suất, càng thấp càng tốt)', model: num(mm.brier), rule: '—' },
            ]} columns={[{ title: 'Chỉ số', dataIndex: 'name' }, { title: 'Hệ thống', dataIndex: 'model', align: 'right' }, { title: 'Cách cũ', dataIndex: 'rule', align: 'right' }]} />
            <Row gutter={[16, 16]}>
              <Col xs={24} xl={12}>
                <Typography.Title level={5}>Ma trận nhầm lẫn (nhóm Rất tiềm năng)</Typography.Title>
                <Table size="small" pagination={false} rowKey="k" dataSource={[
                  { k: 'hot', label: 'Xếp Rất tiềm năng', yes: `${c.tp} · đúng`, no: `${c.fp} · gọi nhưng không mua` },
                  { k: 'other', label: 'Xếp mức khác', yes: `${c.fn} · bỏ sót`, no: `${c.tn} · đúng` },
                ]} columns={[{ title: '', dataIndex: 'label' }, { title: 'Thực tế đặt tour', dataIndex: 'yes' }, { title: 'Thực tế không đặt', dataIndex: 'no' }]} />
              </Col>
              <Col xs={24} xl={12}>
                <Typography.Title level={5}>Độ hiệu chỉnh: dự đoán so với thực tế</Typography.Title>
                <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={mm.calibration} columns={[
                  { title: 'Nhóm', key: 'i', render: (_, __, i) => i + 1 },
                  { title: 'Dự đoán TB', dataIndex: 'predicted', align: 'right', render: (v: number) => pct(v, 1) },
                  { title: 'Thực tế', dataIndex: 'actual', align: 'right', render: (v: number) => pct(v, 1) },
                  { title: 'Số khách', dataIndex: 'leads', align: 'right' },
                ]} />
              </Col>
            </Row>
            <div>
              <Flex justify="space-between" align="center" style={{ marginBottom: 8 }}>
                <Typography.Title level={5} style={{ margin: 0 }}>Các lần học</Typography.Title>

              </Flex>
              <Table<RunSummary> size="small" rowKey="id" pagination={false} dataSource={data.runs} columns={[
                { title: '#', key: 'id', render: (_, r) => <Flex gap={6} align="center">{r.id}{r.is_active && <Tag color="green">Đang dùng</Tag>}</Flex> },
                { title: 'Lúc', dataIndex: 'created_at', render: dateTime },
                { title: 'Người chạy', dataIndex: 'created_by' },
                { title: 'Khách', dataIndex: 'leads', align: 'right', render: (v: number | null) => v?.toLocaleString('vi-VN') ?? '—' },
                { title: 'AUC', dataIndex: 'roc_auc', align: 'right', render: (v: number | null) => num(v) },
                { title: 'AUC cách cũ', dataIndex: 'rules_roc_auc', align: 'right', render: (v: number | null) => num(v) },
              ]} />
            </div>
            {isAdmin && <ApiKeysCard />}
          </Space>
        ) },
      ]} />
      <Collapse className="care-collapse" expandIconPosition="end" style={{ marginTop: 16 }} items={[
        { key: 'whatif', label: <span className="care-collapse-label"><UserAddOutlined /> Thử đánh giá một khách mới</span>, children: <WhatIfCard /> },
      ]} />
    </>
  );
}

const FLAGS = [['replied', 'Khách đã phản hồi'], ['quote_sent', 'Đã gửi báo giá'], ['meeting', 'Đã hẹn gặp'], ['email_opened', 'Mở email'], ['email_clicked', 'Bấm liên kết email']] as const;

/** Score a lead that is not in the CRM yet (nothing is saved). */
function WhatIfCard() {
  const { message } = App.useApp();
  const [options, setOptions] = useState<Options | null>(null);
  const [result, setResult] = useState<WhatIf | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { loadOptions().then(setOptions).catch(() => undefined); }, []);

  const submit = async (values: Record<string, unknown>) => {
    setBusy(true);
    try {
      const flags = (values.flags as string[] | undefined) ?? [];
      const body: Record<string, unknown> = { ...values, flags: undefined, ...Object.fromEntries(FLAGS.map(([k]) => [k, flags.includes(k)])) };
      if (body.response_minutes === undefined) body.response_minutes = null;
      if (body.budget_per_pax === undefined || body.budget_per_pax === null) delete body.budget_per_pax;
      setResult(await post<WhatIf>('/api/lead-scoring/what-if', body));
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card bordered={false} styles={{ body: { padding: 0 } }} title={null}>
      <Typography.Paragraph type="secondary">Nhập thông tin khách vừa để lại, xem hệ thống đánh giá thế nào (không lưu).</Typography.Paragraph>
      {!options ? <Skeleton active /> : (
        <Form layout="vertical" onFinish={submit} requiredMark={false}
          initialValues={{ source_name: options.sources[0], destination: options.destinations[0], pax_count: 2, months_ahead: 2, response_minutes: 20, touches: 1, lead_age_days: 3, prior_orders: 0 }}>
          <Row gutter={12}>
            <Col xs={24} sm={12}><Form.Item name="source_name" label="Nguồn"><Select options={options.sources.map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
            <Col xs={24} sm={12}><Form.Item name="destination" label="Điểm đến"><Select options={options.destinations.map((v) => ({ value: v, label: v }))} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="pax_count" label="Số khách"><InputNumber min={1} max={60} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="months_ahead" label="Đi sau (tháng)"><InputNumber min={0} max={24} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={24} sm={8}><Form.Item name="budget_per_pax" label="Ngân sách/khách"><InputNumber min={0} step={500000} placeholder="Theo giá tour" style={{ width: '100%' }}
              formatter={(v) => (v ? Number(v).toLocaleString('vi-VN') : '')} parser={(v) => Number((v ?? '').replace(/\D/g, '')) as unknown as 0} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="response_minutes" label="Sale gọi lại sau (phút)"><InputNumber min={0} placeholder="Chưa liên hệ" style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="touches" label="Số lần chăm sóc"><InputNumber min={0} max={30} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="lead_age_days" label="Lead đã nhận (ngày)"><InputNumber min={0} max={365} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="prior_orders" label="Đơn đã mua trước"><InputNumber min={0} max={50} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Form.Item name="flags"><Checkbox.Group options={FLAGS.map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>Đánh giá</Button>
        </Form>
      )}
      {result && (
        <div style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <Flex gap={16} align="center" style={{ marginBottom: 12 }}>
            <ScoreBadge score={result.score} tier={result.tier} large />
            <div>
              <div><TierTag tier={result.tier} /> Khả năng đặt tour trong 90 ngày: <Typography.Text strong>{result.score}%</Typography.Text></div>
              <Typography.Text type="secondary">Nên làm: {result.next_action}</Typography.Text>
            </div>
          </Flex>
          <WhyList factors={result.factors} />
        </div>
      )}
    </Card>
  );
}

/** Keys for other systems calling /api/v1. The key is shown once; only its hash is stored. */
function ApiKeysCard() {
  const { message } = App.useApp();
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<{ label: string }>();
  const load = useCallback(() => get<ApiKey[]>('/api/api-keys').then(setKeys), []);
  useEffect(() => { load(); }, [load]);

  const create = async ({ label }: { label: string }) => {
    setBusy(true);
    try {
      const r = await post<{ key: string }>('/api/api-keys', { label });
      setFresh(r.key); form.resetFields(); await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: number) => {
    try { await del(`/api/api-keys/${id}`); message.success('Đã thu hồi'); await load(); } catch (e) { message.error((e as Error).message); }
  };

  return (
    <Card title={<span><ApiOutlined style={{ marginInlineEnd: 8 }} />Tích hợp API</span>}
      extra={<Button href="/api-docs.html" target="_blank" rel="noopener">Tài liệu API</Button>}>
      {fresh && (
        <Alert type="warning" showIcon closable onClose={() => setFresh(null)} style={{ marginBottom: 16 }}
          message="Sao chép key ngay, key chỉ hiện một lần" description={<Typography.Text code copyable>{fresh}</Typography.Text>} />
      )}
      <Table<ApiKey> size="small" rowKey="id" loading={!keys} dataSource={keys ?? []} pagination={false}
        locale={{ emptyText: <EmptyState compact title="Chưa có API key" /> }} columns={[
          { title: 'Tên', dataIndex: 'label' },
          { title: 'Key', dataIndex: 'key_prefix', render: (v: string) => <Typography.Text code>{v}…</Typography.Text> },
          { title: 'Quyền', dataIndex: 'scopes', render: (v: string[]) => v.map((s) => <Tag key={s}>{s}</Tag>) },
          { title: 'Tạo lúc', dataIndex: 'created_at', render: dateTime },
          { title: 'Dùng gần nhất', dataIndex: 'last_used_at', render: (v: string | null) => (v ? dateTime(v) : 'Chưa dùng') },
          { title: '', key: 'act', align: 'right', render: (_, k) => (k.revoked_at ? <Tag>Đã thu hồi</Tag> : (
            <Popconfirm title="Thu hồi API key này?" description="Ứng dụng đang dùng key sẽ bị từ chối ngay." okText="Thu hồi" cancelText="Hủy" okButtonProps={{ danger: true }} onConfirm={() => revoke(k.id)}>
              <Button danger size="small">Thu hồi</Button>
            </Popconfirm>
          )) },
        ]} />
      <Form form={form} layout="inline" onFinish={create} style={{ marginTop: 16 }}>
        <Form.Item name="label" rules={[{ required: true, whitespace: true, message: 'Nhập tên ứng dụng.' }]}>
          <Input placeholder="Tên ứng dụng, ví dụ: Website đặt tour" maxLength={80} style={{ width: 300 }} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={busy}>Tạo API key</Button>
      </Form>
    </Card>
  );
}
