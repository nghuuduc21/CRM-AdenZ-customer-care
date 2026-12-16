import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button, Descriptions, Input, Segmented, Select } from 'antd';
import { C, L, Q, A, O, destinations, states, vnd } from '../../shared.ts';
import {
  Add,
  Edit,
  Field,
  Grid,
  History,
  Panel,
  Sheet,
  catalog,
  leadLink,
  options,
  opts,
  seller,
  tone,
  useData,
  who,
  orderLink,
  type Row,
  Thumb,
  destPhoto,
} from '../ui';
import { QuoteForm } from './Quotes';
import { ActivityForm } from './Activities';
import { OrderForm } from './Orders';
const stages = [0, 3, 1, 2];
export default function Leads() {
  const d = useData(),
    { id } = useParams(),
    go = useNavigate();
  const [view, set] = useState('Danh sách'),
    [q, search] = useState(''),
    [dialog, show] = useState(''),
    [loss, lose] = useState(0),
    [page, more] = useState(20);
  const rows = d[L].filter((l) => (l.code + ' ' + who(d, l) + ' ' + l.destination).toLowerCase().includes(q));
  const l = d.by[L].get(Number(id)),
    o = d[O].find((x) => x.pid === l?.id);
  function move(x: Row, status: number) {
    if (!x || x.status_code === status) return;
    if (status === 2) lose(x.id);
    else void d.write('status', { lead: x.id, status });
  }
  const change = (x: Row) => (
    <Select
      style={{ width: 158 }}
      aria-label={'Trạng thái ' + x.code}
      value={x.status_code}
      options={stages.map((value) => ({ value, label: tone(states[value]) }))}
      onChange={(n) => move(x, n)}
    />
  );
  const close = () => show('');
  return (
    <Panel
      title={'Cơ hội bán hàng · ' + rows.length}
      action={<Add label="Tạo lead" click={() => show('lead')} />}
    >
      <div className="tools">
        <Input.Search
          placeholder="Mã, khách hoặc điểm đến"
          allowClear
          onChange={(e) => search(e.target.value.toLowerCase())}
        />
        <Segmented aria-label="Cách xem" value={view} options={['Danh sách', 'Kanban']} onChange={set} />
      </div>
      {view === 'Danh sách' ? (
        <Grid
          rows={rows}
          cols={[
            ['Lead', leadLink],
            ['Khách', (x) => who(d, x)],
            ['Điểm đến', (x) => x.destination],
            ['Nguồn', (x) => x.source.name],
            ['Phụ trách', seller],
            ['Trạng thái', change],
          ]}
        />
      ) : (
        <div className="board">
          {stages.map((n) => {
            const list = rows.filter((r) => r.status_code === n);
            return (
              <div
                key={n}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const x = d.by[L].get(+e.dataTransfer.getData('text/plain'));
                  if (x) move(x, n);
                }}
              >
                <h3 className="col-head">
                  {states[n]} <span className="count">{list.length}</span>
                </h3>
                {!list.length && <div className="col-empty">Cột trống · thả lead vào đây</div>}
                {list.slice(0, page).map((r) => (
                  <article
                    key={r.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', String(r.id))}
                  >
                    {leadLink(r)}
                    <h3>{who(d, r)}</h3>
                    <p>
                      {r.destination} · {r.pax_count} khách
                    </p>
                    <p>{seller(r)}</p>
                    {change(r)}
                  </article>
                ))}
                {list.length > page && <Button onClick={() => more(page + 20)}>Xem thêm</Button>}
              </div>
            );
          })}
        </div>
      )}
      {dialog === 'lead' && (
        <Edit title="Tạo lead" action={L} close={close}>
          <Field
            name="customer"
            label="Khách hàng"
            list={options(d[C], (x) => x.code + ' · ' + x.name + ' · ' + seller(x))}
          />
          <div className="pair">
            <Field name="source" label="Nguồn" list={catalog(d, 'source')} />
            <Field name="destination" label="Điểm đến" list={opts(destinations)} />
            <Field name="pax_count" type="number" label="Số khách" />
            <Field name="budget_per_pax" type="money" label="Ngân sách mỗi khách" />
          </div>
          <Field name="travel_month" type="month" label="Tháng dự định đi" />
        </Edit>
      )}
      {!!loss && (
        <Edit title="Hủy lead" action="status" initial={{ lead: loss, status: 2 }} close={() => lose(0)}>
          <Field name="reason" label="Lý do hủy" list={catalog(d, 'reason')} />
        </Edit>
      )}
      {id && (
        <Sheet title={l ? l.code + ' · ' + who(d, l) : 'Không tìm thấy lead'} close={() => go('/leads')}>
          {l && (
            <>
              {destPhoto(l.destination) && <Thumb name={l.destination} size="wide" />}
              <div className="tools">
                {change(l)}
                {l.lost_reason}
                {o
                  ? orderLink(o)
                  : l.status_code === 1 && <Add label="Tạo đơn" click={() => show('order')} />}
              </div>
              <Descriptions
                column={2}
                items={Object.entries({
                  'Điểm đến': l.destination,
                  'Phụ trách': seller(l),
                  'Số khách': l.pax_count,
                  Nguồn: l.source.name,
                  'Ngân sách mỗi khách': vnd(l.budget_per_pax),
                  'Tháng đi': l.travel_month?.split('-').reverse().join('/'),
                }).map(([label, children]) => ({ label, key: label, children }))}
              />
              <div className="row">
                <h3>Báo giá</h3>
                <Add label="Báo giá" click={() => show('quote')} />
              </div>
              {d[Q].filter((r) => r.pid === l.id).map((r) => (
                <p key={r.id}>
                  {r.code} · {r.status} · {vnd(r.total_revenue.base)}
                </p>
              ))}
              <div className="row">
                <h3>Hoạt động</h3>
                <Add label="Ghi nhanh" click={() => show('activity')} />
              </div>
              <History rows={d[A].filter((a) => a.pid === l.id)} />
            </>
          )}
        </Sheet>
      )}
      {l && dialog === 'quote' && <QuoteForm x={{ pid: l.id }} close={close} />}
      {l && dialog === 'activity' && <ActivityForm lead={l.id} close={close} />}
      {l && dialog === 'order' && <OrderForm lead={l} close={close} />}
    </Panel>
  );
}
