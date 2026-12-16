import { Router } from 'express';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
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
  methods,
  service,
  productTypes,
  activities,
  destinations,
  kinds,
  type Kind,
} from '../shared.ts';
import { fail, tx, type DB } from './db.ts';
import * as m from './models.ts';
import type { Doc } from './api.ts';
export const work = Router();
work.get('/snapshot', async (req, res) => {
  const u = res.locals.user;
  const data = await tx(async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const data: Doc = { user: u };
    data.sales = (await db.query("SELECT id,name FROM staff WHERE role='sale' AND active ORDER BY id")).rows;
    data.catalog = (await db.query('SELECT * FROM catalog ORDER BY id')).rows;
    for (const k of kinds) data[k] = [];
    const records = await db.query(
      'SELECT body,kind,created,customer,parent FROM records WHERE ($1::int IS NULL OR owner=$1 OR kind=$2) ORDER BY id DESC',
      [u.role === 'sale' ? u.id : null, P],
    );
    for (const r of records.rows)
      data[r.kind].push({ ...r.body, at: r.created, cid: r.customer, pid: r.parent });
    return data;
  });
  if (req.acceptsEncodings('gzip') === 'gzip') {
    const buffer = await promisify(gzip)(JSON.stringify(data), { level: 1 });
    res.set({ 'Content-Encoding': 'gzip', 'Content-Type': 'application/json' }).send(buffer);
  } else res.json(data);
});
function number(n: any, max = 1e13) {
  if (!Number.isSafeInteger(n) || n <= 0 || n > max) fail('Giá trị số không hợp lệ');
  return n as number;
}
function text(n: any) {
  if (typeof n !== 'string' || !n.trim() || n.length > 150) fail('Thiếu thông tin hoặc nội dung quá dài');
  return n.trim();
}
function choice(n: any, a: string[]) {
  if (!a.includes(n)) fail('Lựa chọn không hợp lệ');
  return String(n);
}
function calendar(s: string) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    fail('Ngày không hợp lệ');
  return s;
}
export async function change(db: DB, u: Doc, action: string, x: Doc) {
  // Serialize the short writes so ID allocation and receipt approval are atomic.
  await db.query('LOCK TABLE records IN SHARE ROW EXCLUSIVE MODE');
  const now = Date.now();
  const manager = u.role !== 'sale';
  function manage() {
    if (!manager) fail('Chỉ quản lý được thực hiện', 403);
  }
  async function read(k: Kind, id: number) {
    const r = (await db.query('SELECT * FROM records WHERE kind=$1 AND id=$2', [k, number(id, 2147483647)]))
      .rows[0];
    if (!r || (!manager && r.owner !== u.id)) fail('Không tìm thấy bản ghi', 404);
    return r.body as Doc;
  }
  async function save(k: Kind, b: Doc) {
    await db.query('UPDATE records SET updated=clock_timestamp(),body=$3 WHERE kind=$1 AND id=$2', [
      k,
      b.id,
      b,
    ]);
    return b.id;
  }
  async function insert(k: Kind, c: Doc | null, parent: number | null, make: (id: number) => Doc) {
    const id = (await db.query('SELECT coalesce(max(id),0)+1 AS id FROM records WHERE kind=$1', [k])).rows[0]
      .id;
    const body = make(id);
    await db.query('INSERT INTO records VALUES($1,$2,$3,$4,$5,$6,$6,$7)', [
      k,
      id,
      c?.sales_person[0].id,
      k === C ? id : c?.id,
      parent,
      new Date(now),
      body,
    ]);
    return body;
  }
  async function cat(kind: string, id: number) {
    return (
      (
        await db.query('SELECT id,name FROM catalog WHERE active AND kind=$1 AND id=$2', [
          kind,
          number(id, 100),
        ])
      ).rows[0] ?? fail('Danh mục không khả dụng')
    );
  }
  if (action === C) {
    const s = manager
      ? (await db.query("SELECT id,name FROM staff WHERE active AND role='sale' AND id=$1", [number(x.sale)]))
          .rows[0]
      : u;
    if (!s) fail('Chọn nhân viên phụ trách');
    const source = await cat('source', x.source);
    if (
      (x.email && !/^[a-z0-9._+-]+@example\.com$/i.test(text(x.email))) ||
      (x.phone && !/^0900\d{6}$/.test(text(x.phone)))
    )
      fail('Chỉ dùng email @example.com và số giả 0900xxxxxx');
    return (
      await insert(C, { sales_person: [s] }, null, (id) =>
        m.customer(
          id,
          {
            name: text(x.name),
            sub_group: choice(x.sub_group, groups),
            medal: choice(x.medal, medals),
            phone: x.phone ? text(x.phone) : null,
            email: x.email ? text(x.email) : null,
          },
          source,
          s,
        ),
      )
    ).id;
  }
  if (action === P) {
    manage();
    return (
      await insert(P, null, null, (id) =>
        m.product(id, {
          name: text(x.name),
          type: choice(x.type, Object.keys(productTypes)),
          market: text(x.market),
          duration: text(x.duration),
          price: number(x.price),
        }),
      )
    ).id;
  }
  if (action === 'approve') {
    manage();
    const r = await read(R, x.id),
      o = await read(O, r.references[0].order_payload.id);
    if (r.approve_status.label === 'Đã duyệt' || o.total_remaining.base < r.total_amount.base)
      fail('Không thể duyệt phiếu này');
    r.approve_status.label = 'Đã duyệt';
    Object.assign(o, m.payment(o.total_payment.base, o.total_paid.base + r.total_amount.base));
    await save(O, o);
    return save(R, r);
  }
  if (action === R) {
    const o = await read(O, x.order),
      c = await read(C, o.customer.id);
    const pending = (
      await db.query(
        "SELECT coalesce(sum((body->'total_amount'->>'base')::bigint),0) n FROM records WHERE kind=$1 AND parent=$2 AND body->'approve_status'->>'label'='Chưa duyệt'",
        [R, o.id],
      )
    ).rows[0].n;
    const amount = number(x.amount);
    if (+pending + amount > o.total_remaining.base) fail('Vượt số còn lại sau khi trừ phiếu chờ duyệt');
    return (await insert(R, c, o.id, (id) => m.receipt(id, o, amount, choice(x.method, methods), now, false)))
      .id;
  }
  if (action === L) {
    const c = await read(C, x.customer),
      source = await cat('source', x.source);
    calendar(text(x.travel_month) + '-01');
    return (
      await insert(L, c, null, (id) =>
        m.lead(
          id,
          c,
          {
            destination: choice(x.destination, destinations),
            travel_month: x.travel_month,
            pax_count: number(x.pax_count, 999),
            budget_per_pax: number(x.budget_per_pax),
          },
          source,
        ),
      )
    ).id;
  }
  const l = await read(L, x.lead),
    c = await read(C, l.customer.id);
  if (action === 'status') {
    if (![0, 1, 2, 3].includes(x.status)) fail('Trạng thái không hợp lệ');
    if (
      l.status_code === 1 &&
      x.status !== 1 &&
      (await db.query('SELECT 1 FROM records WHERE kind=$1 AND parent=$2', [O, l.id])).rowCount
    )
      fail('Lead đã có đơn hàng');
    l.lost_reason = x.status === 2 ? (await cat('reason', x.reason)).name : null;
    return save(L, Object.assign(l, m.status(x.status)));
  }
  if (action === Q) {
    const n = number(x.status, 4),
      amount = number(x.amount);
    const q = x.id ? await read(Q, x.id) : await insert(Q, c, l.id, (id) => m.quote(id, l, amount, n));
    if (q.lead.id !== l.id) fail('Sai lead');
    if (x.id) {
      Object.assign(q, m.quote(q.id, l, amount, n));
      await save(Q, q);
    }
    l.quotes = [...l.quotes.filter((v: Doc) => v.id !== q.id), q];
    await save(L, l);
    return q.id;
  }
  if (action === A) {
    const type = choice(x.type, Object.keys(activities));
    const t = x.remind ? Date.parse(x.remind + ':00+07:00') : null;
    if (t !== null && (!Number.isFinite(t) || t <= now)) fail('Chọn lịch nhắc trong tương lai');
    const a = await insert(A, c, l.id, (id) =>
      m.activity(id, l, type, u, t ? new Date(t).toISOString() : null),
    );
    if (!l.first_response_at_iso && !['reply', 'note'].includes(type))
      l.first_response_at_iso = new Date(now).toISOString();
    if (l.status_code === 0) Object.assign(l, m.status(3));
    c.total_care++;
    c.latest_care_timestamp = now;
    await save(C, c);
    await save(L, l);
    return a.id;
  }
  if (action === O) {
    if (l.status_code !== 1) fail('Chọn lead thành công');
    if ((await db.query('SELECT 1 FROM records WHERE kind=$1 AND parent=$2', [O, l.id])).rowCount)
      fail('Lead đã có đơn');
    if (calendar(x.end) < calendar(x.start)) fail('Ngày về trước ngày đi');
    if (!Array.isArray(x.items) || !x.items.length || x.items.length > 50) fail('Cần 1–50 dịch vụ');
    const items = x.items.map((v: Doc) => ({
      name: text(v.name),
      kind: choice(v.kind, Object.keys(service)),
      amount: number(v.amount),
    }));
    return (await insert(O, c, l.id, (id) => m.order(id, l, now, x.start, x.end, items))).id;
  }
  fail('Không tìm thấy', 404);
}
work.post('/write/:action', async (req, res) => {
  const id = await tx((db) => change(db, res.locals.user, req.params.action as string, req.body));
  res.json({ id });
});
