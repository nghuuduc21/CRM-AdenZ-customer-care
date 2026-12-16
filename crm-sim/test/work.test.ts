import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../server/db.ts';
import { change } from '../server/work.ts';
import { C, L, O, Q, R, A } from '../shared.ts';
import { generate } from '../server/generate.ts';
after(async () => {
  await pool.end();
});
test('quy mô, chất lượng và đối soát seed', () => {
  const { rows, stats } = generate('2026-12-16');
  assert.equal(stats.open, 425);
  assert.ok(stats.won / stats.total >= 0.3 && stats.won / stats.total <= 0.35);
  const customers = rows.filter((r) => r.kind === C);
  assert.equal(customers.length, 2500);
  assert.equal(customers.filter((c) => !c.body.email.primary).length, 250);
  assert.equal(customers.filter((c) => !c.body.email.primary && !c.body.phone.primary).length, 25);
  const leads = rows.filter((r) => r.kind === L);
  const orders = rows.filter((r) => r.kind === O),
    receipts = rows.filter((r) => r.kind === R);
  assert.equal(orders.length, stats.won);
  for (const o of orders) {
    const l = leads[o.parent - 1];
    assert.equal(l.body.status_code, 1);
    assert.ok(+o.created >= +l.created && +o.created - +l.created <= 864000000);
    const bills = receipts.filter((r) => r.parent === o.id);
    assert.ok(bills.length >= 1 && bills.length <= 3);
    assert.equal(
      bills.reduce((n, r) => n + r.body.total_amount.base, 0),
      o.body.total_payment.base,
    );
    assert.equal(
      bills
        .filter((r) => r.body.approve_status.label === 'Đã duyệt')
        .reduce((n, r) => n + r.body.total_amount.base, 0),
      o.body.total_paid.base,
    );
  }
});
test('sale → lead → báo giá → đơn → quản lý duyệt, hoàn tác toàn bộ', async () => {
  const db = await pool.connect();
  await db.query('BEGIN');
  try {
    const sale = { role: 'sale', name: 'Sale 1', id: 1 },
      manager = { role: 'manager', id: 9 };
    const run = (action: string, x: Record<string, any>, u: any = sale) => change(db, u, action, x);
    const customer = await run(C, { name: 'Khách giả', sub_group: 'Khách lẻ', medal: 'Bạc', source: 1 });
    const input = {
      customer,
      source: 1,
      destination: 'Nhật Bản',
      travel_month: '2027-01',
      pax_count: 2,
      budget_per_pax: 5000000,
    };
    await assert.rejects(run(L, input, { ...sale, id: 2 }), /Không tìm thấy/);
    const lead = await run(L, input);
    await assert.rejects(run('status', { lead, status: 2 }));
    await run(A, { lead, type: 'call' });
    await run(Q, { lead, status: 2, amount: 5000000 });
    await run('status', { lead, status: 1 });
    const order = await run(O, {
      lead,
      start: '2027-01-03',
      end: '2027-01-04',
      items: [{ kind: 'tour', name: 'Tour thử', amount: 5000000 }],
    });
    const id = await run(R, { order, method: 'Thẻ', amount: 2000000 });
    const paid = async () =>
      (await db.query('SELECT body FROM records WHERE kind=$1 AND id=$2', [O, order])).rows[0].body.total_paid
        .base;
    assert.equal(await paid(), 0);
    await assert.rejects(run('approve', { id }), /quản lý/);
    await run('approve', { id }, manager);
    assert.equal(await paid(), 2000000);
    await assert.rejects(run('approve', { id }, manager));
    await assert.rejects(run(R, { order, method: 'Thẻ', amount: 4000000 }));
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
});
