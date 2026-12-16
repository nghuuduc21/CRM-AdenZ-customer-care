import { useState } from 'react';
import { P, productTypes, vnd } from '../../shared.ts';
import { Add, Edit, Field, Grid, Panel, Thumb, opts, useData } from '../ui';
export default function Products() {
  const d = useData(),
    [open, set] = useState(false);
  return (
    <Panel
      title="Danh mục dịch vụ"
      action={d.user.role !== 'sale' && <Add label="Thêm sản phẩm" click={() => set(true)} />}
    >
      <Grid
        rows={d[P]}
        cols={[
          ['Mã', (r) => r.code],
          ['Sản phẩm', (r) => (
            <span className="with-thumb">
              <Thumb name={r.name} />
              <b>{r.name}</b>
            </span>
          )],
          ['Loại', (r) => productTypes[r.type]],
          ['Thời lượng', (r) => r.duration],
          ['Thị trường', (r) => r.market],
          ['Giá từ', (r) => vnd(r.pricing.price_rules[0].price)],
        ]}
      />
      {open && (
        <Edit title="Sản phẩm tour" action={P} close={() => set(false)}>
          <Field name="name" label="Tên" />
          <Field name="type" label="Loại" list={opts(productTypes)} />
          <Field name="duration" label="Thời lượng" />
          <Field name="market" label="Thị trường" />
          <Field name="price" type="money" label="Giá từ" />
        </Edit>
      )}
    </Panel>
  );
}
