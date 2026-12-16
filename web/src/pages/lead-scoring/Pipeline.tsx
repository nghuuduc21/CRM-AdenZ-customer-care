import { useCallback, useEffect, useState } from 'react';
import { App, Button, Dropdown, Form, Modal, Select, Skeleton, Typography } from 'antd';
import { HolderOutlined, MoreOutlined, SendOutlined, TeamOutlined } from '@ant-design/icons';
import { Person } from '../../components/PersonAvatar';
import { get, patch } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { useSession } from '../../auth/session';
import type { Tier } from '../../lib/labels';
import { LeadDrawer } from './LeadDrawer';
import { LeadViewSwitch } from './LeadViewSwitch';
import { loadOptions } from './lead.api';

interface Card {
  id: number; code: string; status_title: string; destination: string | null; pax_count: number | null; sale_name: string | null;
  customer_name: string | null; score: number | null; tier: Tier | null; column_total: number;
}

const COLUMNS = [
  { key: 'new', title: 'Chưa tiếp nhận', tone: 'blue' },
  { key: 'working', title: 'Đang xử lý', tone: 'amber' },
  { key: 'won', title: 'Thành công', tone: 'green' },
  { key: 'lost', title: 'Đã hủy', tone: 'red' },
] as const;

/** Leads by status; drag a card to another column to change it. Losing a lead asks for the reason. */
export function PipelinePage() {
  const { message } = App.useApp();
  const { saleId, saleName } = useSession();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [losing, setLosing] = useState<number | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const [form] = Form.useForm<{ reason: string }>();

  const load = useCallback(() => get<Card[]>(`/api/lead-scoring/pipeline${saleId ? `?sale_id=${saleId}` : ''}`).then(setCards), [saleId]);
  useEffect(() => { load(); loadOptions().then((o) => setReasons(o.lost_reasons)).catch(() => undefined); }, [load]);

  const move = async (id: number, status: string, lostReason?: string) => {
    const card = cards?.find((c) => c.id === id);
    if (!card || COLUMNS.find((c) => c.key === status)?.title === card.status_title) return;
    try {
      await patch(`/api/lead-scoring/leads/${id}/status`, { status, ...(lostReason ? { lost_reason: lostReason } : {}) });
      message.success(`${card.code}: đã chuyển sang ${COLUMNS.find((c) => c.key === status)!.title}`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    }
  };

  /** Same path for drag-and-drop and the card menu: losing asks for the reason first. */
  const request = (id: number, status: string) => {
    if (status === 'lost') { form.setFieldsValue({ reason: reasons[0] }); setLosing(id); } else move(id, status);
  };
  const drop = (status: string) => {
    setOver(null);
    if (dragging === null) return;
    const card = cards?.find((c) => c.id === dragging);
    if (card && COLUMNS.find((c) => c.key === status)?.title !== card.status_title) request(dragging, status);
    setDragging(null);
  };

  return (
    <>
      <PageHeader icon={<TeamOutlined />} title="Khách tiềm năng" extra={<LeadViewSwitch value="board" />}
        description={`${saleName ? `Khách của ${saleName}. ` : ''}Kéo thẻ để chuyển trạng thái. Hai cột cuối hiển thị 30 ngày gần nhất.`} />
      <PageIntro id="pipeline">
        Mỗi cột là một giai đoạn làm việc với khách. Kéo thẻ khách sang cột khác khi tình trạng thay đổi (hoặc dùng nút ⋯ trên thẻ); nếu khách không mua nữa, chuyển sang
        "Đã hủy" và chọn lý do. Con số trên thẻ là khả năng đặt tour. Hai cột cuối chỉ hiện khách chốt hoặc hủy trong 30 ngày gần đây.
      </PageIntro>
      {!cards ? <Skeleton active paragraph={{ rows: 10 }} /> : (
        <div className="kanban">
          {COLUMNS.map((col) => {
            const list = cards.filter((c) => c.status_title === col.title), total = list[0]?.column_total ?? 0;
            const source = dragging !== null && cards.find((c) => c.id === dragging)?.status_title === col.title;
            return (
              <section key={col.key} aria-label={`${col.title}: ${total} lead`} className={`kcol ${col.tone}${over === col.key && !source ? ' over' : ''}${dragging !== null && !source ? ' target' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setOver(col.key); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); drop(col.key); }}>
                <header className="kcol-head">
                  <span>{col.title}</span>
                  <span className={`care-pill sm ${col.tone === 'red' ? 'red' : col.tone}`}>{total.toLocaleString('vi-VN')}</span>
                </header>
                <div className="kcol-body">
                  {list.map((c) => (
                    <div key={c.id} className={`kcard${dragging === c.id ? ' dragging' : ''}`} draggable role="button" tabIndex={0} aria-label={`${c.customer_name ?? c.code}, ${c.code}, ${col.title}`}
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); e.dataTransfer.effectAllowed = 'move'; setDragging(c.id); }} onDragEnd={() => { setDragging(null); setOver(null); }}
                      onClick={() => setPeek(c.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setPeek(c.id); }}>
                      <div className="kcard-top">
                        <HolderOutlined className="kcard-grip" aria-hidden />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <Typography.Text strong style={{ display: 'block', fontSize: 16, lineHeight: 1.3 }}>{c.customer_name || '—'}</Typography.Text>
                          <Typography.Text type="secondary" style={{ fontSize: 13 }}>{c.code}</Typography.Text>
                        </div>
                        {c.score !== null ? <span className={`lead-score ${c.tier ?? 'none'} pill`} title={`Khả năng đặt tour trong 90 ngày: ${c.score}%`}>{c.score}%</span>
                          : <span className="lead-score none pill" title="Chưa đánh giá">–</span>}
                        <Dropdown trigger={['click']} menu={{
                          items: [{ key: 'h', type: 'group', label: 'Chuyển sang' }, ...COLUMNS.filter((t) => t.title !== c.status_title).map((t) => ({ key: t.key, label: t.title }))],
                          onClick: ({ key, domEvent }) => { domEvent.stopPropagation(); request(c.id, key); },
                        }}>
                          <Button size="small" type="text" icon={<MoreOutlined />} aria-label={`Chuyển trạng thái ${c.code}`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} />
                        </Dropdown>
                      </div>
                      <div className="kcard-meta"><SendOutlined rotate={-30} /> {[c.destination, c.pax_count ? `${c.pax_count} khách` : null].filter(Boolean).join(' · ') || '—'}</div>
                      <div className="kcard-sale"><Person name={c.sale_name} size={30} /></div>
                    </div>
                  ))}
                  {!list.length && <div className="kcol-empty">{dragging !== null && !source ? 'Thả thẻ vào đây' : 'Chưa có lead'}</div>}
                  {total > list.length && <Typography.Text type="secondary" style={{ display: 'block', padding: '10px 4px 0', fontSize: 13 }}>và {(total - list.length).toLocaleString('vi-VN')} lead khác</Typography.Text>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal open={losing !== null} title="Lý do hủy lead" okText="Xác nhận" cancelText="Hủy" destroyOnClose
        onCancel={() => setLosing(null)} onOk={async () => { const { reason } = await form.validateFields(); const id = losing!; setLosing(null); await move(id, 'lost', reason); }}>
        <Form form={form} layout="vertical">
          <Form.Item name="reason" label="Lý do" rules={[{ required: true, message: 'Chọn lý do.' }]}>
            <Select options={reasons.map((r) => ({ value: r, label: r }))} />
          </Form.Item>
        </Form>
      </Modal>

      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} onChanged={load} />
    </>
  );
}
