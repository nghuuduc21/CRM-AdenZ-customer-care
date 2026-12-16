import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { App, Button, Descriptions, Drawer, Flex, Grid, Skeleton, Space, Tag, Timeline, Typography } from 'antd';
import { BulbOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { RULE_TIER_LABEL, TIER_HINT, dateTime, shortVnd, vnd, type Tier } from '../../lib/labels';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { ScoreBadge, TierTag, WhyList } from './LeadParts';
import { loadOptions, versusAverage, type LeadDetail, type LeadScore, type Options } from './lead.api';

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
          {f.customer_id && <CustomerLine id={f.customer_id} />}

          {s ? (
            <>
              <Flex gap={16} align="center">
                <ScoreBadge score={s.score} tier={s.tier} large />
                <div>
                  <div>Khả năng đặt tour trong 90 ngày: <Typography.Text strong>{s.score}%</Typography.Text>{versusAverage(s.score) ? <Typography.Text type="secondary">, {versusAverage(s.score)}</Typography.Text> : null}</div>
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
            ) : <EmptyState compact title="Chưa có hoạt động" />}
          </div>
        </Space>
      )}
    </Drawer>
  );
}

interface CustomerSide { segment: string; kind: string; r: number | null; f: number | null; m: number | null; rule_score: number | null; rule_tier: Tier | null; orders: number | null; total_spend: number }

/** The customer's other two numbers (RFM segment or rule score), so a sale sees a VIP without changing screens. */
function CustomerLine({ id }: { id: number }) {
  const navigate = useNavigate();
  const [c, setC] = useState<CustomerSide | null>(null);
  useEffect(() => { let live = true; get<CustomerSide[]>(`/api/scoring/customers?id=${id}`).then((r) => { if (live) setC(r[0] ?? null); }).catch(() => undefined); return () => { live = false; }; }, [id]);
  if (!c) return null;
  const label = SEGMENT_LABEL[c.segment];
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography.Text type="secondary">Khách hàng:</Typography.Text>
      {label && <Tag color={label.color} style={{ marginInlineEnd: 0 }}>{label.label}</Tag>}
      <Typography.Text>{c.kind === 'buyer'
        ? `R${c.r} · F${c.f} · M${c.m} · ${c.orders} đơn, ${shortVnd(c.total_spend)}`
        : c.rule_score !== null ? `Điểm quy tắc ${c.rule_score}/100 (${c.rule_tier ? RULE_TIER_LABEL[c.rule_tier] : ''})` : 'Chưa mua'}</Typography.Text>
      <a style={{ marginInlineStart: 'auto' }} onClick={() => navigate(`/phan-khuc?khach=${id}`)}>Xem phân khúc</a>
    </div>
  );
}
