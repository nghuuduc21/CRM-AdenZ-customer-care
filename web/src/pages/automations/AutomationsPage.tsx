import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { App, Button, Card, Col, Dropdown, Flex, Popconfirm, Row, Skeleton, Tag, Typography } from 'antd';
import { ApartmentOutlined, DeleteOutlined, PlusOutlined, RobotOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { del, get, post } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { SEGMENT_LABEL } from '../segments/segment.labels';
import { STATUS, condText, type Automation, type Flow } from './automation.model';

interface Row extends Automation { enrolled: number; emails: number; tasks: number; tasks_done: number; updated_at: string }
interface Template { key: string; name: string; description: string; flow: Flow }
const nf = new Intl.NumberFormat('vi-VN');
const segmentLabel = (s: string) => SEGMENT_LABEL[s]?.label ?? s;
const BLANK: Flow = { trigger: { type: 'lead_tier', tiers: ['warm'] }, steps: [] };

/** Care automation flows (marketing, admin). */
export function AutomationsPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const load = useCallback(() => {
    get<Row[]>('/api/automations').then(setRows).catch((e) => { message.error((e as Error).message); setRows([]); });
  }, [message]);
  useEffect(() => { load(); get<Template[]>('/api/automations/templates').then(setTemplates).catch(() => undefined); }, [load]);

  const create = async (name: string, flow: Flow) => {
    try { const r = await post<{ id: number }>('/api/automations', { name, flow }); navigate(`/tu-dong/${r.id}`); }
    catch (e) { message.error((e as Error).message); }
  };
  const remove = async (id: number) => {
    try { await del(`/api/automations/${id}`); load(); } catch (e) { message.error((e as Error).message); }
  };
  const newMenu = {
    items: [{ key: 'blank', label: 'Luồng trống' }, { type: 'divider' as const }, ...templates.map((t) => ({ key: t.key, label: t.name }))],
    onClick: ({ key }: { key: string }) => { const t = templates.find((x) => x.key === key); create(t?.name ?? 'Luồng chăm sóc mới', t?.flow ?? BLANK); },
  };

  return (
    <>
      <PageHeader icon={<RobotOutlined />} title="Luồng chăm sóc tự động" description="Chờ, rẽ nhánh, gửi email và giao việc cho sale theo tình trạng của khách. Email chỉ được lên lịch, không gửi thật."
        extra={<Dropdown menu={newMenu} trigger={['click']}><Button type="primary" size="large" icon={<PlusOutlined />}>Tạo luồng</Button></Dropdown>} />
      <PageIntro>
        Mỗi luồng bắt đầu từ một điều kiện (mức khả năng mua, phân khúc, mở email…) rồi đi qua các bước: chờ, rẽ nhánh, gửi email, tạo việc hoặc giao khách cho sale.
        Kéo thả bước để sắp xếp; số khách ở từng bước được tính lại ngay trên dữ liệu hôm nay. Email chỉ được lên lịch, không gửi thật.
      </PageIntro>
      {!rows ? <Skeleton active paragraph={{ rows: 6 }} /> : rows.length ? (
        <Row gutter={[16, 16]}>
          {rows.map((r) => (
            <Col key={r.id} xs={24} md={12} xxl={8}>
              <Card hoverable onClick={() => navigate(`/tu-dong/${r.id}`)} style={{ height: '100%' }}>
                <Flex justify="space-between" align="center" gap={12}>
                  <span className="care-chip green"><ApartmentOutlined /></span>
                  <Typography.Title level={5} style={{ margin: 0, flex: 1, fontSize: 18 }}>{r.name}</Typography.Title>
                  <Tag color={STATUS[r.status].color} style={{ marginInlineEnd: 0 }}>{STATUS[r.status].label}</Tag>
                </Flex>
                <Typography.Paragraph type="secondary" style={{ margin: '6px 0 12px' }}>
                  <ThunderboltOutlined /> Khi {condText(r.flow.trigger, segmentLabel).toLowerCase()} · {r.flow.steps.length} bước
                </Typography.Paragraph>
                <div className="flow-tiles">
                  <div className="flow-tile"><b className="num">{nf.format(r.enrolled)}</b><span>khách đã vào</span></div>
                  <div className="flow-tile"><b className="num">{nf.format(r.tasks)}</b><span>việc cho sale{r.tasks ? ` · ${nf.format(r.tasks_done)} xong` : ''}</span></div>
                  <div className="flow-tile"><b className="num">{nf.format(r.emails)}</b><span>email đã lên lịch</span></div>
                </div>
                <Flex justify="space-between" align="center" style={{ marginTop: 12 }}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.last_run_at ? `Chạy lần cuối ${new Date(r.last_run_at).toLocaleString('vi-VN')}` : 'Chưa chạy'}</Typography.Text>
                  <span onClick={(e) => e.stopPropagation()}>
                    <Popconfirm title="Xóa luồng này?" description="Việc đã giao cho sale vẫn được giữ lại." okText="Xóa" okButtonProps={{ danger: true }} cancelText="Không" onConfirm={() => remove(r.id)}>
                      <Button type="text" danger size="small" icon={<DeleteOutlined />} aria-label="Xóa luồng" />
                    </Popconfirm>
                  </span>
                </Flex>
              </Card>
            </Col>
          ))}
        </Row>
      ) : (
        <Card>
          <EmptyState art="flow" title="Chưa có luồng chăm sóc nào">
            <Flex wrap gap={12} justify="center">
              {templates.map((t) => (
                <Card key={t.key} size="small" hoverable style={{ width: 260, textAlign: 'left' }} onClick={() => create(t.name, t.flow)}>
                  <Typography.Text strong>{t.name}</Typography.Text>
                  <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0', fontSize: 13 }}>{t.description}</Typography.Paragraph>
                </Card>
              ))}
            </Flex>
          </EmptyState>
        </Card>
      )}
    </>
  );
}
