import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, Card, Col, Row, Skeleton, Table, Typography } from 'antd';
import { ClockCircleOutlined, FileTextOutlined, PercentageOutlined, PhoneOutlined, RiseOutlined, TeamOutlined, TrophyOutlined, WarningOutlined } from '@ant-design/icons';
import { useSession } from '../../auth/session';
import { HeroBand, callName, greeting } from '../../components/HeroBand';
import { StatTile } from '../../components/StatTile';
import { get } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { TIER_LABEL, pct, shortVnd } from '../../lib/labels';
import { SourceBars, type SourceRow } from './SourceBars';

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

  if (!data) return <><PageHeader title="Tổng quan" /><Skeleton active paragraph={{ rows: 10 }} /></>;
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

  return (
    <>
      <HeroBand title={`${greeting()}${user ? `, ${callName(user.name)}` : ''}`}>
        Đội sale đang theo đuổi <b>{data.open_leads} khách</b>, trong đó <b>{data.hot} khách rất tiềm năng</b>.
        30 ngày qua chốt <b>{data.won_orders_30} đơn</b>, doanh thu <b>{shortVnd(data.won_revenue_30)}</b>.
      </HeroBand>
      <PageIntro id="overview">
        Màn hình này dành cho <b>quản lý kinh doanh</b>: xem đội sale đang có bao nhiêu khách tiềm năng, đã chốt được bao nhiêu,
        và ai cần hỗ trợ. Bấm vào một sale để xem danh sách việc hôm nay của người đó.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><StatTile icon={<TeamOutlined />} label="Khách đang theo đuổi" value={data.open_leads} onClick={() => navigate('/khach-tiem-nang')}
          note={`${data.hot} ${TIER_LABEL.hot.toLowerCase()} · ${data.warm} ${TIER_LABEL.warm.toLowerCase()} · ${data.cold} ${TIER_LABEL.cold.toLowerCase()}`} /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile tone="blue" icon={<RiseOutlined />} label="Doanh thu dự kiến" value={shortVnd(data.expected_revenue)} note="Giá trị tour × khả năng đặt" /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile tone="amber" icon={<TrophyOutlined />} label="Đơn chốt 30 ngày qua" value={`${data.won_orders_30} đơn`} note={`Doanh thu ${shortVnd(data.won_revenue_30)}`} /></Col>
        <Col xs={24} sm={12} xl={6}><StatTile tone="gray" icon={<PercentageOutlined />} label="Tỷ lệ chốt 90 ngày qua" value={closed ? pct(data.won / closed) : 'Chưa đo'} note={`${data.won} chốt / ${closed} khách đã có kết quả`} /></Col>
      </Row>

      {attention.length > 0 && (
        <Card title={<span className="care-section-title" style={{ margin: 0 }}><WarningOutlined style={{ color: 'var(--tier-hot)' }} />Cần chú ý</span>} style={{ marginBottom: 16 }}>
          {attention.map((a) => (
            <div key={a.text} className="care-attn">
              <span className={`care-chip sm ${a.tone}`}>{a.icon}</span>
              <span className="care-attn-num">{a.n}</span>
              <div className="care-attn-text">{a.text}{a.sub && <small>{a.sub}</small>}</div>
              <Button onClick={() => navigate(a.to)}>Xem</Button>
            </div>
          ))}
        </Card>
      )}

      <Card title="Theo từng sale" style={{ marginBottom: 16 }} styles={{ body: { padding: 0 } }}>
        <Table<SaleRow> className="care-flush" rowKey="id" pagination={false} scroll={{ x: 820 }} dataSource={compared}
          footer={() => {
            const few = data.by_sale.filter((s) => s.open_leads < MIN_SALE_LEADS);
            return few.length ? <Typography.Text type="secondary" style={{ fontSize: 13 }}>Chưa đủ dữ liệu để so sánh (dưới {MIN_SALE_LEADS} lead đang mở): {few.map((s) => `${s.name} (${s.open_leads})`).join(', ')}</Typography.Text> : null;
          }}
          onRow={(s) => ({ onClick: () => navigate(`/hom-nay?sale=${s.id}`), style: { cursor: 'pointer' } })}
          columns={[
            { title: 'Sale', dataIndex: 'name', render: (v: string) => <Typography.Text strong>{v}</Typography.Text> },
            { title: 'Lead đang mở', dataIndex: 'open_leads', align: 'right', render: (v: number) => `${v} lead` },
            { title: 'Rất tiềm năng', dataIndex: 'hot', align: 'right' },
            { title: 'Doanh thu dự kiến', dataIndex: 'expected_revenue', align: 'right', render: shortVnd },
            { title: 'Phản hồi khách mới sau', dataIndex: 'median_response_minutes', align: 'right', render: minutes },
            { title: 'Chốt 90 ngày', key: 'won', align: 'right', render: (_, s) => (s.closed_90 ? `${s.won_90}/${s.closed_90} · ${pct(s.won_90 / s.closed_90)}` : 'Chưa có') },
            { title: '', key: 'go', align: 'right', render: () => <Button size="small">Xem việc hôm nay</Button> },
          ]} />
      </Card>

      <Card title="Khách đến từ đâu và nguồn nào chốt tốt" extra={<Button onClick={() => navigate('/marketing')}>Chi tiết marketing</Button>}>
        {sources ? <SourceBars rows={sources} /> : <Skeleton active />}
      </Card>
    </>
  );
}
