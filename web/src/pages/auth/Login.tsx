import { useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Input, Typography } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { HaLongTall } from '../../components/HaLong';
import { post } from '../../api/client';
import { useSession } from '../../auth/session';

const LAST_LOGIN = 'lead.lastLogin';
const readLast = () => { try { return localStorage.getItem(LAST_LOGIN) ?? ''; } catch { return ''; } };
const saveLast = (value: string | null) => { try { if (value) localStorage.setItem(LAST_LOGIN, value); else localStorage.removeItem(LAST_LOGIN); } catch { /* private mode */ } };

export function LoginPage() {
  const { needsSetup, refresh } = useSession();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = readLast();

  const submit = async (values: { login?: string; username?: string; password: string; name?: string; email?: string; remember?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      if (needsSetup) await post('/api/setup', values);
      else await post('/api/login', { username: values.login?.trim(), password: values.password });
      if (!needsSetup) saveLast(values.remember ? values.login?.trim() ?? null : null);
      await refresh();
    } catch (e) {
      if (needsSetup) message.error((e as Error).message); else setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="care-login">
      <aside className="care-login-brand">
        <HaLongTall />
        <div className="care-login-brand-text">
          <div className="care-login-mark"><span className="care-login-logo"><img src="/logo.png" alt="AdenZ Travel" /></span><span>Care</span></div>
          <p className="care-login-slogan">Chăm sóc khách hàng<br />từ những điều nhỏ nhất.</p>
        </div>
      </aside>

      <main className="care-login-main">
        <div className="care-login-form">
          <div className="care-login-logo care-login-logo-small"><img src="/logo.png" alt="AdenZ Travel" /></div>
          <Typography.Title level={1} style={{ margin: 0, fontSize: 34, lineHeight: 1.25, textAlign: 'center', letterSpacing: -0.4 }}>{needsSetup ? 'Tạo tài khoản Quản trị' : 'Chào mừng bạn quay trở lại!'}</Typography.Title>
          <Typography.Paragraph type="secondary" style={{ fontSize: 18, margin: '6px 0 36px', textAlign: 'center' }}>{needsSetup ? 'Tài khoản đầu tiên của ứng dụng' : 'Đăng nhập để tiếp tục'}</Typography.Paragraph>
          {needsSetup && <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Chỉ tạo được từ chính máy chủ đang chạy ứng dụng." />}
          {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} />}

          <Form layout="vertical" onFinish={submit} requiredMark={false} size="large" initialValues={{ login: last, remember: Boolean(last) }}>
            {needsSetup ? <>
              <Form.Item name="name" label="Họ và tên" rules={[{ required: true, whitespace: true, message: 'Nhập họ tên.' }]}><Input autoComplete="name" /></Form.Item>
              <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ.' }]}><Input autoComplete="email" /></Form.Item>
              <Form.Item name="username" label="Tên tài khoản" rules={[{ required: true, message: 'Nhập tên tài khoản.' }]}><Input autoComplete="username" /></Form.Item>
            </> : (
              <Form.Item name="login" label="Tên tài khoản" rules={[{ required: true, whitespace: true, message: 'Nhập tên tài khoản.' }]}>
                <Input prefix={<UserOutlined style={{ color: 'var(--muted)', fontSize: 18, marginRight: 4 }} />} autoComplete="username" autoFocus={!last} />
              </Form.Item>
            )}
            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu.' }, ...(needsSetup ? [{ min: 8, message: 'Ít nhất 8 ký tự.' }] : [])]}>
              <Input.Password prefix={<LockOutlined style={{ color: 'var(--muted)', fontSize: 18, marginRight: 4 }} />} autoComplete={needsSetup ? 'new-password' : 'current-password'} autoFocus={!needsSetup && Boolean(last)} />
            </Form.Item>
            {!needsSetup && <Form.Item name="remember" valuePropName="checked" style={{ marginTop: -4 }}><Checkbox>Ghi nhớ đăng nhập</Checkbox></Form.Item>}
            <Button type="primary" htmlType="submit" block loading={busy} style={{ height: 54, fontWeight: 700, fontSize: 18 }}>{needsSetup ? 'Tạo tài khoản' : 'Đăng nhập'}</Button>
          </Form>
        </div>
        <footer className="care-login-footer">© {new Date().getFullYear()} AdenZ Care · Đồ án lớp, dữ liệu mô phỏng</footer>
      </main>
    </div>
  );
}
