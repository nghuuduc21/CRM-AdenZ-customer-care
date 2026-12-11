// Business knowledge shared by the CRM simulator, feature extraction and the UI.
// Prices are typical package prices per passenger (VND); peak months are the
// months in which demand for that destination is highest.

export type Region = 'east_asia' | 'southeast_asia' | 'long_haul' | 'domestic';

export const DESTINATIONS: Record<string, { price: number; peak: number[]; region: Region }> = {
  'Nhật Bản': { price: 32_000_000, peak: [3, 4, 10, 11], region: 'east_asia' },
  'Hàn Quốc': { price: 18_900_000, peak: [3, 4, 10], region: 'east_asia' },
  'Đài Loan': { price: 15_900_000, peak: [2, 3, 11, 12], region: 'east_asia' },
  'Trung Quốc': { price: 16_500_000, peak: [4, 5, 9, 10], region: 'east_asia' },
  'Thái Lan': { price: 9_900_000, peak: [11, 12, 1, 2], region: 'southeast_asia' },
  'Singapore': { price: 12_900_000, peak: [6, 7, 12], region: 'southeast_asia' },
  'Bali': { price: 17_900_000, peak: [6, 7, 8], region: 'southeast_asia' },
  'Úc': { price: 48_900_000, peak: [12, 1, 2], region: 'long_haul' },
  'Châu Âu': { price: 75_900_000, peak: [5, 6, 9], region: 'long_haul' },
  'Dubai': { price: 38_900_000, peak: [11, 12, 1, 2], region: 'long_haul' },
  'Phú Quốc': { price: 6_900_000, peak: [12, 1, 2, 3, 4], region: 'domestic' },
  'Đà Nẵng': { price: 5_900_000, peak: [5, 6, 7, 8], region: 'domestic' },
};

export const REGION_LABEL: Record<Region, string> = {
  east_asia: 'Đông Bắc Á',
  southeast_asia: 'Đông Nam Á',
  long_haul: 'Úc, Âu, Trung Đông',
  domestic: 'Nội địa',
};

// Lead sources as they appear in the CRM, grouped into channels for modelling.
export type SourceGroup = 'referral' | 'returning' | 'website' | 'paid_ads' | 'social' | 'offline';

export const SOURCES: Record<string, SourceGroup> = {
  'Khách cũ giới thiệu': 'referral',
  'Khách quay lại': 'returning',
  'Website': 'website',
  'Facebook Ads': 'paid_ads',
  'Google Ads': 'paid_ads',
  'Zalo OA': 'social',
  'Fanpage': 'social',
  'Hội chợ du lịch': 'offline',
  'Văn phòng': 'offline',
};

export const SOURCE_GROUP_LABEL: Record<SourceGroup, string> = {
  referral: 'được giới thiệu',
  returning: 'khách cũ quay lại',
  website: 'đăng ký trên website',
  paid_ads: 'quảng cáo trả phí',
  social: 'mạng xã hội/Zalo',
  offline: 'văn phòng/hội chợ',
};

export function sourceGroup(source: string | null | undefined): SourceGroup | null {
  if (!source) return null;
  if (SOURCES[source]) return SOURCES[source];
  const s = source.toLocaleLowerCase('vi');
  if (/giới thiệu/.test(s)) return 'referral';
  if (/khách cũ|quay lại/.test(s)) return 'returning';
  if (/website|web/.test(s)) return 'website';
  if (/ads|quảng cáo|google/.test(s)) return 'paid_ads';
  if (/facebook|zalo|fanpage|tiktok/.test(s)) return 'social';
  if (/hội chợ|văn phòng|offline/.test(s)) return 'offline';
  return null;
}

// Outbound activities count as sales effort; inbound ones show the customer engaging.
export const OUTBOUND_ACTIVITY = ['call', 'zalo', 'email', 'meeting', 'quote'];
export const INBOUND_ACTIVITY = ['reply'];

export const LEAD_STATUS = {
  new: { code: 0, title: 'Chưa tiếp nhận' },
  won: { code: 1, title: 'Thành công' },
  lost: { code: 2, title: 'Đã hủy' },
  working: { code: 3, title: 'Đang xử lý' },
} as const;

export const OPEN_LEAD_TITLES = [LEAD_STATUS.new.title, LEAD_STATUS.working.title];
export const WON_ORDER_TITLES = ['Thành công', 'Hoàn tất'];

export const LOST_REASONS = ['Giá cao hơn dự kiến', 'Không phản hồi', 'Đổi kế hoạch', 'Chọn công ty khác', 'Chưa xin được visa/nghỉ phép'];

// Outcome: the lead books within 90 days of being received. Training looks at
// each lead as it stood on these days after arrival (while not yet booked);
// the model card reports the day-7 view, one row per lead.
export const SNAPSHOT_AGES = [1, 3, 7, 14, 30, 60];
export const REPORT_AGE = 7;
export const OUTCOME_DAYS = 90;
