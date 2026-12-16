import { useState } from 'react';
import { Button, Input, Select, Tag } from 'antd';
import { A, C, L, O, groups, medals, vnd } from '../../shared.ts';
import {
  Add,
  Edit,
  Field,
  Grid,
  History,
  Panel,
  Sheet,
  catalog,
  day,
  leadLink,
  options,
  opts,
  orderLink,
  seller,
  today,
  useData,
  type Row,
} from '../ui';
export default function Customers() {
  const d = useData(),
    [q, setQ] = useState(''),
    [filters, set] = useState<Row>({}),
    [id, peek] = useState(0),
    [adding, add] = useState(false);
  const c = d.by[C].get(id),
    orders = d[O].filter((x) => x.cid === id),
    trips = orders.filter((o) => o.services[0].item_info.tour_info.return_date <= today()),
    leadsOf = d[L].filter((l) => l.cid === id);
  const rows = d[C].filter(
    (x) =>
      [x.name, x.code, x.email.primary, x.phone.primary?.number]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      Object.entries(filters).every(
        ([k, v]) => !v || ({ source: x.source.id, sale: x.sales_person[0].id } as Row)[k] === v || x[k] === v,
      ),
  );
  const lists: [string, string, Row[]][] = [
    ['sub_group', 'Nhóm', opts(groups)],
    ['medal', 'Hạng', opts(medals)],
    ['source', 'Nguồn', options(d.catalog.filter((x) => x.kind === 'source'))],
    ['sale', 'Nhân viên', options(d.sales)],
  ];
  return (
    <Panel
      title={'Danh sách khách · ' + rows.length}
      action={<Add label="Thêm khách" click={() => add(true)} />}
    >
      <div className="tools">
        <Input.Search
          allowClear
          placeholder="Tên, mã, điện thoại, email"
          onChange={(e) => setQ(e.target.value)}
        />
        {lists.map(([k, p, l]) => (
          <Select
            key={k}
            allowClear
            placeholder={p}
            options={l}
            onChange={(v) => set({ ...filters, [k]: v })}
          />
        ))}
      </div>
      <Grid
        rows={rows}
        cols={[
          [
            'Khách hàng',
            (x) => (
              <Button type="link" onClick={() => peek(x.id)}>
                {x.name}
              </Button>
            ),
          ],
          ['Mã', (x) => x.code],
          ['Điện thoại', (x) => x.phone.primary?.number || <small>Chưa có</small>],
          ['Nhóm', (x) => x.sub_group],
          ['Hạng', (x) => <Tag>{x.medal}</Tag>],
          ['Nguồn', (x) => x.source.name],
          ['Phụ trách', seller],
        ]}
      />
      {adding && (
        <Edit title="Thêm khách mô phỏng" action={C} close={() => add(false)}>
          <Field name="name" label="Họ tên giả" />
          <div className="pair">
            <Field name="phone" label="Điện thoại giả (0900xxxxxx)" optional />
            <Field name="email" label="Email giả (@example.com)" optional type="email" />
          </div>
          {lists.map(([k, p, l]) =>
            k === 'sale' && d.user.role === 'sale' ? null : (
              <Field key={k} name={k} label={p} list={k === 'source' ? catalog(d, k) : l} />
            ),
          )}
        </Edit>
      )}
      {c && (
        <Sheet title={c.name + ' · ' + c.code} close={() => peek(0)}>
          <p>{[c.phone.primary?.number, c.email.primary].filter(Boolean).join(' · ') || 'Chưa có liên hệ'}</p>
          <p>
            {seller(c)} · {c.source.name} · {c.medal}
          </p>
          <h3>Điểm đến đã đi</h3>
          {!trips.length && <small>Chưa có chuyến đi</small>}
          {trips.map((o) => (
              <Tag key={o.id}>
                {o.destination} · {day(o.services[0].item_info.tour_info.departure_date)}
              </Tag>
            ))}
          <h3>Lead</h3>
          {!leadsOf.length && <small>Chưa có lead</small>}
          {leadsOf.map((l) => (
            <p key={l.id}>
              {leadLink(l)} · {l.destination} · {l.status_title}
            </p>
          ))}
          <h3>Đơn hàng</h3>
          {!orders.length && <small>Chưa có đơn</small>}
          {orders.map((o) => (
            <p key={o.id}>
              {orderLink(o)} · {vnd(o.total_payment.base)} · {o.payment_state}
            </p>
          ))}
          <h3>Hoạt động</h3>
          <History rows={d[A].filter((a) => a.cid === id)} />
        </Sheet>
      )}
    </Panel>
  );
}
