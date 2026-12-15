import { useNavigate } from 'react-router';
import { Button, Card, Col, Flex, Row, Tag, Typography } from 'antd';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { TIER_HINT, TIER_LABEL, type Role } from '../../lib/labels';
import { TierTag } from '../lead-scoring/LeadParts';

const ROLE_TAG: Record<string, { label: string; color: string }> = {
  marketing: { label: 'Marketing', color: 'purple' },
  system: { label: 'Hệ thống', color: 'green' },
  sale: { label: 'Sale', color: 'blue' },
  boss: { label: 'Quản lý', color: 'gold' },
};

const STEPS: { who: string; title: string; text: string; to: string; screen: string; viewAs?: Role }[] = [
  { who: 'marketing', title: 'Thu hút khách', text: 'Quảng cáo, website, Zalo, hội chợ… mang khách để lại thông tin. Mỗi người là một khách tiềm năng (lead) trong CRM.', to: '/marketing', screen: 'Nguồn khách & nuôi dưỡng', viewAs: 'marketing' },
  { who: 'system', title: 'Đánh giá khả năng mua', text: 'Hệ thống học từ hơn 3.000 khách trước đây để ước tính khả năng mỗi khách đặt tour trong 90 ngày, và chia thành ba mức.', to: '/hieu-qua', screen: 'Hiệu quả đánh giá' },
  { who: 'sale', title: 'Liên hệ đúng người trước', text: 'Sale mở "Hôm nay gọi ai": khách chưa ai gọi và khách rất tiềm năng ở trên cùng, kèm lý do và việc nên làm.', to: '/hom-nay', screen: 'Hôm nay gọi ai', viewAs: 'sale' },
  { who: 'sale', title: 'Ghi lại, đánh giá lại ngay', text: 'Gọi, gửi báo giá, hẹn gặp… bấm một nút để ghi lại; khả năng mua của khách được tính lại tức thì.', to: '/pipeline-lead', screen: 'Pipeline', viewAs: 'sale' },
  { who: 'marketing', title: 'Nuôi dưỡng khách chưa sẵn sàng', text: 'Khách "Theo dõi thêm" nhận email theo điểm đến họ quan tâm. Ai mở hoặc bấm email được giao lại cho sale.', to: '/marketing', screen: 'Nguồn khách & nuôi dưỡng', viewAs: 'marketing' },
  { who: 'boss', title: 'Theo dõi và điều chỉnh', text: 'Quản lý xem doanh thu dự kiến, tỷ lệ chốt, sale nào cần hỗ trợ, nguồn nào hiệu quả để chia ngân sách.', to: '/tong-quan', screen: 'Tổng quan kinh doanh', viewAs: 'boss' },
];

/** The whole lead workflow on one page: who does what, and where. */
export function ProcessPage() {
  const navigate = useNavigate();
  const { isAdmin, setViewAs } = useSession();
  const open = (s: (typeof STEPS)[number]) => {
    // The admin presenting the demo switches to that role's screens; other users just open the screen.
    if (isAdmin && s.viewAs && s.viewAs !== 'sale') setViewAs({ role: s.viewAs, saleId: null, saleName: null });
    navigate(s.to);
  };
  return (
    <>
      <PageHeader title="Quy trình chăm sóc khách tiềm năng"
        description="Từ lúc khách để lại thông tin đến lúc đặt tour: ai làm gì, ở màn hình nào" />
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {STEPS.map((s, i) => (
          <Col key={i} xs={24} md={12} xl={8}>
            <Card style={{ height: '100%' }} styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}>
              <Flex align="center" gap={10}>
                <span style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, borderRadius: 16, background: 'var(--accent)', color: '#fff', fontWeight: 700 }}>{i + 1}</span>
                <Typography.Text strong style={{ fontSize: 17 }}>{s.title}</Typography.Text>
                <Tag color={ROLE_TAG[s.who]!.color} style={{ marginInlineStart: 'auto' }}>{ROLE_TAG[s.who]!.label}</Tag>
              </Flex>
              <Typography.Text>{s.text}</Typography.Text>
              <Button style={{ marginTop: 'auto', alignSelf: 'start' }} onClick={() => open(s)}>Mở "{s.screen}"</Button>
            </Card>
          </Col>
        ))}
      </Row>
      <Card title="Ba mức đánh giá khách">
        <Row gutter={[16, 16]}>
          {(['hot', 'warm', 'cold'] as const).map((t) => (
            <Col key={t} xs={24} md={8}>
              <Flex vertical gap={6}><span><TierTag tier={t} /></span><Typography.Text>{TIER_HINT[t]}</Typography.Text></Flex>
            </Col>
          ))}
        </Row>
        <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0 }}>
          Con số % trên mỗi khách là khả năng khách đặt tour trong 90 ngày tới. "{TIER_LABEL.hot}" là khoảng 20% khách có khả năng cao nhất.
        </Typography.Paragraph>
      </Card>
    </>
  );
}
