import type { RequestHandler } from 'express';
import { tx, hash, origin, fail, type DB } from './db.ts';
import { date, kinds, L, O, Q, A, local } from '../shared.ts';
export type Doc = Record<string, any>;
export function wire(row: Doc) {
  const { created, updated, id, body } = row;
  return {
    ...body,
    id,
    created_at: date(created),
    created_at_timestamp: +created,
    created_at_iso: created.toISOString(),
    updated_at: date(updated),
    updated_at_iso: updated.toISOString(),
    deleted_at: null,
  };
}
function positive(s: unknown) {
  if (typeof s !== 'string' || !/^[1-9]\d*$/.test(s) || Number(s) > 2147483647) fail('Tham số không hợp lệ');
  return Number(s);
}
function midnight(day: string) {
  if (!/^\d\d\/\d\d\/\d{4}$/.test(day)) fail('Sai định dạng ngày');
  const t = Date.parse(day.split('/').reverse().join('-') + 'T00:00:00+07:00');
  if (!Number.isFinite(t) || date(t).slice(0, 10) !== day) fail('Ngày không hợp lệ');
  return t;
}
export async function list(db: DB, path: string, q: Doc) {
  const dest = /^customers\/(\d+)\/destinations$/.exec(path);
  if (dest) {
    const orders = await db.query(
      "SELECT body FROM records WHERE kind='orders' AND customer=$1 AND body->>'status_code' in ('1','4') ORDER BY id",
      [positive(dest[1])],
    );
    return {
      data: {
        items: orders.rows.flatMap((r) =>
          r.body.services.slice(0, 1).flatMap((s: Doc) => {
            const t = s.item_info.tour_info;
            return t.return_date <= local(Date.now()).slice(0, 10)
              ? [
                  {
                    order_id: r.body.id,
                    location_name: r.body.destination,
                    location_type: ['Đà Nẵng', 'Phú Quốc', 'Bali', 'Dubai'].includes(r.body.destination)
                      ? 'city'
                      : 'country',
                    check_in: t.departure_date,
                    check_out: t.return_date,
                  },
                ]
              : [];
          }),
        ),
      },
    };
  }
  let sql = 'SELECT * FROM records WHERE kind=$1';
  const params: unknown[] = [path];
  if (path === 'staff/search') {
    sql = 'SELECT id,name,null as avatar FROM staff WHERE active';
    params.pop();
  } else if (!kinds.some((k) => k === path)) fail('Không tìm thấy', 404);
  if (q.updated_at !== undefined && [L, O, Q].some((k) => k === path)) {
    if (typeof q.updated_at !== 'string') fail('Khoảng ngày không hợp lệ');
    const parts = q.updated_at.split(' - ');
    if (parts.length !== 2) fail('Khoảng ngày không hợp lệ');
    const [start, end] = parts.map(midnight);
    if (start > end) fail('Khoảng ngày không hợp lệ');
    params.push(new Date(start), new Date(end + 86400000));
    sql += ' AND updated >= $2 AND updated < $3';
  }
  const limited = q.limit !== undefined,
    size = limited ? positive(q.limit) : 25,
    page = limited ? 1 : positive(q.page ?? '1');
  const total = Number((await db.query('SELECT count(*) FROM (' + sql + ') t', params)).rows[0].count);
  const rows = (await db.query(sql + ' ORDER BY id LIMIT ' + size + ' OFFSET ' + (page - 1) * size, params))
    .rows;
  const data = path === 'staff/search' ? rows : rows.map(wire);
  if (limited) return { data };
  if (path === A)
    return {
      data,
      current_page: page,
      next_page_url: page * size < total ? origin + '/api/v1/' + path + '?page=' + (page + 1) : null,
    };
  return {
    data,
    meta: { current_page: page, last_page: Math.max(1, Math.ceil(total / size)), per_page: size, total },
  };
}
export const api: RequestHandler = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.set('Allow', 'GET').status(405).json({ error: 'Chỉ hỗ trợ GET' });
    return;
  }
  const bearer = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.get('authorization') || '');
  if (!bearer || Object.keys(req.query).some((k) => /token/i.test(k))) fail('Không được phép', 401);
  const path = req.path.slice(1);
  const result = await tx(async (db) => {
    const token = (
      await db.query('SELECT id FROM tokens WHERE digest=$1 AND revoked IS NULL FOR UPDATE', [
        hash(bearer[1]),
      ])
    ).rows[0];
    if (!token) fail('Không được phép', 401);
    const { id } = token;
    const count = await db.query(
      "SELECT id FROM api_log WHERE token_id=$1 AND status<>429 AND at>clock_timestamp()-interval '1 second' LIMIT 2",
      [id],
    );
    let status = 200,
      body: Doc = {};
    if (count.rows.length === 2) {
      status = 429;
      body = { error: 'Quá nhiều yêu cầu' };
    } else {
      try {
        body = await list(db, path, req.query);
      } catch (e: any) {
        if (!e.status) throw e;
        status = e.status;
        body = { error: e.message };
      }
      await db.query('UPDATE tokens SET used=clock_timestamp() WHERE id=$1', [id]);
    }
    await db.query('INSERT INTO api_log(token_id,path,page,amount,status) VALUES($1,$2,$3,$4,$5)', [
      id,
      kinds.some((k) => k === path) ||
      path === 'staff/search' ||
      /^customers\/\d{1,10}\/destinations$/.test(path)
        ? path
        : 'unknown',
      /^\d{1,9}$/.test(String(req.query.page)) ? Number(req.query.page) : 1,
      body.data?.length ?? body.data?.items?.length ?? 0,
      status,
    ]);
    return { status, body };
  });
  if (result.status === 429) res.set('Retry-After', '1');
  res.status(result.status).json(result.body);
};
