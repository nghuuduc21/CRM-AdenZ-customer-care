// Reading an anonymised CRM extract (CSV). Pure functions: no database, so every rule is tested.
// A file that carries personal data (names, phone numbers, emails, ID numbers…) is refused as a
// whole: the app only needs to know whether a phone/email exists, never what it is.

export const MAX_ROWS = 5000;
export const STATUSES = ['Chưa tiếp nhận', 'Đang xử lý', 'Thành công', 'Đã hủy'] as const;
export type Status = (typeof STATUSES)[number];

/** Column → meaning, as shown in the template. */
export const COLUMNS: { key: string; required?: boolean; label: string; example: string }[] = [
  { key: 'ma_lead', required: true, label: 'Mã lead (mã nội bộ, không chứa tên khách)', example: 'L-0001' },
  { key: 'ngay_tao', required: true, label: 'Ngày tạo lead: YYYY-MM-DD hoặc DD/MM/YYYY, có thể kèm giờ', example: '2026-11-03 09:15' },
  { key: 'trang_thai', required: true, label: STATUSES.join(' / '), example: 'Đang xử lý' },
  { key: 'ma_khach', label: 'Mã khách đã ẩn danh; cùng mã = cùng khách', example: 'K-0001' },
  { key: 'nguon', label: 'Nguồn khách', example: 'Facebook Ads' },
  { key: 'diem_den', label: 'Điểm đến quan tâm', example: 'Nhật Bản' },
  { key: 'so_khach', label: 'Số khách đi', example: '2' },
  { key: 'ngan_sach', label: 'Ngân sách mỗi khách (đồng)', example: '25000000' },
  { key: 'thang_di', label: 'Tháng dự định đi: YYYY-MM', example: '2027-03' },
  { key: 'ngay_phan_hoi', label: 'Lần đầu sale phản hồi', example: '2026-11-03 10:02' },
  { key: 'bao_gia', label: 'Trạng thái báo giá: Đã gửi báo giá / Đã tính giá xong', example: 'Đã gửi báo giá' },
  { key: 'sale', label: 'Sale phụ trách', example: 'Sale A' },
  { key: 'co_sdt', label: 'Khách có số điện thoại: có / không', example: 'có' },
  { key: 'co_email', label: 'Khách có email: có / không', example: 'không' },
  { key: 'ly_do_huy', label: 'Lý do hủy (khi trạng thái Đã hủy)', example: '' },
  { key: 'ngay_chot', label: 'Ngày chốt đơn (khi Thành công)', example: '' },
  { key: 'doanh_thu', label: 'Giá trị đơn (đồng, khi Thành công)', example: '' },
];
const KNOWN = new Set(COLUMNS.map((c) => c.key));

/** Headers that mean personal data; one of them refuses the file. */
const PERSONAL = ['ho_ten', 'ten', 'ten_khach', 'ten_khach_hang', 'khach_hang', 'name', 'full_name', 'customer_name', 'sdt', 'so_dien_thoai', 'dien_thoai',
  'phone', 'mobile', 'email', 'mail', 'dia_chi', 'address', 'cccd', 'cmnd', 'can_cuoc', 'ngay_sinh', 'birthday', 'passport', 'ho_chieu', 'zalo_id', 'facebook_id'];
const PHONE = /(?:\+?84|0)(?:[\s.-]?\d){8,10}/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
/** Free-text columns checked for a phone number or email typed into them. */
const TEXT_COLUMNS = ['ma_lead', 'ma_khach', 'nguon', 'diem_den', 'sale', 'ly_do_huy', 'bao_gia'];

export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** RFC 4180-style CSV; delimiter "," or ";" taken from the header line; BOM removed. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

/** "2026-11-03", "2026-11-03 09:15", "03/11/2026", "03/11/2026 09:15" → ISO with Vietnam time (+07:00). */
export function parseDate(value: string): string | null {
  const v = value.trim();
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  let y: number, mo: number, d: number, h = 0, mi = 0;
  if (m) { y = +m[1]!; mo = +m[2]!; d = +m[3]!; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); } else {
    m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (!m) return null;
    d = +m[1]!; mo = +m[2]!; y = +m[3]!; h = +(m[4] ?? 0); mi = +(m[5] ?? 0);
  }
  const date = new Date(Date.UTC(y, mo - 1, d, h - 7, mi));
  const back = new Date(date.getTime() + 7 * 3600_000);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59) return null;
  return date.toISOString();
}

const yes = (v: string) => /^(co|yes|y|1|true|x)$/.test(normalize(v));
const statusOf = (v: string) => STATUSES.find((s) => normalize(s) === normalize(v)) ?? null;

export interface ImportRow {
  line: number; code: string; customer_code: string | null; created_at: string; status: Status; source: string | null; destination: string | null;
  pax: number | null; budget: number | null; travel_month: string | null; first_response_at: string | null; quote_status: string | null;
  sale: string | null; has_phone: boolean; has_email: boolean; lost_reason: string | null; won_at: string | null; revenue: number | null;
}
export interface ImportCheck { total: number; rows: ImportRow[]; errors: { line: number; message: string }[]; blocked: string | null; ignored_columns: string[] }

export function checkImport(text: string, now = new Date()): ImportCheck {
  const table = parseCsv(text);
  const empty = (blocked: string): ImportCheck => ({ total: Math.max(0, table.length - 1), rows: [], errors: [], blocked, ignored_columns: [] });
  if (table.length < 2) return empty('File không có dòng dữ liệu nào.');
  const header = table[0]!.map(normalize);
  const personal = header.filter((h) => PERSONAL.includes(h));
  if (personal.length) return empty(`File có cột thông tin cá nhân (${personal.join(', ')}). Hãy xóa các cột này, chỉ giữ cột co_sdt / co_email (có/không), rồi nhập lại.`);
  const missing = COLUMNS.filter((c) => c.required && !header.includes(c.key)).map((c) => c.key);
  if (missing.length) return empty(`Thiếu cột bắt buộc: ${missing.join(', ')}.`);
  if (table.length - 1 > MAX_ROWS) return empty(`File có ${table.length - 1} dòng, tối đa ${MAX_ROWS} dòng mỗi lần nhập.`);

  const rows: ImportRow[] = [], errors: ImportCheck['errors'] = [], seen = new Set<string>();
  for (let i = 1; i < table.length; i += 1) {
    const line = i + 1, cells = table[i]!;
    const get = (key: string) => { const j = header.indexOf(key); return j < 0 ? '' : (cells[j] ?? '').trim(); };
    // Personal data typed into a free-text column refuses the whole file, like a personal column.
    for (const key of TEXT_COLUMNS) {
      const v = get(key);
      if (v && (PHONE.test(v) || EMAIL.test(v))) return empty(`Dòng ${line}, cột ${key} có dạng số điện thoại hoặc email. Hãy ẩn danh dữ liệu rồi nhập lại.`);
    }
    const problems: string[] = [];
    const code = get('ma_lead');
    if (!code) problems.push('thiếu mã lead');
    else if (seen.has(code)) problems.push(`mã lead ${code} bị trùng trong file`);
    const created = parseDate(get('ngay_tao'));
    if (!created) problems.push('ngày tạo không hợp lệ');
    else if (new Date(created) > now) problems.push('ngày tạo ở tương lai');
    const status = statusOf(get('trang_thai'));
    if (!status) problems.push(`trạng thái "${get('trang_thai')}" không thuộc: ${STATUSES.join(', ')}`);
    const number = (key: string, label: string, min: number, max: number, integer = false) => {
      const raw = get(key).replace(/[.\s](?=\d{3}(\D|$))/g, '');
      if (!raw) return null;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) { problems.push(`${label} không hợp lệ`); return null; }
      return n;
    };
    const pax = number('so_khach', 'số khách', 1, 500, true);
    const budget = number('ngan_sach', 'ngân sách', 0, 5e9);
    const revenue = number('doanh_thu', 'giá trị đơn', 0, 1e11);
    let travel: string | null = null;
    if (get('thang_di')) {
      const v = get('thang_di'), iso = v.match(/^(\d{4})-(\d{1,2})$/), vn = v.match(/^(\d{1,2})\/(\d{4})$/);
      const y = Number(iso ? iso[1] : vn?.[2]), mo = Number(iso ? iso[2] : vn?.[1]);
      if (!(y > 2000 && y < 2100 && mo >= 1 && mo <= 12)) problems.push('tháng đi không hợp lệ'); else travel = `${y}-${String(mo).padStart(2, '0')}-01`;
    }
    let response: string | null = null;
    if (get('ngay_phan_hoi')) {
      response = parseDate(get('ngay_phan_hoi'));
      if (!response) problems.push('ngày phản hồi không hợp lệ');
      else if (created && response < created) problems.push('phản hồi trước khi lead được tạo');
    }
    let won: string | null = null;
    if (get('ngay_chot')) {
      won = parseDate(get('ngay_chot'));
      if (!won) problems.push('ngày chốt không hợp lệ');
      else if (created && won < created) problems.push('ngày chốt trước ngày tạo lead');
    }
    if (won && status && status !== 'Thành công') problems.push('có ngày chốt nhưng trạng thái không phải Thành công');
    if (problems.length) { errors.push({ line, message: problems.join('; ') }); continue; }
    seen.add(code);
    rows.push({
      line, code, customer_code: get('ma_khach') || null, created_at: created!, status: status!, source: get('nguon') || null, destination: get('diem_den') || null,
      pax, budget, travel_month: travel, first_response_at: response, quote_status: get('bao_gia') || null, sale: get('sale') || null,
      has_phone: yes(get('co_sdt')), has_email: yes(get('co_email')), lost_reason: get('ly_do_huy') || null,
      won_at: status === 'Thành công' ? won ?? response ?? created! : null, revenue,
    });
  }
  return { total: table.length - 1, rows, errors, blocked: null, ignored_columns: header.filter((h) => h && !KNOWN.has(h)) };
}

/** The template users download: header plus one example row. */
export const templateCsv = () => `﻿${COLUMNS.map((c) => c.key).join(',')}\n${COLUMNS.map((c) => c.example).join(',')}\n`;
