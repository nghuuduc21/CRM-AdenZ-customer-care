import { useCallback, useEffect, useState } from 'react';
import { App, Badge, Flex, Form, Modal, Select, Skeleton, Typography } from 'antd';
import { get, patch } from '../../api/client';
import { PageHeader } from '../../components/PageHeader';
import { PageIntro } from '../../components/PageIntro';
import { useSession } from '../../auth/session';
import type { Tier } from '../../lib/labels';
import { LeadDrawer } from './LeadDrawer';
import { LeadViewSwitch } from './LeadViewSwitch';
import { ScoreBadge } from './LeadParts';
import { loadOptions } from './lead.api';

interface Card {
  id: number; code: string; status_title: string; destination: string | null; pax_count: number | null; sale_name: string | null;
  customer_name: string | null; score: number | null; tier: Tier | null; column_total: number;
}

const COLUMNS = [
  { key: 'new', title: 'Chưa tiếp nhận' },
  { key: 'working', title: 'Đang xử lý' },
  { key: 'won', title: 'Thành công' },
  { key: 'lost', title: 'Đã hủy' },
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

  const drop = (status: string) => {
    setOver(null);
    if (dragging === null) return;
    if (status === 'lost') { form.setFieldsValue({ reason: reasons[0] }); setLosing(dragging); } else move(dragging, status);
    setDragging(null);
  };

  return (
    <>
      <PageHeader title="Khách tiềm năng" description={saleName ? `Khách của ${saleName}` : undefined} extra={<LeadViewSwitch value="board" />} />
      <PageIntro id="pipeline">
        Mỗi cột là một giai đoạn làm việc với khách. Kéo thẻ khách sang cột khác khi tình trạng thay đổi; nếu khách không mua nữa, kéo sang
        "Đã hủy" và chọn lý do. Con số trên thẻ là khả năng đặt tour. Hai cột cuối chỉ hiện khách chốt hoặc hủy trong 30 ngày gần đây.
      </PageIntro>
      {!cards ? <Skeleton active paragraph={{ rows: 10 }} /> : (
        <div className="kanban">
          {COLUMNS.map((col) => {
            const list = cards.filter((c) => c.status_title === col.title), total = list[0]?.column_total ?? 0;
            return (
              <section key={col.key} aria-label={col.title} className={`kcol${over === col.key ? ' over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setOver(col.key); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); drop(col.key); }}>
                <Flex justify="space-between" align="center" style={{ padding: '2px 4px' }}>
                  <Typography.Text strong style={{ fontSize: 16 }}>{col.title}</Typography.Text>
                  <Badge count={total} overflowCount={9999} showZero color="var(--muted)" />
                </Flex>
                {list.map((c) => (
                  <div key={c.id} className={`kcard${dragging === c.id ? ' dragging' : ''}`} draggable role="button" tabIndex={0}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); setDragging(c.id); }} onDragEnd={() => setDragging(null)}
                    onClick={() => setPeek(c.id)} onKeyDown={(e) => { if (e.key === 'Enter') setPeek(c.id); }}>
                    <ScoreBadge score={c.score} tier={c.tier} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Typography.Text strong ellipsis={{ tooltip: c.customer_name }} style={{ display: 'block' }}>{c.customer_name || '—'}</Typography.Text>
                      <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block' }}>{c.code}</Typography.Text>
                      <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 13 }}>
                        {[c.destination, c.pax_count ? `${c.pax_count} khách` : null, c.sale_name].filter(Boolean).join(' · ') || '—'}
                      </Typography.Text>
                    </div>
                  </div>
                ))}
                {total > list.length && <Typography.Text type="secondary" style={{ display: 'block', padding: '10px 4px 0', fontSize: 13 }}>và {total - list.length} lead khác</Typography.Text>}
              </section>
            );
          })}
        </div>
      )}

      <Modal open={losing !== null} title="Lý do mất lead" okText="Xác nhận" cancelText="Hủy" destroyOnClose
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
