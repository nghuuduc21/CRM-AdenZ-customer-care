import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Col, Pagination, Row, Skeleton, Tooltip, Typography } from 'antd';
import { AimOutlined, ArrowRightOutlined, EnvironmentOutlined, LinkOutlined, MailOutlined, NotificationOutlined, TeamOutlined } from '@ant-design/icons';
import { PersonAvatar } from '../../components/PersonAvatar';
import { DestinationArt } from '../../components/DestinationArt';
import { SourceIcon, sourceStyle } from '../../components/SourceIcon';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { TIER_LABEL, daysAgo, pct, shortVnd, type Tier } from '../../lib/labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { MIN_MATURED, type SourceRow } from './SourceBars';

interface Nurture { destination: string | null; leads: number; emailable: number }
interface Signal { id: number; code: string; customer_name: string | null; destination: string | null; sale_name: string | null; score: number; tier: Tier; last_at: string; clicked: boolean }
interface MarketingData { sources: SourceRow[]; nurture: Nurture[]; signals: Signal[] }

/** Marketing's page: which channels bring buyers, who to nurture, and who to hand back to sales. */
export function MarketingPage() {
  const { role } = useSession();
  const { message } = App.useApp();
  const [data, setData] = useState<MarketingData | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const canHandOff = role === 'marketing' || role === 'admin';
  const load = useCallback(() => get<MarketingData>('/api/lead-scoring/marketing').then(setData), []);
  useEffect(() => { load(); }, [load]);

  const handOff = async (s: Signal) => {
    setBusy(s.id);
    try {
      const note = s.clicked ? 'Khách bấm vào link trong email nuôi dưỡng.' : 'Khách mở email nuôi dưỡng.';
      const r = await post<{ sale_name: string }>(`/api/lead-scoring/leads/${s.id}/handoff`, { note });
      message.success(`Đã giao ${s.customer_name} cho ${r.sale_name}. Khách sẽ hiện ở đầu màn hình "Hôm nay" của sale.`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const [page, setPage] = useState(1);
  if (!data) return <><PageHeader icon={<NotificationOutlined />} kicker="Marketing dashboard" title="Hiệu quả thu hút khách hàng" /><Skeleton active paragraph={{ rows: 10 }} /></>;
  const rated = data.sources.filter((r) => r.matured >= MIN_MATURED).map((r) => ({ ...r, rate: r.won / r.matured })).sort((a, b) => b.rate - a.rate);
  const best = rated[0], worst = rated.at(-1);
  const totalNurture = data.nurture.reduce((n, g) => n + g.leads, 0);
  const sources = [...data.sources].sort((a, b) => b.leads_180 - a.leads_180);
  const maxLeads = Math.max(1, ...sources.map((r) => r.leads_180));
  const PER = 6, signals = data.signals.slice((page - 1) * PER, page * PER);

  return (
    <>
      <PageHeader icon={<NotificationOutlined />} kicker="Marketing dashboard" title="Hiệu quả thu hút khách hàng" description="Theo dõi các nguồn mang về lead và tỷ lệ đặt tour." />
      <PageIntro id="marketing" steps={[
        'Xem nguồn nào mang lại khách đặt tour để phân bổ ngân sách quảng cáo.',
        'Khách ở mức "Theo dõi thêm" chưa sẵn sàng mua: gửi email nuôi dưỡng theo điểm đến họ quan tâm.',
        'Khi khách mở hoặc bấm email, bấm "Chuyển sale" để sale liên hệ lúc khách còn quan tâm.',
      ]}>
        Màn hình này dành cho <b>marketing</b>: bạn là người mang khách vào và giữ liên lạc với khách chưa sẵn sàng mua.
      </PageIntro>

      <Card style={{ marginBottom: 16 }} styles={{ body: { paddingTop: 8 } }}>
        <div className="care-src-head">
          <span className="care-card-title">Nguồn khách</span>
          <span className="care-src-col"><TeamOutlined /> Số lead</span>
          <span className="care-src-col"><Tooltip title={`Tỷ lệ tính trên khách đến từ 3 đến 15 tháng trước. Nguồn có dưới ${MIN_MATURED} khách chưa được tính.`}><AimOutlined /> Tỷ lệ đặt tour</Tooltip></span>
        </div>
        <div className="care-src-list">
          {sources.map((r) => {
            const st = sourceStyle(r.source_name), rate = r.matured >= MIN_MATURED ? r.won / r.matured : null;
            return (
              <div key={r.source_name} className="care-src-row">
                <SourceIcon name={r.source_name} />
                <Typography.Text ellipsis style={{ fontSize: 16 }}>{r.source_name}</Typography.Text>
                <div className="care-bar-track" title={`${r.leads_180} lead trong 6 tháng qua`}><div className="care-bar-fill" style={{ width: `${(r.leads_180 / maxLeads) * 100}%`, background: st.color }} /></div>
                <span className="care-src-num">{r.leads_180.toLocaleString('vi-VN')}</span>
                <span className="care-src-num">
                  {rate === null ? <Tooltip title={`Mới có ${r.matured} khách đủ lâu để biết kết quả`}><span className="care-pill gray sm">Chưa đủ mẫu</span></Tooltip>
                    : <Tooltip title={`${r.won}/${r.matured} khách đặt tour · doanh thu 12 tháng ${shortVnd(r.revenue_365)}`}><span className="care-pill sm" style={{ background: `color-mix(in srgb, ${st.color} 16%, var(--surface))`, color: 'var(--text)', fontSize: 16 }}>{pct(rate, 1)}</span></Tooltip>}
                </span>
              </div>
            );
          })}
        </div>
        <Typography.Paragraph type="secondary" style={{ marginTop: 14, marginBottom: 0, fontSize: 13 }}>
          Số lead: 6 tháng qua. {best && worst && best !== worst && <>Khách từ <b>{best.source_name}</b> đặt tour nhiều nhất ({pct(best.rate)}), gấp {(best.rate / worst.rate).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lần khách từ <b>{worst.source_name}</b> ({pct(worst.rate)}). </>}
          Tỷ lệ tính trên khách đến từ 3 đến 15 tháng trước; nguồn có dưới {MIN_MATURED} khách chưa được tính.
        </Typography.Paragraph>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card style={{ height: '100%' }}>
            <div className="care-card-intro"><span className="care-chip green lg"><EnvironmentOutlined /></span><div><div className="care-card-title">Điểm đến được quan tâm</div>
              <Typography.Text type="secondary">{totalNurture.toLocaleString('vi-VN')} khách "{TIER_LABEL.cold}" cần nuôi dưỡng, theo điểm đến họ hỏi</Typography.Text></div></div>
            {!data.nurture.length ? <EmptyState compact title="Chưa có khách cần nuôi dưỡng" /> : (
              <div className="care-dest-grid">
                {data.nurture.slice(0, 6).map((r) => (
                  <div key={r.destination ?? 'none'} className="care-dest">
                    <DestinationArt name={r.destination ?? ''} />
                    <div className="care-dest-body">
                      <b>{r.destination || 'Chưa rõ'}</b>
                      <span><TeamOutlined /> {r.leads.toLocaleString('vi-VN')} khách · <MailOutlined /> {r.emailable.toLocaleString('vi-VN')} gửi email được</span>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>Gợi ý: lịch trình mẫu & ưu đãi {r.destination ?? ''}</Typography.Text>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {data.nurture.length > 6 && <Typography.Text type="secondary" style={{ display: 'block', marginTop: 10, fontSize: 13 }}>và {data.nurture.length - 6} điểm đến khác</Typography.Text>}
          </Card>
        </Col>
        <Col xs={24} xl={12}>
          <Card style={{ height: '100%' }}>
            <div className="care-card-intro"><span className="care-chip green lg"><MailOutlined /></span><div><div className="care-card-title">Tín hiệu từ email <span className="care-pill purple sm" style={{ verticalAlign: 3 }}>{data.signals.length}</span></div>
              <Typography.Text type="secondary">Khách đang quan tâm trở lại qua email nuôi dưỡng</Typography.Text></div></div>
            {!data.signals.length ? <EmptyState compact art="flow" title="Chưa có khách nào tương tác lại" /> : (
              <div className="care-signal-list">
                {signals.map((sg) => (
                  <div key={sg.id} className="care-signal">
                    <button type="button" className="care-signal-who" onClick={() => setPeek(sg.id)} aria-label={`Mở chi tiết ${sg.customer_name ?? sg.code}`}>
                      <PersonAvatar name={sg.customer_name} size={40} />
                      <span><b>{sg.customer_name}</b><small>{[sg.destination, sg.sale_name, daysAgo(sg.last_at)].filter(Boolean).join(' · ')}</small></span>
                    </button>
                    <span className={`care-pill sm ${sg.clicked ? 'blue' : 'green'}`}>{sg.clicked ? <><LinkOutlined /> Bấm link</> : <><MailOutlined /> Mở email</>}</span>
                    {canHandOff && <Button className="care-outline-btn" loading={busy === sg.id} disabled={busy !== null} onClick={() => handOff(sg)}>Chuyển sale <ArrowRightOutlined /></Button>}
                  </div>
                ))}
                {data.signals.length > PER && <Pagination size="small" align="end" current={page} pageSize={PER} total={data.signals.length} onChange={setPage} showSizeChanger={false} />}
              </div>
            )}
          </Card>
        </Col>
      </Row>
      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} onChanged={load} />
    </>
  );
}

