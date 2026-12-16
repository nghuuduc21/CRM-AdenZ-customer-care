import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkImport, parseCsv, parseDate, templateCsv } from '../src/modules/data-quality/data-quality.import.js';

const NOW = new Date('2026-12-15T00:00:00Z');
const head = 'ma_lead,ngay_tao,trang_thai,ma_khach,nguon,co_sdt,co_email,ngay_phan_hoi,ngay_chot,doanh_thu';

test('TC22 | File có cột họ tên, số điện thoại hoặc email | Từ chối cả file, không nhập dòng nào', () => {
  const r = checkImport('ma_lead,ngay_tao,trang_thai,Họ tên,SĐT\nL1,2026-11-01,Đang xử lý,A,0901234567\n', NOW);
  assert.match(r.blocked ?? '', /ho_ten, sdt/);
  assert.equal(r.rows.length, 0);
});

test('TC23 | Số điện thoại hoặc email gõ lẫn vào cột chữ (nguồn, mã khách…) | Từ chối cả file và chỉ ra dòng, cột', () => {
  const r = checkImport(`${head}\nL1,2026-11-01,Đang xử lý,K1,gọi 0901 234 567,có,không,,,\n`, NOW);
  assert.match(r.blocked ?? '', /Dòng 2, cột nguon/);
  const e = checkImport(`${head}\nL1,2026-11-01,Đang xử lý,a@b.vn,Website,có,không,,,\n`, NOW);
  assert.match(e.blocked ?? '', /cột ma_khach/);
});

test('TC24 | Thiếu cột bắt buộc ngay_tao | Từ chối file, nêu tên cột thiếu', () => {
  assert.match(checkImport('ma_lead,trang_thai\nL1,Đang xử lý\n', NOW).blocked ?? '', /ngay_tao/);
});

test('TC25 | Dòng sai: trạng thái lạ, ngày tương lai, phản hồi trước khi tạo, mã trùng | Loại đúng dòng sai kèm lý do, giữ dòng đúng', () => {
  const r = checkImport([head,
    'L1,2026-11-01 09:00,Đang xử lý,K1,Website,có,có,2026-11-01 09:30,,',
    'L2,2026-11-02,Chờ duyệt,K1,Website,,,,,',
    'L3,2027-02-01,Đang xử lý,,Website,,,,,',
    'L4,2026-11-05 10:00,Đang xử lý,,Website,,,2026-11-05 09:00,,',
    'L1,2026-11-06,Đã hủy,,Website,,,,,',
  ].join('\n'), NOW);
  assert.equal(r.total, 5);
  assert.deepEqual(r.rows.map((x) => x.code), ['L1']);
  assert.deepEqual(r.errors.map((e) => e.line), [3, 4, 5, 6]);
  assert.match(r.errors[0]!.message, /trạng thái/);
  assert.match(r.errors[1]!.message, /tương lai/);
  assert.match(r.errors[2]!.message, /phản hồi trước/);
  assert.match(r.errors[3]!.message, /trùng/);
});

test('TC26 | Định dạng Việt Nam: dấu chấm phẩy, BOM, ngày DD/MM/YYYY, "có/không", số có dấu chấm nghìn | Đọc đúng; giờ tính theo giờ Việt Nam', () => {
  const r = checkImport('\uFEFFma_lead;ngay_tao;trang_thai;co_sdt;ngan_sach;thang_di\nL9;03/11/2026 09:15;đang xử lý;Có;25.000.000;3/2027\n', NOW);
  assert.equal(r.blocked, null);
  const row = r.rows[0]!;
  assert.equal(row.created_at, '2026-11-03T02:15:00.000Z');
  assert.equal(row.status, 'Đang xử lý');
  assert.equal(row.has_phone, true);
  assert.equal(row.budget, 25000000);
  assert.equal(row.travel_month, '2027-03-01');
  assert.equal(parseDate('31/02/2026'), null);
  assert.deepEqual(parseCsv('a,"b, c","d ""e"""\n'), [['a', 'b, c', 'd "e"']]);
});

test('TC27 | Lead Thành công | Có ngày chốt thì dùng, không có thì lấy ngày phản hồi/ngày tạo; file mẫu đọc lại được', () => {
  const r = checkImport(`${head}\nL1,2026-10-01,Thành công,K1,Website,có,có,2026-10-01 10:00,2026-10-20,30000000\nL2,2026-10-01,Đang xử lý,K2,Website,,,,2026-10-20,\n`, NOW);
  assert.equal(r.rows[0]!.won_at, '2026-10-19T17:00:00.000Z');
  assert.equal(r.rows[0]!.revenue, 30000000);
  assert.match(r.errors[0]!.message, /không phải Thành công/);
  const t = checkImport(templateCsv(), NOW);
  assert.equal(t.blocked, null);
  assert.equal(t.rows.length, 1);
});
