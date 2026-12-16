import { EmptyState } from '../../components/EmptyState';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Alert, App, Button, Card, Col, Flex, Row, Select, Skeleton, Tag, Typography } from 'antd';
import { AimOutlined, BulbOutlined, CalendarOutlined, CheckCircleOutlined, ClockCircleOutlined, EnvironmentOutlined, FileTextOutlined, InboxOutlined, PhoneOutlined, ProfileOutlined, RightOutlined, ShoppingCartOutlined, TeamOutlined, UserAddOutlined } from '@ant-design/icons';
import { get, post } from '../../api/client';
import { useSession } from '../../auth/session';
import { HeroBand, callName } from '../../components/HeroBand';
import { PersonAvatar } from '../../components/PersonAvatar';
import { StatTile, type Tone } from '../../components/StatTile';
import { PageIntro } from '../../components/PageIntro';
import { TIER_LABEL, daysAgo, type Tier } from '../../lib/labels';
import { LeadDrawer } from '../lead-scoring/LeadDrawer';
import { ScoreBadge, concernLine, reasonLine } from '../lead-scoring/LeadParts';
import type { Factor } from '../lead-scoring/lead.api';

interface TodayLead {
  id: number; code: string; customer_name: string | null; destination: string | null; pax_count: number | null;
  first_response_at?: string | null; last_contact_at?: string | null; score: number; tier: Tier; factors: Factor[]; next_action: string;
}
interface Handoff extends TodayLead { task_id: number; task_kind: string; title: string; detail: string | null; handed_at: string }
interface Today { handoffs: Handoff[]; leads: TodayLead[]; nurturing: number }
interface Sale { id: number; name: string; open_leads: number }

/** Groups in the order a sale should work through them. */
const GROUPS: { key: string; title: string; short: string; tone: Tone; icon: React.ReactNode; hint: string; match: (l: TodayLead) => boolean }[] = [
  { key: 'call', title: 'Gọi ngay: khách chưa được liên hệ', short: 'Gọi ngay', tone: 'green', icon: <PhoneOutlined />, hint: 'Khách mới để lại thông tin, chưa ai gọi.', match: (l) => !l.first_response_at },
  { key: 'close', title: 'Chốt đơn', short: 'Chốt đơn', tone: 'green', icon: <ShoppingCartOutlined />, hint: 'Khách rất tiềm năng đã có báo giá: hẹn gặp hoặc giữ chỗ.', match: (l) => l.tier === 'hot' && l.next_action.startsWith('Chốt') },
  { key: 'quote', title: 'Gửi báo giá hôm nay', short: 'Gửi báo giá', tone: 'amber', icon: <FileTextOutlined />, hint: 'Khách rất tiềm năng nhưng chưa nhận báo giá.', match: (l) => l.tier === 'hot' },
  { key: 'follow', title: 'Chăm sóc tiếp', short: 'Chăm sóc tiếp', tone: 'green', icon: <UserAddOutlined />, hint: 'Khách tiềm năng: hỏi lại nhu cầu, gửi lịch trình phù hợp ngân sách.', match: () => true },
];
const HANDOFF = { key: 'handoff', title: 'Việc được giao', short: 'Được giao', tone: 'purple' as Tone, icon: <InboxOutlined />, hint: 'Marketing hoặc luồng chăm sóc tự động giao cho bạn: liên hệ khi khách còn quan tâm.' };

const QUICK = [
  { type: 'call', label: 'Đã gọi', icon: <CheckCircleOutlined /> },
  { type: 'quote', label: 'Đã gửi báo giá', icon: <FileTextOutlined /> },
];
type Item = TodayLead & { handoff?: Handoff };
const SORTS = [
  { value: 'priority', label: 'Ưu tiên' },
  { value: 'score', label: 'Khả năng đặt tour' },
  { value: 'contact', label: 'Lâu chưa liên hệ' },
];
const contactTime = (l: TodayLead) => (l.last_contact_at ? new Date(l.last_contact_at).getTime() : 0);

function Detail({ item, onOpen, onLog, busy }: { item: Item; onOpen: () => void; onLog: (type: string) => void; busy: string | null }) {
  const concern = concernLine(item.factors);
  const action = item.handoff
    ? item.handoff.task_kind === 'automation' ? item.handoff.title : `Gọi hỏi thăm ngay: khách vừa đọc email${item.destination ? ` về tour ${item.destination}` : ''}, hỏi lại thời gian và ngân sách`
    : item.next_action;
  return (
    <Card className="care-today-detail" styles={{ body: { display: 'flex', flexDirection: 'column', gap: 16 } }}>
      <Flex gap={16} align="center" wrap>
        <PersonAvatar name={item.customer_name} size={72} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <Typography.Title level={3} style={{ margin: 0, fontSize: 26, lineHeight: 1.25 }}>{item.customer_name || item.code}</Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: 15 }}><EnvironmentOutlined /> {item.destination || 'Chưa rõ điểm đến'} · {item.code}</Typography.Text>
        </div>
        <Button icon={<ProfileOutlined />} onClick={onOpen}>Chi tiết</Button>
      </Flex>
      <div className="care-today-facts">
        <span><TeamOutlined /> {item.pax_count ? `${item.pax_count} khách` : 'Chưa rõ số khách'}</span>
        <span><ClockCircleOutlined /> Liên hệ: {daysAgo(item.last_contact_at)}</span>
        <span><AimOutlined /> Khả năng đặt tour <span className="care-pill green sm">{item.score}%</span></span>
      </div>
      {item.handoff && <Tag color="purple" style={{ alignSelf: 'start' }}>{item.handoff.task_kind === 'automation' ? 'Tự động' : 'Giao lại'} {daysAgo(item.handoff.handed_at)}{item.handoff.detail ? ` · ${item.handoff.detail}` : ''}</Tag>}
      <div className="care-suggest">
        <div className="care-suggest-title"><BulbOutlined /> Đề xuất chăm sóc</div>
        <div style={{ fontSize: 15 }}>{action}</div>
        <div style={{ fontSize: 14, marginTop: 8, color: 'var(--muted)' }}>
          <div>Vì sao: {reasonLine(item.factors)}</div>
          {concern && <div>Lưu ý: {concern}</div>}
        </div>
      </div>
      <Flex gap={12} wrap>
        {QUICK.map((q, i) => (
          <Button key={q.type} size="large" type={i === 0 ? 'primary' : 'default'} icon={q.icon} style={{ flex: '1 1 160px', height: 52, fontSize: 17 }}
            loading={busy === `${item.id}:${q.type}`} disabled={!!busy} onClick={() => onLog(q.type)}>{q.label}</Button>
        ))}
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
  const [error, setError] = useState<string | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [sort, setSort] = useState('priority');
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
    if (ticket === latest.current) { setData(today); setError(null); }
  }, [picked]);
  useEffect(() => { setData(null); setGroup(null); setSelected(null); load().catch((e) => setError((e as Error).message)); }, [load]);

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
  const groups = [
    { ...HANDOFF, items: (data?.handoffs ?? []).map((h): Item => ({ ...h, handoff: h })) },
    ...GROUPS.map((g) => {
      const items: Item[] = remaining.filter(g.match);
      items.forEach((i) => remaining.splice(remaining.indexOf(i), 1));
      return { ...g, items };
    }),
  ];
  const shown = groups.filter((g) => g.key !== 'handoff' || g.items.length);
  const current = groups.find((g) => g.key === group) ?? groups.find((g) => g.items.length) ?? groups[1]!;
  const list = [...current.items].sort((a, b) => sort === 'score' ? b.score - a.score : sort === 'contact' ? contactTime(a) - contactTime(b) : 0);
  const active = list.find((l) => (l.handoff ? l.handoff.task_id : l.id) === selected) ?? list[0];
  const keyOf = (l: Item) => (l.handoff ? l.handoff.task_id : l.id);
  const today = new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

  return (
    <>
      <HeroBand title={role === 'sale' && user ? `Chào ${callName(user.name)}!` : pickedName ? `Việc hôm nay của ${pickedName}` : 'Hôm nay'}
        kicker="Danh sách cuộc gọi bán hàng hôm nay"
        extra={<>
          <span className="care-date-chip"><CalendarOutlined /> Ngày {today}</span>
          {role !== 'sale' && !saleId && (
            <Select style={{ width: 260 }} value={picked ?? undefined} placeholder="Chọn sale" aria-label="Chọn sale" onChange={(v) => setParams({ sale: String(v) })}
              options={sales.map((s) => ({ value: s.id, label: `${s.name} · ${s.open_leads} khách` }))} />
          )}
        </>} />
      <PageIntro id="today" steps={[
        'Bắt đầu từ nhóm bên trái: khách do marketing giao lại và khách chưa ai gọi.',
        'Chọn một khách để xem khả năng đặt tour (%), vì sao, và việc nên làm.',
        'Làm xong bấm "Đã gọi" hoặc "Đã gửi báo giá": hệ thống đánh giá lại khách ngay.',
      ]}>
        Màn hình này dành cho <b>sale</b>: hệ thống đã xếp khách của bạn theo khả năng đặt tour, để bạn biết nên liên hệ ai trước.
      </PageIntro>

      {error ? <Alert type="error" showIcon message="Không tải được danh sách hôm nay" description={error} action={<Button onClick={() => load().catch((e) => setError((e as Error).message))}>Thử lại</Button>} />
        : !data ? <Skeleton active paragraph={{ rows: 8 }} /> : (
        <>
          <div className="care-tiles" style={{ marginBottom: 16 }}>
            {shown.map((g) => (
              <div key={g.key}>
                <StatTile layout="side" tone={g.tone} icon={g.icon} label={g.short} value={g.items.length} active={current.key === g.key}
                  onClick={() => { setGroup(g.key); setSelected(null); }} />
              </div>
            ))}
          </div>
          {!data.leads.length && !data.handoffs.length ? <Card><EmptyState art="done" title="Hôm nay không có khách cần ưu tiên" /></Card> : (
            <Row gutter={[16, 16]}>
              <Col xs={24} xl={13}>
                <Card title={<span style={{ fontSize: 18 }}>{current.title} <Typography.Text type="secondary" style={{ fontWeight: 400, fontSize: 15 }}>({list.length} khách hàng)</Typography.Text></span>}
                  extra={<Select size="small" variant="borderless" value={sort} onChange={setSort} aria-label="Sắp xếp" popupMatchSelectWidth={false}
                    labelRender={(o) => <span style={{ fontSize: 13 }}>Sắp xếp: {o.label}</span>} options={SORTS} />}
                  styles={{ body: { padding: 12 } }}>
                  <Typography.Text type="secondary" style={{ display: 'block', padding: '0 4px 8px', fontSize: 13 }}>{current.hint}</Typography.Text>
                  {!list.length ? <EmptyState compact art="done" title="Nhóm này không còn khách" /> : (
                    <div role="listbox" aria-label={current.title} className="care-call-list">
                      {list.map((l) => {
                        const on = active && keyOf(active) === keyOf(l);
                        return (
                          <div key={keyOf(l)} role="option" aria-selected={on} tabIndex={0} className={`care-call-row${on ? ' on' : ''}`}
                            onClick={() => setSelected(keyOf(l))} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(keyOf(l)); } }}>
                            <PersonAvatar name={l.customer_name} size={46} />
                            <span className="care-call-name">{l.customer_name || l.code}</span>
                            <span className="care-call-meta"><EnvironmentOutlined /> {l.destination || '—'}</span>
                            <span className="care-call-meta"><ClockCircleOutlined /> {l.last_contact_at ? `Liên hệ ${daysAgo(l.last_contact_at)}` : 'Chưa liên hệ'}</span>
                            <ScoreBadge score={l.score} tier={l.tier} />
                            <RightOutlined style={{ color: 'var(--muted)' }} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </Col>
              <Col xs={24} xl={11}>
                {active ? <Detail item={active} busy={busy} onOpen={() => setPeek(active.id)} onLog={(t) => log(active, t)} /> : <Card><EmptyState compact title="Chọn một khách để xem chi tiết" /></Card>}
              </Col>
            </Row>
          )}
          <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>
            {data.nurturing} khách khác của bạn đang ở mức "{TIER_LABEL.cold}" và được marketing nuôi dưỡng bằng email. Khi họ quan tâm trở lại, marketing sẽ giao lại cho bạn ở nhóm "Được giao".
          </Typography.Paragraph>
        </>
      )}
      <LeadDrawer leadId={peek} onClose={() => setPeek(null)} onChanged={load} />
    </>
  );
}
