import { Link } from 'react-router';
import { Card, Empty, Progress, Tag } from 'antd';
import { CompassOutlined, WalletOutlined, FileDoneOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { A, L, O, R, local, date, vnd } from '../../shared.ts';
import { Panel, today, useData, who } from '../ui';
import { ReceiptTable } from './Receipts';
export default function Home() {
  const d = useData(),
    now = today(),
    month = now.slice(0, 7);
  const pending = d[R].filter((x) => x.approve_status.label === 'Chưa duyệt');
  const paid = d[R].filter(
    (x) => x.approve_status.label === 'Đã duyệt' && local(x.payment_date_iso).startsWith(month),
  );
  const work = d[L].filter((x) => x.status_code === 3);
  const sellers = d.sales
    .filter((s) => d.user.role !== 'sale' || s.id === d.user.id)
    .map((s) => ({ id: s.id, name: s.name, count: work.filter((l) => l.sales_person[0].id === s.id).length }))
    .sort((a, b) => b.count - a.count);
  const reminders = d[A].filter((a) => a.remind_at && Date.parse(a.remind_at) >= Date.now())
    .sort((a, b) => a.remind_at.localeCompare(b.remind_at))
    .slice(0, 4);
  const stats = [
    [
      'Lead mới hôm nay',
      d[L].filter((x) => local(x.at).startsWith(now)).length,
      <CompassOutlined />,
      'leads',
    ],
    [
      'Đơn chốt tháng này',
      d[O].filter((x) => local(x.order_at_iso).startsWith(month) && x.status_code === 1).length,
      <FileDoneOutlined />,
      'orders',
    ],
    [
      'Đã thu tháng này',
      paid.length ? vnd(paid.reduce((n, r) => n + r.total_amount.base, 0)) : 'Chưa có',
      <WalletOutlined />,
      'receipts',
    ],
    ['Phiếu chờ duyệt', pending.length, <ClockCircleOutlined />, 'receipts'],
  ];
  return (
    <>
      <div className="stats">
        {stats.map(([label, value, icon, url], i) => (
          <Link key={i} to={'/' + url}>
            <Card className={'stat n' + i}>
              <div className="line">
                <i>{icon}</i>
                {label}
              </div>
              <strong>{value}</strong>
            </Card>
          </Link>
        ))}
      </div>
      <div className="split">
        <Panel title="Lead đang xử lý" action={<Tag color="geekblue">{work.length} lead</Tag>}>
          {sellers.map((s, i) => (
            <div className="metric" key={s.id}>
              <span>{s.name}</span>
              <Progress
                percent={(s.count * 100) / Math.max(sellers[0].count, 1)}
                showInfo={false}
                strokeColor={i === 0 ? '#5253d8' : '#929af3'}
              />
              <b>{s.count}</b>
            </div>
          ))}
        </Panel>
        <Panel title="Lịch nhắc sắp tới" action={<Link to="/activities">Tất cả →</Link>}>
          {!reminders.length && <Empty description="Chưa có lịch" />}
          {reminders.map((r) => (
            <Link key={r.id} to={'/leads/' + r.pid} className="reminder">
              <strong>
                {date(r.remind_at).slice(-5)}
                <small>{date(r.remind_at).slice(0, 5)}</small>
              </strong>
              <div>
                <b>{who(d, r)}</b>
                <small>
                  {r.title} · {r.source_info.title}
                </small>
              </div>
            </Link>
          ))}
        </Panel>
      </div>
      <Panel title="Phiếu thu chờ duyệt" action={<Link to="/receipts">Xem tất cả →</Link>}>
        <ReceiptTable rows={pending.slice(0, 4)} />
      </Panel>
    </>
  );
}
