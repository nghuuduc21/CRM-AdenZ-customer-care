import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { AutoComplete, Avatar, Button, Drawer, Dropdown, Grid, Input, Modal, Tag, Tooltip, Typography } from 'antd';
import type { MenuProps } from 'antd';
import {
  ApiOutlined, DesktopOutlined, ExperimentOutlined, FireOutlined, HistoryOutlined,
  LogoutOutlined, MenuOutlined, MoonOutlined, ProjectOutlined, SearchOutlined, SunOutlined,
} from '@ant-design/icons';
import { get } from '../api/client';
import { useSession } from '../auth/session';
import { ROLE_LABEL, TIER_LABEL, type Tier } from '../lib/labels';
import { useThemeMode, type ThemeMode } from './theme';

/*
 * Dashboard frame, the same as AdenZ Care: a slim dark-green icon rail that widens on hover and
 * pushes the page; top right: lead search, display mode and the account menu.
 * Items with `href` open pages outside this interface (API docs, the earlier screens).
 */

const RAIL = 76, OPEN = 252, GUTTER = 12, ICON_COL = RAIL - GUTTER * 2; // 52
const HEADER = 64;

type Item = { to: string; icon: ReactNode; label: string; href?: boolean };
const NAV: { group?: string; items: Item[] }[] = [
  { items: [
    { to: '/cham-diem', icon: <FireOutlined />, label: 'Chấm điểm tiềm năng' },
    { to: '/pipeline-lead', icon: <ProjectOutlined />, label: 'Pipeline lead' },
  ] },
  { group: 'Phân tích', items: [
    { to: '/mo-hinh', icon: <ExperimentOutlined />, label: 'Mô hình dự đoán' },
    { to: '/api-docs.html', icon: <ApiOutlined />, label: 'Tài liệu API', href: true },
  ] },
  { group: 'Khác', items: [
    { to: '/classic.html', icon: <HistoryOutlined />, label: 'Màn hình cũ', href: true },
  ] },
];

const THEME_LABEL: Record<ThemeMode, string> = { light: 'Sáng', dark: 'Tối', system: 'Theo máy' };
const THEME_ICON: Record<ThemeMode, ReactNode> = { light: <SunOutlined />, dark: <MoonOutlined />, system: <DesktopOutlined /> };

/** One rail row: icon centred in the fixed column, label beside it when the rail is wide. */
function RailRow({ wide, icon, label, active, onClick }: { wide: boolean; icon: ReactNode; label: string; active: boolean; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  const body = (
    <div role="button" tabIndex={0} aria-current={active ? 'page' : undefined} aria-label={label}
      onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHover(true); }} onPointerLeave={() => setHover(false)}
      style={{
        touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', userSelect: 'none',
        display: 'flex', alignItems: 'center', height: 48, margin: `2px ${GUTTER}px`, borderRadius: 12, cursor: 'pointer',
        background: active ? 'var(--rail-active-bg)' : hover ? 'var(--rail-hover)' : 'transparent', color: active ? 'var(--rail-active-text)' : 'var(--rail-text)',
        fontWeight: active ? 600 : 500, fontSize: 15, overflow: 'hidden', whiteSpace: 'nowrap', transition: 'background .15s',
      }}>
      <span style={{ flex: 'none', width: ICON_COL, display: 'grid', placeItems: 'center', fontSize: 21 }}>{icon}</span>
      <span style={{ opacity: wide ? 1 : 0, transition: 'opacity .15s', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: 12 }}>{label}</span>
    </div>
  );
  return wide ? body : <Tooltip title={label} placement="right">{body}</Tooltip>;
}

/** onGo replaces navigation (mobile: the drawer closes first, then the page opens). */
function Rail({ wide, onGo }: { wide: boolean; onGo?: (to: string) => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const current = '/' + (location.pathname.split('/')[1] || 'cham-diem');
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: HEADER, display: 'flex', alignItems: 'center', paddingLeft: GUTTER + 6, overflow: 'hidden', whiteSpace: 'nowrap', flex: 'none' }}>
        {wide ? (
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ background: '#fff', borderRadius: 10, padding: '6px 10px', display: 'flex' }}><img src="/logo.png" alt="AdenZ Travel" style={{ height: 28 }} /></span>
            <span style={{ fontWeight: 700, color: '#fff', fontSize: 17 }}>Lead</span>
          </span>
        ) : (
          // The "A" of the AdenZ logo itself (in logo.png, 800×214, it spans x 30–220), on a white tile.
          <span aria-label="AdenZ Lead Scoring" style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, background: '#fff', borderRadius: 10 }}>
            <span style={{ display: 'block', width: 28, height: 31, overflow: 'hidden' }}>
              <img src="/logo.png" alt="" style={{ height: 31, marginLeft: -4, maxWidth: 'none', display: 'block' }} />
            </span>
          </span>
        )}
      </div>
      <nav aria-label="Menu chính" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', paddingTop: 4 }}>
        {NAV.map((section, i) => (
          <div key={section.group ?? i}>
            {section.group && (
              <div style={{ height: 32, margin: `8px ${GUTTER}px 2px`, display: 'flex', alignItems: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                {wide
                  ? <span style={{ paddingLeft: 16, fontSize: 13, fontWeight: 600, color: 'var(--rail-muted)', letterSpacing: 0.4, textTransform: 'uppercase' }}>{section.group}</span>
                  : <span style={{ width: ICON_COL, display: 'grid', placeItems: 'center' }}><span style={{ width: 24, height: 1, background: 'var(--rail-line)' }} /></span>}
              </div>
            )}
            {section.items.map((item) => (
              <RailRow key={item.to} wide={wide} icon={item.icon} label={item.label} active={current === item.to}
                onClick={() => (item.href ? window.open(item.to, '_blank', 'noopener') : onGo ? onGo(item.to) : navigate(item.to))} />
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

interface Hit { value: string; label: ReactNode; to: string }
interface LeadHit { id: number; code: string; customer_name: string | null; destination: string | null; score: number; tier: Tier }

/** Open leads by code, customer name or destination, as you type. */
function GlobalSearch({ autoFocus, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [options, setOptions] = useState<Hit[]>([]);
  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) { setOptions([]); return; }
    const timer = setTimeout(async () => {
      const rows = await get<{ leads: LeadHit[] }>(`/api/lead-scoring/leads?limit=8&q=${encodeURIComponent(q)}`).then((d) => d.leads).catch(() => []);
      setOptions(rows.map((l) => ({ value: `l${l.id}`, to: `/cham-diem?lead=${l.id}`,
        label: <span>{l.code} · {l.customer_name} <Typography.Text type="secondary">· {l.destination} · {l.score} điểm, {TIER_LABEL[l.tier]}</Typography.Text></span> })));
    }, 250);
    return () => clearTimeout(timer);
  }, [text]);
  const all = useMemo(() => options, [options]);
  return (
    <AutoComplete value={text} options={options} onChange={setText} style={{ width: '100%' }} popupMatchSelectWidth={440}
      onSelect={(value: string) => { const hit = all.find((h) => h.value === value); setText(''); if (hit) navigate(hit.to); onDone?.(); }}>
      <Input prefix={<SearchOutlined style={{ color: 'var(--faint)' }} />} placeholder="Tìm lead, khách hàng, điểm đến" allowClear autoFocus={autoFocus}
        onPressEnter={() => { if (text.trim() && !all.length) { navigate(`/cham-diem?q=${encodeURIComponent(text.trim())}`); setText(''); onDone?.(); } }} />
    </AutoComplete>
  );
}

function HeaderTools({ compact }: { compact: boolean }) {
  const { user, signOut } = useSession();
  const { mode, setMode } = useThemeMode();
  const navigate = useNavigate();
  const [searching, setSearching] = useState(false);
  const themeMenu: MenuProps = {
    selectedKeys: [mode],
    items: (['light', 'dark', 'system'] as ThemeMode[]).map((m) => ({ key: m, icon: THEME_ICON[m], label: THEME_LABEL[m] })),
    onClick: ({ key }) => setMode(key as ThemeMode),
  };
  const accountMenu: MenuProps = {
    items: [
      { key: 'who', disabled: true, label: <div style={{ lineHeight: 1.35, padding: '2px 0' }}><div style={{ fontWeight: 600, color: 'var(--text)' }}>{user?.name}</div><Typography.Text type="secondary" style={{ fontSize: 13 }}>{user ? ROLE_LABEL[user.role] : ''}{user?.email ? ` · ${user.email}` : ''}</Typography.Text></div> },
      { type: 'divider' },
      { key: 'out', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true },
    ],
    onClick: ({ key }) => { if (key === 'out') signOut(); },
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 4 : 10 }}>
      {!compact && <Tag color="orange" style={{ marginInlineEnd: 4 }}>Dữ liệu mô phỏng</Tag>}
      {compact ? (
        <>
          <Button type="text" aria-label="Tìm kiếm" icon={<SearchOutlined style={{ fontSize: 20 }} />} onClick={() => setSearching(true)} />
          <Modal open={searching} onCancel={() => setSearching(false)} footer={null} title="Tìm kiếm" destroyOnClose>
            <GlobalSearch autoFocus onDone={() => setSearching(false)} />
          </Modal>
        </>
      ) : <div style={{ width: 340 }}><GlobalSearch /></div>}
      <Dropdown menu={themeMenu} trigger={['click']} placement="bottomRight">
        <Tooltip title={`Hiển thị: ${THEME_LABEL[mode]}`}><Button type="text" aria-label="Chế độ hiển thị" icon={<span style={{ fontSize: 20 }}>{THEME_ICON[mode]}</span>} /></Tooltip>
      </Dropdown>
      <Dropdown menu={accountMenu} trigger={['click']} placement="bottomRight">
        <button type="button" aria-label="Tài khoản" style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', marginInlineStart: 4 }}>
          <Avatar size={38} style={{ background: 'var(--accent)', color: '#fff', fontWeight: 700 }}>{user?.name.slice(0, 1).toUpperCase()}</Avatar>
        </button>
      </Dropdown>
    </div>
  );
}

export function AppLayout() {
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const [hover, setHover] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();
  const pending = useRef<string | null>(null);

  const headerStyle = { position: 'sticky' as const, top: 0, zIndex: 20, height: HEADER, background: 'var(--surface)', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12 };

  if (!screens.lg) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
        <header style={{ ...headerStyle, paddingInline: 8 }}>
          <Button type="text" icon={<MenuOutlined style={{ fontSize: 20 }} />} aria-label="Mở menu" onClick={() => setDrawer(true)} />
          <img src="/logo.png" alt="AdenZ Travel" style={{ height: 22 }} />
          <div style={{ flex: 1 }} />
          <HeaderTools compact />
        </header>
        <Drawer open={drawer} onClose={() => setDrawer(false)} placement="left" width={OPEN + 8} closable={false} styles={{ body: { padding: 0, background: 'var(--rail-bg)' } }}
          afterOpenChange={(open) => { if (!open && pending.current) { const to = pending.current; pending.current = null; navigate(to); } }}>
          <Rail wide onGo={(to) => { if (to === location.pathname) { setDrawer(false); return; } pending.current = to; setDrawer(false); }} />
        </Drawer>
        <main style={{ padding: '16px 12px 32px' }}><Outlet /></main>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg)' }}>
      <aside onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover(false); }}
        style={{ flex: 'none', width: hover ? OPEN : RAIL, transition: 'width .2s ease', background: 'var(--rail-bg)' }}>
        <div style={{ position: 'sticky', top: 0, height: '100vh' }}><Rail wide={hover} /></div>
      </aside>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header style={{ ...headerStyle, justifyContent: 'flex-end', paddingInline: 40 }}><HeaderTools compact={!screens.xl} /></header>
        <main style={{ flex: 1, padding: '28px 40px 48px' }}>
          <div style={{ maxWidth: 1440, margin: '0 auto' }}><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
