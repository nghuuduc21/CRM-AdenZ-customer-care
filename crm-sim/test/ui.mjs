import { server } from '../server/app.ts';
import { pool, hash } from '../server/db.ts';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
const s = server();
await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
const base = 'https://127.0.0.1:' + s.address().port;
const html = await (await fetch(base)).text();
const js = await (await fetch(base + html.match(/src="([^"]+\.js)"/)[1])).text();
const dom = new JSDOM(html, { url: base, runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const css = w.getComputedStyle.bind(w);
w.getComputedStyle = (el) => css(el);
w.matchMedia = () => ({
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
});
w.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
w.scrollTo = () => {};

const cookies = [];
let cookie = '';
async function login(login) {
  const pass = readFileSync('.local/accounts.txt', 'utf8')
    .split(/\r?\n/)
    .find((x) => x.startsWith(login + ' '))
    .split(' ')[1];
  const r = await fetch(base + '/internal/login', {
    method: 'POST',
    body: JSON.stringify({ login, pass }),
    headers: { 'Content-Type': 'application/json', 'X-CRM': '1' },
  });
  assert.equal(r.status, 200);
  cookie = r.headers.get('set-cookie').split(';')[0];
  cookies.push(hash(cookie.split('=')[1]));
}
w.fetch = (path, init = {}) => fetch(base + path, { ...init, headers: { ...init.headers, cookie } });
const check = async (text) => {
  for (let i = 0; i < 150; i++) {
    if (w.document.body.textContent.includes(text)) return;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw Error('Không thấy ' + text);
};
try {
  w.eval(js);
  await check('Mật khẩu');
  await login('admin');
  const snap = await (await w.fetch('/internal/snapshot')).json();
  const lead = snap.leads[0].id,
    order = snap.orders[0].id;
  w.close();
  for (const [path, text] of Object.entries({
    '/': 'Lịch nhắc sắp tới',
    '/leads': 'Kanban',
    '/customers': 'Thêm khách',
    '/quotes': 'Tạo báo giá',
    '/activities': 'Ghi hoạt động',
    '/orders': 'Tạo đơn',
    '/receipts': 'Lập phiếu',
    '/products': 'Thêm sản phẩm',
    '/settings': 'Token API',
    ['/leads/' + lead]: 'Ghi nhanh',
    ['/orders/' + order]: 'Tổng ',
  })) {
    const page = new JSDOM(html, { url: base + path, runScripts: 'outside-only', pretendToBeVisual: true }),
      v = page.window;
    v.fetch = (p, opts) =>
      p === '/internal/snapshot'
        ? Promise.resolve({ ok: true, json: async () => snap })
        : fetch(base + p, { ...opts, headers: { cookie } });
    const style = v.getComputedStyle.bind(v);
    v.getComputedStyle = (e) => style(e);
    v.matchMedia = w.matchMedia;
    v.ResizeObserver = w.ResizeObserver;
    v.scrollTo = () => {};
    v.eval(js);
    for (let i = 0; i < 60 && !v.document.body.textContent.includes(text); i++)
      await new Promise((ok) => setTimeout(ok, 100));
    assert.ok(v.document.body.textContent.includes(text), path);
    console.log('OK', path);
    page.window.close();
  }
  const admin = await (await w.fetch('/internal/admin')).json();
  const post = (action, body) =>
    w.fetch('/internal/admin/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CRM': '1' },
      body: JSON.stringify(body),
    });
  const label = 'UI test ' + Date.now();
  const issued = await (await post('token', { label })).json();
  assert.ok(issued.token);
  const entry = (await pool.query('SELECT id,digest FROM tokens WHERE label=$1', [label])).rows[0];
  try {
    assert.equal(entry.digest, hash(issued.token));
    const read = () =>
      fetch(base + '/api/v1/customers?limit=1', { headers: { authorization: 'Bearer ' + issued.token } });
    assert.equal((await read()).status, 200);
    const snapshot = await (await w.fetch('/internal/admin')).json();
    assert.ok(snapshot.tokens.find((t) => t.id === entry.id).used);
    assert.ok(!JSON.stringify(snapshot).includes(issued.token));
    assert.ok(snapshot.logs.some((l) => l.token_id === entry.id && l.amount === 1));
    assert.equal((await post('revoke', { id: entry.id })).status, 200);
    assert.equal((await read()).status, 401);
    console.log('OK token và nhật ký');
  } finally {
    await pool.query('DELETE FROM api_log WHERE token_id=$1', [entry.id]);
    await pool.query('DELETE FROM tokens WHERE id=$1', [entry.id]);
  }
  await login('sale1');
  const mine = await (await w.fetch('/internal/snapshot')).json();
  assert.ok(mine.customers.length && mine.customers.every((c) => c.sales_person[0].id === mine.user.id));
  assert.ok(mine.leads.every((l) => l.sales_person[0].id === mine.user.id));
  assert.equal((await w.fetch('/internal/admin')).status, 403);
  console.log('OK phạm vi nhân viên');
} finally {
  s.close();
  await pool.query('DELETE FROM sessions WHERE digest=ANY($1)', [cookies]);
  await pool.end();
}
