import { useState, useEffect } from 'react';
import { Alert, Button, Input, Modal, Popconfirm, Spin, Tabs, Typography, App } from 'antd';
import { date, roles } from '../../shared.ts';
import { Add, Edit, Field, Grid, Panel, request, opts, useData, type Row } from '../ui';
export default function Settings() {
  const d = useData(),
    { message } = App.useApp();
  const [state, set] = useState<Row>(),
    [error, err] = useState(''),
    [name, label] = useState(''),
    [token, reveal] = useState(''),
    [busy, wait] = useState(false),
    [open, show] = useState(false);
  async function load() {
    try {
      set(await request('admin'));
      err('');
    } catch (e: any) {
      err(e.message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function act(type: string, r: Row) {
    wait(true);
    try {
      const result = await request('admin/' + type, r);
      if (result.token) {
        reveal(result.token);
        label('');
      }
      await load();
      if (['catalog', 'active'].includes(type)) await d.refresh();
    } catch (e: any) {
      message.error(e.message);
    } finally {
      wait(false);
    }
  }
  if (error) return <Alert type="error" message={error} action={<Button onClick={load}>Thử lại</Button>} />;
  if (!state) return <Spin />;
  const catalog = (kind: string) => (
    <Grid
      rows={d.catalog.filter((r) => r.kind === kind)}
      cols={[
        ['Tên', (r) => r.name],
        ['Trạng thái', (r) => (r.active ? 'Đang dùng' : 'Đã tắt')],
        [
          '',
          (r) => (
            <Button disabled={busy} onClick={() => act('catalog', { id: r.id, kind })}>
              {r.active ? 'Tắt' : 'Bật'}
            </Button>
          ),
        ],
      ]}
    />
  );
  return (
    <Panel title="Quản trị hệ thống" action={<Button onClick={load}>Làm mới</Button>}>
      <Tabs
        onChange={() => void load()}
        items={[
          {
            key: 'staff',
            label: 'Nhân viên',
            children: (
              <>
                <Add label="Thêm nhân viên" click={() => show(true)} />
                <Grid
                  rows={state.staff}
                  cols={[
                    ['Tên', (r) => r.name],
                    ['Tài khoản', (r) => r.login],
                    ['Vai trò', (r) => roles[r.role]],
                    ['Trạng thái', (r) => (r.active ? 'Đang dùng' : 'Đã khóa')],
                    [
                      '',
                      (r) =>
                        d.user.id !== r.id && (
                          <Popconfirm
                            title={r.active ? 'Khóa nhân viên và thu hồi khóa API của họ?' : 'Mở tài khoản?'}
                            onConfirm={() => act('active', { id: r.id })}
                          >
                            <Button>{r.active ? 'Khóa' : 'Mở'}</Button>
                          </Popconfirm>
                        ),
                    ],
                  ]}
                />
              </>
            ),
          },
          {
            key: 'lists',
            label: 'Danh mục',
            children: (
              <div className="pair">
                <div>
                  <h3>Nguồn khách</h3>
                  {catalog('source')}
                </div>
                <div>
                  <h3>Lý do hủy</h3>
                  {catalog('reason')}
                </div>
              </div>
            ),
          },
          {
            key: 'token',
            label: 'Token API',
            children: (
              <>
                <div className="tools">
                  <Input value={name} placeholder="Tên kết nối" onChange={(e) => label(e.target.value)} />
                  <Button
                    loading={busy}
                    disabled={!name.trim()}
                    type="primary"
                    onClick={() => act('token', { label: name })}
                  >
                    Tạo token
                  </Button>
                </div>
                <Grid
                  rows={state.tokens}
                  cols={[
                    ['Tên', (r) => r.label],
                    ['Tạo lúc', (r) => date(r.created)],
                    ['Dùng gần nhất', (r) => r.used && date(r.used)],
                    [
                      '',
                      (r) =>
                        r.revoked ? (
                          'Đã thu hồi'
                        ) : (
                          <Popconfirm title="Thu hồi token?" onConfirm={() => act('revoke', { id: r.id })}>
                            <Button danger>Thu hồi</Button>
                          </Popconfirm>
                        ),
                    ],
                  ]}
                />
              </>
            ),
          },
          {
            key: 'logs',
            label: 'Nhật ký API',
            children: (
              <Grid
                rows={state.logs}
                cols={[
                  ['Lúc', (r) => date(r.at)],
                  ['Người tạo khóa', (r) => r.name],
                  ['Kết nối', (r) => r.label],
                  ['Tài nguyên', (r) => r.path],
                  ['Trang', (r) => r.page],
                  ['Bản ghi', (r) => r.amount],
                  ['Mã phản hồi', (r) => r.status],
                ]}
              />
            ),
          },
        ]}
      />
      {open && (
        <Edit
          title="Thêm nhân viên"
          action="admin/staff"
          close={() => {
            show(false);
            void load();
          }}
        >
          <Field name="name" label="Tên giả" />
          <Field name="login" label="Tài khoản" />
          <Field name="role" label="Vai trò" list={opts(roles)} />
          <Field name="pass" label="Mật khẩu (ít nhất 10 ký tự)" type="password" />
        </Edit>
      )}
      {!!token && (
        <Modal
          open
          title="Token chỉ hiển thị một lần"
          footer={<Button onClick={() => reveal('')}>Đã lưu</Button>}
          maskClosable={false}
          onCancel={() => reveal('')}
        >
          <Typography.Paragraph copyable>{token}</Typography.Paragraph>
        </Modal>
      )}
    </Panel>
  );
}
