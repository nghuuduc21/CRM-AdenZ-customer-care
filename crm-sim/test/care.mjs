// Optional test against a separately built copy of the Care connector. No Care database.
import { server } from '../server/app.ts';
import { pool, secret, hash } from '../server/db.ts';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const read = (name) =>
  import(
    pathToFileURL(
      resolve(process.env.CARE_CONNECTOR || '../../adenz-care/dist/connectors/tourwell', name + '.js'),
    )
  );
const { TourwellClient } = await read('client');
const m = await read('sync.mappers'),
  customer = await read('customer.mapper');
const srv = server();
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const key = secret();
try {
  await pool.query(
    "INSERT INTO tokens(label,digest,uid) SELECT 'connector-test',$1,id FROM staff WHERE role='admin' LIMIT 1",
    [hash(key)],
  );
  const client = new TourwellClient('https://127.0.0.1:' + srv.address().port + '/api/v1', key);
  const products = await client.list('products');
  assert.ok(products.map(m.mapProduct).length);
  assert.ok((await client.list('staff/search')).length);
  const cid = (
    await pool.query(
      "SELECT customer FROM records WHERE kind='orders' AND body->'services'->0->'item_info'->'tour_info'->>'return_date'<current_date::text LIMIT 1",
    )
  ).rows[0].customer;
  assert.ok(m.mapDestinations(await client.customerDestinations(cid)).length);
  for (const [path, mapper] of Object.entries({
    customers: customer.mapTourwellCustomer,
    leads: m.mapLead,
    orders: m.mapOrder,
    'lead-quotes': m.mapQuote,
    'customer-activities': m.mapActivity,
    'billings/receipts': m.mapReceipt,
  })) {
    const result = await fetch(
      'https://127.0.0.1:' + srv.address().port + '/api/v1/' + path + '?limit=100000',
      { headers: { authorization: 'Bearer ' + key } },
    );
    assert.ok(result.ok);
    const mapped = (await result.json()).data.map(mapper);
    console.log(path, mapped.length);
    assert.ok(mapped.length);
    await new Promise((ok) => setTimeout(ok, 1010));
  }
} finally {
  srv.close();
  await pool.query('DELETE FROM api_log WHERE token_id IN (SELECT id FROM tokens WHERE digest=$1)', [
    hash(key),
  ]);
  await pool.query('DELETE FROM tokens WHERE digest=$1', [hash(key)]);
  await pool.end();
}
