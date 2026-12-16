import { useState } from 'react';
import { Alert, Button, Input, Form } from 'antd';
import { CompassFilled, LockOutlined, UserOutlined } from '@ant-design/icons';
import { request, type Row } from '../ui';
export default function Login({ reload }: { reload: () => Promise<void> }) {
  const [busy, set] = useState(false),
    [err, error] = useState('');
  async function login(v: Row) {
    set(true);
    error('');
    try {
      await request('login', v);
      await reload();
    } catch (e: any) {
      error(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div className="login">
      <aside>
        <div className="brand">
          <CompassFilled /> AdenZ CRM
        </div>
        <h1>
          Hành trình mới,
          <br />
          khởi đầu từ đây.
        </h1>
        <img className="login-photo" src="/img/login.jpg" alt="" aria-hidden decoding="async" />
      </aside>
      <Form layout="vertical" onFinish={login}>
        <small>ADENZ TRAVEL · MÔ PHỎNG</small>
        <h1>Đăng nhập</h1>
        {err && <Alert type="error" message={err} />}
        <Form.Item label="Tài khoản" name="login" rules={[{ required: true, message: 'Nhập tài khoản' }]}>
          <Input prefix={<UserOutlined />} autoComplete="username" />
        </Form.Item>
        <Form.Item label="Mật khẩu" name="pass" rules={[{ required: true, message: 'Nhập mật khẩu' }]}>
          <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
        </Form.Item>
        <Button block type="primary" htmlType="submit" loading={busy}>
          Đăng nhập
        </Button>
      </Form>
    </div>
  );
}
