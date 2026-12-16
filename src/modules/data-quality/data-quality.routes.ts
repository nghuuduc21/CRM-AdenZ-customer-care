import { Router, type Response } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import { createSettingsService } from '../settings/settings.service.js';
import { createScoringService } from '../scoring/scoring.service.js';
import { createLeadScoringService } from '../lead-scoring/lead-scoring.service.js';
import type { Weights } from '../scoring/scoring.constants.js';
import { checkImport, templateCsv, type ImportCheck } from './data-quality.import.js';
import { createDataQualityRepository } from './data-quality.repository.js';

const DEMO = true;
const user = (response: Response) => response.locals.user as CareUser;
const allow = (response: Response, roles: string[]) => {
  if (roles.includes(user(response).role)) return true;
  response.status(403).json({ error: 'Vai trò hiện tại không dùng được mục này.' });
  return false;
};

export function createDataQualityRouter(pool: Pool) {
  const router = Router(), repo = createDataQualityRepository(pool), settings = createSettingsService(pool);

  /** Parse, validate and drop codes already in the system; never echoes row contents back. */
  const check = async (body: unknown): Promise<ImportCheck & { file_name: string }> => {
    const { csv, file_name } = (body ?? {}) as { csv?: unknown; file_name?: unknown };
    if (typeof csv !== 'string' || !csv.trim()) throw Object.assign(new Error('Chưa có nội dung file.'), { status: 400 });
    const result = checkImport(csv);
    if (!result.blocked && result.rows.length) {
      const existing = await repo.existingCodes(DEMO, result.rows.map((r) => r.code));
      for (const r of result.rows.filter((x) => existing.has(x.code))) result.errors.push({ line: r.line, message: `mã lead ${r.code} đã có trong hệ thống` });
      result.rows = result.rows.filter((r) => !existing.has(r.code));
      result.errors.sort((a, b) => a.line - b.line);
    }
    return { ...result, file_name: String(file_name ?? 'du-lieu.csv') };
  };
  const summary = (c: ImportCheck) => ({
    total: c.total, valid: c.rows.length, errors: c.errors.slice(0, 100), error_count: c.errors.length, blocked: c.blocked, ignored_columns: c.ignored_columns,
    open: c.rows.filter((r) => r.status === 'Chưa tiếp nhận' || r.status === 'Đang xử lý').length, won: c.rows.filter((r) => r.status === 'Thành công').length,
    customers: new Set(c.rows.map((r) => r.customer_code ?? `lead:${r.code}`)).size,
  });
  /** After data changes: customer rule scores and segments, then open-lead probabilities. */
  const rescore = async () => {
    const s = await settings.load();
    await createScoringService(pool).recompute(s, new Date(), true);
    await createLeadScoringService(pool).scoreOpenLeads(DEMO, s.weights as Weights);
  };
  const fail = (response: Response, error: unknown, fallback: string) => {
    const status = (error as { status?: number })?.status;
    response.status(status && status < 500 ? status : 500).json({ error: status && status < 500 && error instanceof Error ? error.message : fallback });
  };

  router.get('/data/quality', async (_request, response) => {
    if (!allow(response, ['admin', 'boss'])) return;
    try { response.json(await repo.checks(DEMO)); } catch (error) { fail(response, error, 'Không thể kiểm tra chất lượng dữ liệu.'); }
  });
  router.get('/data/import/template', (_request, response) => {
    response.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-lead.csv"');
    response.type('text/csv; charset=utf-8').send(templateCsv());
  });
  router.get('/data/import/batches', async (_request, response) => {
    if (!allow(response, ['admin'])) return;
    try { response.json(await repo.batches(DEMO)); } catch (error) { fail(response, error, 'Không thể tải các đợt nhập.'); }
  });
  router.post('/data/import/check', async (request, response) => {
    if (!allow(response, ['admin'])) return;
    try { response.json(summary(await check(request.body))); } catch (error) { fail(response, error, 'Không thể đọc file.'); }
  });
  router.post('/data/import', async (request, response) => {
    if (!allow(response, ['admin'])) return;
    try {
      const c = await check(request.body);
      if (c.blocked) { response.status(422).json({ error: c.blocked }); return; }
      if (!c.rows.length) { response.status(422).json({ error: 'Không có dòng hợp lệ để nhập.' }); return; }
      const result = await repo.insertBatch(DEMO, c.file_name, user(response).username, c.total, c.rows, c.errors.length);
      await rescore();
      await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'data.import',$2::jsonb)`,
        [user(response).username, JSON.stringify({ batch: result.batch, rows: c.rows.length, rejected: c.errors.length })]);
      response.json({ ...summary(c), batch: result.batch });
    } catch (error) { fail(response, error, 'Không thể nhập dữ liệu.'); }
  });
  router.delete('/data/import/batches/:id', async (request, response) => {
    if (!allow(response, ['admin'])) return;
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) { response.status(400).json({ error: 'Mã đợt nhập không hợp lệ.' }); return; }
    try {
      if (!(await repo.deleteBatch(DEMO, id))) { response.status(404).json({ error: 'Không tìm thấy đợt nhập.' }); return; }
      await rescore();
      await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'data.import.delete',$2::jsonb)`, [user(response).username, JSON.stringify({ batch: id })]);
      response.json({ ok: true });
    } catch (error) { fail(response, error, 'Không thể xóa đợt nhập.'); }
  });
  return router;
}
