import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import { factsFromInput } from '../lead-scoring/lead-scoring.input.js';
import { createLeadScoringService, scoreFacts } from '../lead-scoring/lead-scoring.service.js';
import { createApiKeyService, SCOPES, type Scope } from './public-api.keys.js';
import { openApi } from './public-api.openapi.js';

const DEMO = true;
const LIMIT_PER_MINUTE = 60;

// Public, key-authenticated API for other systems (CRM, website, chatbot).
export function createPublicApiRouter(pool: Pool) {
  const router = Router(), keys = createApiKeyService(pool), scoring = createLeadScoringService(pool);
  const hits = new Map<string, { minute: number; count: number }>();

  router.get('/openapi.json', (_request, response) => { response.json(openApi); });

  router.use(async (request: Request, response: Response, next: NextFunction) => {
    const header = request.get('x-api-key') ?? request.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    try {
      const key = header ? await keys.verify(header.trim()) : null;
      if (!key) { response.status(401).json({ error: 'Thiếu hoặc sai API key (header X-API-Key).' }); return; }
      const minute = Math.floor(Date.now() / 60_000), used = hits.get(key.id);
      const count = used && used.minute === minute ? used.count + 1 : 1;
      hits.set(key.id, { minute, count });
      response.setHeader('X-RateLimit-Limit', String(LIMIT_PER_MINUTE));
      response.setHeader('X-RateLimit-Remaining', String(Math.max(0, LIMIT_PER_MINUTE - count)));
      if (count > LIMIT_PER_MINUTE) { response.status(429).json({ error: `Vượt giới hạn ${LIMIT_PER_MINUTE} yêu cầu/phút.` }); return; }
      response.locals.apiKey = key;
      next();
    } catch { response.status(500).json({ error: 'Không thể xác minh API key.' }); }
  });
  const need = (scope: Scope) => (_request: Request, response: Response, next: NextFunction) => {
    if (!(response.locals.apiKey.scopes as Scope[]).includes(scope)) { response.status(403).json({ error: `API key thiếu quyền ${scope}.` }); return; }
    next();
  };
  const pick = (l: any) => ({
    id: Number(l.id), code: l.code, status: l.status_title, source_name: l.source_name, destination: l.destination,
    pax_count: l.pax_count, sale_name: l.sale_name, created_at: l.created_at, probability: l.probability, score: l.score,
    tier: l.tier, expected_revenue: l.expected_revenue, factors: l.factors, next_action: l.next_action,
  });

  router.get('/leads', need('leads:read'), async (request, response) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(request.query.limit) || 50));
      const { leads } = await scoring.list(DEMO, { tier: String(request.query.tier ?? ''), limit });
      response.json({ data: leads.map(pick) });
    } catch { response.status(500).json({ error: 'Không thể tải lead.' }); }
  });

  router.get('/leads/:id/score', need('leads:read'), async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) { response.status(400).json({ error: 'Mã lead không hợp lệ.' }); return; }
    try {
      const detail = await scoring.detail(DEMO, id);
      if (!detail?.score) { response.status(404).json({ error: 'Không tìm thấy lead đang mở có điểm.' }); return; }
      const { probability, score, tier, factors, next_action } = detail.score as any;
      response.json({ id, code: detail.facts.code, status: detail.facts.status_title, probability, score, tier, factors, next_action });
    } catch { response.status(500).json({ error: 'Không thể tải điểm lead.' }); }
  });

  router.post('/score', need('leads:score'), async (request, response) => {
    try {
      const run = await scoring.activeModel(DEMO);
      if (!run) { response.status(409).json({ error: 'Chưa có mô hình đang dùng.' }); return; }
      response.json({ ...scoreFacts(run.model, factsFromInput(request.body)), model_id: run.id });
    } catch (error) {
      const status = (error as { status?: number }).status;
      response.status(status === 400 ? 400 : 500).json({ error: status === 400 && error instanceof Error ? error.message : 'Không thể chấm điểm.' });
    }
  });

  router.get('/model', need('leads:read'), async (_request, response) => {
    try {
      const run = await scoring.activeModel(DEMO);
      if (!run) { response.status(404).json({ error: 'Chưa có mô hình.' }); return; }
      const m = run.metrics, top20 = m.model.lift.slice(0, 2).at(-1)?.captured ?? null;
      response.json({
        id: run.id, algorithm: run.algorithm, trained_at: run.created_at, roc_auc: m.model.roc_auc, rules_roc_auc: m.rules.roc_auc,
        base_rate: m.dataset.base_rate, top20_capture: top20, thresholds: run.model.thresholds,
        factors: m.factors.slice(0, 10).map((f: any) => ({ label: f.label, odds_ratio: Math.round(f.odds_ratio * 100) / 100 })),
      });
    } catch { response.status(500).json({ error: 'Không thể tải mô hình.' }); }
  });

  router.use((_request, response) => { response.status(404).json({ error: 'Không có endpoint này. Xem /api/v1/openapi.json.' }); });
  return router;
}

// Admin screens for issuing and revoking keys (session-authenticated).
export function createApiKeyAdminRouter(pool: Pool) {
  const router = Router(), keys = createApiKeyService(pool);
  const admin = (response: Response) => (response.locals.user as CareUser).role === 'admin';
  router.get('/api-keys', async (_request, response) => {
    if (!admin(response)) { response.status(403).json({ error: 'Chỉ Quản trị quản lý API key.' }); return; }
    response.json(await keys.list());
  });
  router.post('/api-keys', async (request, response) => {
    if (!admin(response)) { response.status(403).json({ error: 'Chỉ Quản trị tạo API key.' }); return; }
    const label = String(request.body?.label ?? '').trim().slice(0, 80);
    const scopes = (Array.isArray(request.body?.scopes) ? request.body.scopes : SCOPES).filter((s: string) => (SCOPES as readonly string[]).includes(s));
    if (!label || !scopes.length) { response.status(400).json({ error: 'Nhập tên và chọn ít nhất một quyền.' }); return; }
    const actor = (response.locals.user as CareUser).username, created = await keys.create(label, scopes, actor);
    await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'api_key.create',$2::jsonb)`, [actor, JSON.stringify({ id: created.id, label, scopes })]);
    response.json(created);
  });
  router.delete('/api-keys/:id', async (request, response) => {
    if (!admin(response)) { response.status(403).json({ error: 'Chỉ Quản trị thu hồi API key.' }); return; }
    const ok = await keys.revoke(Number(request.params.id));
    if (ok) await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'api_key.revoke',$2::jsonb)`, [(response.locals.user as CareUser).username, JSON.stringify({ id: Number(request.params.id) })]);
    response.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: 'Không tìm thấy key đang hoạt động.' });
  });
  return router;
}
