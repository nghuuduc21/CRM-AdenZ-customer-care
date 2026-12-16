import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

// API keys are shown once at creation; only their SHA-256 hash is stored.
const PREFIX = 'adz_demo_';
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
export const SCOPES = ['leads:read', 'leads:score'] as const;
export type Scope = typeof SCOPES[number];

export function createApiKeyService(pool: Pool) {
  return {
    async create(label: string, scopes: Scope[], actor: string) {
      const key = PREFIX + randomBytes(24).toString('base64url');
      const r = await pool.query(
        `INSERT INTO api_keys(label,key_hash,key_prefix,scopes,created_by) VALUES($1,$2,$3,$4::jsonb,$5)
         RETURNING id,label,key_prefix,scopes,created_at`,
        [label, hash(key), key.slice(0, PREFIX.length + 4), JSON.stringify(scopes), actor],
      );
      return { ...r.rows[0], key };
    },
    async list() {
      const r = await pool.query('SELECT id,label,key_prefix,scopes,created_by,created_at,last_used_at,revoked_at FROM api_keys ORDER BY id DESC');
      return r.rows;
    },
    async revoke(id: number) {
      const r = await pool.query('UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL', [id]);
      return Boolean(r.rowCount);
    },
    async verify(key: string) {
      if (!key.startsWith(PREFIX) || key.length > 100) return null;
      const r = await pool.query<{ id: string; label: string; scopes: Scope[] }>(
        'UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 AND revoked_at IS NULL RETURNING id,label,scopes', [hash(key)],
      );
      return r.rows[0] ?? null;
    },
  };
}
