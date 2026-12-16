import { useState } from 'react';
import { Button, Popconfirm, Segmented } from 'antd';
import { O, R, date, methods, vnd } from '../../shared.ts';
import {
  Add,
  Edit,
  Field,
  Panel,
  Grid,
  options,
  opts,
  orderLink,
  tone,
  useData,
  who,
  type Row,
  type Col,
} from '../ui';
export function ReceiptForm({ order, close }: { order?: number; close: () => void }) {
  const d = useData();
  return (
    <Edit title="Lập phiếu thu" action={R} initial={{ order }} close={close}>
      {!order && (
        <Field
          name="order"
          label="Đơn còn dư nợ"
          list={options(
            d[O].filter((o) => o.total_remaining.base > 0),
            (o) => o.code + ' · ' + who(d, o) + ' · ' + vnd(o.total_remaining.base),
          )}
        />
      )}
      <Field name="amount" label="Số tiền" type="money" />
      <Field name="method" label="Phương thức" list={opts(methods)} />
    </Edit>
  );
}
export function ReceiptTable({ rows }: { rows: Row[] }) {
  const d = useData();
  const cols: Col[] = [
    ['Phiếu', (r) => r.code],
    ['Đơn', (r) => orderLink(d.by[O].get(r.pid)!)],
    ['Khách', (r) => who(d, r)],
    ['Ngày thu', (r) => date(r.payment_date_iso)],
    ['Phương thức', (r) => r.method.name],
    ['Số tiền', (r) => <b>{vnd(r.total_amount.base)}</b>],
    ['Trạng thái', (r) => tone(r.approve_status.label)],
  ];
  if (d.user.role !== 'sale')
    cols.push([
      '',
      (r) =>
        r.approve_status.label === 'Chưa duyệt' && (
          <Popconfirm
            title={'Duyệt ' + r.code + ' · ' + vnd(r.total_amount.base) + '?'}
            onConfirm={() => d.write('approve', { id: r.id })}
          >
            <Button>Duyệt</Button>
          </Popconfirm>
        ),
    ]);
  return <Grid rows={rows} cols={cols} />;
}
export default function Receipts() {
  const d = useData(),
    [mode, set] = useState('Chờ duyệt'),
    [open, show] = useState(false);
  return (
    <Panel title="Thu tiền theo đơn" action={<Add label="Lập phiếu" click={() => show(true)} />}>
      <div className="tools">
        <Segmented options={['Chờ duyệt', 'Tất cả']} value={mode} onChange={set} />
      </div>
      <ReceiptTable rows={d[R].filter((r) => mode === 'Tất cả' || r.approve_status.label === 'Chưa duyệt')} />
      {open && <ReceiptForm close={() => show(false)} />}
    </Panel>
  );
}
