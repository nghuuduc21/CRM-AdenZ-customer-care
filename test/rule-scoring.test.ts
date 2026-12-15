// Test cases from the report (chapter 5.2) for the rule score and RFM segments.
// Each name reads "TCxx | scenario | expected": `npm run test:bang` turns them into a Pass/Fail table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, type Fact } from '../src/modules/scoring/scoring.service.js';
import { DEFAULT_WEIGHTS } from '../src/modules/scoring/scoring.constants.js';
import { scoreFacts, type StoredModel } from '../src/modules/lead-scoring/lead-scoring.service.js';
import { factsFromInput } from '../src/modules/lead-scoring/lead-scoring.input.js';
import { FEATURES } from '../src/modules/lead-scoring/lead-scoring.features.js';

const NOW = new Date('2026-12-15T00:00:00Z');
const daysBefore = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const isoDay = (n: number) => daysBefore(n).toISOString().slice(0, 10);

/** A prospect with no signals at all; each case switches on only what it tests. */
function prospect(over: Partial<Fact> = {}): Fact {
  return {
    customer_id: '1', email_primary: null, phone_primary: null, source_name: null, sale_id: null, sale_name: null,
    completed_count: 0, last_trip: null, last_order_at: null, total_spend: '0', trip_dates: null, trip_months: null, destinations: null,
    lead_count: 1, lead_status: 'Đang xử lý', status_code: 3, quote_status: null, lead_service: null, lead_source: null,
    lead_updated_at: daysBefore(1), last_activity: null, opened_at: null, clicked_at: null, source_type: null, source_label: null,
    action_source: null, activity_internal: null, quote_count: 0, quote_statuses: null, latest_quote_at: null, ...over,
  };
}
/** A buyer whose last trip was `days` ago with `orders` completed orders. */
function buyer(days: number, orders: number): Fact {
  return prospect({ completed_count: orders, last_trip: isoDay(days), total_spend: '100000000', lead_count: 0, lead_status: null, status_code: null });
}
const rule = (f: Fact) => calculate(f, 1, [], new Map(), DEFAULT_WEIGHTS, NOW);
const rfm = (f: Fact, m: number) => calculate(f, m, [], new Map(), DEFAULT_WEIGHTS, NOW);

test('TC01 | Lead đang xử lý, chưa có tương tác hay báo giá | Chỉ cộng +20 điểm trạng thái, mức nguội', () => {
  const s = rule(prospect());
  assert.equal(s.leadScore, 20);
  assert.equal(s.segment, 'cold');
});

test('TC02 | Lead có báo giá trong quotes_source, trạng thái "Đã tính giá xong" | +20 +15 +10 = 45, mức ấm', () => {
  const s = rule(prospect({ quote_count: 1, quote_statuses: ['Đã tính giá xong'] }));
  assert.equal(s.leadScore, 45);
  assert.equal(s.segment, 'warm');
});

test('TC03 | Hoạt động CRM mới nhưng là tác vụ nội bộ | Không cộng điểm tương tác, ghi rõ lý do', () => {
  const s = rule(prospect({ last_activity: daysBefore(3), activity_internal: true }));
  assert.equal(s.leadScore, 20);
  assert.ok(s.reasons.some((r) => r.includes('nội bộ')));
});

test('TC04 | Tương tác với khách cách 5 / 20 / 120 ngày | Lần lượt +20 / +10 / −20', () => {
  assert.equal(rule(prospect({ last_activity: daysBefore(5), activity_internal: false })).leadScore, 40);
  assert.equal(rule(prospect({ last_activity: daysBefore(20), activity_internal: false })).leadScore, 30);
  assert.equal(rule(prospect({ last_activity: daysBefore(120), activity_internal: false })).leadScore, 0);
});

test('TC05 | Lead đã hủy | Trừ 30 điểm, chặn ở 0, ghi lý do không đưa vào danh sách liên hệ', () => {
  const s = rule(prospect({ lead_status: 'Đã hủy', status_code: 2 }));
  assert.equal(s.leadScore, 0);
  assert.ok(s.reasons.some((r) => r.includes('không đưa vào danh sách cần liên hệ')));
});

test('TC06 | Lead có mọi tín hiệu tốt cùng lúc | Điểm bị chặn ở 100, mức nóng', () => {
  const s = rule(prospect({
    quote_count: 2, quote_statuses: ['Đã tính giá xong'], last_activity: daysBefore(2), activity_internal: false,
    lead_source: 'Khách cũ giới thiệu', email_primary: 'a@example.test', phone_primary: '0900000000',
    opened_at: daysBefore(3), clicked_at: daysBefore(3),
  }));
  assert.equal(s.leadScore, 100);
  assert.equal(s.segment, 'hot');
});

test('TC07 | Khách có đủ số điện thoại và email (lỗi báo cáo nêu ở 4.3) | Cộng +10; thiếu một trong hai thì không cộng', () => {
  assert.equal(rule(prospect({ email_primary: 'a@example.test', phone_primary: '0900000000' })).leadScore, 30);
  assert.equal(rule(prospect({ email_primary: 'a@example.test' })).leadScore, 20);
});

test('TC08 | Chỉ có trạng thái báo giá dạng chữ, không có bản ghi báo giá (lỗi báo cáo nêu ở 4.3) | Cộng +15 như có báo giá', () => {
  assert.equal(rule(prospect({ quote_status: 'Đã gửi báo giá' })).leadScore, 35);
  assert.equal(rule(prospect({ quote_status: 'Đã tính giá xong' })).leadScore, 45);
});

test('TC09 | Có cả bản ghi báo giá và trạng thái báo giá dạng chữ | Không cộng điểm báo giá hai lần', () => {
  assert.equal(rule(prospect({ quote_count: 1, quote_statuses: ['Đã gửi'], quote_status: 'Đã gửi báo giá' })).leadScore, 35);
});

test('TC10 | Nguồn giới thiệu / quảng cáo / không ghi nguồn | Lần lượt +15 / +5 / 0', () => {
  assert.equal(rule(prospect({ lead_source: 'Giới thiệu' })).leadScore, 35);
  assert.equal(rule(prospect({ lead_source: 'Facebook Ads' })).leadScore, 25);
  assert.equal(rule(prospect()).leadScore, 20);
});

test('TC11 | Khách mở và bấm email trong 30 ngày; tương tác email đã quá 30 ngày | +5 và +15; quá 30 ngày không cộng', () => {
  assert.equal(rule(prospect({ opened_at: daysBefore(10), clicked_at: daysBefore(10) })).leadScore, 40);
  assert.equal(rule(prospect({ opened_at: daysBefore(45), clicked_at: daysBefore(45) })).leadScore, 20);
});

test('TC12 | Mã hóa R theo số ngày từ chuyến đi gần nhất | ≤90→5, ≤180→4, ≤365→3, ≤730→2, >730→1', () => {
  const r = (days: number) => rfm(buyer(days, 1), 1).r;
  assert.deepEqual([90, 91, 180, 181, 365, 366, 730, 731].map(r), [5, 4, 4, 3, 3, 2, 2, 1]);
});

test('TC13 | Mã hóa F theo số đơn thành công | 1→1, 2→3, 3→4, từ 4 đơn→5', () => {
  const f = (orders: number) => rfm(buyer(30, orders), 1).f;
  assert.deepEqual([1, 2, 3, 4, 7].map(f), [1, 3, 4, 5, 5]);
});

test('TC14 | Khách chi tiêu cao (M=5) nhưng hơn 2 năm chưa đi (R=1) | Xếp Ngủ đông trước khi xét VIP', () => {
  assert.equal(rfm(buyer(800, 5), 5).segment, 'dormant');
});

test('TC15 | M=5 và (F≥3 hoặc R≥4) | Xếp VIP', () => {
  assert.equal(rfm(buyer(300, 3), 5).segment, 'vip');
  assert.equal(rfm(buyer(30, 1), 5).segment, 'vip');
});

test('TC16 | Các phân khúc còn lại theo thứ tự điều kiện | Trung thành, Khách mới, Cần giữ chân, Mua một lần', () => {
  assert.equal(rfm(buyer(200, 2), 3).segment, 'loyal');
  assert.equal(rfm(buyer(30, 1), 2).segment, 'new');
  assert.equal(rfm(buyer(500, 3), 3).segment, 'at_risk');
  assert.equal(rfm(buyer(300, 1), 2).segment, 'one_time');
});

test('TC17 | Khách đã mua thì không có điểm lead; khách chưa mua thì không có R/F/M | Hai trục tách riêng', () => {
  const b = rfm(buyer(30, 2), 3), p = rule(prospect());
  assert.equal(b.leadScore, null);
  assert.equal(b.kind, 'buyer');
  assert.equal(p.r, null);
  assert.equal(p.kind, 'prospect');
});

test('TC18 | Khả năng mua 90 ngày (Logistic Regression) | Là số riêng 0–100 có ngưỡng nóng/ấm/nguội, không thay điểm quy tắc', () => {
  const model: StoredModel = {
    weights: FEATURES.map(() => 0), intercept: 0, means: FEATURES.map(() => 0), scales: FEATURES.map(() => 1),
    features: FEATURES.map((f) => f.key), thresholds: { hot: 0.6, warm: 0.3 }, base_rate: 0.25,
  };
  const s = scoreFacts(model, factsFromInput({ source_name: 'Website', destination: 'Nhật Bản' }));
  assert.ok(s.score >= 0 && s.score <= 100);
  assert.equal(s.score, 50);
  assert.equal(s.tier, 'warm');
});
