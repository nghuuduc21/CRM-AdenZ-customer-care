import { useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Input, Typography } from 'antd';
import { AimOutlined, LineChartOutlined, LockOutlined, ThunderboltOutlined, UserOutlined } from '@ant-design/icons';
import { Illustration } from '../../components/Illustration';
import { post } from '../../api/client';
import { useSession } from '../../auth/session';

const LAST_LOGIN = 'lead.lastLogin';
const readLast = () => { try { return localStorage.getItem(LAST_LOGIN) ?? ''; } catch { return ''; } };
const saveLast = (value: string | null) => { try { if (value) localStorage.setItem(LAST_LOGIN, value); else localStorage.removeItem(LAST_LOGIN); } catch { /* private mode */ } };

const FEATURES = [
  { icon: <AimOutlined />, text: 'Chấm điểm khả năng đặt tour của từng khách' },
  { icon: <ThunderboltOutlined />, text: 'Chăm sóc tự động theo mức và phân khúc' },
  { icon: <LineChartOutlined />, text: 'Chỉ số vận hành của đội sale theo tháng' },
];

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
        <div className="care-login-logo"><img src="/logo.png" alt="AdenZ Travel" /></div>
        <div className="care-login-art"><Illustration art="journey" width={400} /></div>
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.2, letterSpacing: -0.3 }}>AdenZ Care</div>
          <div style={{ fontSize: 17, opacity: 0.88, marginTop: 10, maxWidth: 400, lineHeight: 1.55 }}>Chăm sóc và chấm điểm khách hàng tiềm năng trên dữ liệu CRM.</div>
          <ul className="care-login-features">
            {FEATURES.map((f) => <li key={f.text}><span>{f.icon}</span>{f.text}</li>)}
          </ul>
        </div>
      </aside>

      <main className="care-login-main">
        <div className="care-login-form">
          <div className="care-login-logo care-login-logo-small"><img src="/logo.png" alt="AdenZ Travel" /></div>
          <Typography.Title level={2} style={{ margin: 0, fontSize: 28, lineHeight: 1.25 }}>{needsSetup ? 'Tạo tài khoản Quản trị' : 'Chào mừng bạn quay trở lại!'}</Typography.Title>
          <Typography.Paragraph type="secondary" style={{ fontSize: 15, margin: '6px 0 28px' }}>{needsSetup ? 'Tài khoản đầu tiên của ứng dụng' : 'Đăng nhập để tiếp tục'}</Typography.Paragraph>
          {needsSetup && <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Chỉ tạo được từ chính máy chủ đang chạy ứng dụng." />}
          {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} />}

          <Form layout="vertical" onFinish={submit} requiredMark={false} size="large" initialValues={{ login: last, remember: Boolean(last) }}>
            {needsSetup ? <>
              <Form.Item name="name" label="Họ và tên" rules={[{ required: true, whitespace: true, message: 'Nhập họ tên.' }]}><Input autoComplete="name" /></Form.Item>
              <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Nhập email hợp lệ.' }]}><Input autoComplete="email" /></Form.Item>
              <Form.Item name="username" label="Tên tài khoản" rules={[{ required: true, message: 'Nhập tên tài khoản.' }]}><Input autoComplete="username" /></Form.Item>
            </> : (
              <Form.Item name="login" label="Tên tài khoản" rules={[{ required: true, whitespace: true, message: 'Nhập tên tài khoản.' }]}>
                <Input prefix={<UserOutlined style={{ color: 'var(--faint)' }} />} autoComplete="username" autoFocus={!last} />
              </Form.Item>
            )}
            <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu.' }, ...(needsSetup ? [{ min: 8, message: 'Ít nhất 8 ký tự.' }] : [])]}>
              <Input.Password prefix={<LockOutlined style={{ color: 'var(--faint)' }} />} autoComplete={needsSetup ? 'new-password' : 'current-password'} autoFocus={!needsSetup && Boolean(last)} />
            </Form.Item>
            {!needsSetup && <Form.Item name="remember" valuePropName="checked" style={{ marginTop: -4 }}><Checkbox>Ghi nhớ đăng nhập</Checkbox></Form.Item>}
            <Button type="primary" htmlType="submit" block loading={busy} style={{ height: 48, fontWeight: 600 }}>{needsSetup ? 'Tạo tài khoản' : 'Đăng nhập'}</Button>
          </Form>
        </div>
        <footer className="care-login-footer">© {new Date().getFullYear()} Đồ án lớp · Dữ liệu mô phỏng, không phải dữ liệu khách hàng thật</footer>
      </main>
    </div>
  );
}
