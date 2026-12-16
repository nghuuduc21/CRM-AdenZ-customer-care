import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { pool, hash, secret, password, fail, tx } from './db.ts';
import { roles } from '../shared.ts';
export const auth = Router();
const userFields = 's.id,s.name,s.login,s.role';
const cookie = '__Host-crm';
auth.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET' && (!req.is('application/json') || req.get('X-CRM') !== '1'))
    fail('Yêu cầu không hợp lệ', 403);
  next();
});
auth.post('/login', async (req, res) => {
  const { login, pass } = req.body;
  const s = (await pool.query('SELECT * FROM staff WHERE login=$1 AND active', [String(login)])).rows[0];
  const candidate = password(String(pass), s?.pass.split('.')[0]);
  if (!s || !timingSafeEqual(Buffer.from(s.pass), Buffer.from(candidate)))
    fail('Sai tài khoản hoặc mật khẩu', 401);
  const session = secret();
  await pool.query("INSERT INTO sessions VALUES($1,$2,now()+interval '12 hours')", [hash(session), s.id]);
  res
    .cookie(cookie, session, { secure: true, httpOnly: true, sameSite: 'strict', path: '/' })
    .json({ ok: true });
});
auth.use(async (req, res, next) => {
  const key = hash(/(?:^|; )__Host-crm=([^;]+)/.exec(req.get('cookie') || '')?.[1] || '');
  const u = (
    await pool.query(
      'SELECT ' +
        userFields +
        ' FROM sessions JOIN staff s ON s.id=uid WHERE digest=$1 AND expires>now() AND active',
      [key],
    )
  ).rows[0];
  if (!u) fail('Vui lòng đăng nhập', 401);
  res.locals.user = u;
  res.locals.key = key;
  next();
});
auth.post('/logout', async (req, res) => {
  await pool.query('DELETE FROM sessions WHERE digest=$1', [res.locals.key]);
  res.clearCookie(cookie, { secure: true, path: '/' }).json({ ok: true });
});
auth.use('/admin', (req, res, next) => {
  if (res.locals.user.role !== 'admin') fail('Không đủ quyền', 403);
  next();
});
auth.get('/admin', async (req, res) => {
  const staff = (await pool.query('SELECT id,name,role,login,active FROM staff ORDER BY id')).rows;
  const tokens = (await pool.query('SELECT id,label,created,used,revoked FROM tokens ORDER BY id DESC')).rows;
  const logs = (
    await pool.query(
      'SELECT l.*,s.name,t.label FROM api_log l JOIN tokens t ON l.token_id=t.id JOIN staff s ON t.uid=s.id ORDER BY l.id DESC LIMIT 200',
    )
  ).rows;
  res.json({ staff, tokens, logs });
});
auth.post('/admin/:action', async (req, res) => {
  const { id, label, login, pass, name, role, kind } = req.body;
  const uid = res.locals.user.id;
  switch (req.params.action) {
    case 'token': {
      if (typeof label !== 'string' || !label.trim() || label.length > 80) fail('Tên khóa không hợp lệ');
      const token = secret();
      await pool.query('INSERT INTO tokens(label,digest,uid) VALUES($1,$2,$3)', [label, hash(token), uid]);
      res.json({ token });
      return;
    }
    case 'revoke':
      await pool.query('UPDATE tokens SET revoked=now() WHERE id=$1 AND revoked IS NULL', [id]);
      break;
    case 'catalog':
      await pool.query('UPDATE catalog SET active=NOT active WHERE kind=$1 AND id=$2', [kind, id]);
      break;
    case 'staff':
      if (
        !Object.hasOwn(roles, role) ||
        typeof name !== 'string' ||
        !name.trim() ||
        !/^[a-z0-9_.-]{3,40}$/i.test(login || '') ||
        typeof pass !== 'string' ||
        pass.length < 10
      )
        fail('Thông tin không hợp lệ. Mật khẩu cần 10 ký tự.');
      await pool.query('INSERT INTO staff(name,login,pass,role) VALUES($1,$2,$3,$4)', [
        name,
        login,
        password(pass),
        role,
      ]);
      break;
    case 'active':
      if (Number(id) === uid) fail('Không thể khóa chính mình');
      await tx(async (db) => {
        await db.query('UPDATE staff SET active=NOT active WHERE id=$1', [id]);
        await db.query('DELETE FROM sessions WHERE uid=$1', [id]);
        await db.query('UPDATE tokens SET revoked=now() WHERE uid=$1 AND revoked IS NULL', [id]);
      });
      break;
    default:
      fail('Không tìm thấy', 404);
  }
  res.json({ ok: true });
});
