import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Card, Col, Row, Skeleton, Table, Tooltip, Typography } from 'antd';
import { AimOutlined, ArrowRightOutlined, ClockCircleOutlined, DatabaseOutlined, FileTextOutlined, PhoneOutlined, RightOutlined, TagOutlined, TeamOutlined } from '@ant-design/icons';
import { useSession } from '../../auth/session';
import { HeroBand, callName, greeting } from '../../components/HeroBand';
import { StatTile } from '../../components/StatTile';
import { get } from '../../api/client';
import { PageIntro } from '../../components/PageIntro';
import { TIER_LABEL, pct, shortVnd } from '../../lib/labels';
import type { SourceRow } from './SourceBars';
import { EmptyState } from '../../components/EmptyState';
import { Person } from '../../components/PersonAvatar';
import { SourceIcon } from '../../components/SourceIcon';

const MIN_SALE_LEADS = 10;
interface SaleRow {
  id: number; name: string; open_leads: number; hot: number; hot_not_contacted: number; expected_revenue: number;
  median_response_minutes: number | null; won_90: number; closed_90: number;
}
interface Overview {
  open_leads: number; hot: number; warm: number; cold: number; expected_revenue: number; hot_not_contacted: number; hot_no_quote: number;
  won: number; lost: number; won_orders_30: number; won_revenue_30: number; by_sale: SaleRow[];
}

const minutes = (m: number | null) => (m === null ? 'Chưa đo' : m < 60 ? `${Math.round(m)} phút` : `${(m / 60).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giờ`);

/** The sales manager's page: what is in the pipeline, what needs attention, how each sale is doing. */
export function OverviewPage() {
  const navigate = useNavigate();
  const { user } = useSession();
  const [data, setData] = useState<Overview | null>(null);
  const [sources, setSources] = useState<SourceRow[] | null>(null);
  useEffect(() => {
    get<Overview>('/api/lead-scoring/overview').then(setData);
    get<{ sources: SourceRow[] }>('/api/lead-scoring/marketing').then((m) => setSources(m.sources)).catch(() => setSources([]));
  }, []);

  if (!data) return <Skeleton active paragraph={{ rows: 10 }} />;
  const closed = data.won + data.lost;
  const compared = data.by_sale.filter((s) => s.open_leads >= MIN_SALE_LEADS);
  const mostUncontacted = [...compared].sort((a, b) => b.hot_not_contacted - a.hot_not_contacted)[0];
  const timed = compared.filter((s) => s.median_response_minutes !== null).sort((a, b) => a.median_response_minutes! - b.median_response_minutes!);
  const fastest = timed[0], slowest = timed[timed.length - 1];
  const attention = [
    data.hot_not_contacted > 0 && { n: data.hot_not_contacted, tone: 'orange' as const, icon: <PhoneOutlined />, text: 'khách rất tiềm năng chưa được liên hệ',
      sub: mostUncontacted?.hot_not_contacted ? `Nhiều nhất: ${mostUncontacted.name} (${mostUncontacted.hot_not_contacted})` : undefined, to: '/khach-tiem-nang?nhom=hot' },
    data.hot_no_quote > 0 && { n: data.hot_no_quote, tone: 'amber' as const, icon: <FileTextOutlined />, text: 'khách rất tiềm năng chưa nhận báo giá', to: '/khach-tiem-nang?nhom=hot' },
    slowest && fastest && slowest !== fastest && slowest.median_response_minutes! > 2 * fastest.median_response_minutes! && {
      n: minutes(slowest.median_response_minutes), tone: 'blue' as const, icon: <ClockCircleOutlined />, text: `${slowest.name} phản hồi khách mới chậm nhất đội`,
      sub: `Nhanh nhất: ${fastest.name}, ${minutes(fastest.median_response_minutes)}`, to: `/hom-nay?sale=${slowest.id}` },
  ].filter(Boolean) as { n: number | string; tone: 'orange' | 'amber' | 'blue'; icon: React.ReactNode; text: string; sub?: string; to: string }[];

  const topSources = [...(sources ?? [])].sort((a, b) => b.leads_180 - a.leads_180).slice(0, 5);
  const maxLeads = Math.max(1, ...topSources.map((r) => r.leads_180));
  const ATTN_PILL = { orange: 'red', amber: 'amber', blue: 'blue' } as const;

  return (
    <>
      <HeroBand title={`${greeting()}${user ? `, ${callName(user.name)}` : ''}!`} />
      <PageIntro id="overview">
        Màn hình này dành cho <b>quản lý kinh doanh</b>: xem đội sale đang có bao nhiêu khách tiềm năng, đã chốt được bao nhiêu,
        và ai cần hỗ trợ. Bấm vào một sale để xem danh sách việc hôm nay của người đó.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><StatTile icon={<TeamOutlined />} label="Khách đang theo đuổi" value={data.open_leads.toLocaleString('vi-VN')} onClick={() => navigate('/khach-tiem-nang')}
          note={`${data.hot} ${TIER_LABEL.hot.toLowerCase()} · ${data.warm} ${TIER_LABEL.warm.toLowerCase()} · ${data.cold} ${TIER_LABEL.cold.toLowerCase()}`} /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile tone="blue" icon={<DatabaseOutlined />} label="Doanh thu dự kiến" value={shortVnd(data.expected_revenue)} note="Giá trị tour × khả năng đặt" /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile tone="orange" icon={<TagOutlined />} label="Đơn chốt 30 ngày qua" value={data.won_orders_30.toLocaleString('vi-VN')} note={`Doanh thu ${shortVnd(data.won_revenue_30)}`} /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile icon={<AimOutlined />} label="Tỷ lệ chốt 90 ngày qua" value={closed ? pct(data.won / closed, 1) : 'Chưa đo'} note={`${data.won} chốt / ${closed} khách đã có kết quả`} /></Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} xl={attention.length ? 13 : 24}>
          <Card style={{ height: '100%' }} title={<span className="care-card-title">Nguồn khách</span>}
            extra={<a className="care-link" href="/marketing" onClick={(e) => { e.preventDefault(); navigate('/marketing'); }}>Chi tiết <ArrowRightOutlined rotate={-45} /></a>}>
            {!sources ? <Skeleton active /> : !topSources.length ? <EmptyState compact art="chart" title="Chưa có lead trong 6 tháng qua" /> : (
              <div className="care-bars" aria-label="Số lead 6 tháng qua theo nguồn">
                {topSources.map((r) => (
                  <div key={r.source_name} className="care-bar-row" title={`${r.leads_180} lead trong 6 tháng qua`}>
                    <SourceIcon name={r.source_name} />
                    <Typography.Text ellipsis style={{ fontSize: 15 }}>{r.source_name}</Typography.Text>
                    <div className="care-bar-track"><div className="care-bar-fill" style={{ width: `${(r.leads_180 / maxLeads) * 100}%`, background: 'var(--chart-bar)' }} /></div>
                    <span className="care-bar-value">{r.leads_180.toLocaleString('vi-VN')}</span>
                  </div>
                ))}
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>Số lead 6 tháng qua</Typography.Text>
              </div>
            )}
          </Card>
        </Col>
        {attention.length > 0 && (
          <Col xs={24} xl={11}>
            <Card style={{ height: '100%' }} title={<span className="care-card-title">Cần chú ý</span>}>
              {attention.map((a) => (
                <button type="button" key={a.text} className="care-attn-row" onClick={() => navigate(a.to)}>
                  <span className={`care-chip ${a.tone === 'orange' ? 'red' : a.tone}`}>{a.icon}</span>
                  <span className="care-attn-row-text">{a.text.charAt(0).toLocaleUpperCase('vi') + a.text.slice(1)}{a.sub && <small>{a.sub}</small>}</span>
                  <span className={`care-pill ${ATTN_PILL[a.tone]}`}>{a.n}</span>
                  <RightOutlined style={{ color: 'var(--muted)' }} />
                </button>
              ))}
            </Card>
          </Col>
        )}
      </Row>

      <Card title={<span className="care-card-title">Hiệu suất đội sale</span>} styles={{ body: { padding: '0 16px 16px' } }}>
        <Table<SaleRow> rowKey="id" pagination={false} scroll={{ x: 900 }} dataSource={compared}
          footer={() => {
            const few = data.by_sale.filter((s) => s.open_leads < MIN_SALE_LEADS);
            return few.length ? <Typography.Text type="secondary" style={{ fontSize: 13 }}>Chưa đủ dữ liệu để so sánh (dưới {MIN_SALE_LEADS} lead đang mở): {few.map((s) => `${s.name} (${s.open_leads})`).join(', ')}</Typography.Text> : null;
          }}
          onRow={(s) => ({ onClick: () => navigate(`/hom-nay?sale=${s.id}`), onKeyDown: (e) => { if (e.key === 'Enter') navigate(`/hom-nay?sale=${s.id}`); }, tabIndex: 0, style: { cursor: 'pointer' }, title: `Xem việc hôm nay của ${s.name}` })}
          columns={[
            { title: 'Nhân viên', dataIndex: 'name', render: (v: string) => <Person name={v} size={40} /> },
            { title: 'Lead đang mở', dataIndex: 'open_leads', align: 'center', className: 'num' },
            { title: 'Rất tiềm năng', dataIndex: 'hot', align: 'center', className: 'num' },
            { title: 'Doanh thu dự kiến', dataIndex: 'expected_revenue', align: 'center', render: shortVnd },
            { title: <Tooltip title="Trung vị thời gian từ khi khách để lại thông tin đến lần liên hệ đầu">Phản hồi</Tooltip>, dataIndex: 'median_response_minutes', align: 'center', render: minutes },
            { title: 'Chốt 90 ngày', key: 'won', width: 230, render: (_, s) => (s.closed_90
              ? <span className="num" title={`${s.won_90}/${s.closed_90} khách đã có kết quả`}>{pct(s.won_90 / s.closed_90, 1)}<span className="care-mini-bar"><i style={{ width: `${(s.won_90 / s.closed_90) * 100}%` }} /></span></span>
              : <Typography.Text type="secondary">Chưa có</Typography.Text>) },
          ]} />
      </Card>
    </>
  );
}
