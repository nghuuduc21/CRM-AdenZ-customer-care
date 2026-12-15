import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Alert, Button, Card, Col, Flex, Row, Skeleton, Statistic, Table, Typography } from 'antd';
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
const Sub = ({ children }: { children: React.ReactNode }) => <Typography.Text type="secondary" style={{ fontSize: 13 }}>{children}</Typography.Text>;

/** The sales manager's page: what is in the pipeline, what needs attention, how each sale is doing. */
export function OverviewPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<Overview | null>(null);
  const [sources, setSources] = useState<SourceRow[] | null>(null);
  useEffect(() => {
    get<Overview>('/api/lead-scoring/overview').then(setData);
    get<{ sources: SourceRow[] }>('/api/lead-scoring/marketing').then((m) => setSources(m.sources)).catch(() => setSources([]));
  }, []);

  if (!data) return <><PageHeader title="Tổng quan kinh doanh" /><Skeleton active paragraph={{ rows: 10 }} /></>;
  const closed = data.won + data.lost;
  const alerts = [
    data.hot_not_contacted > 0 && { text: `${data.hot_not_contacted} khách rất tiềm năng chưa được liên hệ`, to: '/khach-tiem-nang?nhom=hot' },
    data.hot_no_quote > 0 && { text: `${data.hot_no_quote} khách rất tiềm năng chưa nhận báo giá`, to: '/khach-tiem-nang?nhom=hot' },
  ].filter(Boolean) as { text: string; to: string }[];

  return (
    <>
      <PageHeader title="Tổng quan kinh doanh" />
      <PageIntro id="overview">
        Màn hình này dành cho <b>quản lý kinh doanh</b>: xem đội sale đang có bao nhiêu khách tiềm năng, đã chốt được bao nhiêu,
        và ai cần hỗ trợ. Bấm vào một sale để xem danh sách việc hôm nay của người đó.
      </PageIntro>

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}>
          <Statistic title="Khách đang theo đuổi" value={data.open_leads} />
          <Sub>{data.hot} {TIER_LABEL.hot.toLowerCase()} · {data.warm} {TIER_LABEL.warm.toLowerCase()} · {data.cold} {TIER_LABEL.cold.toLowerCase()}</Sub>
        </Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}>
          <Statistic title="Doanh thu dự kiến" value={shortVnd(data.expected_revenue)} />
          <Sub>Giá trị tour × khả năng đặt của từng khách</Sub>
        </Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}>
          <Statistic title="Đơn chốt 30 ngày qua" value={data.won_orders_30} suffix="đơn" />
          <Sub>Doanh thu {shortVnd(data.won_revenue_30)}</Sub>
        </Card></Col>
        <Col xs={24} sm={12} xl={6}><Card style={{ height: '100%' }}>
          <Statistic title="Tỷ lệ chốt 90 ngày qua" value={closed ? pct(data.won / closed) : 'Chưa đo'} />
          <Sub>{data.won} chốt / {closed} khách đã có kết quả</Sub>
        </Card></Col>
      </Row>

      {alerts.length > 0 && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="Cần chú ý"
          description={<Flex vertical gap={4}>{alerts.map((a) => <span key={a.text}>{a.text} · <a onClick={() => navigate(a.to)}>Xem danh sách</a></span>)}</Flex>} />
      )}

      <Card title="Theo từng sale" style={{ marginBottom: 16 }} styles={{ body: { padding: 0 } }}>
        <Table<SaleRow> className="care-flush" rowKey="id" pagination={false} scroll={{ x: 820 }} dataSource={data.by_sale.filter((s) => s.open_leads >= MIN_SALE_LEADS)}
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
