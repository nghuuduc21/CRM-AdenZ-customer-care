import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAudience, readyError, render, simulateEngagement, splitAudience, validateCampaign, type Recipient } from '../src/modules/campaigns/campaign.audience.js';

const r = (over: Partial<Recipient> = {}): Recipient => ({ id: 1, name: 'Khách A', sale_name: 'Sale B', segment: 'loyal', lead_tier: 'warm',
  destination: 'Nhật Bản', has_email: true, opted_out: false, recent_marketing: false, ...over });

test('TC33 | Chọn người nhận chiến dịch | Cùng loại điều kiện là "hoặc", khác loại là "và"', () => {
  const all = [r(), r({ id: 2, segment: 'vip' }), r({ id: 3, destination: 'Thái Lan' }), r({ id: 4, segment: 'vip', lead_tier: 'hot' })];
  assert.equal(splitAudience({ segments: ['loyal', 'vip'] }, all).matched, 4);
  assert.equal(splitAudience({ segments: ['loyal', 'vip'], destinations: ['Nhật Bản'] }, all).matched, 3);
  assert.equal(splitAudience({ segments: ['vip'], tiers: ['hot'] }, all).matched, 1);
});

test('TC34 | Khách không nhận email | Loại khách không có email, đã từ chối, vừa nhận quảng cáo trong 7 ngày; đếm từng lý do', () => {
  const s = splitAudience({ destinations: ['Nhật Bản'] }, [r(), r({ id: 2, has_email: false }), r({ id: 3, opted_out: true }), r({ id: 4, recent_marketing: true }), r({ id: 5, opted_out: true, has_email: false })]);
  assert.deepEqual([s.matched, s.eligible.length], [5, 1]);
  assert.deepEqual(s.excluded, { no_email: 2, opted_out: 1, recent: 1 });
});

test('TC35 | Kiểm tra chiến dịch trước khi gửi duyệt | Cần tên, tiêu đề, nội dung và ít nhất một điều kiện; bỏ phân khúc không hợp lệ', () => {
  assert.equal(validateCampaign({ name: ' ' }).error, 'Chiến dịch cần có tên.');
  const v = validateCampaign({ name: 'A', subject: 'Xin chào {ten}', body: 'x', audience: { segments: ['vip', 'khong-co'], tiers: ['hot', 'x'] } });
  assert.equal(v.error, null);
  assert.deepEqual(v.value.audience, { segments: ['vip'], tiers: ['hot'], destinations: [] });
  assert.equal(readyError(v.value), null);
  assert.notEqual(readyError({ ...v.value, audience: cleanAudience({}) }), null);
  assert.notEqual(readyError({ ...v.value, body: '  ' }), null);
  assert.equal(render('Chào {ten}, tour {diem_den} · {sale}', r()), 'Chào Khách A, tour Nhật Bản · Sale B');
});

test('TC36 | Mô phỏng lượt mở/bấm (dữ liệu mô phỏng) | Không đổi giữa các lần chạy; khách hay mở email có tỷ lệ mở cao hơn', () => {
  assert.deepEqual(simulateEngagement(5, 42, { sent: 3, opened: 1, clicked: 0 }), simulateEngagement(5, 42, { sent: 3, opened: 1, clicked: 0 }));
  const rate = (h: { sent: number; opened: number; clicked: number }) => {
    let n = 0; for (let id = 1; id <= 2000; id++) if (simulateEngagement(9, id, h).opened) n++; return n / 2000;
  };
  const keen = rate({ sent: 10, opened: 9, clicked: 3 }), cold = rate({ sent: 10, opened: 0, clicked: 0 });
  assert.ok(keen > 0.6 && cold < 0.15, `${keen} ${cold}`);
  for (let id = 1; id < 200; id++) { const e = simulateEngagement(3, id, { sent: 0, opened: 0, clicked: 0 }); assert.ok(!e.clicked || e.opened); }
});
