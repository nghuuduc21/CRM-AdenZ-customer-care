// Types mirror src/modules/automations/automation.engine.ts (the web app does not import server code).
export type Tier = 'hot' | 'warm' | 'cold';
export type Condition =
  | { type: 'lead_tier'; tiers: Tier[] }
  | { type: 'segment'; segments: string[] }
  | { type: 'email_engaged' } | { type: 'email_clicked' }
  | { type: 'new_lead'; days: number }
  | { type: 'has_email' } | { type: 'quote_sent' } | { type: 'has_open_lead' };
export type Step =
  | { id: string; type: 'wait'; days: number }
  | { id: string; type: 'email'; subject: string; body: string }
  | { id: string; type: 'task'; title: string }
  | { id: string; type: 'assign'; note: string }
  | { id: string; type: 'if'; cond: Condition; yes: Step[]; no: Step[] };
export type StepType = Step['type'];
export interface Flow { trigger: Condition; steps: Step[] }
export interface Automation { id: number; name: string; status: 'draft' | 'active' | 'paused'; flow: Flow; last_run_at: string | null }
export interface StepStat { reached: number; done: number; skipped: Record<string, number>; yes?: number; no?: number }
export interface Preview {
  entered: number; already: number; actions: number; steps: Record<string, StepStat>;
  sample: { name: string; sale_name: string | null; segment: string | null; lead_tier: Tier | null; actions: { step_id: string; kind: string; day: number; text: string }[] }[];
}

export const STATUS: Record<Automation['status'], { label: string; color: string }> = {
  draft: { label: 'Nháp', color: 'default' }, active: { label: 'Đang bật', color: 'green' }, paused: { label: 'Tạm dừng', color: 'orange' },
};
export const STEP_LABEL: Record<StepType, string> = { wait: 'Chờ', if: 'Nếu', email: 'Gửi email', task: 'Việc cho sale', assign: 'Giao cho sale' };
export const COND_LABEL: Record<Condition['type'], string> = {
  lead_tier: 'Khả năng mua ở mức', segment: 'Thuộc phân khúc', email_engaged: 'Mở hoặc bấm email (30 ngày)', email_clicked: 'Bấm link trong email (30 ngày)',
  new_lead: 'Lead mới tạo trong', has_email: 'Có email', quote_sent: 'Đã có báo giá', has_open_lead: 'Có lead đang mở',
};
export const TIER_TEXT: Record<Tier, string> = { hot: 'Rất tiềm năng', warm: 'Tiềm năng', cold: 'Theo dõi thêm' };

export function condText(c: Condition, segmentLabel: (s: string) => string) {
  if (c.type === 'lead_tier') return `${COND_LABEL[c.type]} ${c.tiers.map((t) => TIER_TEXT[t]).join(', ') || '…'}`;
  if (c.type === 'segment') return `${COND_LABEL[c.type]} ${c.segments.map(segmentLabel).join(', ') || '…'}`;
  if (c.type === 'new_lead') return `${COND_LABEL[c.type]} ${c.days} ngày`;
  return COND_LABEL[c.type];
}

let counter = 0;
const newId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}`;
export function newStep(type: StepType): Step {
  const id = newId();
  if (type === 'wait') return { id, type, days: 3 };
  if (type === 'email') return { id, type, subject: 'AdenZ Travel gửi {ten} gợi ý tour {diem_den}', body: 'Chào {ten},\n\n\n{sale}' };
  if (type === 'task') return { id, type, title: 'Gọi hỏi thăm {ten}' };
  if (type === 'assign') return { id, type, note: 'Khách cần được liên hệ' };
  return { id, type, cond: { type: 'email_engaged' }, yes: [], no: [] };
}
export function defaultCond(type: Condition['type']): Condition {
  if (type === 'lead_tier') return { type, tiers: ['hot'] };
  if (type === 'segment') return { type, segments: ['at_risk'] };
  if (type === 'new_lead') return { type, days: 7 };
  return { type } as Condition;
}

/** Where a list of steps lives: the top level, or one branch of an "if" step. */
export interface Place { parent: string | null; branch: 'yes' | 'no' | null }

const mapLists = (steps: Step[], place: Place, fn: (list: Step[], here: Place) => Step[]): Step[] => {
  const walk = (list: Step[], here: Place): Step[] => fn(list, here).map((s) => (s.type === 'if'
    ? { ...s, yes: walk(s.yes, { parent: s.id, branch: 'yes' }), no: walk(s.no, { parent: s.id, branch: 'no' }) } : s));
  void place;
  return walk(steps, { parent: null, branch: null });
};
const same = (a: Place, b: Place) => a.parent === b.parent && a.branch === b.branch;

export function findStep(steps: Step[], id: string): Step | null {
  for (const s of steps) {
    if (s.id === id) return s;
    if (s.type === 'if') { const f = findStep(s.yes, id) ?? findStep(s.no, id); if (f) return f; }
  }
  return null;
}
export const insertAt = (steps: Step[], place: Place, index: number, step: Step) =>
  mapLists(steps, place, (list, here) => (same(here, place) ? [...list.slice(0, index), step, ...list.slice(index)] : list));
export const removeStep = (steps: Step[], id: string) => mapLists(steps, { parent: null, branch: null }, (list) => list.filter((s) => s.id !== id));
export const updateStep = (steps: Step[], id: string, next: Step) => mapLists(steps, { parent: null, branch: null }, (list) => list.map((s) => (s.id === id ? next : s)));
/** Moving a step into its own branch is refused (it would disappear). */
export function moveStep(steps: Step[], id: string, place: Place, index: number) {
  const step = findStep(steps, id);
  if (!step || (step.type === 'if' && place.parent && (place.parent === id || findStep([step], place.parent)))) return steps;
  // Index is in the list as shown, which still contains the step when moving down within one list.
  let target = index;
  mapLists(steps, place, (list, here) => { if (same(here, place)) { const at = list.findIndex((s) => s.id === id); if (at >= 0 && at < index) target -= 1; } return list; });
  return insertAt(removeStep(steps, id), place, target, step);
}
