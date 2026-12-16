import { useState } from 'react';
import { Button } from 'antd';
import { Q, quotes, vnd } from '../../shared.ts';
import { Add, Edit, Grid, Field, Panel, choices, leadLink, tone, useData, who, type Row } from '../ui';
export function QuoteForm({ x, close }: { x: Row; close: () => void }) {
  const d = useData();
  return (
    <Edit
      title={x.id ? 'Cập nhật báo giá' : 'Tạo báo giá'}
      action={Q}
      close={close}
      initial={{ id: x.id, lead: x.pid, amount: x.total_revenue?.base, status: x.status_code ?? 1 }}
    >
      {!x.pid && <Field name="lead" label="Lead" list={choices(d)} />}
      <Field name="status" label="Trạng thái" list={quotes.map((label, i) => ({ value: i + 1, label }))} />
      <Field name="amount" label="Tổng tiền" type="money" />
    </Edit>
  );
}
export default function Quotes() {
  const d = useData(),
    [x, set] = useState<Row>();
  return (
    <Panel title="Báo giá dịch vụ" action={<Add label="Tạo báo giá" click={() => set({})} />}>
      <Grid
        rows={d[Q]}
        cols={[
          ['Mã báo giá', (r) => r.code],
          ['Khách', (r) => who(d, r)],
          ['Lead', (r) => leadLink(d.by.leads.get(r.pid)!)],
          ['Trạng thái', (r) => tone(r.status)],
          ['Tổng tiền', (r) => vnd(r.total_revenue.base)],
          ['', (r) => <Button onClick={() => set(r)}>Cập nhật</Button>],
        ]}
      />
      {x && <QuoteForm x={x} close={() => set(undefined)} />}
    </Panel>
  );
}
