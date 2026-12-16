import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, validateFlow, TEMPLATES, type Flow, type Member } from '../src/modules/automations/automation.engine.js';

const NOW = new Date('2026-12-15T00:00:00Z');
const member = (over: Partial<Member> = {}): Member => ({
  customer_id: 1, lead_id: 10, name: 'Khách A', sale_id: 5, sale_name: 'Sale B', segment: 'prospect_warm', lead_tier: 'cold',
  lead_created_at: '2026-12-01T00:00:00Z', destination: 'Nhật Bản', has_email: true, email_opt_out: false,
  email_opened_30d: false, email_clicked_30d: false, quote_sent: false, ...over,
});
const nurture = TEMPLATES.find((t) => t.key === 'nurture')!.flow;

test('TC28 | Luồng nuôi dưỡng, khách chưa mở email | Đi nhánh "không": email ngày 0, chờ 3+7 ngày, email thứ hai ngày 10', () => {
  const r = simulate(nurture, [member()], NOW);
  assert.equal(r.entered, 1);
  assert.deepEqual(r.per_member[0]!.actions.map((a) => [a.kind, a.day]), [['email', 0], ['email', 10]]);
  assert.equal(r.per_member[0]!.actions[0]!.text, 'Gợi ý lịch trình Nhật Bản cho bạn');
  assert.deepEqual([r.steps.n3!.yes, r.steps.n3!.no], [0, 1]);
});

test('TC29 | Khách đã mở email | Đi nhánh "có": giao lại cho sale ở ngày 3', () => {
  const r = simulate(nurture, [member({ email_opened_30d: true })], NOW);
  assert.deepEqual(r.per_member[0]!.actions.map((a) => [a.kind, a.day]), [['email', 0], ['assign', 3]]);
});

test('TC30 | Khách không có email, đã từ chối nhận, hoặc chưa có sale | Bỏ qua bước tương ứng và đếm lý do, không gửi', () => {
  const r = simulate(nurture, [member({ has_email: false }), member({ customer_id: 2, email_opt_out: true }), member({ customer_id: 3, sale_id: null, email_opened_30d: true })], NOW);
  assert.deepEqual(r.steps.n1!.skipped, { 'không có email': 1, 'đã từ chối nhận email': 1 });
  assert.deepEqual(r.steps.n4!.skipped, { 'chưa có sale phụ trách': 1 });
  assert.equal(r.steps.n1!.done, 1);
});

test('TC31 | Điều kiện bắt đầu | Chỉ khách khớp mới vào luồng (mức Theo dõi thêm, phân khúc, lead mới trong N ngày)', () => {
  const ms = [member(), member({ customer_id: 2, lead_tier: 'hot' }), member({ customer_id: 3, lead_id: null, lead_tier: null, segment: 'at_risk' })];
  assert.equal(simulate(nurture, ms, NOW).entered, 1);
  assert.equal(simulate({ trigger: { type: 'segment', segments: ['at_risk'] }, steps: [] }, ms, NOW).entered, 1);
  assert.equal(simulate({ trigger: { type: 'new_lead', days: 7 }, steps: [] }, ms, NOW).entered, 0);
  assert.equal(simulate({ trigger: { type: 'new_lead', days: 30 }, steps: [] }, ms, NOW).entered, 2);
});

test('TC32 | Kiểm tra luồng từ trình duyệt | Từ chối bước trùng mã, chờ 0 ngày, email trống, điều kiện thiếu; chấp nhận các luồng mẫu', () => {
  const bad = (f: unknown) => assert.notEqual(validateFlow(f), null);
  bad({ trigger: { type: 'lead_tier', tiers: [] }, steps: [] });
  bad({ trigger: { type: 'has_email' }, steps: [{ id: 'a', type: 'wait', days: 0 }] });
  bad({ trigger: { type: 'has_email' }, steps: [{ id: 'a', type: 'email', subject: '', body: 'x' }] });
  bad({ trigger: { type: 'has_email' }, steps: [{ id: 'a', type: 'task', title: 'x' }, { id: 'a', type: 'task', title: 'y' }] });
  bad({ trigger: { type: 'has_email' }, steps: [{ id: 'a', type: 'if', cond: { type: 'segment', segments: ['nope'] }, yes: [], no: [] }] });
  for (const t of TEMPLATES) assert.equal(validateFlow(t.flow), null, t.key);
  const flow: Flow = { trigger: { type: 'has_email' }, steps: [] };
  assert.equal(validateFlow(flow), null);
});
