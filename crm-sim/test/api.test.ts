import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request } from 'node:https';
import { server } from '../server/app.ts';
import { pool, tx, hash, secret } from '../server/db.ts';
import { list } from '../server/api.ts';
import { C, L, Q, O, A, R, P, date } from '../shared.ts';
const srv = server(),
  keys: number[] = [];
let port = 0;
before(async () => {
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  port = (srv.address() as any).port;
});
after(async () => {
  srv.close();
  await pool.query('DELETE FROM api_log WHERE token_id=ANY($1)', [keys]);
  await pool.query('DELETE FROM tokens WHERE id=ANY($1)', [keys]);
  await pool.end();
});
async function key() {
  const token = secret();
  keys.push(
    (
      await pool.query(
        "INSERT INTO tokens(label,digest,uid) SELECT 'test', $1,id FROM staff WHERE role='admin' LIMIT 1 RETURNING id",
        [hash(token)],
      )
    ).rows[0].id,
  );
  return token;
}
function call(path: string, token: string, method = 'GET') {
  return new Promise<any>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/v1/' + path,
        method,
        headers: { Authorization: 'Bearer ' + token },
        ca: readFileSync('.local/cert.pem'),
      },
      (res) => {
        let s = '';
        res.on('data', (b) => (s += b));
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: s ? JSON.parse(s) : {} }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}
const fields: Record<string, string> = {
  [C]: 'code name phone email sub_group type status medal source sales_person birthday gender company address total_care latest_care_timestamp',
  [L]: 'code customer status_code status_title state source sales_person service type destination pax_count budget_per_pax travel_month first_response_at_iso lost_reason quotes link_erp',
  [Q]: 'lead code status status_code total_revenue',
  [A]: 'customer_id type action channel title source_type source_info is_internal replies_count status remind_at creator_id creator_name',
  [O]: 'code customer status_code status order_at order_at_iso payment_state currency total_payment total_paid total_remaining source sales_person lead services link_erp',
  [R]: 'code transaction_type total_amount payment_date_iso approve_status method references',
  [P]: 'code name type duration market active pricing packages',
  'staff/search': 'name avatar',
};
for (const [path, spec] of Object.entries(fields))
  test(path + ' HTTPS và toàn bộ trang', async () => {
    const token = await key();
    const result = await call(path, token);
    assert.equal(result.status, 200);
    const one = result.body.data[0];
    for (const field of (
      'id ' +
      spec +
      (path === 'staff/search' ? '' : ' created_at created_at_iso updated_at updated_at_iso deleted_at')
    ).split(' '))
      assert.ok(field in one, field);
    if (path === 'staff/search') assert.deepEqual(Object.keys(one).sort(), ['avatar', 'id', 'name']);
    if (path === O) assert.ok(one.services[0].item_info.tour_info.departure_date);
    if (path === R) assert.ok(one.references[0].order_payload.id);
    if (path === C) assert.ok(one.phone.primary.number);
    if (path === P) assert.ok(one.pricing.price_rules[0].price);
    const limited = (await call(path + '?limit=2&page=3', token)).body;
    assert.deepEqual(limited, { data: result.body.data.slice(0, 2) });
    await tx(async (db) => {
      const ids: number[] = [];
      const expected =
        path === 'staff/search'
          ? (await db.query('SELECT id FROM staff WHERE active ORDER BY id')).rows
          : (await db.query('SELECT id FROM records WHERE kind=$1 ORDER BY id', [path])).rows;
      for (let page = 1; page <= Math.ceil(expected.length / 25); page++) {
        const data: any = await list(db, path, { page: String(page) });
        if (path === A) {
          assert.equal(data.current_page, page);
          assert.equal(
            data.next_page_url,
            page * 25 >= expected.length
              ? null
              : 'https://localhost:3200/api/v1/customer-activities?page=' + (page + 1),
          );
        } else
          assert.deepEqual(data.meta, {
            current_page: page,
            last_page: Math.ceil(expected.length / 25),
            total: expected.length,
            per_page: 25,
          });
        ids.push(...data.data.map((r: any) => r.id));
      }
      assert.deepEqual(
        ids,
        expected.map((r) => r.id),
      );
    });
  });
test('điểm đến', async () => {
  const id = (
    await pool.query(
      "SELECT customer FROM records WHERE kind='orders' AND body->'services'->0->'item_info'->'tour_info'->>'return_date'<current_date::text LIMIT 1",
    )
  ).rows[0].customer;
  const dest = (await call('customers/' + id + '/destinations', await key())).body.data.items[0];
  assert.deepEqual(Object.keys(dest).sort(), [
    'check_in',
    'check_out',
    'location_name',
    'location_type',
    'order_id',
  ]);
});
test('401, 405, 429 và thu hồi', async () => {
  const k = await key();
  assert.equal((await call(C, 'wrong')).status, 401);
  assert.equal((await call(C + '?token=' + k, 'wrong')).status, 401);
  for (const method of ['POST', 'HEAD', 'PATCH', 'DELETE', 'OPTIONS', 'PUT', 'TRACE'])
    assert.equal((await call(C, k, method)).status, 405);
  const results = await Promise.all([1, 2, 3].map(() => call(C, k)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 429]);
  assert.equal(results.find((r) => r.status === 429).headers['retry-after'], '1');
  await pool.query('UPDATE tokens SET revoked=now() WHERE digest=$1', [hash(k)]);
  assert.equal((await call(C, k)).status, 401);
});
test('updated_at theo ngày Việt Nam, gồm hai đầu', async () => {
  for (const path of [O, L, Q]) {
    const rows = (await pool.query('SELECT id,updated FROM records WHERE kind=$1 ORDER BY id', [path])).rows;
    const a = date(rows[0].updated).slice(0, 10);
    const iso = (s: string) => s.split('/').reverse().join('-');
    const b = date(+rows[0].updated + 86400000).slice(0, 10);
    const result = await call(
      path + '?updated_at=' + encodeURIComponent(a + ' - ' + b) + '&limit=50000',
      await key(),
    );
    assert.deepEqual(
      result.body.data.map((x: any) => x.id),
      rows
        .filter((r) => {
          const d = iso(date(r.updated).slice(0, 10));
          return d >= iso(a) && d <= iso(b);
        })
        .map((r) => r.id),
    );
  }
});
