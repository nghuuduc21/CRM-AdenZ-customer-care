// Care automation flows: a trigger, then steps (wait, if/else, email, task, hand to sale).
// Pure: walks each customer through the flow on today's data and says what would happen when.
// Emails are never sent from here; they are scheduled actions shown as a preview.

export type Tier = 'hot' | 'warm' | 'cold';
export const SEGMENT_KEYS = ['vip', 'loyal', 'new', 'one_time', 'at_risk', 'dormant', 'prospect_hot', 'prospect_warm', 'prospect_cold'] as const;

export type Condition =
  | { type: 'lead_tier'; tiers: Tier[] }
  | { type: 'segment'; segments: string[] }
  | { type: 'email_engaged' }
  | { type: 'email_clicked' }
  | { type: 'new_lead'; days: number }
  | { type: 'has_email' }
  | { type: 'quote_sent' }
  | { type: 'has_open_lead' };

export type Step =
  | { id: string; type: 'wait'; days: number }
  | { id: string; type: 'email'; subject: string; body: string }
  | { id: string; type: 'task'; title: string }
  | { id: string; type: 'assign'; note: string }
  | { id: string; type: 'if'; cond: Condition; yes: Step[]; no: Step[] };

export interface Flow { trigger: Condition; steps: Step[] }

/** What the flow needs to know about one customer (with their latest open lead, if any). */
export interface Member {
  customer_id: number; lead_id: number | null; name: string; sale_id: number | null; sale_name: string | null;
  segment: string | null; lead_tier: Tier | null; lead_created_at: string | null; destination: string | null;
  has_email: boolean; email_opt_out: boolean; email_opened_30d: boolean; email_clicked_30d: boolean; quote_sent: boolean;
}

export interface Action { step_id: string; kind: 'email' | 'task' | 'assign'; day: number; text: string }
export interface StepStat { reached: number; done: number; skipped: Record<string, number>; yes?: number; no?: number }
export interface Simulation { entered: number; steps: Record<string, StepStat>; actions: number; per_member: { member: Member; actions: Action[] }[] }

export function matches(c: Condition, m: Member, now: Date): boolean {
  switch (c.type) {
    case 'lead_tier': return m.lead_id !== null && m.lead_tier !== null && c.tiers.includes(m.lead_tier);
    case 'segment': return m.segment !== null && c.segments.includes(m.segment);
    case 'email_engaged': return m.email_opened_30d || m.email_clicked_30d;
    case 'email_clicked': return m.email_clicked_30d;
    case 'new_lead': return m.lead_id !== null && m.lead_created_at !== null && now.getTime() - new Date(m.lead_created_at).getTime() <= c.days * 86_400_000;
    case 'has_email': return m.has_email;
    case 'quote_sent': return m.quote_sent;
    case 'has_open_lead': return m.lead_id !== null;
  }
}

/** {ten}, {diem_den}, {sale} in subject/body. */
export const render = (text: string, m: Member) =>
  text.replace(/\{ten\}/g, m.name).replace(/\{diem_den\}/g, m.destination ?? 'điểm đến bạn quan tâm').replace(/\{sale\}/g, m.sale_name ?? 'AdenZ Travel');

export function simulate(flow: Flow, members: Member[], now = new Date()): Simulation {
  const steps: Record<string, StepStat> = {};
  const stat = (id: string) => (steps[id] ??= { reached: 0, done: 0, skipped: {} });
  const skip = (s: StepStat, why: string) => { s.skipped[why] = (s.skipped[why] ?? 0) + 1; };
  const per_member: Simulation['per_member'] = [];
  let actions = 0;

  const walk = (list: Step[], m: Member, day: number, out: Action[]): number => {
    for (const step of list) {
      const s = stat(step.id);
      s.reached += 1;
      if (step.type === 'wait') { day += step.days; s.done += 1; continue; }
      if (step.type === 'if') {
        const yes = matches(step.cond, m, now);
        s.yes = (s.yes ?? 0) + (yes ? 1 : 0); s.no = (s.no ?? 0) + (yes ? 0 : 1); s.done += 1;
        day = walk(yes ? step.yes : step.no, m, day, out);
        continue;
      }
      if (step.type === 'email') {
        if (!m.has_email) { skip(s, 'không có email'); continue; }
        if (m.email_opt_out) { skip(s, 'đã từ chối nhận email'); continue; }
        out.push({ step_id: step.id, kind: 'email', day, text: render(step.subject, m) });
      } else {
        if (!m.sale_id) { skip(s, 'chưa có sale phụ trách'); continue; }
        if (step.type === 'assign' && !m.lead_id) { skip(s, 'không có lead đang mở'); continue; }
        out.push({ step_id: step.id, kind: step.type, day, text: render(step.type === 'task' ? step.title : step.note, m) });
      }
      s.done += 1;
    }
    return day;
  };

  for (const m of members) {
    if (!matches(flow.trigger, m, now)) continue;
    const out: Action[] = [];
    walk(flow.steps, m, 0, out);
    actions += out.length;
    per_member.push({ member: m, actions: out });
  }
  return { entered: per_member.length, steps, actions, per_member };
}

/** Rejects malformed flows from the browser; returns a message or null. */
export function validateFlow(flow: unknown): string | null {
  const f = flow as Flow;
  if (!f || typeof f !== 'object' || !f.trigger || !Array.isArray(f.steps)) return 'Luồng không hợp lệ.';
  const ids = new Set<string>();
  let count = 0;
  const condOk = (c: Condition) => {
    if (!c || typeof c !== 'object') return false;
    if (c.type === 'lead_tier') return Array.isArray(c.tiers) && c.tiers.length > 0 && c.tiers.every((t) => ['hot', 'warm', 'cold'].includes(t));
    if (c.type === 'segment') return Array.isArray(c.segments) && c.segments.length > 0 && c.segments.every((s) => (SEGMENT_KEYS as readonly string[]).includes(s));
    if (c.type === 'new_lead') return Number.isInteger(c.days) && c.days >= 1 && c.days <= 365;
    return ['email_engaged', 'email_clicked', 'has_email', 'quote_sent', 'has_open_lead'].includes(c.type);
  };
  const check = (list: Step[], depth: number): string | null => {
    if (!Array.isArray(list)) return 'Luồng không hợp lệ.';
    if (depth > 4) return 'Tối đa 4 tầng rẽ nhánh.';
    for (const s of list) {
      count += 1;
      if (count > 40) return 'Tối đa 40 bước trong một luồng.';
      if (!s || typeof s.id !== 'string' || ids.has(s.id)) return 'Mã bước bị trùng hoặc thiếu.';
      ids.add(s.id);
      if (s.type === 'wait') { if (!Number.isInteger(s.days) || s.days < 1 || s.days > 365) return 'Bước Chờ phải từ 1 đến 365 ngày.'; }
      else if (s.type === 'email') { if (!s.subject?.trim() || !s.body?.trim()) return 'Email cần có tiêu đề và nội dung.'; if (s.subject.length > 200 || s.body.length > 5000) return 'Email quá dài.'; }
      else if (s.type === 'task') { if (!s.title?.trim() || s.title.length > 200) return 'Việc cho sale cần có tên (tối đa 200 ký tự).'; }
      else if (s.type === 'assign') { if (typeof s.note !== 'string' || s.note.length > 300) return 'Ghi chú giao khách tối đa 300 ký tự.'; }
      else if (s.type === 'if') { if (!condOk(s.cond)) return 'Điều kiện rẽ nhánh chưa chọn đủ.'; const e = check(s.yes, depth + 1) ?? check(s.no, depth + 1); if (e) return e; }
      else return 'Loại bước không hợp lệ.';
    }
    return null;
  };
  if (!condOk(f.trigger)) return 'Điều kiện bắt đầu chưa chọn đủ.';
  return check(f.steps, 0);
}

/** Ready-made flows matching the report's care plan (section 4.6). */
export const TEMPLATES: { key: string; name: string; description: string; flow: Flow }[] = [
  {
    key: 'nurture', name: 'Nuôi dưỡng khách "Theo dõi thêm"', description: 'Email theo điểm đến; ai mở email được giao lại cho sale',
    flow: { trigger: { type: 'lead_tier', tiers: ['cold'] }, steps: [
      { id: 'n1', type: 'email', subject: 'Gợi ý lịch trình {diem_den} cho bạn', body: 'Chào {ten},\n\nAdenZ Travel gửi bạn vài gợi ý lịch trình {diem_den} được nhiều khách chọn gần đây.\n\n{sale}' },
      { id: 'n2', type: 'wait', days: 3 },
      { id: 'n3', type: 'if', cond: { type: 'email_engaged' },
        yes: [{ id: 'n4', type: 'assign', note: 'Khách mở email nuôi dưỡng: gọi tư vấn lịch trình' }],
        no: [{ id: 'n5', type: 'wait', days: 7 }, { id: 'n6', type: 'email', subject: '{ten} ơi, ưu đãi tour {diem_den} tháng này', body: 'Chào {ten},\n\nƯu đãi tour {diem_den} đang mở đăng ký.\n\n{sale}' }] },
    ] },
  },
  {
    key: 'retain', name: 'Giữ chân khách "Cần giữ chân"', description: 'Sale gọi hỏi thăm trước, email sau',
    flow: { trigger: { type: 'segment', segments: ['at_risk'] }, steps: [
      { id: 'r1', type: 'task', title: 'Gọi hỏi thăm {ten} sau chuyến đi gần nhất' },
      { id: 'r2', type: 'wait', days: 5 },
      { id: 'r3', type: 'email', subject: 'AdenZ Travel nhớ bạn, {ten}', body: 'Chào {ten},\n\nCảm ơn bạn đã đồng hành cùng AdenZ Travel. Chúng tôi có vài hành trình mới muốn giới thiệu.\n\n{sale}' },
    ] },
  },
  {
    key: 'hot', name: 'Ưu tiên khách "Rất tiềm năng"', description: 'Chưa có báo giá thì nhắc sale gửi ngay',
    flow: { trigger: { type: 'lead_tier', tiers: ['hot'] }, steps: [
      { id: 'h1', type: 'if', cond: { type: 'quote_sent' },
        yes: [{ id: 'h2', type: 'task', title: 'Chốt đơn với {ten}: hẹn gặp hoặc giữ chỗ' }],
        no: [{ id: 'h3', type: 'task', title: 'Gửi báo giá {diem_den} cho {ten} trong hôm nay' }] },
    ] },
  },
];
