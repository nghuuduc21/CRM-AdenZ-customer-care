import { useState } from 'react';
import { Segmented } from 'antd';
import { A, activities, date } from '../../shared.ts';
import { Add, Edit, Field, Panel, Grid, choices, opts, useData, who, leadLink } from '../ui';
export function ActivityForm({ lead, close }: { lead?: number; close: () => void }) {
  const d = useData();
  return (
    <Edit title="Ghi hoạt động" action={A} initial={{ lead }} close={close}>
      {!lead && <Field name="lead" label="Lead" list={choices(d)} />}
      <Field name="type" label="Hoạt động" list={opts(activities)} />
      <Field name="remind" label="Lịch nhắc (giờ Việt Nam)" type="datetime-local" optional />
    </Edit>
  );
}
export default function Activities() {
  const d = useData(),
    [mode, set] = useState('Tất cả'),
    [open, show] = useState(false);
  return (
    <Panel title="Nhật ký chăm sóc" action={<Add label="Ghi hoạt động" click={() => show(true)} />}>
      <div className="tools">
        <Segmented options={['Tất cả', 'Lịch nhắc']} value={mode} onChange={set} />
      </div>
      <Grid
        rows={
          mode === 'Tất cả'
            ? d[A]
            : d[A].filter((a) => a.remind_at).sort((a, b) => b.remind_at.localeCompare(a.remind_at))
        }
        cols={[
          ['Thời gian', (r) => date(r.at)],
          ['Khách', (r) => who(d, r)],
          ['Hoạt động', (r) => r.title],
          ['Lead', (r) => leadLink(d.by.leads.get(r.pid)!)],
          ['Người ghi', (r) => r.creator_name],
          ['Nhắc lúc', (r) => r.remind_at && date(r.remind_at)],
        ]}
      />
      {open && <ActivityForm close={() => show(false)} />}
    </Panel>
  );
}
