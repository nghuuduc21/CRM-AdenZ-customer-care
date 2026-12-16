/** RFM segments (customers who bought) and rule-score groups (customers who never bought), as shown everywhere. */
export const SEGMENT_LABEL: Record<string, { label: string; color: string }> = {
  vip: { label: 'VIP', color: 'gold' },
  loyal: { label: 'Trung thành', color: 'green' },
  new: { label: 'Khách mới', color: 'cyan' },
  one_time: { label: 'Mua một lần', color: 'blue' },
  at_risk: { label: 'Cần giữ chân', color: 'orange' },
  dormant: { label: 'Ngủ đông', color: 'default' },
  prospect_hot: { label: 'Chưa mua · điểm nóng', color: 'volcano' },
  prospect_warm: { label: 'Chưa mua · điểm ấm', color: 'gold' },
  prospect_cold: { label: 'Chưa mua · điểm nguội', color: 'default' },
};
