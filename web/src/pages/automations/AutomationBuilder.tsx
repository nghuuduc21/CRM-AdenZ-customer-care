import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Alert, App, Button, Card, Col, Dropdown, Flex, Input, Popconfirm, Row, Select, Skeleton, Tag, Tooltip, Typography } from 'antd';
import {
  ArrowLeftOutlined, BranchesOutlined, CheckSquareOutlined, ClockCircleOutlined, CloseOutlined, HolderOutlined, MailOutlined, PlayCircleOutlined,
  PlusOutlined, SaveOutlined, ThunderboltOutlined, UserSwitchOutlined,
} from '@ant-design/icons';
import { api, get, post } from '../../api/client';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { StepEditor } from './StepEditor';
import {
  STATUS, STEP_LABEL, TIER_TEXT, condText, findStep, insertAt, moveStep, newStep, removeStep, updateStep,
  type Automation, type Flow, type Place, type Preview, type Step, type StepType,
} from './automation.model';

const ICON: Record<StepType, ReactNode> = {
  wait: <ClockCircleOutlined />, if: <BranchesOutlined />, email: <MailOutlined />, task: <CheckSquareOutlined />, assign: <UserSwitchOutlined />,
};
const COLOR: Record<StepType, string> = { wait: '#8a948c', if: '#b8860b', email: '#175cd3', task: '#2f7d2a', assign: '#7e3fbf' };
const PALETTE: StepType[] = ['wait', 'if', 'email', 'task', 'assign'];
const segmentLabel = (s: string) => SEGMENT_LABEL[s]?.label ?? s;
const nf = new Intl.NumberFormat('vi-VN');

function summary(s: Step) {
  if (s.type === 'wait') return `${s.days} ngày`;
  if (s.type === 'if') return condText(s.cond, segmentLabel);
  if (s.type === 'email') return s.subject;
  if (s.type === 'task') return s.title;
  return s.note || 'Đưa khách vào mục "Việc được giao" của sale';
}

type DragData = { kind: 'new'; type: StepType } | { kind: 'move'; id: string };
const DRAG_MIME = 'application/x-care-step';

/** Drop zone between two steps; also a "+" menu for adding without dragging. */
function Slot({ place, index, dragging, onDrop, onAdd }: { place: Place; index: number; dragging: boolean; onDrop: (d: DragData, p: Place, i: number) => void; onAdd: (t: StepType, p: Place, i: number) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) onDrop(JSON.parse(raw) as DragData, place, index); }}
      style={{ position: 'relative', height: dragging ? 36 : 30, display: 'grid', placeItems: 'center', transition: 'height .15s' }}>
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: 2, marginLeft: -1, background: 'var(--border)' }} />
      {dragging ? (
        <div style={{ position: 'relative', width: '80%', height: 24, borderRadius: 8, border: `2px dashed ${over ? 'var(--accent)' : 'var(--border)'}`, background: over ? 'var(--accent-soft)' : 'var(--surface)' }} />
      ) : (
        <Dropdown trigger={['click']} menu={{ items: PALETTE.map((t) => ({ key: t, icon: ICON[t], label: STEP_LABEL[t] })), onClick: ({ key }) => onAdd(key as StepType, place, index) }}>
          <Button size="small" shape="circle" icon={<PlusOutlined />} aria-label="Thêm bước" style={{ position: 'relative' }} />
        </Dropdown>
      )}
    </div>
  );
}

interface CanvasProps {
  preview: Preview | null; dragging: boolean; selected: string | null;
  onSelect: (id: string) => void; onRemove: (id: string) => void; onDrop: (d: DragData, p: Place, i: number) => void; onAdd: (t: StepType, p: Place, i: number) => void;
  setDragging: (v: boolean) => void;
}

function Node({ step, props }: { step: Step; props: CanvasProps }) {
  const stat = props.preview?.steps[step.id];
  const skipped = stat ? Object.entries(stat.skipped) : [];
  return (
    <div draggable onDragStart={(e: DragEvent) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ kind: 'move', id: step.id })); e.dataTransfer.effectAllowed = 'move'; props.setDragging(true); }}
      onDragEnd={() => props.setDragging(false)} onClick={() => props.onSelect(step.id)} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') props.onSelect(step.id); }}
      style={{
        position: 'relative', background: 'var(--surface)', border: `1px solid ${props.selected === step.id ? 'var(--accent)' : 'var(--border)'}`,
        boxShadow: props.selected === step.id ? '0 0 0 3px var(--accent-soft)' : '0 1px 2px rgba(0,0,0,.04)', borderRadius: 12, padding: '10px 12px', cursor: 'pointer',
        borderLeft: `4px solid ${COLOR[step.type]}`, width: '100%', maxWidth: 380, margin: '0 auto',
      }}>
      <Flex align="center" gap={8}>
        <HolderOutlined style={{ color: 'var(--faint)', cursor: 'grab' }} />
        <span style={{ color: COLOR[step.type], fontSize: 16 }}>{ICON[step.type]}</span>
        <Typography.Text strong>{STEP_LABEL[step.type]}</Typography.Text>
        {stat && step.type !== 'if' && <Tag style={{ marginInlineStart: 'auto', marginInlineEnd: 0 }}>{nf.format(stat.done)} khách</Tag>}
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label="Xóa bước" style={{ marginInlineStart: stat && step.type !== 'if' ? 0 : 'auto' }}
          onClick={(e) => { e.stopPropagation(); props.onRemove(step.id); }} />
      </Flex>
      <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: '4px 0 0 46px', fontSize: 13 }}>{summary(step)}</Typography.Paragraph>
      {skipped.length > 0 && (
        <Typography.Text type="warning" style={{ display: 'block', marginLeft: 46, fontSize: 12 }}>
          Bỏ qua {skipped.map(([why, n]) => `${nf.format(n)} khách ${why}`).join(', ')}
        </Typography.Text>
      )}
    </div>
  );
}

function StepList({ steps, place, props }: { steps: Step[]; place: Place; props: CanvasProps }) {
  return (
    <>
      <Slot place={place} index={0} dragging={props.dragging} onDrop={props.onDrop} onAdd={props.onAdd} />
      {steps.map((s, i) => (
        <div key={s.id}>
          <Node step={s} props={props} />
          {s.type === 'if' && (
            <Row gutter={12} style={{ marginTop: 4 }}>
              {(['yes', 'no'] as const).map((b) => (
                <Col span={12} key={b}>
                  <div style={{ border: '1px dashed var(--border)', borderRadius: 12, padding: '8px 6px 4px', background: 'var(--surface-2)' }}>
                    <Flex justify="center"><Tag color={b === 'yes' ? 'green' : 'default'}>{b === 'yes' ? 'Có' : 'Không'}{props.preview?.steps[s.id] ? ` · ${nf.format(props.preview.steps[s.id]![b] ?? 0)} khách` : ''}</Tag></Flex>
                    <StepList steps={s[b]} place={{ parent: s.id, branch: b }} props={props} />
                  </div>
                </Col>
              ))}
            </Row>
          )}
          <Slot place={place} index={i + 1} dragging={props.dragging} onDrop={props.onDrop} onAdd={props.onAdd} />
        </div>
      ))}
      <Flex justify="center"><Typography.Text type="secondary" style={{ fontSize: 12 }}>Kết thúc</Typography.Text></Flex>
    </>
  );
}

/** Build a care flow by dragging steps; every change is previewed on today's data. */
export function AutomationBuilder() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [auto, setAuto] = useState<Automation | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editTrigger, setEditTrigger] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const ticket = useRef(0);

  useEffect(() => { get<Automation>(`/api/automations/${id}`).then(setAuto).catch((e) => message.error((e as Error).message)); }, [id, message]);

  const refreshPreview = useCallback((flow: Flow) => {
    const mine = ++ticket.current;
    post<Preview>('/api/automations/preview', { flow, id: Number(id) })
      .then((p) => { if (mine === ticket.current) { setPreview(p); setPreviewError(null); } })
      .catch((e) => { if (mine === ticket.current) setPreviewError((e as Error).message); });
  }, [id]);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => refreshPreview(auto.flow), 400);
    return () => clearTimeout(t);
  }, [auto, refreshPreview]);

  const setFlow = (flow: Flow) => { setAuto((a) => (a ? { ...a, flow } : a)); setDirty(true); };
  const change = (fn: (steps: Step[]) => Step[]) => auto && setFlow({ ...auto.flow, steps: fn(auto.flow.steps) });
  const add = (type: StepType, place: Place, index: number) => { const s = newStep(type); change((steps) => insertAt(steps, place, index, s)); setSelected(s.id); };
  const drop = (d: DragData, place: Place, index: number) => {
    setDragging(false);
    if (d.kind === 'new') add(d.type, place, index);
    else change((steps) => moveStep(steps, d.id, place, index));
  };

  const save = async (status = auto?.status) => {
    if (!auto) return false;
    setBusy(true);
    try { await api('PUT', `/api/automations/${auto.id}`, { name: auto.name, flow: auto.flow, status }); setAuto({ ...auto, status: status! }); setDirty(false); return true; }
    catch (e) { message.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const run = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    try {
      const r = await post<{ enrolled: number; tasks: number; assigns: number; emails: number }>(`/api/automations/${id}/run`);
      message.success(`${nf.format(r.enrolled)} khách vào luồng: ${nf.format(r.tasks + r.assigns)} việc cho sale, ${nf.format(r.emails)} email đã lên lịch (không gửi thật).`);
      refreshPreview(auto!.flow);
    } catch (e) { message.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!auto) return <Skeleton active paragraph={{ rows: 12 }} />;
  const step = selected ? findStep(auto.flow.steps, selected) : null;
  const canvas: CanvasProps = { preview, dragging, selected, setDragging, onSelect: (s) => { setEditTrigger(false); setSelected(s); }, onRemove: (s) => { change((steps) => removeStep(steps, s)); if (selected === s) setSelected(null); }, onDrop: drop, onAdd: add };

  return (
    <>
      <Flex wrap gap={12} align="center" style={{ marginBottom: 20 }}>
        <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Quay lại" onClick={() => navigate('/tu-dong')} />
        <Input value={auto.name} maxLength={120} variant="borderless" onChange={(e) => { setAuto({ ...auto, name: e.target.value }); setDirty(true); }}
          style={{ flex: 1, minWidth: 220, fontSize: 24, fontWeight: 700, paddingInline: 4 }} aria-label="Tên luồng" />
        <Select value={auto.status} style={{ width: 140 }} onChange={(s) => save(s)} options={Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v.label }))} />
        <Button icon={<SaveOutlined />} disabled={!dirty} loading={busy && dirty} onClick={() => save()}>Lưu</Button>
        <Popconfirm title="Chạy luồng ngay?" okText="Chạy" cancelText="Không" onConfirm={run}
          description={<div style={{ maxWidth: 300 }}>{nf.format(preview?.entered ?? 0)} khách vào luồng. Việc cho sale được tạo theo đúng ngày của từng bước. Email chỉ được lên lịch, không gửi thật. Mỗi khách chỉ vào luồng một lần.</div>}>
          <Button type="primary" icon={<PlayCircleOutlined />} loading={busy && !dirty} disabled={!preview?.entered}>Chạy ngay</Button>
        </Popconfirm>
      </Flex>

      <Row gutter={[20, 20]}>
        <Col xs={24} xl={15}>
          <Card styles={{ body: { padding: 16 } }}>
            <Flex wrap gap={8} align="center" style={{ marginBottom: 16 }}>
              <Typography.Text type="secondary">Kéo bước vào luồng:</Typography.Text>
              {PALETTE.map((t) => (
                <div key={t} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ kind: 'new', type: t })); e.dataTransfer.effectAllowed = 'copy'; setDragging(true); }}
                  onDragEnd={() => setDragging(false)} onClick={() => add(t, { parent: null, branch: null }, auto.flow.steps.length)} role="button" tabIndex={0}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 8, border: '1px solid var(--border)', borderLeft: `3px solid ${COLOR[t]}`, cursor: 'grab', background: 'var(--surface)', userSelect: 'none' }}>
                  <span style={{ color: COLOR[t] }}>{ICON[t]}</span>{STEP_LABEL[t]}
                </div>
              ))}
            </Flex>
            <div style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '16px 12px' }}>
              <div role="button" tabIndex={0} onClick={() => { setSelected(null); setEditTrigger(true); }} onKeyDown={(e) => { if (e.key === 'Enter') { setSelected(null); setEditTrigger(true); } }}
                style={{ maxWidth: 380, margin: '0 auto', background: 'var(--accent)', color: '#fff', borderRadius: 12, padding: '10px 14px', cursor: 'pointer' }}>
                <Flex align="center" gap={8}>
                  <ThunderboltOutlined /><b>Khi</b>
                  {preview && <span style={{ marginInlineStart: 'auto', background: 'rgba(255,255,255,.2)', borderRadius: 6, padding: '0 8px', fontSize: 13 }}>{nf.format(preview.entered)} khách</span>}
                </Flex>
                <div style={{ marginTop: 4, fontSize: 14 }}>{condText(auto.flow.trigger, segmentLabel)}</div>
              </div>
              <StepList steps={auto.flow.steps} place={{ parent: null, branch: null }} props={canvas} />
            </div>
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="Xem trước trên dữ liệu hôm nay" style={{ position: 'sticky', top: 84 }}>
            {previewError ? <Alert type="warning" showIcon message={previewError} /> : !preview ? <Skeleton active /> : (
              <Flex vertical gap={16}>
                <Flex gap={24} wrap>
                  <span><b style={{ fontSize: 26 }}>{nf.format(preview.entered)}</b> <Typography.Text type="secondary">khách vào luồng</Typography.Text></span>
                  <span><b style={{ fontSize: 26 }}>{nf.format(preview.actions)}</b> <Typography.Text type="secondary">việc / email</Typography.Text></span>
                </Flex>
                {preview.already > 0 && <Typography.Text type="secondary">{nf.format(preview.already)} khách đã vào luồng ở lần chạy trước, không vào lại.</Typography.Text>}
                {preview.sample.length ? preview.sample.map((m) => (
                  <div key={m.name + m.sale_name} style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <Flex justify="space-between" gap={8}>
                      <Typography.Text strong>{m.name}</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{m.lead_tier ? TIER_TEXT[m.lead_tier] : m.segment ? segmentLabel(m.segment) : ''}</Typography.Text>
                    </Flex>
                    {m.actions.length ? m.actions.map((a, i) => (
                      <div key={i} style={{ fontSize: 13, display: 'flex', gap: 8, marginTop: 4 }}>
                        <Tag style={{ marginInlineEnd: 0, minWidth: 64, textAlign: 'center' }}>Ngày {a.day}</Tag>
                        <span style={{ color: COLOR[a.kind as StepType] }}>{ICON[a.kind as StepType]}</span>
                        <Tooltip title={a.text}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.text}</span></Tooltip>
                      </div>
                    )) : <Typography.Text type="secondary" style={{ fontSize: 13 }}>Không có việc nào</Typography.Text>}
                  </div>
                )) : <EmptyState compact title="Chưa có khách nào khớp điều kiện" />}
              </Flex>
            )}
          </Card>
        </Col>
      </Row>

      <StepEditor step={step} trigger={editTrigger ? auto.flow.trigger : null} onClose={() => { setSelected(null); setEditTrigger(false); }}
        onStep={(s) => change((steps) => updateStep(steps, s.id, s))} onTrigger={(c) => setFlow({ ...auto.flow, trigger: c })} />
    </>
  );
}
