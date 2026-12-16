import { writeFileSync } from 'node:fs';
import { pool, tx, password, secret } from './db.ts';
import { generate, sales } from './generate.ts';
import { local, sources, reasons } from '../shared.ts';
const today = process.env.CRM_DATE || local(Date.now()).slice(0, 10);
const { rows, stats } = generate(today);
try {
  await tx(async (db) => {
    await db.query('LOCK TABLE staff,records IN EXCLUSIVE MODE');
    if ((await db.query('SELECT 1 FROM staff LIMIT 1')).rowCount)
      throw Error('Đã có dữ liệu. Seed chỉ dùng cho cơ sở dữ liệu trống.');
    const logins: string[] = [];
    for (const s of [...sales, { name: 'Quản lý', id: 9 }, { name: 'Quản trị', id: 10 }]) {
      const role = s.id <= 8 ? 'sale' : s.id === 9 ? 'manager' : 'admin',
        login = role === 'sale' ? role + s.id : role,
        pw = secret().slice(0, 18);
      await db.query('INSERT INTO staff(id,name,role,login,pass) VALUES($1,$2,$3,$4,$5)', [
        s.id,
        s.name,
        role,
        login,
        password(pw),
      ]);
      logins.push(login + ' ' + pw);
    }
    await db.query("SELECT setval('staff_id_seq',10)");
    for (const [kind, names] of Object.entries({ source: sources, reason: reasons }))
      for (const [i, name] of names.entries())
        await db.query('INSERT INTO catalog(kind,id,name) VALUES($1,$2,$3)', [kind, i + 1, name]);
    for (let i = 0; i < rows.length; i += 500)
      await db.query('INSERT INTO records SELECT * FROM jsonb_populate_recordset(NULL::records,$1::jsonb)', [
        JSON.stringify(rows.slice(i, i + 500)),
      ]);
    writeFileSync('.local/accounts.txt', logins.join('\n'), { flag: 'wx', mode: 0o600 });
  });
  console.log(today, stats, 'Tài khoản giả lập trong .local/accounts.txt');
} finally {
  await pool.end();
}
