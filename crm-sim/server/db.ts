import dotenv from 'dotenv';
import pg from 'pg';
import { createHash, randomBytes, scryptSync } from 'node:crypto';
dotenv.config({ quiet: true });
if (!process.env.CRM_DB_PASSWORD) throw Error('Chạy npm run init');
export const pool = new pg.Pool({
  host: '127.0.0.1',
  port: 5440,
  user: 'crm',
  password: process.env.CRM_DB_PASSWORD,
  database: 'adenz_crm_sim',
});
export type DB = pg.PoolClient;
export const secret = () => randomBytes(32).toString('base64url');
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function password(s: string, salt = secret()) {
  return salt + '.' + scryptSync(s, salt, 64).toString('hex');
}
export async function tx<T>(fn: (db: DB) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const out = await fn(db);
    await db.query('COMMIT');
    return out;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
export function fail(message: string, status = 400): never {
  throw Object.assign(Error(message), { status });
}
export const origin = 'https://localhost:3200';
