import { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Col, Empty, Row, Skeleton, Table, Tag, Typography } from 'antd';
import { SendOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { daysAgo, pct, type Tier } from '../../lib/labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { ScoreBadge } from '../lead-scoring/LeadParts';
import { MIN_MATURED, SourceBars, type SourceRow } from './SourceBars';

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
      message.success(`Đã giao ${s.customer_name} cho ${r.sale_name}. Khách sẽ hiện ở đầu danh sách "Hôm nay gọi ai" của sale.`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <><PageHeader title="Nguồn khách & nuôi dưỡng" /><Skeleton active paragraph={{ rows: 10 }} /></>;
  const rated = data.sources.filter((r) => r.matured >= MIN_MATURED).map((r) => ({ ...r, rate: r.won / r.matured })).sort((a, b) => b.rate - a.rate);
  const best = rated[0], worst = rated.at(-1);
  const totalNurture = data.nurture.reduce((n, g) => n + g.leads, 0);

  return (
    <>
      <PageHeader title="Nguồn khách & nuôi dưỡng" />
      <PageIntro id="marketing" steps={[
        'Xem nguồn nào mang lại khách đặt tour để phân bổ ngân sách quảng cáo.',
        'Khách ở mức "Theo dõi thêm" chưa sẵn sàng mua: gửi email nuôi dưỡng theo điểm đến họ quan tâm.',
        'Khi khách mở hoặc bấm email, bấm "Giao lại cho sale" để sale liên hệ lúc khách còn quan tâm.',
      ]}>
        Màn hình này dành cho <b>marketing</b>: bạn là người mang khách vào và giữ liên lạc với khách chưa sẵn sàng mua.
      </PageIntro>

      <Card title="Nguồn nào mang lại khách đặt tour" style={{ marginBottom: 16 }}>
        {best && worst && best !== worst && (
          <Typography.Paragraph>
            Khách từ <b>{best.source_name}</b> đặt tour nhiều nhất ({pct(best.rate)}), gấp {(best.rate / worst.rate).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lần
            khách từ <b>{worst.source_name}</b> ({pct(worst.rate)}).
          </Typography.Paragraph>
        )}
        <SourceBars rows={data.sources} />
        <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0, fontSize: 13 }}>
          Tỷ lệ tính trên khách đến từ 3 đến 15 tháng trước, đủ lâu để biết họ có đặt tour hay không. Nguồn có dưới {MIN_MATURED} khách chưa được tính.
        </Typography.Paragraph>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={10}>
          <Card title={`Khách cần nuôi dưỡng · ${totalNurture}`} style={{ height: '100%' }} styles={{ body: { padding: 0 } }}>
            <Table<Nurture> className="care-flush" size="small" rowKey={(r) => r.destination ?? 'none'} pagination={false} dataSource={data.nurture.slice(0, 10)}
              columns={[
                { title: 'Quan tâm', dataIndex: 'destination', render: (v: string | null) => v || 'Chưa rõ' },
                { title: 'Số khách', dataIndex: 'leads', align: 'right' },
                { title: 'Gửi email được', dataIndex: 'emailable', align: 'right' },
                { title: 'Gợi ý nội dung', key: 'idea', render: (_, r) => <Typography.Text type="secondary" style={{ fontSize: 13 }}>Lịch trình mẫu & ưu đãi {r.destination ?? ''}</Typography.Text> },
              ]} />
          </Card>
        </Col>
        <Col xs={24} xl={14}>
          <Card title={<span>Khách đang quan tâm trở lại <Tag color="purple">{data.signals.length}</Tag></span>} style={{ height: '100%' }} styles={{ body: { padding: 0 } }}>
            <Table<Signal> className="care-flush" size="small" rowKey="id" pagination={{ pageSize: 8, hideOnSinglePage: true }} dataSource={data.signals}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có khách nào tương tác lại" /> }}
              columns={[
                { title: 'Khách', key: 'c', render: (_, s) => (
                  <a onClick={() => setPeek(s.id)} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <ScoreBadge score={s.score} tier={s.tier} />
                    <span><Typography.Text strong>{s.customer_name}</Typography.Text><br /><Typography.Text type="secondary" style={{ fontSize: 13 }}>{s.destination} · {s.sale_name}</Typography.Text></span>
                  </a>
                ) },
                { title: 'Tín hiệu', key: 's', render: (_, s) => <span>{s.clicked ? 'Bấm link email' : 'Mở email'}<br /><Typography.Text type="secondary" style={{ fontSize: 13 }}>{daysAgo(s.last_at)}</Typography.Text></span> },
                { title: '', key: 'a', align: 'right', render: (_, s) => canHandOff
                  ? <Button size="small" type="primary" icon={<SendOutlined />} loading={busy === s.id} disabled={busy !== null} onClick={() => handOff(s)}>Giao lại cho sale</Button>
                  : null },
              ]} />
          </Card>
        </Col>
      </Row>
      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} onChanged={load} />
    </>
  );
}
