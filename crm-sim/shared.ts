export const kinds = [
  'customers',
  'leads',
  'lead-quotes',
  'customer-activities',
  'orders',
  'billings/receipts',
  'products',
] as const;
export type Kind = (typeof kinds)[number];
export const [C, L, Q, A, O, R, P] = kinds;
export const sources = [
  'Khách cũ giới thiệu',
  'Khách quay lại',
  'Website',
  'Facebook Ads',
  'Google Ads',
  'Zalo OA',
  'Fanpage',
  'Hội chợ du lịch',
  'Văn phòng',
];
export const reasons = [
  'Giá cao hơn dự kiến',
  'Không phản hồi',
  'Đổi kế hoạch',
  'Chọn công ty khác',
  'Chưa xin được visa/nghỉ phép',
];
export const destinations = [
  'Nhật Bản',
  'Hàn Quốc',
  'Đài Loan',
  'Trung Quốc',
  'Thái Lan',
  'Singapore',
  'Bali',
  'Úc',
  'Châu Âu',
  'Dubai',
  'Phú Quốc',
  'Đà Nẵng',
];
export const prices = [32, 18.9, 15.9, 16.5, 9.9, 12.9, 17.9, 48.9, 75.9, 38.9, 6.9, 5.9].map((n) =>
  Math.round(n * 1e6),
);
export const groups = ['Khách lẻ', 'Gia đình', 'Doanh nghiệp', 'Đại lý'],
  medals = ['Thường', 'Bạc', 'Vàng', 'Kim cương'];
export const states = ['Chưa tiếp nhận', 'Thành công', 'Đã hủy', 'Đang xử lý'];
export const quotes = ['Xác nhận nhu cầu', 'Đã tính giá xong', 'Đã gửi khách', 'Đã hủy tính giá'];
export const activities: Record<string, string> = {
  call: 'Gọi tư vấn lịch trình',
  zalo: 'Nhắn Zalo',
  email: 'Gửi email',
  meeting: 'Gặp mặt',
  quote: 'Gửi báo giá',
  reply: 'Khách phản hồi',
  note: 'Ghi nhận nhu cầu',
};
export const service: Record<string, string> = {
  tour: 'Tour',
  ticket: 'Vé máy bay',
  hotel: 'Khách sạn',
  visa: 'Thị thực',
};
export const productTypes: Record<string, string> = {
  package: 'Tour trọn gói',
  combo: 'Gói kết hợp',
  visa: 'Thị thực',
  ticket: 'Vé',
};
export const methods = ['Chuyển khoản', 'Tiền mặt', 'Thẻ'];
export const roles: Record<string, string> = {
  sale: 'Nhân viên kinh doanh',
  manager: 'Quản lý',
  admin: 'Quản trị',
};
export const local = (t: number | string | Date) =>
  new Date(+new Date(t) + 25200000).toISOString().slice(0, 16);
export function date(t: number | string | Date) {
  const s = local(t);
  return s.slice(0, 10).split('-').reverse().join('/') + ' ' + s.slice(11);
}
export const vnd = (n?: number | null) => (n == null ? 'Chưa có' : n.toLocaleString('vi-VN') + ' đ');
