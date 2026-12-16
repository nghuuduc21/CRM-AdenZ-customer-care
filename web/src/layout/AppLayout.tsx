import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { AutoComplete, Button, Drawer, Dropdown, Grid, Input, Modal, Select, Tooltip, Typography } from 'antd';
import type { InputRef, MenuProps } from 'antd';
import {
  BarChartOutlined, CalendarOutlined, DatabaseOutlined, DesktopOutlined, DownOutlined, EyeOutlined, LogoutOutlined, MailOutlined, MenuOutlined, MoonOutlined,
  NotificationOutlined, QuestionCircleOutlined, RiseOutlined, RobotOutlined, SearchOutlined, StarOutlined, SunOutlined, TeamOutlined, UserAddOutlined,
} from '@ant-design/icons';
import { get } from '../api/client';
import { HOME, useSession } from '../auth/session';
import { setHelp, useHelp } from '../components/PageIntro';
import { loadOptions } from '../pages/lead-scoring/lead.api';
import { PersonAvatar } from '../components/PersonAvatar';
import { ROLE_LABEL, TIER_LABEL, type Role, type Tier } from '../lib/labels';
import { useThemeMode, type ThemeMode } from './theme';

/*
 * Dashboard frame: a dark-green sidebar grouped by kind of work (full width on large screens,
 * icons only on laptops, a drawer on phones), the account at its foot; a header with the page
 * name, lead search (Ctrl K), the simulated-data badge, view-as and display mode.
 */

const OPEN = 264, RAIL = 80;

type Item = { to: string; icon: ReactNode; label: string; also?: string[] };
type Section = { group: string; items: Item[] };
const I = {
  overview: { to: '/tong-quan', icon: <BarChartOutlined />, label: 'Tổng quan' },
  today: { to: '/hom-nay', icon: <CalendarOutlined />, label: 'Hôm nay' },
  leads: { to: '/khach-tiem-nang', icon: <UserAddOutlined />, label: 'Khách tiềm năng', also: ['/pipeline-lead'] },
  customers: { to: '/phan-khuc', icon: <TeamOutlined />, label: 'Khách hàng' },
  sources: { to: '/marketing', icon: <NotificationOutlined />, label: 'Nguồn khách' },
  campaigns: { to: '/chien-dich', icon: <MailOutlined />, label: 'Chiến dịch' },
  automations: { to: '/tu-dong', icon: <RobotOutlined />, label: 'Chăm sóc tự động' },
  kpi: { to: '/chi-so', icon: <RiseOutlined />, label: 'Hiệu suất chăm sóc' },
  data: { to: '/du-lieu', icon: <DatabaseOutlined />, label: 'Quản lý dữ liệu' },
  model: { to: '/hieu-qua', icon: <StarOutlined />, label: 'Mô hình dự đoán' },
} satisfies Record<string, Item>;

const WORK = 'Không gian làm việc', MKT = 'Marketing', ANALYTICS = 'Phân tích & báo cáo', ADMIN = 'Quản trị';
/** Each role sees only the screens of its own daily work, grouped in the same order for everyone. */
const NAV: Record<Role, Section[]> = {
  sale: [{ group: WORK, items: [I.today, I.leads, I.customers] }],
  marketing: [{ group: WORK, items: [I.leads, I.customers] }, { group: MKT, items: [I.sources, I.campaigns, I.automations] }],
  boss: [{ group: WORK, items: [I.overview, I.leads, I.customers] }, { group: MKT, items: [I.sources, I.campaigns] }, { group: ANALYTICS, items: [I.kpi] }],
  admin: [
    { group: WORK, items: [I.overview, I.leads, I.customers] }, { group: MKT, items: [I.sources, I.campaigns, I.automations] },
    { group: ANALYTICS, items: [I.kpi] }, { group: ADMIN, items: [I.data, I.model] },
  ],
};
const ALL: Item[] = Object.values(I);
/** Header title for the current address (detail pages take their list's name). */
export const pageTitle = (pathname: string) => {
  const first = '/' + (pathname.split('/')[1] || '');
  return ALL.find((i) => i.to === first || i.also?.includes(first))?.label ?? 'AdenZ Care';
};

const THEME_LABEL: Record<ThemeMode, string> = { light: 'Sáng', dark: 'Tối', system: 'Theo máy' };
const THEME_ICON: Record<ThemeMode, ReactNode> = { light: <SunOutlined />, dark: <MoonOutlined />, system: <DesktopOutlined /> };

function NavRow({ wide, item, active, onClick }: { wide: boolean; item: Item; active: boolean; onClick: () => void }) {
  const body = (
    <a href={item.to} aria-current={active ? 'page' : undefined} aria-label={wide ? undefined : item.label}
      className={`care-nav-row${active ? ' active' : ''}${wide ? '' : ' narrow'}`}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); onClick(); }}>
      <span className="care-nav-icon">{item.icon}</span>
      {wide && <span className="care-nav-label">{item.label}</span>}
    </a>
  );
  return wide ? body : <Tooltip title={item.label} placement="right">{body}</Tooltip>;
}

function Brand({ wide }: { wide: boolean }) {
  return (
    <div className="care-brand">
      <span className="care-brand-logo" aria-label="AdenZ Travel">
        {wide ? <img src="/logo.png" alt="AdenZ Travel" style={{ height: 26 }} />
          : <span style={{ display: 'block', width: 26, height: 29, overflow: 'hidden' }}><img src="/logo.png" alt="" style={{ height: 29, marginLeft: -4, maxWidth: 'none', display: 'block' }} /></span>}
      </span>
      {wide && <span className="care-brand-name">Care</span>}
    </div>
  );
}

function Account({ wide }: { wide: boolean }) {
  const { user, signOut, role, viewAs } = useSession();
  const menu: MenuProps = {
    items: [
      { key: 'who', disabled: true, label: <div style={{ lineHeight: 1.35, padding: '2px 0' }}><div style={{ fontWeight: 600, color: 'var(--text)' }}>{user?.name}</div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{user ? ROLE_LABEL[user.role] : ''}{user?.email ? ` · ${user.email}` : ''}</Typography.Text></div> },
      { type: 'divider' },
      { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true },
    ],
    onClick: ({ key }) => { if (key === 'out') signOut(); },
  };
  return (
    <Dropdown menu={menu} trigger={['click']} placement="topLeft">
      <button type="button" className={`care-account${wide ? '' : ' narrow'}`} aria-label={`Tài khoản ${user?.name ?? ''}`}>
        <PersonAvatar name={user?.name} size={wide ? 44 : 40} />
        {wide && <span className="care-account-text"><b>{user?.name}</b><span>{viewAs ? `Xem như ${ROLE_LABEL[role ?? 'sale']}` : user ? ROLE_LABEL[user.role] : ''}</span></span>}
        {wide && <DownOutlined style={{ fontSize: 13, opacity: .8 }} />}
      </button>
    </Dropdown>
  );
}

/** onGo replaces navigation (mobile: the drawer closes first, then the page opens). */
function Sidebar({ wide, onGo }: { wide: boolean; onGo?: (to: string) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { role } = useSession();
  const current = '/' + (location.pathname.split('/')[1] || '');
  return (
    <div className="care-sidebar">
      <Brand wide={wide} />
      <nav aria-label="Menu chính" className="care-nav">
        {NAV[role ?? 'sale'].filter((s) => s.items.length).map((section) => (
          <div key={section.group} className="care-nav-section">
            {wide ? <div className="care-nav-group">{section.group}</div> : <div className="care-nav-sep" aria-hidden />}
            {section.items.map((item) => (
              <NavRow key={item.to} wide={wide} item={item} active={current === item.to || !!item.also?.includes(current)}
                onClick={() => (onGo ? onGo(item.to) : navigate(item.to))} />
            ))}
          </div>
        ))}
      </nav>
      <div className="care-sidebar-foot"><Account wide={wide} /></div>
    </div>
  );
}

interface Hit { value: string; label: ReactNode; to: string }
interface LeadHit { id: number; code: string; customer_name: string | null; destination: string | null; score: number; tier: Tier }

/** Open leads by code, customer name or destination, as you type. */
function GlobalSearch({ autoFocus, onDone, hotkey }: { autoFocus?: boolean; onDone?: () => void; hotkey?: boolean }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const input = useRef<InputRef>(null);
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkey]);
  const [options, setOptions] = useState<Hit[]>([]);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) { setOptions([]); return; }
    const timer = setTimeout(async () => {
      const rows = await get<{ leads: LeadHit[] }>(`/api/lead-scoring/leads?limit=8&q=${encodeURIComponent(q)}`).then((d) => d.leads).catch(() => []);
      setOptions(rows.map((l) => ({ value: `l${l.id}`, to: `/khach-tiem-nang?lead=${l.id}`,
        label: <span>{l.code} · {l.customer_name} <Typography.Text type="secondary">· {l.destination} · {l.score} điểm, {TIER_LABEL[l.tier]}</Typography.Text></span> })));
    }, 250);
    return () => clearTimeout(timer);
  }, [text]);
  const all = useMemo(() => options, [options]);
  return (
    <AutoComplete value={text} options={options} onChange={setText} style={{ width: '100%' }} popupMatchSelectWidth={440}
      onSelect={(value: string) => { const hit = all.find((h) => h.value === value); setText(''); if (hit) navigate(hit.to); onDone?.(); }}>
      <Input ref={input} prefix={<SearchOutlined style={{ color: 'var(--faint)', fontSize: 17 }} />} placeholder="Tìm khách hàng..." allowClear autoFocus={autoFocus}
        aria-label="Tìm khách hàng theo tên, mã lead hoặc điểm đến" className="care-search"
        suffix={hotkey && !text ? <kbd className="care-kbd">Ctrl K</kbd> : undefined}
        onPressEnter={() => { if (text.trim() && !all.length) { navigate(`/khach-tiem-nang?q=${encodeURIComponent(text.trim())}`); setText(''); onDone?.(); } }} />
    </AutoComplete>
  );
}

interface SaleOption { id: number; name: string; open_leads: number }

/** Admin only: look at the app as a manager, marketing or one sale (for presenting the workflow). */
function ViewAsPicker({ compact }: { compact: boolean }) {
  const { isAdmin, demoMode, viewAs, setViewAs } = useSession();
  const navigate = useNavigate();
  const [sales, setSales] = useState<SaleOption[]>([]);
  useEffect(() => { if (isAdmin && demoMode) get<SaleOption[]>('/api/lead-scoring/sales').then(setSales).catch(() => setSales([])); }, [isAdmin, demoMode]);
  if (!isAdmin || !demoMode) return null;
  const value = !viewAs ? 'admin' : viewAs.role === 'sale' ? `sale:${viewAs.saleId}` : viewAs.role;
  const pick = (v: string) => {
    if (v === 'admin') { setViewAs(null); navigate(HOME.admin); return; }
    if (v.startsWith('sale:')) {
      const sale = sales.find((s) => s.id === Number(v.slice(5)));
      setViewAs({ role: 'sale', saleId: sale?.id ?? null, saleName: sale?.name ?? null });
      navigate(HOME.sale);
      return;
    }
    setViewAs({ role: v as Role, saleId: null, saleName: null });
    navigate(HOME[v as Role]);
  };
  return (
    <Select value={value} onChange={pick} className="care-viewas" style={{ width: compact ? 150 : 210 }} popupMatchSelectWidth={240} aria-label="Xem như"
      prefix={<Tooltip title="Xem hệ thống như vai trò này"><span style={{ color: 'var(--text-secondary)' }}><EyeOutlined />{compact ? '' : ' Xem như'}</span></Tooltip>}
      options={[
        { value: 'admin', label: 'Quản trị' },
        { value: 'boss', label: 'Quản lý' },
        { value: 'marketing', label: 'Marketing' },
        { label: 'Sale', options: sales.filter((s) => s.open_leads > 20 || s.id === viewAs?.saleId).map((s) => ({ value: `sale:${s.id}`, label: s.name })) },
      ]} />
  );
}

function HeaderTools({ compact }: { compact: boolean }) {
  const { demoMode } = useSession();
  const help = useHelp();
  const { mode, setMode } = useThemeMode();
  const themeMenu: MenuProps = {
    selectedKeys: [mode],
    items: (['light', 'dark', 'system'] as ThemeMode[]).map((m) => ({ key: m, icon: THEME_ICON[m], label: THEME_LABEL[m] })),
    onClick: ({ key }) => setMode(key as ThemeMode),
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 2 : 10, flex: 'none' }}>
      <ViewAsPicker compact={compact} />
      {demoMode && (compact
        ? <Tooltip title="Dữ liệu mô phỏng"><span className="care-demo-badge icon" aria-label="Dữ liệu mô phỏng"><DatabaseOutlined /></span></Tooltip>
        : <span className="care-demo-badge"><DatabaseOutlined /> Dữ liệu mô phỏng</span>)}
      <Tooltip title={help ? 'Ẩn hướng dẫn' : 'Hướng dẫn trên từng trang'}>
        <Button type={help ? 'primary' : 'text'} ghost={help} aria-label="Hướng dẫn" aria-pressed={help} icon={<QuestionCircleOutlined style={{ fontSize: 20 }} />} onClick={() => setHelp(!help)} />
      </Tooltip>
      <Dropdown menu={themeMenu} trigger={['click']} placement="bottomRight">
        <Tooltip title={`Hiển thị: ${THEME_LABEL[mode]}`}><Button type="text" aria-label={`Chế độ hiển thị: ${THEME_LABEL[mode]}`} icon={<span style={{ fontSize: 21 }}>{THEME_ICON[mode]}</span>} /></Tooltip>
      </Dropdown>
    </div>
  );
}

/** True while the window is at least `px` wide (header tools fold below 1400 px). */
function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setOk(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return ok;
}

const NAV_KEY = 'care.nav';
const readNav = () => { try { return localStorage.getItem(NAV_KEY); } catch { return null; } };

export function AppLayout() {
  useEffect(() => { loadOptions().catch(() => undefined); }, []);
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  // Wide sidebar on large screens unless folded; laptops start folded unless opened.
  const [pref, setPref] = useState<string | null>(readNav);
  const navigate = useNavigate();
  const pending = useRef<string | null>(null);
  const title = pageTitle(location.pathname);
  const roomy = useMinWidth(1400);
  useEffect(() => { document.title = `${title} · AdenZ Care`; }, [title]);

  const mobile = !screens.lg;
  const wide = pref ? pref === 'open' : !!screens.xl;
  const toggle = () => {
    if (mobile) { setDrawer(true); return; }
    const next = wide ? 'folded' : 'open';
    setPref(next);
    try { localStorage.setItem(NAV_KEY, next); } catch { /* not remembered */ }
  };

  const header = (
    <header className="care-header">
      <Button type="text" className="care-burger" icon={<MenuOutlined style={{ fontSize: 20 }} />} aria-label={mobile ? 'Mở menu' : wide ? 'Thu gọn menu' : 'Mở rộng menu'} aria-expanded={mobile ? drawer : wide} onClick={toggle} />
      <span className="care-header-sep" aria-hidden />
      <div className="care-header-title">{title}</div>
      {screens.md
        ? <div className="care-header-search"><GlobalSearch hotkey /></div>
        : <>
          <div style={{ flex: 1 }} />
          <Button type="text" aria-label="Tìm kiếm" icon={<SearchOutlined style={{ fontSize: 20 }} />} onClick={() => setSearching(true)} />
          <Modal open={searching} onCancel={() => setSearching(false)} footer={null} title="Tìm kiếm" destroyOnClose>
            <GlobalSearch autoFocus onDone={() => setSearching(false)} />
          </Modal>
        </>}
      <HeaderTools compact={!roomy} />
    </header>
  );

  if (mobile) {
    return (
      <div className="care-shell">
        <div className="care-main">
          {header}
          <main className="care-content" style={{ padding: '16px 12px 32px' }}><Outlet /></main>
        </div>
        <Drawer open={drawer} onClose={() => setDrawer(false)} placement="left" width={OPEN} closable={false} styles={{ body: { padding: 0, background: 'var(--rail-bg)' } }}
          afterOpenChange={(open) => { if (!open && pending.current) { const to = pending.current; pending.current = null; navigate(to); } }}>
          <Sidebar wide onGo={(to) => { if (to === location.pathname) { setDrawer(false); return; } pending.current = to; setDrawer(false); }} />
        </Drawer>
      </div>
    );
  }

  return (
    <div className="care-shell">
      <aside className="care-aside" style={{ width: wide ? OPEN : RAIL }}>
        <div style={{ position: 'sticky', top: 0, height: '100vh' }}><Sidebar wide={wide} /></div>
      </aside>
      <div className="care-main">
        {header}
        <main className="care-content"><div style={{ maxWidth: 1480, margin: '0 auto' }}><Outlet /></div></main>
      </div>
    </div>
  );
}
