import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pilotSize, simulateArms, type Holdout } from '../src/modules/lead-scoring/lead-scoring.simulation.js';

// 400 leads: the model ranks bookers well, the rule score is noise.
const rows: Holdout = Array.from({ length: 400 }, (_, i) => {
  const booked = i % 4 === 0 ? 1 : 0;
  return [booked ? 0.6 + (i % 7) / 100 : (i % 50) / 100, (i * 37) % 100, booked];
});

test('TC19 | Mô phỏng nhóm đối chứng, mô hình xếp tốt hơn quy tắc | Nhóm theo mô hình gặp nhiều người mua hơn, khoảng tin cậy nằm trên 0', () => {
  const [r] = simulateArms(rows, [0.2], 200);
  assert.ok(r!.treatment > r!.control);
  assert.ok(r!.diff.low > 0);
  assert.equal(r!.calls_per_arm, 40);
  assert.ok(Math.abs(r!.random - 0.25) < 1e-9);
});

test('TC20 | Chạy mô phỏng hai lần cùng hạt giống | Cho cùng kết quả (báo cáo không đổi số giữa các lần tạo)', () => {
  assert.deepEqual(simulateArms(rows, [0.1], 50), simulateArms(rows, [0.1], 50));
});

test('TC21 | Cỡ mẫu thử nghiệm thật để phát hiện 43% → 52% | Khoảng 480 lượt gọi mỗi nhóm; chênh lệch bằng 0 thì không đo được', () => {
  const n = pilotSize(0.43, 0.52);
  assert.ok(n > 450 && n < 500, String(n));
  assert.equal(pilotSize(0.3, 0.3), Infinity);
});
