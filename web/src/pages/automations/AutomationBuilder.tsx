import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Alert, App, Button, Card, Col, Dropdown, Flex, Input, Popconfirm, Row, Select, Skeleton, Tooltip, Typography } from 'antd';
import {
  ApartmentOutlined, ArrowLeftOutlined, BarChartOutlined, BranchesOutlined, CheckSquareOutlined, ClockCircleOutlined, CloseOutlined, DragOutlined, EditOutlined, InfoCircleOutlined, MailOutlined, PlayCircleOutlined,
  PlusOutlined, SaveOutlined, SendOutlined, TeamOutlined, UserSwitchOutlined,
} from '@ant-design/icons';
import { PersonAvatar } from '../../components/PersonAvatar';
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
const COLOR: Record<StepType, string> = { wait: '#1d7fe0', if: '#f07a2b', email: '#1d5fc8', task: '#7c4ddb', assign: '#0a8a4f' };
const TONE: Record<StepType, string> = { wait: 'blue', if: 'orange', email: 'blue', task: 'purple', assign: 'green' };
const PALETTE: StepType[] = ['wait', 'if', 'email', 'task', 'assign'];
const segmentLabel = (s: string) => SEGMENT_LABEL[s]?.label ?? s;
const nf = new Intl.NumberFormat('vi-VN');

/** The node's headline, as a person would say it: "Chờ 2 ngày", "Khách đã nhận báo giá?". */
function headline(s: Step) {
  if (s.type === 'wait') return `Chờ ${s.days} ngày`;
  if (s.type === 'if') return `${condText(s.cond, segmentLabel)}?`;
  if (s.type === 'email') return s.subject || 'Gửi email';
  if (s.type === 'task') return s.title || 'Giao việc';
  return 'Giao lại cho sale';
}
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
function Slot({ place, index, dragging, onDrop, onAdd, last }: { place: Place; index: number; dragging: boolean; onDrop: (d: DragData, p: Place, i: number) => void; onAdd: (t: StepType, p: Place, i: number) => void; last?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div className={`flow-slot${dragging ? ' dragging' : ''}${last ? ' last' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const raw = e.dataTransfer.getData(DRAG_MIME); if (raw) onDrop(JSON.parse(raw) as DragData, place, index); }}>
      <i className="flow-line" aria-hidden />
      {dragging ? <div className={`flow-drop${over ? ' over' : ''}`}>Thả vào đây</div> : (
        <Dropdown trigger={['click']} menu={{ items: PALETTE.map((t) => ({ key: t, icon: ICON[t], label: STEP_LABEL[t] })), onClick: ({ key }) => onAdd(key as StepType, place, index) }}>
          <button type="button" className="flow-plus" aria-label="Thêm bước"><PlusOutlined /></button>
        </Dropdown>
      )}
      {!last && !dragging && <i className="flow-arrow" aria-hidden />}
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
  const on = props.selected === step.id;
  return (
    <div draggable onDragStart={(e: DragEvent) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ kind: 'move', id: step.id })); e.dataTransfer.effectAllowed = 'move'; props.setDragging(true); }}
      onDragEnd={() => props.setDragging(false)} onClick={() => props.onSelect(step.id)} role="button" tabIndex={0} aria-label={`${STEP_LABEL[step.type]}: ${headline(step)}`}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) props.onSelect(step.id); if (e.key === 'Delete' && e.target === e.currentTarget) props.onRemove(step.id); }}
      className={`flow-node${on ? ' on' : ''}`}>
      <Flex align="center" gap={12}>
        <span className={`care-chip ${TONE[step.type]}`} style={{ color: COLOR[step.type] }}>{ICON[step.type]}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="flow-node-title">{headline(step)}</div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{STEP_LABEL[step.type]}{step.type !== 'wait' && step.type !== 'if' && summary(step) !== headline(step) ? ` · ${summary(step)}` : ''}</Typography.Text>
        </div>
        {stat && step.type !== 'if' && <span className="care-pill gray sm">{nf.format(stat.done)} khách</span>}
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label="Xóa bước" onClick={(e) => { e.stopPropagation(); props.onRemove(step.id); }} />
      </Flex>
      {skipped.length > 0 && (
        <Typography.Text type="warning" style={{ display: 'block', marginTop: 6, fontSize: 12 }}>
          Bỏ qua {skipped.map(([why, n]) => `${nf.format(n)} khách ${why}`).join(', ')}
        </Typography.Text>
      )}
    </div>
  );
}

function StepList({ steps, place, props }: { steps: Step[]; place: Place; props: CanvasProps }) {
  return (
    <>
      <Slot place={place} index={0} dragging={props.dragging} onDrop={props.onDrop} onAdd={props.onAdd} last={!steps.length} />
      {steps.map((s, i) => (
        <div key={s.id}>
          <Node step={s} props={props} />
          {s.type === 'if' && (
            <div className="flow-branches">
              {(['yes', 'no'] as const).map((b) => (
                <div key={b} className="flow-branch">
                  <span className={`flow-branch-label ${b}`}>{b === 'yes' ? 'Có' : 'Không'}{props.preview?.steps[s.id] ? ` · ${nf.format(props.preview.steps[s.id]![b] ?? 0)}` : ''}</span>
                  <StepList steps={s[b]} place={{ parent: s.id, branch: b }} props={props} />
                </div>
              ))}
            </div>
          )}
          <Slot place={place} index={i + 1} dragging={props.dragging} onDrop={props.onDrop} onAdd={props.onAdd} last={i === steps.length - 1} />
        </div>
      ))}
    </>
  );
}

/** Total customers reaching each kind of step (from the preview), for the summary tiles. */
function totalsByType(steps: Step[], preview: Preview | null, acc: Partial<Record<StepType, number>> = {}) {
  for (const s of steps) {
    const done = preview?.steps[s.id]?.done ?? 0;
    if (s.type !== 'if' && s.type !== 'wait') acc[s.type] = (acc[s.type] ?? 0) + done;
    if (s.type === 'if') { totalsByType(s.yes, preview, acc); totalsByType(s.no, preview, acc); }
  }
  return acc;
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

  const totals = totalsByType(auto.flow.steps, preview);
  const TILE: { type: StepType; label: string }[] = [{ type: 'assign', label: 'Giao sale' }, { type: 'task', label: 'Giao việc' }, { type: 'email', label: 'Gửi email' }];
  return (
    <>
      <Card styles={{ body: { padding: 0 } }} className="flow-shell">
        <Flex wrap gap={12} align="center" className="flow-toolbar">
          <Button type="text" icon={<ArrowLeftOutlined />} aria-label="Quay lại danh sách" onClick={() => navigate('/tu-dong')} />
          <span className="care-chip green lg"><ApartmentOutlined /></span>
          <Input value={auto.name} maxLength={120} variant="borderless" onChange={(e) => { setAuto({ ...auto, name: e.target.value }); setDirty(true); }}
            suffix={<EditOutlined style={{ color: 'var(--muted)', fontSize: 20 }} />} style={{ flex: '1 1 260px', minWidth: 220, fontSize: 26, fontWeight: 700, paddingInline: 4 }} aria-label="Tên luồng" />
          <Select value={auto.status} style={{ width: 140 }} onChange={(st) => save(st)} aria-label="Trạng thái luồng" options={Object.entries(STATUS).map(([k, v]) => ({ value: k, label: v.label }))} />
          <Popconfirm title="Chạy luồng ngay?" okText="Chạy" cancelText="Không" onConfirm={run}
            description={<div style={{ maxWidth: 300 }}>{nf.format(preview?.entered ?? 0)} khách vào luồng. Việc cho sale được tạo theo đúng ngày của từng bước. Email chỉ được lên lịch, không gửi thật. Mỗi khách chỉ vào luồng một lần.</div>}>
            <Button className="care-outline-btn" icon={<PlayCircleOutlined />} loading={busy && !dirty} disabled={!preview?.entered}>Chạy ngay</Button>
          </Popconfirm>
          <Button type="primary" size="large" icon={<SaveOutlined />} disabled={!dirty} loading={busy && dirty} onClick={() => save()}>Lưu</Button>
        </Flex>

        <Row gutter={0}>
          <Col xs={24} xl={16} className="flow-left">
            <div className="flow-workspace">
              <div className="flow-palette" role="toolbar" aria-label="Kéo bước vào luồng">
                <span className="flow-palette-head" aria-hidden><DragOutlined /></span>
                {PALETTE.map((t) => (
                  <Tooltip key={t} title={`Kéo vào luồng hoặc bấm để thêm vào cuối: ${STEP_LABEL[t]}`} placement="right">
                    <div draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ kind: 'new', type: t })); e.dataTransfer.effectAllowed = 'copy'; setDragging(true); }}
                      onDragEnd={() => setDragging(false)} onClick={() => add(t, { parent: null, branch: null }, auto.flow.steps.length)} role="button" tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') add(t, { parent: null, branch: null }, auto.flow.steps.length); }} className="flow-tool">
                      <span style={{ color: COLOR[t], fontSize: 22 }}>{ICON[t]}</span>
                      <span>{STEP_LABEL[t]}</span>
                    </div>
                  </Tooltip>
                ))}
              </div>
              <div className="flow-canvas">
                <div role="button" tabIndex={0} className="flow-node trigger" onClick={() => { setSelected(null); setEditTrigger(true); }} onKeyDown={(e) => { if (e.key === 'Enter') { setSelected(null); setEditTrigger(true); } }}>
                  <Flex align="center" gap={12}>
                    <span className="care-chip green"><SendOutlined /></span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="flow-node-title">{condText(auto.flow.trigger, segmentLabel)}</div>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>Bắt đầu khi</Typography.Text>
                    </div>
                    {preview && <span className="care-pill green sm">{nf.format(preview.entered)} khách</span>}
                  </Flex>
                </div>
                <StepList steps={auto.flow.steps} place={{ parent: null, branch: null }} props={canvas} />
              </div>
            </div>
          </Col>
          <Col xs={24} xl={8} className="flow-right">
            <div className="care-card-title" style={{ fontSize: 18, marginBottom: 14 }}><BarChartOutlined /> Xem trước trên dữ liệu hôm nay
              <Tooltip title="Mô phỏng trên dữ liệu hiện tại, chưa ghi gì. Bấm Chạy ngay để đưa khách vào luồng."><InfoCircleOutlined style={{ color: 'var(--muted)', fontSize: 16, marginLeft: 'auto' }} /></Tooltip></div>
            {previewError ? <Alert type="warning" showIcon message={previewError} /> : !preview ? <Skeleton active /> : (
              <Flex vertical gap={14}>
                <div className="flow-hero">
                  <span className="care-chip green lg"><TeamOutlined /></span>
                  <div><b className="num">{nf.format(preview.entered)}</b> khách<div style={{ color: 'var(--muted)' }}>Sẽ tham gia quy trình</div></div>
                </div>
                <div className="flow-tiles">
                  {TILE.filter((t) => totals[t.type] !== undefined).map((t) => (
                    <div key={t.type} className="flow-tile"><span className={`care-chip ${TONE[t.type]}`} style={{ color: COLOR[t.type] }}>{ICON[t.type]}</span><b className="num">{nf.format(totals[t.type] ?? 0)}</b><span>{t.label}</span></div>
                  ))}
                  {!TILE.some((t) => totals[t.type] !== undefined) && <div className="flow-tile"><b className="num">{nf.format(preview.actions)}</b><span>việc / email</span></div>}
                </div>
                {preview.already > 0 && <Typography.Text type="secondary">{nf.format(preview.already)} khách đã vào luồng ở lần chạy trước, không vào lại.</Typography.Text>}
                <div style={{ fontWeight: 700, fontSize: 17, borderTop: '1px solid var(--row-line)', paddingTop: 12 }}>Một số khách sẽ được xử lý</div>
                {preview.sample.length ? preview.sample.map((m) => (
                  <div key={m.name + m.sale_name} className="flow-sample">
                    <PersonAvatar name={m.name} size={44} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Flex justify="space-between" gap={8}><Typography.Text strong ellipsis>{m.name}</Typography.Text>
                        <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{m.lead_tier ? TIER_TEXT[m.lead_tier] : m.segment ? segmentLabel(m.segment) : ''}</Typography.Text></Flex>
                      {m.actions.length ? m.actions.slice(0, 3).map((a, i) => (
                        <div key={i} style={{ fontSize: 13, display: 'flex', gap: 6, marginTop: 2, alignItems: 'center' }}>
                          <span style={{ color: COLOR[a.kind as StepType] }}>{ICON[a.kind as StepType]}</span>
                          <Tooltip title={a.text}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{a.text}</span></Tooltip>
                          <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>ngày {a.day}</span>
                        </div>
                      )) : <Typography.Text type="secondary" style={{ fontSize: 13 }}>Không có việc nào</Typography.Text>}
                    </div>
                  </div>
                )) : <EmptyState compact title="Chưa có khách nào khớp điều kiện" />}
              </Flex>
            )}
          </Col>
        </Row>
      </Card>

      <StepEditor step={step} trigger={editTrigger ? auto.flow.trigger : null} onClose={() => { setSelected(null); setEditTrigger(false); }}
        onStep={(s) => change((steps) => updateStep(steps, s.id, s))} onTrigger={(c) => setFlow({ ...auto.flow, trigger: c })} />
    </>
  );
}
