import {
  C,
  L,
  Q,
  A,
  O,
  R,
  P,
  groups,
  medals,
  destinations,
  prices,
  sources,
  reasons,
  methods,
  local,
  type Kind,
} from '../shared.ts';
import * as m from './models.ts';
import type { Doc } from './api.ts';
const day = 86400000;
export const sales = [
  'Minh Anh',
  'Đức Huy',
  'Ngọc Mai',
  'Hoàng Nam',
  'Thùy Linh',
  'Minh Khoa',
  'Hải Yến',
  'Quang Bảo',
].map((name, i) => ({ name: 'Sale ' + name, id: i + 1 }));
export function generate(today: string) {
  let seed = 17309;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const int = (n: number) => Math.floor(random() * n);
  const pick = <T>(v: T[]) => v[int(v.length)];
  const now = Date.parse(today + 'T00:00:00+07:00');
  if (!Number.isFinite(now) || local(now).slice(0, 10) !== today) throw Error('Ngày mốc không hợp lệ');
  const rows: Doc[] = [],
    ids: Record<string, number> = {};
  function add(
    kind: Kind,
    at: number,
    owner: number | null,
    customer: number | null,
    parent: number | null,
    make: (id: number) => Doc,
  ) {
    const id = (ids[kind] = (ids[kind] ?? 0) + 1);
    const row = {
      kind,
      id,
      owner,
      customer,
      parent,
      created: new Date(at),
      updated: new Date(at),
      body: make(id),
    };
    rows.push(row);
    return row;
  }
  const source = (i: number) => ({ id: i + 1, name: sources[i] });
  destinations.forEach((market, i) =>
    add(P, now - 740 * day, null, null, null, (id) =>
      m.product(id, {
        name: 'Tour ' + market + ' 6N5Đ',
        market,
        duration: '6 ngày 5 đêm',
        type: 'package',
        price: prices[i],
      }),
    ),
  );
  const people: Doc[] = [],
    purchases = new Map<number, number>();
  const family = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Vũ', 'Đỗ', 'Hồ', 'Bùi', 'Hoàng', 'Đặng'];
  const names = [
    'An',
    'Thảo',
    'Vy',
    'Linh',
    'Ngân',
    'Minh',
    'Long',
    'Khánh',
    'Bảo',
    'Nam',
    'Hương',
    'Phúc',
    'Hà',
    'Duy',
    'Giang',
  ];
  const ascii = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace('đ', 'd');
  const dates: number[] = [];
  // 24 tháng dương lịch, tăng lượng hỏi tour vào hè và cuối năm.
  for (let offset = 23; offset >= 0; offset--) {
    const [year, month] = today.split('-').map(Number);
    const start = Date.UTC(year, month - 1 - offset, 1) - 25200000;
    const until = Math.min(now, Date.UTC(year, month - offset, 1) - 25200000);
    const high = [5, 6, 7, 11, 12].includes(Number(local(start).slice(5, 7)));
    for (let j = 0; j < (high ? 181 : 120); j++) dates.push(start + int(Math.max(1, until - start)));
  }
  dates.sort((a, b) => a - b);
  dates.fill(now, -5);
  const stats = { won: 0, open: 0, total: dates.length };
  dates.forEach((time, index) => {
    const at = Math.floor(time / 60000) * 60000;
    const open = index >= dates.length - 425;
    const fresh =
      people.length < 2500 && (index === 0 || random() < (2500 - people.length) / (dates.length - index));
    const sale = fresh ? pick(sales) : null;
    let src = int(9);
    if (fresh) {
      if (src === 1) src = 3;
      const f = pick(family),
        n = pick(names);
      const row = add(C, at - int(10) * day, sale!.id, people.length + 1, null, (id) =>
        m.customer(
          id,
          {
            name: f + ' ' + pick(['Minh', 'Ngọc', 'Gia', 'Thanh', 'Tuấn', 'Hải', 'Thùy']) + ' ' + n,
            phone: id % 100 === 0 ? null : '0900' + String(id).padStart(6, '0'),
            email: id % 10 === 0 ? null : ascii(n) + '.' + ascii(f) + '.' + id + '@example.com',
            sub_group: pick(groups),
            medal: 'Thường',
            birthday: 1965 + int(40) + '-05-12',
            gender: pick(['Nam', 'Nữ']),
          },
          source(src),
          sale!,
        ),
      );
      people.push(row);
    }
    const row = fresh ? people.at(-1)! : pick(people);
    const c = row.body,
      owner = c.sales_person[0],
      prior = (purchases.get(c.id) ?? Infinity) < at;
    if (src === 1 && !prior) src = 2;
    if (prior && random() < 0.45) src = 1;
    const d = int(12),
      destination = destinations[d],
      pax = 1 + int(7),
      price = prices[d];
    const trip = at + (20 + int(95)) * day;
    const month = local(trip).slice(0, 7),
      peak = (d < 4 ? [3, 4, 10, 11] : d >= 10 ? [5, 6, 7, 8] : [1, 6, 7, 12]).includes(+month.slice(5));
    const lr = add(L, at, owner.id, c.id, null, (id) =>
      m.lead(
        id,
        c,
        {
          destination: index % 673 ? destination : null,
          pax_count: pax,
          budget_per_pax: index % 467 ? Math.round((price * (0.8 + random() * 0.5)) / 100000) * 100000 : null,
          travel_month: month,
        },
        source(src),
      ),
    );
    const l = lr.body;
    const minutes = 2 + int(owner.id * 32);
    const first = at + minutes * 60000;
    const working = first <= now && (!open || random() < 0.8);
    const quoted = working && random() < 0.58,
      reply = working && random() < 0.48,
      meet = working && random() < 0.2;
    const chance =
      0.05 +
      [0.26, 0.27, 0.13, 0, 0, 0.07, 0.05, 0.1, 0.09][src] +
      (minutes <= 60 ? 0.09 : 0) +
      (quoted ? 0.11 : 0) +
      (meet ? 0.13 : 0) +
      (reply ? 0.16 : 0) +
      (prior ? 0.11 : 0) +
      (peak ? 0.06 : 0);
    const won = !open && random() < chance;
    const end = Math.min(now, at + (2 + int(8)) * day);
    Object.assign(l, m.status(open ? (working ? 3 : 0) : won ? 1 : 2));
    if (open) stats.open++;
    else if (!won) l.lost_reason = lr.id % 389 === 0 ? null : pick(reasons);
    let changed = at;
    if (working) {
      l.first_response_at_iso = new Date(first).toISOString();
      const events = [
        pick(['call', 'zalo', 'email']),
        ...(reply ? ['reply'] : []),
        ...(quoted ? ['quote'] : []),
        ...(meet ? ['meeting'] : []),
      ];
      events.forEach((type, j) => {
        changed = Math.min(end, first + j * 3600000);
        if (type === 'quote') {
          const q = add(Q, changed, owner.id, c.id, l.id, (id) =>
            m.quote(id, l, price * pax, pick([2, 3, 3])),
          );
          l.quotes.push(q.body);
        }
        add(A, changed, owner.id, c.id, l.id, (id) =>
          m.activity(
            id,
            l,
            type,
            owner,
            open && j === 0 && random() < 0.12 ? new Date(now + (1 + int(96)) * 3600000).toISOString() : null,
            random() < 0.05,
          ),
        );
        c.total_care++;
        c.latest_care_timestamp = Math.max(c.latest_care_timestamp ?? 0, changed);
      });
    }
    lr.updated = new Date(open ? changed : end);
    row.updated = new Date(Math.max(+row.updated, +lr.updated));
    if (!won) return;
    stats.won++;
    purchases.set(c.id, Math.min(purchases.get(c.id) ?? Infinity, end));
    c.medal = c.medal === 'Thường' ? 'Bạc' : c.medal === 'Bạc' ? 'Vàng' : 'Kim cương';
    const total = price * pax;
    const o = add(O, end, owner.id, c.id, l.id, (id) =>
      m.order(id, { ...l, destination }, end, local(trip).slice(0, 10), local(trip + 5 * day).slice(0, 10), [
        { kind: 'tour', name: 'Tour ' + destination + ' 6N5Đ', amount: total },
      ]),
    );
    const parts = 1 + int(3);
    let paid = 0,
      left = total;
    for (let j = 0; j < parts; j++) {
      const amount = Math.floor(left / (parts - j)),
        approved = j < parts - 1 || random() < 0.94;
      const t = Math.min(now, end + j * day);
      add(R, t, owner.id, c.id, o.id, (id) => m.receipt(id, o.body, amount, pick(methods), t, approved));
      if (approved) paid += amount;
      left -= amount;
      o.updated = new Date(t);
    }
    Object.assign(o.body, m.payment(total, paid));
  });
  return { rows, stats };
}
