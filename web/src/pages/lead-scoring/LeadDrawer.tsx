import { useCallback, useEffect, useState } from 'react';
import { App, Button, Descriptions, Drawer, Empty, Flex, Grid, Skeleton, Space, Timeline, Typography } from 'antd';
import { BulbOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { TIER_HINT, dateTime, shortVnd, vnd } from '../../lib/labels';
import { ScoreBadge, TierTag, WhyList } from './LeadParts';
import { loadOptions, type LeadDetail, type LeadScore, type Options } from './lead.api';

const responseText = (minutes: number | null) =>
  minutes === null ? 'Chưa liên hệ'
    : minutes < 60 ? `${Math.round(minutes)} phút`
      : minutes < 1440 ? `${(minutes / 60).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giờ`
        : `${Math.round(minutes / 1440)} ngày`;

/** One lead beside the list: score, why, what to do, quick logging (rescored at once), details, timeline. */
export function LeadDrawer({ leadId, onClose, onChanged }: { leadId: number | null; onClose: () => void; onChanged?: () => void }) {
  const screens = Grid.useBreakpoint();
  const { message } = App.useApp();
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (id: number) => setDetail(await get<LeadDetail>(`/api/lead-scoring/leads/${id}`)), []);
  useEffect(() => { loadOptions().then(setOptions).catch(() => undefined); }, []);
  useEffect(() => {
    setDetail(null);
    if (leadId) load(leadId).catch((e) => message.error((e as Error).message));
  }, [leadId, load, message]);

  const log = async (type: string) => {
    if (!leadId) return;
    setBusy(type);
    try {
      const r = await post<{ before: number | null; after: LeadScore | null }>(`/api/lead-scoring/leads/${leadId}/activities`, { type });
      message.success(r.after ? `Đã ghi lại. Khả năng đặt tour ${r.before ?? '–'}% → ${r.after.score}%` : 'Đã ghi lại');
      await load(leadId);
      onChanged?.();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const f = detail?.facts, s = detail?.score;
  return (
    <Drawer open={leadId !== null} onClose={onClose} width={screens.md ? 560 : '100%'} destroyOnClose
      title={f ? <Space wrap>{f.code} · {f.customer_name}{s && <TierTag tier={s.tier} />}</Space> : ' '}>
      {!detail || !f ? <Skeleton active paragraph={{ rows: 10 }} /> : (
        <Space direction="vertical" size={24} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{f.status_title} · {f.sale_name || 'Chưa phân sale'} · nhận {dateTime(f.created_at)}</Typography.Text>

          {s ? (
            <>
              <Flex gap={16} align="center">
                <ScoreBadge score={s.score} tier={s.tier} large />
                <div>
                  <div>Khả năng đặt tour trong 90 ngày: <Typography.Text strong>{s.score}%</Typography.Text></div>
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>{TIER_HINT[s.tier]}</Typography.Text>
                </div>
              </Flex>
              <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
                <Typography.Text strong><BulbOutlined style={{ color: 'var(--accent)', marginInlineEnd: 6 }} />Nên làm</Typography.Text>
                <div style={{ marginTop: 4 }}>{s.next_action}</div>
              </div>
              <div>
                <Typography.Title level={5}>Vì sao được đánh giá như vậy</Typography.Title>
                <WhyList factors={s.factors} />
              </div>
            </>
          ) : <Typography.Text type="secondary">Khách này đã chốt hoặc đã hủy nên không còn đánh giá.</Typography.Text>}

          {f.is_open && options && (
            <div>
              <Typography.Title level={5}>Vừa làm gì với khách? Bấm để ghi lại</Typography.Title>
              <Flex wrap gap={8}>
                {Object.entries(options.activity_types).map(([key, label]) => (
                  <Button key={key} loading={busy === key} disabled={busy !== null && busy !== key} onClick={() => log(key)}>{label}</Button>
                ))}
              </Flex>
            </div>
          )}

          <Descriptions column={1} size="small" items={[
            { key: 'src', label: 'Nguồn', children: f.source_name || '—' },
            { key: 'dest', label: 'Điểm đến', children: f.destination || '—' },
            { key: 'pax', label: 'Số khách', children: f.pax_count ?? '—' },
            { key: 'budget', label: 'Ngân sách/khách', children: vnd(f.budget_per_pax) },
            { key: 'when', label: 'Dự định đi', children: f.months_ahead === null ? '—' : f.months_ahead === 0 ? 'Trong tháng nhận lead' : `Sau ${f.months_ahead} tháng (tháng ${f.travel_month})` },
            { key: 'resp', label: 'Phản hồi lần đầu', children: responseText(f.response_minutes) },
            { key: 'touch', label: 'Chăm sóc', children: `${f.touches} lần · khách phản hồi ${f.replies} lần` },
            { key: 'quote', label: 'Báo giá · hẹn gặp', children: `${f.quote_sent ? 'Đã gửi báo giá' : 'Chưa báo giá'} · ${f.meeting ? 'đã hẹn gặp' : 'chưa hẹn gặp'}` },
            { key: 'mail', label: 'Email', children: f.email_clicked ? 'Đã bấm liên kết' : f.email_opened ? 'Đã mở' : 'Chưa tương tác' },
            { key: 'history', label: 'Lịch sử mua', children: f.prior_orders ? `${f.prior_orders} đơn · ${shortVnd(f.prior_spend)}` : 'Khách mới' },
          ]} />

          <div>
            <Typography.Title level={5}>Dòng thời gian</Typography.Title>
            {detail.timeline.length ? (
              <Timeline items={detail.timeline.map((a) => ({
                children: <><Typography.Text strong>{options?.activity_types[a.activity_type] ?? a.activity_type}</Typography.Text> · {a.title}
                  <div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{dateTime(a.created_at)}{a.sale_name ? ` · ${a.sale_name}` : ''}</Typography.Text></div></>,
              }))} />
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có hoạt động" />}
          </div>
        </Space>
      )}
    </Drawer>
  );
}
