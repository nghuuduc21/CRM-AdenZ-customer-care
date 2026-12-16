import React, { createContext, useContext, useState } from 'react';
import { Button, Drawer, Empty, Form, Input, InputNumber, Modal, Select, Table, Tag, Timeline } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { C, L, date, local, type Kind } from '../shared.ts';
export type Row = Record<string, any>;
export type Data = Record<Kind, Row[]> & {
  user: Row;
  sales: Row[];
  catalog: Row[];
  by: Record<string, Map<number, Row>>;
  refresh: () => Promise<void>;
  write: (action: string, data: Row) => Promise<boolean>;
};
export const Context = createContext<Data>(null!);
export const useData = () => useContext(Context);
export const today = () => local(Date.now()).slice(0, 10);
export const day = (s: string) => (s ? s.split('-').reverse().join('/') : 'Chưa có');
export function who(d: Data, r: Row) {
  return d.by[C].get(r.cid)?.name || 'Chưa có';
}
export const seller = (r: Row) => r.sales_person?.[0]?.name || 'Chưa có';
export const options = (a: Row[], label = (x: Row) => x.name) =>
  a.map((x) => ({ value: x.id, label: label(x) }));
export const opts = (a: string[] | Record<string, string>) =>
  Array.isArray(a)
    ? a.map((value) => ({ value, label: value }))
    : Object.entries(a).map(([value, label]) => ({ value, label }));
export const catalog = (d: Data, kind: string) =>
  options(d.catalog.filter((x) => x.active && x.kind === kind));
export const choices = (d: Data) =>
  options(d[L], (r) => r.code + ' · ' + who(d, r) + ' · ' + (r.destination || 'Chưa có'));
export const tone = (s: string) => (
  <Tag
    bordered={false}
    color={
      /hủy/.test(s)
        ? 'red'
        : /Chưa|thiếu|nhu cầu/.test(s)
          ? 'orange'
          : /thành công|Thành công|Đã duyệt|đủ/.test(s)
            ? 'green'
            : 'blue'
    }
  >
    {s}
  </Tag>
);
export async function request(url: string, body?: Row) {
  const r = await fetch(
    '/internal/' + url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CRM': '1' },
          body: JSON.stringify(body),
        }
      : {},
  );
  const v = await r.json();
  if (!r.ok) throw Object.assign(Error(v.error), { status: r.status });
  return v;
}
export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="row">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export type Col = [string, (r: Row) => React.ReactNode];
/** Money and count columns align right with tabular digits. */
const MONEY = /^(Tổng tiền|Đã thu|Còn lại|Số tiền|Giá từ|Bản ghi|Trang)$/;
export function Grid({ rows, cols, size = 10 }: { rows: Row[]; cols: Col[]; size?: number }) {
  return (
    <Table<Row>
      rowKey="id"
      scroll={{ x: 'max-content' }}
      dataSource={rows}
      locale={{ emptyText: <Empty description="Chưa có dữ liệu" /> }}
      pagination={{ pageSize: size, hideOnSinglePage: true, showSizeChanger: false }}
      columns={cols.map(([title, render], i) => {
        const money = MONEY.test(title);
        return { title, key: i, align: money ? 'right' : undefined, className: money ? 'num' : undefined, render: (_: unknown, r: Row) => render(r) };
      })}
    />
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: React.ReactNode;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <Drawer title={title} open width="min(690px,100vw)" onClose={close}>
      {children}
    </Drawer>
  );
}
export function Edit({
  title,
  action,
  initial,
  children,
  close,
}: {
  title: string;
  action: string;
  initial?: Row;
  children: React.ReactNode;
  close: () => void;
}) {
  const [busy, set] = useState(false),
    d = useData();
  return (
    <Modal title={title} open footer={null} onCancel={close} maskClosable={!busy} zIndex={1250}>
      <Form
        layout="vertical"
        initialValues={initial}
        onFinish={async (v) => {
          set(true);
          if (await d.write(action, { ...initial, ...v })) close();
          set(false);
        }}
      >
        {children}
        <div className="tools end">
          <Button onClick={close}>Đóng</Button>
          <Button htmlType="submit" type="primary" loading={busy}>
            Lưu
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
export function Field({
  name,
  label,
  list,
  type = 'text',
  optional = false,
}: {
  name: string | (number | string)[];
  label: string;
  list?: Row[];
  type?: string;
  optional?: boolean;
}) {
  return (
    <Form.Item
      name={name}
      label={label}
      rules={[{ required: !optional, message: 'Vui lòng nhập ' + label.toLowerCase() }]}
    >
      {list ? (
        <Select showSearch optionFilterProp="label" options={list} placeholder="Chọn" />
      ) : type === 'money' || type === 'number' ? (
        <InputNumber<number>
          style={{ width: '100%' }}
          min={1}
          precision={0}
          formatter={(n) => (n ? Number(n).toLocaleString('vi-VN') : '')}
          parser={(v) => Number(v?.replace(/\D/g, ''))}
          addonAfter={type === 'money' ? 'đ' : undefined}
        />
      ) : type === 'password' ? (
        <Input.Password />
      ) : (
        <Input type={type} maxLength={150} />
      )}
    </Form.Item>
  );
}
export const Add = ({ label, click }: { label: string; click: () => void }) => (
  <Button type="primary" icon={<PlusOutlined />} onClick={click}>
    {label}
  </Button>
);
export function History({ rows }: { rows: Row[] }) {
  return rows.length ? (
    <Timeline
      items={rows
        .slice()
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((a) => ({
          children: (
            <>
              <b>{a.title}</b>
              <div>
                {date(a.at)} · {a.creator_name} · {a.source_info.code}
              </div>
              {a.remind_at && <Tag color="gold">Nhắc {date(a.remind_at)}</Tag>}
            </>
          ),
        }))}
    />
  ) : (
    <Empty description="Chưa có hoạt động" />
  );
}
/** Destination photos from the AdenZ Travel website, served locally from /img/dest. */
const PHOTOS: [RegExp, string][] = [
  [/nhật/, 'nhat-ban'], [/hàn quốc|seoul|busan/, 'han-quoc'], [/đài loan/, 'dai-loan'],
  [/trung quốc|bắc kinh|thượng hải/, 'trung-quoc'], [/thái lan|bangkok|pattaya|phuket/, 'thai-lan'],
  [/singapore/, 'singapore'], [/phú quốc/, 'phu-quoc'], [/đà nẵng|hội an/, 'da-nang'],
];
export const destPhoto = (name?: string) => {
  const n = (name || '').toLocaleLowerCase('vi');
  const f = PHOTOS.find(([re]) => re.test(n))?.[1];
  return f ? '/img/dest/' + f + '.jpg' : null;
};
/** Small photo of the destination, or an empty tile with the compass when there is none. */
export function Thumb({ name, size = 'sm' }: { name?: string; size?: 'sm' | 'wide' }) {
  const src = destPhoto(name);
  return src ? (
    <img className={'thumb ' + size} src={src} alt="" aria-hidden decoding="async" />
  ) : (
    <span className={'thumb empty ' + size} aria-hidden />
  );
}
export const orderLink = (o: Row) => <a href={'/orders/' + o.id}>{o.code}</a>;
export const leadLink = (l: Row) => <a href={'/leads/' + l.id}>{l.code}</a>;
