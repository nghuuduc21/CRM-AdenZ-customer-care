import { readFileSync } from 'node:fs';
import { pool, tx } from './db.ts';
try {
  await tx((db) => db.query(readFileSync('server/migration.sql', 'utf8')));
  console.log('Đã tạo bảng CRM.');
} finally {
  await pool.end();
}
