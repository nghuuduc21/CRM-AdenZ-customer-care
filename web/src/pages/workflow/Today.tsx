import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { App, Button, Card, Col, Flex, Row, Select, Skeleton, Tag, Typography } from 'antd';
import { MailOutlined, PhoneOutlined, ProfileOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { HeroBand, callName, greeting } from '../../components/HeroBand';
import { PageIntro } from '../../components/PageIntro';
import { daysAgo, type Tier } from '../../lib/labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { ScoreBadge, TierTag, concernLine, reasonLine } from '../lead-scoring/LeadParts';
import type { Factor } from '../lead-scoring/lead.api';

interface TodayLead {
  id: number; code: string; customer_name: string | null; destination: string | null; pax_count: number | null;
  first_response_at?: string | null; last_contact_at?: string | null; score: number; tier: Tier; factors: Factor[]; next_action: string;
}
interface Handoff extends TodayLead { task_id: number; task_kind: string; title: string; detail: string | null; handed_at: string }
interface Today { handoffs: Handoff[]; leads: TodayLead[]; nurturing: number }
interface Sale { id: number; name: string; open_leads: number }

/** Groups in the order a sale should work through them. */
const GROUPS: { key: string; title: string; hint: string; match: (l: TodayLead) => boolean }[] = [
  { key: 'call', title: 'Gọi ngay: khách chưa được liên hệ', hint: 'Khách mới để lại thông tin, chưa ai gọi.', match: (l) => !l.first_response_at },
  { key: 'close', title: 'Chốt đơn', hint: 'Khách rất tiềm năng đã có báo giá: hẹn gặp hoặc giữ chỗ.', match: (l) => l.tier === 'hot' && l.next_action.startsWith('Chốt') },
  { key: 'quote', title: 'Gửi báo giá hôm nay', hint: 'Khách rất tiềm năng nhưng chưa nhận báo giá.', match: (l) => l.tier === 'hot' },
  { key: 'follow', title: 'Chăm sóc tiếp', hint: 'Khách tiềm năng: hỏi lại nhu cầu, gửi lịch trình phù hợp ngân sách.', match: () => true },
];

const QUICK = [
  { type: 'call', label: 'Đã gọi', icon: <PhoneOutlined /> },
  { type: 'quote', label: 'Đã gửi báo giá', icon: <MailOutlined /> },
];

function LeadCard({ lead, extra, action, onOpen, onLog, busy }: { lead: TodayLead; extra?: React.ReactNode; action?: string; onOpen: () => void; onLog: (type: string) => void; busy: string | null }) {
  const concern = concernLine(lead.factors);
  return (
    <Card size="small" style={{ height: '100%' }} styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}>
      <Flex gap={12} align="center">
        <ScoreBadge score={lead.score} tier={lead.tier} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <Typography.Text strong ellipsis style={{ display: 'block', fontSize: 16 }}>{lead.customer_name || lead.code}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>{[lead.destination, lead.pax_count ? `${lead.pax_count} khách` : null].filter(Boolean).join(' · ')}</Typography.Text>
        </div>
        <TierTag tier={lead.tier} />
      </Flex>
      {extra}
      <div style={{ fontSize: 14 }}>
        <div><Typography.Text type="secondary">Vì sao: </Typography.Text>{reasonLine(lead.factors)}</div>
        {concern && <div><Typography.Text type="secondary">Lưu ý: </Typography.Text>{concern}</div>}
      </div>
      <div style={{ background: 'var(--surface-2)', borderRadius: 8, padding: '8px 10px' }}>
        <Typography.Text strong>Nên làm: </Typography.Text>{action ?? lead.next_action}
      </div>
      <Flex wrap gap={8} align="center" style={{ marginTop: 'auto' }}>
        {QUICK.map((q) => <Button key={q.type} size="small" icon={q.icon} loading={busy === `${lead.id}:${q.type}`} disabled={!!busy} onClick={() => onLog(q.type)}>{q.label}</Button>)}
        <Button size="small" type="link" icon={<ProfileOutlined />} onClick={onOpen}>Chi tiết</Button>
        {lead.last_contact_at !== undefined && <Typography.Text type="secondary" style={{ fontSize: 12, marginInlineStart: 'auto' }}>Liên hệ gần nhất: {daysAgo(lead.last_contact_at)}</Typography.Text>}
      </Flex>
    </Card>
  );
}

/** A sale's working list for the day: what marketing handed back, then who to call and why. */
export function TodayPage() {
  const { role, saleId, saleName, user } = useSession();
  const { message } = App.useApp();
  const [params, setParams] = useSearchParams();
  const [sales, setSales] = useState<Sale[]>([]);
  const [data, setData] = useState<Today | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // A sale sees their own list; a manager (or the admin) picks whose list to look at.
  const picked = saleId ?? (params.get('sale') ? Number(params.get('sale')) : null);
  const pickedName = saleId ? saleName : sales.find((s) => s.id === picked)?.name;

  useEffect(() => { if (role !== 'sale') get<Sale[]>('/api/lead-scoring/sales').then(setSales).catch(() => setSales([])); }, [role]);
  useEffect(() => { if (!picked && sales.length) setParams({ sale: String(sales.find((s) => s.open_leads > 20)?.id ?? sales[0]!.id) }, { replace: true }); }, [picked, sales, setParams]);

  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!picked) return;
    const ticket = ++latest.current;
    const today = await get<Today>(`/api/lead-scoring/today?sale_id=${picked}`);
    if (ticket === latest.current) setData(today);
  }, [picked]);
  useEffect(() => { setData(null); load().catch((e) => message.error((e as Error).message)); }, [load, message]);

  const log = async (lead: TodayLead, type: string) => {
    setBusy(`${lead.id}:${type}`);
    try {
      const r = await post<{ before: number | null; after: { score: number } | null }>(`/api/lead-scoring/leads/${lead.id}/activities`, { type });
      message.success(`${lead.customer_name}: đã ghi lại${r.after ? `, khả năng đặt tour ${r.before ?? '–'}% → ${r.after.score}%` : ''}`);
      await load();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remaining = [...(data?.leads ?? [])];
  const groups = GROUPS.map((g) => {
    const items = remaining.filter(g.match);
    items.forEach((i) => remaining.splice(remaining.indexOf(i), 1));
    return { ...g, items };
  }).filter((g) => g.items.length);

  return (
    <>
      <HeroBand art={data && !data.leads.length && !data.handoffs.length ? 'done' : 'journey'}
        title={role === 'sale' && user ? `${greeting()}, ${callName(user.name)}` : pickedName ? `Việc hôm nay của ${pickedName}` : 'Hôm nay'}
        extra={role !== 'sale' && !saleId && (
          <Select style={{ width: 260 }} value={picked ?? undefined} placeholder="Chọn sale" onChange={(v) => setParams({ sale: String(v) })}
            options={sales.map((s) => ({ value: s.id, label: `${s.name} · ${s.open_leads} khách` }))} />
        )}>
        {data && (data.leads.length || data.handoffs.length
          ? <>Có <b>{data.leads.length} khách</b> cần liên hệ{data.handoffs.length ? <>, <b>{data.handoffs.length} việc</b> được giao</> : ''}.</>
          : 'Không còn khách nào cần ưu tiên hôm nay.')}
      </HeroBand>
      <PageIntro id="today" steps={[
        'Bắt đầu từ nhóm trên cùng: khách do marketing giao lại và khách chưa ai gọi.',
        'Mỗi thẻ cho biết khả năng đặt tour (%), vì sao, và việc nên làm.',
        'Làm xong bấm "Đã gọi" hoặc "Đã gửi báo giá": hệ thống đánh giá lại khách ngay.',
      ]}>
        Màn hình này dành cho <b>sale</b>: hệ thống đã xếp khách của bạn theo khả năng đặt tour, để bạn biết nên liên hệ ai trước.
      </PageIntro>

      {!data ? <Skeleton active paragraph={{ rows: 8 }} /> : (
        <>
          {data.handoffs.length > 0 && (
            <section style={{ marginBottom: 28 }}>
              <Typography.Title level={4} style={{ marginBottom: 4 }}>Việc được giao <Tag color="purple">{data.handoffs.length}</Tag></Typography.Title>
              <Typography.Paragraph type="secondary">Marketing hoặc luồng chăm sóc tự động giao cho bạn: liên hệ khi khách còn quan tâm.</Typography.Paragraph>
              <Row gutter={[16, 16]}>
                {data.handoffs.map((l) => (
                  <Col key={l.task_id} xs={24} lg={12} xxl={8}>
                    <LeadCard lead={l} busy={busy} onOpen={() => setPeek(l.id)} onLog={(t) => log(l, t)}
                      action={l.task_kind === 'automation' ? l.title : `Gọi hỏi thăm ngay: khách vừa đọc email${l.destination ? ` về tour ${l.destination}` : ''}, hỏi lại thời gian và ngân sách`}
                      extra={<Tag color="purple" style={{ alignSelf: 'start' }}>{l.task_kind === 'automation' ? 'Tự động' : 'Giao lại'} {daysAgo(l.handed_at)} · {l.detail}</Tag>} />
                  </Col>
                ))}
              </Row>
            </section>
          )}
          {groups.map((g) => (
            <section key={g.key} style={{ marginBottom: 28 }}>
              <Typography.Title level={4} style={{ marginBottom: 4 }}>{g.title} <Tag>{g.items.length}</Tag></Typography.Title>
              <Typography.Paragraph type="secondary">{g.hint}</Typography.Paragraph>
              <Row gutter={[16, 16]}>
                {g.items.map((l) => (
                  <Col key={l.id} xs={24} lg={12} xxl={8}><LeadCard lead={l} busy={busy} onOpen={() => setPeek(l.id)} onLog={(t) => log(l, t)} /></Col>
                ))}
              </Row>
            </section>
          ))}
          {!data.leads.length && !data.handoffs.length && <Card><EmptyState art="done" title="Hôm nay không có khách cần ưu tiên" /></Card>}
          <Typography.Paragraph type="secondary">
            {data.nurturing} khách khác của bạn đang ở mức "Theo dõi thêm" và được marketing nuôi dưỡng bằng email. Khi họ quan tâm trở lại, marketing sẽ giao lại cho bạn ở đầu trang này.
          </Typography.Paragraph>
        </>
      )}
      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} onChanged={load} />
    </>
  );
}
