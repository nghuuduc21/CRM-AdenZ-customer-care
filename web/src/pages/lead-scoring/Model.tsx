import { useCallback, useEffect, useState } from 'react';
import {
  Alert, App, Button, Card, Checkbox, Col, Empty, Flex, Form, Input, InputNumber, Popconfirm, Row, Segmented, Select, Skeleton, Statistic, Table, Tag, Typography,
} from 'antd';
import { ApiOutlined, ReloadOutlined } from '@ant-design/icons';
import { del, get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { date, dateTime, num, pct } from '../../lib/labels';
import { FactorBars, ScoreBadge, TierTag } from './LeadParts';
import { DecileChart, FactorChart, GainsChart } from './ModelCharts';
import { loadOptions, type Factor, type ModelRun, type Options, type RunSummary } from './lead.api';
import type { Tier } from '../../lib/labels';

interface WhatIf { score: number; tier: Tier; probability: number; rule_score: number; next_action: string; factors: Factor[] }
interface ApiKey { id: number; label: string; key_prefix: string; scopes: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null }

const Sub = ({ children }: { children: React.ReactNode }) => <Typography.Text type="secondary" style={{ fontSize: 13 }}>{children}</Typography.Text>;

/** Model card: how well the model ranks leads on recent unseen leads, compared with the old rules. */
export function ModelPage() {
  const { canTrain, isAdmin } = useSession();
  const { message } = App.useApp();
  const [data, setData] = useState<{ active: ModelRun | null; runs: RunSummary[] } | null>(null);
  const [training, setTraining] = useState(false);
  const [view, setView] = useState<'chart' | 'table'>('chart');

  const load = useCallback(() => get<{ active: ModelRun | null; runs: RunSummary[] }>('/api/lead-scoring/model').then(setData), []);
  useEffect(() => { load(); }, [load]);

  const train = async () => {
    setTraining(true);
    try {
      const r = await post<{ run_id: number; scored: number }>('/api/lead-scoring/train');
      message.success(`Đã huấn luyện mô hình #${r.run_id}, chấm ${r.scored} lead đang mở`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setTraining(false);
    }
  };
  const trainButton = canTrain && <Button type="primary" icon={<ReloadOutlined />} loading={training} onClick={train}>Huấn luyện lại</Button>;

  if (!data) return <><PageHeader title="Mô hình dự đoán" /><Skeleton active paragraph={{ rows: 12 }} /></>;
  const active = data.active;
  if (!active) return <><PageHeader title="Mô hình dự đoán" extra={trainButton} /><Card><Empty description="Chưa có mô hình" /></Card></>;

  const m = active.metrics, ds = m.dataset, mm = m.model, rr = m.rules, c = mm.confusion_at_hot;
  const top20 = (e: typeof mm) => e.lift[1]?.captured ?? null;

  return (
    <>
      <PageHeader title="Mô hình dự đoán" extra={trainButton}
        description={`Hồi quy logistic · mô hình #${active.id} · huấn luyện ${dateTime(active.created_at)} bởi ${active.created_by} · dữ liệu CRM mô phỏng`} />

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}><Statistic title="AUC mô hình" value={num(mm.roc_auc)} /><Sub>Quy tắc cũ {num(rr.roc_auc)} · ngẫu nhiên 0,500</Sub></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}><Statistic title="20% lead điểm cao nhất chứa" value={pct(top20(mm))} suffix="số đơn" /><Sub>Quy tắc cũ {pct(top20(rr))} · ngẫu nhiên 20%</Sub></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}><Statistic title="Tỷ lệ chốt trong nhóm Nóng" value={pct(c.precision)} /><Sub>Tỷ lệ chốt chung {pct(ds.base_rate)}</Sub></Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}><Statistic title="Dữ liệu huấn luyện" value={ds.leads.toLocaleString('vi-VN')} suffix="lead" /><Sub>{ds.snapshots.toLocaleString('vi-VN')} mốc quan sát · kiểm tra {ds.test_leads} lead mới nhất</Sub></Card></Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={12}>
          <Card title="Gọi theo điểm thì bắt được bao nhiêu đơn" style={{ height: '100%' }}>
            <GainsChart model={mm.lift} rules={rr.lift} />
            <Sub>Tập kiểm tra: {ds.test_leads} lead nhận từ {date(ds.test_period[0])} đến {date(ds.test_period[1])}, quan sát ở ngày thứ {ds.report_age}.</Sub>
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Tỷ lệ đặt tour theo nhóm điểm" style={{ height: '100%' }}><DecileChart lift={mm.lift} base={ds.base_rate} /></Card>
        </Col>
      </Row>

      <Card title="Yếu tố ảnh hưởng đến khả năng chốt" style={{ marginBottom: 16 }}
        extra={<Segmented value={view} onChange={(v) => setView(v as 'chart' | 'table')} options={[{ value: 'chart', label: 'Biểu đồ' }, { value: 'table', label: 'Bảng' }]} />}>
        {view === 'chart' ? <FactorChart factors={m.factors} /> : (
          <Table size="small" rowKey="key" pagination={false} dataSource={m.factors} columns={[
            { title: 'Yếu tố', dataIndex: 'label' },
            { title: 'Hệ số (chuẩn hóa)', dataIndex: 'weight', align: 'right', render: (v: number) => num(v, 2) },
            { title: 'Tỷ số odds', dataIndex: 'odds_ratio', align: 'right', render: (v: number) => `×${num(v, 2)}` },
          ]} />
        )}
      </Card>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={12}>
          <Card title="Ma trận nhầm lẫn: nhóm Nóng" style={{ height: '100%' }}>
            <Table size="small" pagination={false} rowKey="k" dataSource={[
              { k: 'hot', label: 'Xếp Nóng', yes: [c.tp, 'đúng: nên gọi', true], no: [c.fp, 'gọi nhưng không chốt', false] },
              { k: 'other', label: 'Không xếp Nóng', yes: [c.fn, 'bỏ sót', false], no: [c.tn, 'đúng: ưu tiên sau', true] },
            ]} columns={[
              { title: '', dataIndex: 'label', render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
              ...(['yes', 'no'] as const).map((key) => ({
                title: key === 'yes' ? 'Thực tế đặt tour' : 'Thực tế không đặt', dataIndex: key,
                render: ([n, note, good]: [number, string, boolean]) => (
                  <div><Typography.Text strong style={{ fontSize: 20, color: good ? 'var(--accent)' : undefined }}>{n}</Typography.Text><div><Sub>{note}</Sub></div></div>
                ),
              })),
            ]} />
            <div style={{ marginTop: 12 }}><Sub>Precision {pct(c.precision)} · Recall {pct(c.recall)} · PR-AUC {num(mm.pr_auc)} (quy tắc cũ {num(rr.pr_auc)}) · Brier {num(mm.brier)}</Sub></div>
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card title="Xác suất dự đoán so với thực tế" style={{ height: '100%' }}>
            <Table size="small" pagination={false} rowKey={(_, i) => String(i)} dataSource={mm.calibration} columns={[
              { title: 'Nhóm', key: 'i', render: (_, __, i) => i + 1 },
              { title: 'Dự đoán trung bình', dataIndex: 'predicted', align: 'right', render: (v: number) => pct(v, 1) },
              { title: 'Thực tế', dataIndex: 'actual', align: 'right', render: (v: number) => pct(v, 1) },
              { title: 'Số lead', dataIndex: 'leads', align: 'right' },
            ]} />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={12}><WhatIfCard /></Col>
        <Col xs={24} xl={12}>
          <Card title="Lịch sử huấn luyện" style={{ height: '100%' }}>
            <Table<RunSummary> size="small" rowKey="id" pagination={false} dataSource={data.runs} columns={[
              { title: '#', key: 'id', render: (_, r) => <Flex gap={6} align="center">{r.id}{r.is_active && <Tag color="green">Đang dùng</Tag>}</Flex> },
              { title: 'Lúc', dataIndex: 'created_at', render: dateTime },
              { title: 'Người chạy', dataIndex: 'created_by' },
              { title: 'Lead', dataIndex: 'leads', align: 'right', render: (v: number | null) => v?.toLocaleString('vi-VN') ?? '—' },
              { title: 'AUC', dataIndex: 'roc_auc', align: 'right', render: (v: number | null) => num(v) },
              { title: 'Quy tắc cũ', dataIndex: 'rules_roc_auc', align: 'right', render: (v: number | null) => num(v) },
            ]} />
          </Card>
        </Col>
      </Row>

      {isAdmin && <ApiKeysCard />}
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
    <Card title="Thử chấm điểm một lead mới" style={{ height: '100%' }}>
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
            <Col xs={12} sm={8}><Form.Item name="response_minutes" label="Sale phản hồi sau (phút)"><InputNumber min={0} placeholder="Chưa liên hệ" style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="touches" label="Số lần chăm sóc"><InputNumber min={0} max={30} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="lead_age_days" label="Lead đã nhận (ngày)"><InputNumber min={0} max={365} style={{ width: '100%' }} /></Form.Item></Col>
            <Col xs={12} sm={8}><Form.Item name="prior_orders" label="Đơn đã mua trước"><InputNumber min={0} max={50} style={{ width: '100%' }} /></Form.Item></Col>
          </Row>
          <Form.Item name="flags"><Checkbox.Group options={FLAGS.map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>Chấm điểm</Button>
        </Form>
      )}
      {result && (
        <div style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <Flex gap={16} align="center" style={{ marginBottom: 12 }}>
            <ScoreBadge score={result.score} tier={result.tier} large />
            <div>
              <div><TierTag tier={result.tier} /> Xác suất <Typography.Text strong>{pct(result.probability, 1)}</Typography.Text> · quy tắc cũ {result.rule_score}/100</div>
              <Sub>{result.next_action}</Sub>
            </div>
          </Flex>
          <FactorBars factors={result.factors} />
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
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có API key" /> }} columns={[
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
