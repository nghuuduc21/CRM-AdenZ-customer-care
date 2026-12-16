import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { App, Button, Descriptions, Drawer, Flex, Grid, Progress, Skeleton, Timeline, Typography } from 'antd';
import { BarChartOutlined, BulbOutlined, CloseOutlined, EditOutlined, HistoryOutlined, ProfileOutlined, QuestionOutlined, UserOutlined } from '@ant-design/icons';
import { PersonAvatar } from '../../components/PersonAvatar';
import { SegmentTag } from '../segments/SegmentTag';
import { get, post } from '../../api/client';
import { RULE_TIER_LABEL, TIER_HINT, dateTime, shortVnd, vnd, type Tier } from '../../lib/labels';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { TierTag, WhyList } from './LeadParts';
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
    <Drawer open={leadId !== null} onClose={onClose} width={screens.md ? 600 : '100%'} destroyOnClose closable={false}
      title={<span style={{ fontSize: 24, fontWeight: 700 }}>Chi tiết lead</span>}
      extra={<Button type="text" size="large" icon={<CloseOutlined style={{ fontSize: 20 }} />} aria-label="Đóng chi tiết lead" onClick={onClose} />}>
      {!detail || !f ? <Skeleton active avatar paragraph={{ rows: 10 }} /> : (
        <div style={{ display: 'grid', gap: 14 }}>
          <Flex gap={18} align="center">
            <PersonAvatar name={f.customer_name} size={80} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.2 }}>{f.customer_name || f.code}</div>
              <Flex gap={8} align="center" wrap style={{ marginTop: 6 }}>
                <Typography.Text type="secondary" style={{ fontSize: 16 }}>{f.code}</Typography.Text>
                <span className={`care-pill sm ${f.is_open ? 'blue' : f.status_title === 'Thành công' ? 'green' : 'gray'}`}>{f.status_title}</span>
                {s && <TierTag tier={s.tier} />}
              </Flex>
              <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}><UserOutlined /> {f.sale_name || 'Chưa phân sale'} · nhận {dateTime(f.created_at)}</Typography.Text>
            </div>
          </Flex>
          {f.customer_id && <CustomerLine id={f.customer_id} />}

          <section className="care-cd-section mint">
            <div className="care-cd-head"><span className="care-chip green"><BarChartOutlined /></span><span className="care-cd-title">Khả năng đặt tour 90 ngày</span></div>
            {s ? (
              <Flex gap={20} align="center" wrap>
                <Progress type="circle" percent={s.score} size={120} strokeWidth={9} strokeColor="var(--chart-bar)" trailColor="var(--chart-track)"
                  format={(v) => <span style={{ fontWeight: 700, fontSize: 28, color: 'var(--text)' }}>{v}%</span>} aria-label={`Khả năng đặt tour ${s.score}%`} />
                <div style={{ flex: 1, minWidth: 200 }}>
                  {versusAverage(s.score) && <div style={{ fontSize: 15 }}>{versusAverage(s.score)}</div>}
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>{TIER_HINT[s.tier]}</Typography.Text>
                </div>
              </Flex>
            ) : <Typography.Text type="secondary" italic>Khách này đã chốt hoặc đã hủy nên không còn đánh giá.</Typography.Text>}
          </section>

          {s && (
            <div className="care-suggest">
              <div className="care-suggest-title"><BulbOutlined /> Nên làm</div>
              <div style={{ fontSize: 15 }}>{s.next_action}</div>
            </div>
          )}
          {s && (
            <section className="care-cd-section">
              <div className="care-cd-head"><span className="care-chip green"><QuestionOutlined /></span><span className="care-cd-title">Vì sao được đánh giá như vậy</span></div>
              <WhyList factors={s.factors} />
            </section>
          )}

          {f.is_open && options && (
            <section className="care-cd-section">
              <div className="care-cd-head"><span className="care-chip green"><EditOutlined /></span><span className="care-cd-title">Ghi nhận hoạt động</span></div>
              <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>Vừa làm gì với khách? Bấm để ghi lại, hệ thống đánh giá lại ngay.</Typography.Text>
              <Flex wrap gap={8}>
                {Object.entries(options.activity_types).map(([key, label]) => (
                  <Button key={key} loading={busy === key} disabled={busy !== null && busy !== key} onClick={() => log(key)}>{label}</Button>
                ))}
              </Flex>
            </section>
          )}

          <section className="care-cd-section">
            <div className="care-cd-head"><span className="care-chip green"><ProfileOutlined /></span><span className="care-cd-title">Nhu cầu và chăm sóc</span></div>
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
          </section>

          <section className="care-cd-section">
            <div className="care-cd-head"><span className="care-chip green"><HistoryOutlined /></span><span className="care-cd-title">Dòng thời gian</span></div>
            {detail.timeline.length ? (
              <Timeline items={detail.timeline.map((a) => ({
                children: <><Typography.Text strong>{options?.activity_types[a.activity_type] ?? a.activity_type}</Typography.Text> · {a.title}
                  <div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{dateTime(a.created_at)}{a.sale_name ? ` · ${a.sale_name}` : ''}</Typography.Text></div></>,
              }))} />
            ) : <EmptyState compact title="Chưa có hoạt động" />}
          </section>
        </div>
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
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography.Text type="secondary">Khách hàng:</Typography.Text>
      {SEGMENT_LABEL[c.segment] && <SegmentTag code={c.segment} />}
      <Typography.Text>{c.kind === 'buyer'
        ? `R${c.r} · F${c.f} · M${c.m} · ${c.orders} đơn, ${shortVnd(c.total_spend)}`
        : c.rule_score !== null ? `Điểm quy tắc ${c.rule_score}/100 (${c.rule_tier ? RULE_TIER_LABEL[c.rule_tier] : ''})` : 'Chưa mua'}</Typography.Text>
      <a className="care-link" style={{ marginInlineStart: 'auto' }} href={`/phan-khuc?khach=${id}`} onClick={(e) => { e.preventDefault(); navigate(`/phan-khuc?khach=${id}`); }}>Xem phân khúc</a>
    </div>
  );
}
