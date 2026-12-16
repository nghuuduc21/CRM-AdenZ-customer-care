import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router';
import { Alert, App, Avatar, Button, ConfigProvider, Drawer, Menu, Skeleton, Spin, Tag } from 'antd';
import vi from 'antd/locale/vi_VN';
import {
  AppstoreOutlined,
  TeamOutlined,
  CompassFilled,
  ProfileOutlined,
  FileDoneOutlined,
  BellOutlined,
  ShoppingOutlined,
  WalletOutlined,
  GlobalOutlined,
  SettingOutlined,
  MenuOutlined,
  LogoutOutlined,
  SunOutlined,
  MoonOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { Context, request, type Row, type Data } from './ui';
import { kinds, date, roles } from '../shared.ts';
import { design } from './theme';
import Home from './pages/Home';
import Leads from './pages/Leads';
import Customers from './pages/Customers';
import Quotes from './pages/Quotes';
import Orders from './pages/Orders';
import Receipts from './pages/Receipts';
import Activities from './pages/Activities';
import Products from './pages/Products';
import Settings from './pages/Settings';
import Login from './pages/Login';
import './style.css';
const pages = [
  ['', 'Bảng điều khiển', AppstoreOutlined, Home, 'Công việc'],
  ['customers', 'Khách hàng', TeamOutlined, Customers, 'Công việc'],
  ['leads', 'Lead', ProfileOutlined, Leads, 'Công việc'],
  ['quotes', 'Báo giá', FileDoneOutlined, Quotes, 'Công việc'],
  ['activities', 'Hoạt động', BellOutlined, Activities, 'Công việc'],
  ['orders', 'Đơn hàng', ShoppingOutlined, Orders, 'Giao dịch'],
  ['receipts', 'Phiếu thu', WalletOutlined, Receipts, 'Giao dịch'],
  ['products', 'Sản phẩm tour', GlobalOutlined, Products, 'Danh mục'],
  ['settings', 'Cài đặt', SettingOutlined, Settings, 'Quản trị'],
] as const;
const groupNames = ['Công việc', 'Giao dịch', 'Danh mục', 'Quản trị'] as const;
/** Two initials from a Vietnamese full name: given name and family name. */
const initials = (name: string) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w.length > 1 ? w[0]![0]! : '') + (w.at(-1)?.[0] ?? '?')).toUpperCase();
};
const todayVN = () =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
function Shell({ toggle, dark }: { toggle: () => void; dark: boolean }) {
  const [d, set] = useState<Data | null>(),
    [err, error] = useState(''),
    [busy, wait] = useState(false),
    [menu, open] = useState(false);
  const { message } = App.useApp(),
    key = useLocation().pathname.split('/')[1];
  async function refresh() {
    error('');
    wait(true);
    try {
      const v = await request('snapshot');
      v.by = Object.fromEntries(kinds.map((k) => [k, new Map(v[k].map((r: Row) => [r.id, r]))]));
      set(v);
    } catch (e: any) {
      if (e.status === 401) set(null);
      else error('Không tải được dữ liệu. Kiểm tra kết nối.');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function write(action: string, v: Row) {
    try {
      await request(action.startsWith('admin/') ? action : 'write/' + action, v);
      message.success('Đã lưu');
      await refresh();
      return true;
    } catch (e: any) {
      if (e.status === 401) set(null);
      message.error(e.message);
      return false;
    }
  }
  if (err)
    return (
      <div style={{ padding: 40 }}>
        <Alert showIcon message={err} type="error" action={<Button onClick={refresh}>Thử lại</Button>} />
      </div>
    );
  if (d === undefined)
    return (
      <div style={{ padding: 40 }}>
        <Skeleton active paragraph={{ rows: 12 }} />
      </div>
    );
  if (!d) return <Login reload={refresh} />;
  const allowed = pages.filter(([path]) => path !== 'settings' || d.user.role === 'admin');
  const nav = (
    <>
      <div className="brand">
        <CompassFilled /> AdenZ CRM
      </div>
      <Menu
        mode="inline"
        onClick={() => open(false)}
        selectedKeys={[key || 'home']}
        items={groupNames
          .map((g) => ({ g, list: allowed.filter((p) => p[4] === g) }))
          .filter((x) => x.list.length)
          .map(({ g, list }) => ({
            type: 'group' as const,
            key: g,
            label: <span className="eyebrow">{g}</span>,
            children: list.map(([path, label, Icon]) => ({
              key: path || 'home',
              label: <Link to={'/' + path}>{label}</Link>,
              icon: <Icon />,
            })),
          }))}
      />
      <div className="account">
        <Avatar style={{ background: '#4949ce', flex: 'none' }} aria-hidden>
          {initials(d.user.name)}
        </Avatar>
        <div>
          {d.user.name}
          <small>{roles[d.user.role]}</small>
        </div>
        <Button
          type="text"
          title="Đăng xuất"
          aria-label="Đăng xuất"
          icon={<LogoutOutlined />}
          onClick={async () => {
            await request('logout', {});
            location.assign('/');
          }}
        />
      </div>
    </>
  );
  return (
    <Context.Provider value={{ ...d, refresh, write }}>
      <nav>{nav}</nav>
      <Drawer open={menu} placement="left" onClose={() => open(false)} width={280}>
        {nav}
      </Drawer>
      <main>
        <header>
          <Button className="hamb" icon={<MenuOutlined />} onClick={() => open(true)} aria-label="Danh mục" />
          <div>
            <small>{todayVN()} · Giờ Việt Nam</small>
            <h1>{allowed.find((p) => p[0] === key)?.[1]}</h1>
          </div>
          <Tag color="geekblue" className="sim-tag">Mô phỏng</Tag>
          <Button title="Tải lại" aria-label="Tải lại dữ liệu" loading={busy} onClick={refresh} icon={<ReloadOutlined />} />
          <Button
            title={dark ? 'Giao diện sáng' : 'Giao diện tối'}
            aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            onClick={toggle}
            icon={dark ? <SunOutlined /> : <MoonOutlined />}
          />
        </header>
        <Spin spinning={busy}>
          <Routes>
            {allowed.map(([path, , , Page]) => (
              <Route
                key={path}
                path={'/' + path + (['leads', 'orders'].includes(path) ? '/:id?' : '')}
                element={<Page />}
              />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Spin>
      </main>
    </Context.Provider>
  );
}
function Root() {
  const [dark, set] = useState(localStorage.getItem('crm-dark') === '1');
  return (
    <ConfigProvider locale={vi} theme={design(dark)}>
      <App className={dark ? 'dark' : 'light'}>
        <BrowserRouter>
          <Shell
            dark={dark}
            toggle={() => {
              localStorage.setItem('crm-dark', dark ? '0' : '1');
              set(!dark);
            }}
          />
        </BrowserRouter>
      </App>
    </ConfigProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Root />);
