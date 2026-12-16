import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Alert, App, Button, Card, Checkbox, Col, Flex, Form, Input, Modal, Popconfirm, Row, Select, Skeleton, Space, Tag, Typography } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import {
  ArrowLeftOutlined, CheckOutlined, CopyOutlined, DeleteOutlined, EyeOutlined, LinkOutlined, MailOutlined, RollbackOutlined, SaveOutlined,
  SendOutlined, ShoppingOutlined, StopOutlined,
} from '@ant-design/icons';
import { api, del, get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { StatTile } from '../../components/StatTile';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { TIER_TEXT, type Tier } from '../automations/automation.model';
import { REASON, REVIEWERS, STATUS, WRITERS, render, rate, segmentLabel, type Audience, type AudienceStats, type Campaign, type Reason } from './campaign.model';

const nf = new Intl.NumberFormat('vi-VN');
const shortVnd = (v: number) => (v >= 1e9 ? `${(v / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ` : `${Math.round(v / 1e6).toLocaleString('vi-VN')} tr`);
const VARS = [{ key: '{ten}', label: 'Tên khách' }, { key: '{diem_den}', label: 'Điểm đến' }, { key: '{sale}', label: 'Sale phụ trách' }];
const PLACEHOLDER: AudienceStats['sample'][number] = { name: 'Quý khách', segment: null, lead_tier: null, destination: null, sale_name: null };

function ExcludedList({ excluded }: { excluded: Record<Reason, number> }) {
  const items = (Object.keys(REASON) as Reason[]).filter((k) => excluded[k] > 0);
  if (!items.length) return null;
  return (
    <Flex vertical gap={4} style={{ marginTop: 8 }}>
      {items.map((k) => <Typography.Text key={k} type="secondary" style={{ fontSize: 13 }}>Bỏ qua <b>{nf.format(excluded[k])}</b> khách: {REASON[k].toLowerCase()}</Typography.Text>)}
    </Flex>
  );
}

/** Write a campaign, see who gets it and how the email looks; then approval and sending. */
export function CampaignEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { role, demoMode } = useSession();
  const [c, setC] = useState<Campaign | null>(null);
  const [dirty, setDirty] = useState(false);
  const [stats, setStats] = useState<AudienceStats | null>(null);
  const [destinations, setDestinations] = useState<string[]>([]);
  const [sample, setSample] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const bodyRef = useRef<TextAreaRef>(null);
  const ticket = useRef(0);

  const load = useCallback(() => get<Campaign>(`/api/campaigns/${id}`).then((x) => { setC(x); setDirty(false); }).catch((e) => message.error((e as Error).message)), [id, message]);
  useEffect(() => { load(); get<string[]>('/api/campaigns/destinations').then(setDestinations).catch(() => undefined); }, [load]);

  const audienceKey = JSON.stringify(c?.audience ?? null);
  useEffect(() => {
    if (!c || c.status === 'sent') return;
    const mine = ++ticket.current;
    const t = setTimeout(() => post<AudienceStats>('/api/campaigns/audience', { audience: c.audience })
      .then((s) => { if (mine === ticket.current) { setStats(s); setSample(0); } }).catch(() => undefined), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audienceKey, c?.status]);

  if (!c) return <Skeleton active paragraph={{ rows: 12 }} />;
  const writer = WRITERS.includes(role ?? ''), reviewer = REVIEWERS.includes(role ?? '');
  const editable = writer && (c.status === 'draft' || c.status === 'pending');
  const set = (patch: Partial<Campaign>) => { setC({ ...c, ...patch }); setDirty(true); };
  const setAudience = (patch: Partial<Audience>) => set({ audience: { ...c.audience, ...patch } });
  const insertVar = (v: string) => {
    const el = bodyRef.current?.resizableTextArea?.textArea;
    const at = el ? el.selectionStart : c.body.length;
    set({ body: c.body.slice(0, at) + v + c.body.slice(at) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + v.length, at + v.length); });
  };

  const run = async (fn: () => Promise<unknown>, ok?: string, after: () => unknown = load) => {
    setBusy(true);
    try { await fn(); if (ok) message.success(ok); await after(); }
    catch (e) { message.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const save = () => api('PUT', `/api/campaigns/${c.id}`, { name: c.name, goal: c.goal, subject: c.subject, body: c.body, audience: c.audience });
  const submit = () => run(async () => { if (dirty) await save(); await post(`/api/campaigns/${c.id}/submit`); }, 'Đã gửi duyệt');
  const send = () => run(async () => {
    const r = await post<{ sent: number }>(`/api/campaigns/${c.id}/send`);
    message.success(`Đã gửi ${nf.format(r.sent)} email${demoMode ? ' (mô phỏng, không gửi thật)' : ''}`);
  });
  const duplicate = () => run(async () => { const r = await post<{ id: number }>(`/api/campaigns/${c.id}/duplicate`); navigate(`/chien-dich/${r.id}`); }, undefined, () => undefined);
  const remove = () => run(() => del(`/api/campaigns/${c.id}`), 'Đã xóa chiến dịch', () => navigate('/chien-dich'));

  const people = stats?.sample.length ? stats.sample : [PLACEHOLDER];
  const person = people[Math.min(sample, people.length - 1)]!;
  const daysSince = c.sent_at ? Math.floor((Date.now() - new Date(c.sent_at).getTime()) / 86_400_000) : 0;

  const actions = (
    <Space wrap>
      {c.status === 'draft' && writer && <Popconfirm title="Xóa chiến dịch này?" okText="Xóa" okButtonProps={{ danger: true }} cancelText="Không" onConfirm={remove}><Button danger icon={<DeleteOutlined />}>Xóa</Button></Popconfirm>}
      {editable && <Button icon={<SaveOutlined />} disabled={!dirty} loading={busy && dirty} onClick={() => run(save, c.status === 'pending' ? 'Đã lưu, chiến dịch trở về Nháp' : 'Đã lưu')}>Lưu</Button>}
      {c.status === 'draft' && writer && <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={submit}>Gửi duyệt</Button>}
      {c.status === 'pending' && reviewer && <>
        <Button icon={<RollbackOutlined />} onClick={() => { setNote(''); setRejecting(true); }}>Trả lại</Button>
        <Button type="primary" icon={<CheckOutlined />} loading={busy} disabled={dirty} onClick={() => run(() => post(`/api/campaigns/${c.id}/approve`), 'Đã duyệt')}>Duyệt</Button>
      </>}
      {c.status === 'approved' && <Popconfirm title="Hủy chiến dịch?" okText="Hủy chiến dịch" okButtonProps={{ danger: true }} cancelText="Không" onConfirm={() => run(() => post(`/api/campaigns/${c.id}/cancel`), 'Đã hủy')}>
        <Button icon={<StopOutlined />}>Hủy</Button></Popconfirm>}
      {c.status === 'approved' && writer && (
        <Popconfirm title="Gửi chiến dịch?" okText="Gửi" cancelText="Không" onConfirm={send}
          description={<div style={{ maxWidth: 300 }}>Gửi tới <b>{nf.format(stats?.eligible ?? 0)} khách</b>.{demoMode ? ' Dữ liệu mô phỏng: email được ghi lại, không gửi thật.' : ''}</div>}>
          <Button type="primary" icon={<SendOutlined />} loading={busy} disabled={!stats?.eligible}>Gửi ngay</Button>
        </Popconfirm>
      )}
      {(c.status === 'sent' || c.status === 'cancelled') && writer && <Button icon={<CopyOutlined />} onClick={duplicate}>Nhân bản</Button>}
      {c.status === 'cancelled' && writer && <Popconfirm title="Xóa chiến dịch này?" okText="Xóa" okButtonProps={{ danger: true }} cancelText="Không" onConfirm={remove}><Button danger icon={<DeleteOutlined />}>Xóa</Button></Popconfirm>}
    </Space>
  );

  return (
    <>
      <Flex wrap gap={12} align="center" style={{ marginBottom: 20 }}>
        <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Quay lại" onClick={() => navigate('/chien-dich')} />
        <Input value={c.name} maxLength={150} variant="borderless" readOnly={!editable} onChange={(e) => set({ name: e.target.value })}
          style={{ flex: 1, minWidth: 220, fontSize: 24, fontWeight: 700, paddingInline: 4 }} aria-label="Tên chiến dịch" />
        <Tag color={STATUS[c.status].color} style={{ fontSize: 14, padding: '2px 10px' }}>{STATUS[c.status].label}</Tag>
        {actions}
      </Flex>

      {c.status === 'draft' && c.review_note && <Alert type="error" showIcon style={{ marginBottom: 16 }} message="Chiến dịch bị trả lại" description={c.review_note} />}
      {c.status === 'pending' && <Alert type="warning" showIcon style={{ marginBottom: 16 }}
        message={`Chờ duyệt${c.submitted_by ? ` · ${c.submitted_by} gửi duyệt ${new Date(c.submitted_at!).toLocaleString('vi-VN')}` : ''}`} />}

      {c.status === 'sent' && (
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 8 }}>
            <Col xs={24} sm={12} xl={6}><StatTile icon={<MailOutlined />} label="Đã gửi" value={nf.format(c.sent)} note={`${new Date(c.sent_at!).toLocaleDateString('vi-VN')}${c.sent_by ? ` · ${c.sent_by}` : ''}`} /></Col>
            <Col xs={24} sm={12} xl={6}><StatTile tone="blue" icon={<EyeOutlined />} label="Mở email" value={rate(c.opened, c.sent)} note={`${nf.format(c.opened)} khách`} /></Col>
            <Col xs={24} sm={12} xl={6}><StatTile tone="amber" icon={<LinkOutlined />} label="Bấm link" value={rate(c.clicked, c.sent)} note={`${nf.format(c.clicked)} khách · ${rate(c.clicked, c.opened)} người đã mở`} /></Col>
            <Col xs={24} sm={12} xl={6}><StatTile tone="orange" icon={<ShoppingOutlined />} label="Đặt tour trong 30 ngày" value={`${nf.format(c.buyers)} khách`}
              note={`${c.revenue ? shortVnd(c.revenue) : '0 đ'}${daysSince < 30 ? ` · mới ${daysSince}/30 ngày` : ''}`} /></Col>
          </Row>
          <Flex wrap gap={8} align="center" style={{ marginBottom: 16 }}>
            {c.excluded && <ExcludedList excluded={c.excluded} />}
            {demoMode && <Tag style={{ marginTop: 8 }}>Lượt mở và bấm được mô phỏng</Tag>}
          </Flex>
        </>
      )}

      <Row gutter={[20, 20]}>
        <Col xs={24} xl={13}>
          <Flex vertical gap={20}>
            <Card title={<span className="care-card-title">Người nhận</span>}>
              <Form layout="vertical" disabled={!editable}>
                <Form.Item label="Phân khúc">
                  <Select mode="multiple" allowClear placeholder="Tất cả phân khúc" value={c.audience.segments ?? []} onChange={(v) => setAudience({ segments: v })}
                    options={Object.entries(SEGMENT_LABEL).map(([k, v]) => ({ value: k, label: v.label }))} />
                </Form.Item>
                <Form.Item label="Khả năng mua (khách có lead đang mở)">
                  <Checkbox.Group value={c.audience.tiers ?? []} onChange={(v) => setAudience({ tiers: v as Tier[] })}
                    options={(['hot', 'warm', 'cold'] as Tier[]).map((t) => ({ value: t, label: TIER_TEXT[t] }))} />
                </Form.Item>
                <Form.Item label="Điểm đến quan tâm" style={{ marginBottom: 0 }}>
                  <Select mode="multiple" allowClear placeholder="Mọi điểm đến" value={c.audience.destinations ?? []} onChange={(v) => setAudience({ destinations: v })}
                    options={destinations.map((d) => ({ value: d, label: d }))} />
                </Form.Item>
              </Form>
              {c.status !== 'sent' && stats && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--row-line)' }}>
                  <Flex align="baseline" gap={8} wrap>
                    <b style={{ fontSize: 28, lineHeight: 1 }}>{nf.format(stats.eligible)}</b>
                    <Typography.Text type="secondary">khách sẽ nhận email{stats.matched !== stats.eligible ? ` (trong ${nf.format(stats.matched)} khách khớp điều kiện)` : ''}</Typography.Text>
                  </Flex>
                  <ExcludedList excluded={stats.excluded} />
                </div>
              )}
            </Card>

            <Card title={<span className="care-card-title">Nội dung</span>}>
              <Form layout="vertical" disabled={!editable}>
                <Form.Item label="Mục tiêu">
                  <Input value={c.goal ?? ''} maxLength={500} onChange={(e) => set({ goal: e.target.value })} />
                </Form.Item>
                <Form.Item label="Tiêu đề">
                  <Input value={c.subject ?? ''} maxLength={200} showCount onChange={(e) => set({ subject: e.target.value })} />
                </Form.Item>
                <Form.Item label="Nội dung" style={{ marginBottom: 8 }}>
                  <Input.TextArea ref={bodyRef} value={c.body} maxLength={10000} autoSize={{ minRows: 9, maxRows: 22 }} onChange={(e) => set({ body: e.target.value })} />
                </Form.Item>
                {editable && (
                  <Flex wrap gap={8} align="center">
                    <Typography.Text type="secondary" style={{ fontSize: 13 }}>Chèn:</Typography.Text>
                    {VARS.map((v) => <Button key={v.key} size="small" onClick={() => insertVar(v.key)}>{v.label}</Button>)}
                  </Flex>
                )}
              </Form>
            </Card>
          </Flex>
        </Col>

        <Col xs={24} xl={11}>
          <Card title={<span className="care-card-title">Xem trước email</span>} style={{ position: 'sticky', top: 84 }}
            extra={people.length > 1 && <Select size="small" style={{ width: 180 }} value={sample} onChange={setSample} options={people.map((p, i) => ({ value: i, label: p.name }))} />}>
            <div className="care-mail">
              <div className="care-mail-head">
                <div><span>Từ</span> AdenZ Travel</div>
                <div><span>Tới</span> {person.name}</div>
                <div className="care-mail-subject">{c.subject ? render(c.subject, person) : <i style={{ color: 'var(--faint)' }}>Chưa có tiêu đề</i>}</div>
              </div>
              <div className="care-mail-body">
                <img src="/logo.png" alt="AdenZ Travel" style={{ height: 30, marginBottom: 16 }} />
                {c.body.trim() ? <div style={{ whiteSpace: 'pre-wrap' }}>{render(c.body, person)}</div> : <i style={{ color: 'var(--faint)' }}>Chưa có nội dung</i>}
              </div>
              <div className="care-mail-foot">Bạn nhận email này vì là khách hàng của AdenZ Travel · Hủy nhận email</div>
            </div>
            {person !== PLACEHOLDER && <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
              {[person.segment && segmentLabel(person.segment), person.lead_tier && TIER_TEXT[person.lead_tier], person.destination].filter(Boolean).join(' · ')}
            </Typography.Text>}
          </Card>
        </Col>
      </Row>

      <Modal open={rejecting} title="Trả lại chiến dịch" okText="Trả lại" cancelText="Không" okButtonProps={{ disabled: !note.trim(), loading: busy }}
        onCancel={() => setRejecting(false)} onOk={() => run(() => post(`/api/campaigns/${c.id}/reject`, { note }), 'Đã trả lại cho marketing', async () => { setRejecting(false); await load(); })}>
        <Input.TextArea autoFocus rows={4} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lý do để marketing sửa" />
      </Modal>
    </>
  );
}
