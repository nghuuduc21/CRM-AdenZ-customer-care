import { useState } from 'react';
import { useParams, useNavigate } from 'react-router';
import { AutoComplete, Button, Form, Input } from 'antd';
import { L, O, R, P, service, vnd } from '../../shared.ts';
import {
  Add,
  Edit,
  Field,
  Grid,
  Panel,
  Sheet,
  day,
  options,
  opts,
  orderLink,
  tone,
  useData,
  who,
  type Row,
} from '../ui';
import { ReceiptForm, ReceiptTable } from './Receipts';
export function OrderForm({ lead, close }: { lead?: Row; close: () => void }) {
  const d = useData(),
    existing = new Set(d[O].map((o) => o.pid));
  return (
    <Edit
      title="Tạo đơn từ lead thành công"
      action={O}
      initial={{ lead: lead?.id, items: [{ kind: 'tour', name: lead?.service }] }}
      close={close}
    >
      {!lead && (
        <Field
          name="lead"
          label="Lead chưa có đơn"
          list={options(
            d[L].filter((l) => l.status_code === 1 && !existing.has(l.id)),
            (l) => l.code + ' · ' + who(d, l),
          )}
        />
      )}
      <div className="pair">
        <Field type="date" name="start" label="Ngày đi" />
        <Field type="date" name="end" label="Ngày về" />
      </div>
      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map((f) => (
              <div key={f.key} className="service">
                <Field name={[f.name, 'kind']} label="Loại" list={opts(service)} />
                <Form.Item name={[f.name, 'name']} label="Dịch vụ" rules={[{ required: true }]}>
                  <AutoComplete options={d[P].map((p) => ({ value: p.name }))} />
                </Form.Item>
                <Field type="money" name={[f.name, 'amount']} label="Thành tiền" />
                <Button
                  danger
                  disabled={fields.length === 1}
                  onClick={() => remove(f.name)}
                  aria-label="Bỏ dòng"
                >
                  ×
                </Button>
              </div>
            ))}
            <Button onClick={() => add({ kind: 'tour' })}>+ Dịch vụ</Button>
          </>
        )}
      </Form.List>
      <Form.Item shouldUpdate>
        {({ getFieldValue }) => (
          <h3>
            Tổng tiền ·{' '}
            {vnd((getFieldValue('items') || []).reduce((n: number, x: Row) => n + (x?.amount || 0), 0))}
          </h3>
        )}
      </Form.Item>
    </Edit>
  );
}
export default function Orders() {
  const d = useData(),
    [open, set] = useState(''),
    { id } = useParams(),
    go = useNavigate(),
    o = d.by[O].get(Number(id)),
    [q, search] = useState('');
  const close = () => set('');
  return (
    <Panel title="Danh sách đơn hàng" action={<Add label="Tạo đơn" click={() => set('new')} />}>
      <div className="tools">
        <Input.Search
          placeholder="Mã đơn hoặc tên khách"
          allowClear
          onChange={(e) => search(e.target.value.toLowerCase())}
        />
      </div>
      <Grid
        rows={d[O].filter((x) => (x.code + ' ' + who(d, x)).toLowerCase().includes(q))}
        cols={[
          ['Mã đơn', orderLink],
          ['Khách', (x) => who(d, x)],
          ['Ngày đi', (x) => day(x.services[0].item_info.tour_info.departure_date)],
          ['Tổng tiền', (x) => vnd(x.total_payment.base)],
          ['Đã thu', (x) => vnd(x.total_paid.base)],
          ['Còn lại', (x) => vnd(x.total_remaining.base)],
          ['Thanh toán', (x) => tone(x.payment_state)],
        ]}
      />
      {id && (
        <Sheet title={o?.code || 'Không tìm thấy đơn'} close={() => go('/orders')}>
          {o && (
            <>
              <h2>
                {who(d, o)} · {o.destination}
              </h2>
              <p>
                {o.order_at} · {o.status} · {o.payment_state}
              </p>
              {o.services.map((s: Row) => (
                <p key={s.id}>
                  {s.item_info.name} · {day(s.item_info.tour_info.departure_date)} –{' '}
                  {day(s.item_info.tour_info.return_date)} · <b>{vnd(s.amount.base)}</b>
                </p>
              ))}
              <p>
                Tổng {vnd(o.total_payment.base)} · Đã thu {vnd(o.total_paid.base)} · Còn{' '}
                {vnd(o.total_remaining.base)}
              </p>
              {o.total_remaining.base > 0 && <Add label="Lập phiếu thu" click={() => set('receipt')} />}
              <ReceiptTable rows={d[R].filter((r) => r.pid === o.id)} />
            </>
          )}
        </Sheet>
      )}
      {open === 'new' && <OrderForm close={close} />}
      {open === 'receipt' && o && <ReceiptForm order={o.id} close={close} />}
    </Panel>
  );
}
