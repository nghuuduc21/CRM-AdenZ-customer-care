import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import type { Weights } from '../scoring/scoring.constants.js';
import { createSettingsService } from '../settings/settings.service.js';
import { DESTINATIONS, LEAD_STATUS, LOST_REASONS, SOURCES } from './lead-scoring.constants.js';
import { factsFromInput } from './lead-scoring.input.js';
import { createLeadScoringService, ruleScore, scoreFacts } from './lead-scoring.service.js';
import { createLeadWorkflow } from './lead-scoring.workflow.js';
import { createLeadKpi } from './lead-scoring.kpi.js';
import { createLeadCompare } from './lead-scoring.compare.js';

// The demo partition: this learning project only ever reads and writes is_demo rows.
const DEMO = true;
const ACTIVITY_TYPES: Record<string, string> = { call: 'Gọi điện', zalo: 'Nhắn Zalo', email: 'Gửi email', quote: 'Gửi báo giá', meeting: 'Hẹn gặp tư vấn', reply: 'Khách phản hồi' };
const MANAGERS = ['admin', 'boss', 'marketing'];

const user = (response: Response) => response.locals.user as CareUser;
const ownSale = (response: Response) => (user(response).role === 'sale' ? user(response).saleId ?? -1 : null);
/** A sale sees only their own leads; others may narrow to one sale with ?sale_id= (the admin's "view as"). */
const saleScope = (request: Request, response: Response) => {
  const own = ownSale(response);
  if (own !== null) return own;
  const id = Number(request.query.sale_id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
const allow = (response: Response, roles: string[]) => {
  if (roles.includes(user(response).role)) return true;
  response.status(403).json({ error: 'Vai trò hiện tại không xem được mục này.' });
  return false;
};
const fail = (response: Response, error: unknown, fallback: string) => {
  const status = (error as { status?: number })?.status;
  response.status(status && status < 500 ? status : 500).json({ error: status && status < 500 && error instanceof Error ? error.message : fallback });
};
const leadId = (raw: string) => { const id = Number(raw); return Number.isSafeInteger(id) && id > 0 ? id : null; };

export function createLeadScoringRouter(pool: Pool) {
  const router = Router(), service = createLeadScoringService(pool), settings = createSettingsService(pool), workflow = createLeadWorkflow(pool);
  const weights = async () => (await settings.load()).weights as Weights;

  async function canTouch(response: Response, id: number) {
    const sale = ownSale(response);
    const r = await pool.query('SELECT sale_id FROM leads WHERE id=$1 AND is_demo=$2', [id, DEMO]);
    if (!r.rowCount) { response.status(404).json({ error: 'Không tìm thấy lead.' }); return false; }
    if (sale !== null && Number(r.rows[0].sale_id) !== sale) { response.status(403).json({ error: 'Lead này do sale khác phụ trách.' }); return false; }
    return true;
  }

  router.get('/lead-scoring/options', async (_request, response) => {
    // baseline: the average booking rate and the level thresholds, so a score can be read as "x times the average".
    const run = await service.activeModel(DEMO).catch(() => null);
    const baseline = run ? { base_rate: run.metrics?.dataset?.base_rate ?? null, hot: run.model.thresholds?.hot ?? null, warm: run.model.thresholds?.warm ?? null } : null;
    response.json({ sources: Object.keys(SOURCES), destinations: Object.keys(DESTINATIONS), activity_types: ACTIVITY_TYPES, lost_reasons: LOST_REASONS, baseline });
  });

  router.get('/lead-scoring/leads', async (request, response) => {
    try {
      response.json(await service.list(DEMO, {
        tier: String(request.query.tier ?? ''), q: String(request.query.q ?? '').trim().slice(0, 80) || undefined,
        sale_id: saleScope(request, response), limit: Number(request.query.limit) || 200,
      }));
    } catch (error) { fail(response, error, 'Không thể tải danh sách lead.'); }
  });

  router.get('/lead-scoring/leads/:id', async (request, response) => {
    const id = leadId(request.params.id);
    if (!id) { response.status(400).json({ error: 'Mã lead không hợp lệ.' }); return; }
    try {
      if (!(await canTouch(response, id))) return;
      response.json(await service.detail(DEMO, id));
    } catch (error) { fail(response, error, 'Không thể tải lead.'); }
  });

  // Log a sales activity on a lead, then re-score it immediately.
  router.post('/lead-scoring/leads/:id/activities', async (request, response) => {
    const id = leadId(request.params.id), type = String(request.body?.type ?? '');
    if (!id || !ACTIVITY_TYPES[type]) { response.status(400).json({ error: 'Loại hoạt động không hợp lệ.' }); return; }
    try {
      if (!(await canTouch(response, id))) return;
      const before = await pool.query('SELECT score FROM lead_scores WHERE lead_id=$1', [id]);
      const title = String(request.body?.title ?? '').trim().slice(0, 200) || ACTIVITY_TYPES[type];
      await pool.query(`INSERT INTO activities(customer_id,lead_id,activity_type,kind,title,created_at,at,status,sale_id,sale_name,is_internal,source_type,is_demo)
        SELECT customer_id,id,$2,$2,$3,now(),now(),'done',sale_id,sale_name,false,CASE WHEN $2='reply' THEN 'customer' ELSE 'sale' END,true FROM leads WHERE id=$1`, [id, type, title]);
      await pool.query(`UPDATE leads SET updated_at=now(),
          first_response_at=CASE WHEN first_response_at IS NULL AND $2<>'reply' THEN now() ELSE first_response_at END,
          quote_status=CASE WHEN $2='quote' THEN 'Đã gửi báo giá' ELSE quote_status END,
          status_code=CASE WHEN status_code=0 AND $2<>'reply' THEN 3 ELSE status_code END,
          status_title=CASE WHEN status_code=0 AND $2<>'reply' THEN 'Đang xử lý' ELSE status_title END
        WHERE id=$1`, [id, type]);
      if (type !== 'reply') await workflow.completeHandoffs(id);
      const after = await service.rescoreLead(DEMO, id, await weights());
      response.json({ before: before.rows[0]?.score ?? null, after });
    } catch (error) { fail(response, error, 'Không thể ghi nhận hoạt động.'); }
  });

  // Move a lead on the pipeline board.
  router.patch('/lead-scoring/leads/:id/status', async (request, response) => {
    const id = leadId(request.params.id), key = String(request.body?.status ?? '') as keyof typeof LEAD_STATUS;
    if (!id || !LEAD_STATUS[key]) { response.status(400).json({ error: 'Trạng thái không hợp lệ.' }); return; }
    const reason = key === 'lost' ? String(request.body?.lost_reason ?? '') : null;
    if (key === 'lost' && !LOST_REASONS.includes(reason!)) { response.status(400).json({ error: 'Chọn lý do mất lead.' }); return; }
    try {
      if (!(await canTouch(response, id))) return;
      const status = LEAD_STATUS[key];
      await pool.query('UPDATE leads SET status_code=$2,status_title=$3,lost_reason=$4,updated_at=now() WHERE id=$1', [id, status.code, status.title, reason]);
      await pool.query('INSERT INTO care_lead_status_log(lead_id,status_title) VALUES($1,$2)', [id, status.title]);
      await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'lead.status',$2::jsonb)`, [user(response).username, JSON.stringify({ lead_id: id, status: status.title, reason })]);
      const score = await service.rescoreLead(DEMO, id, await weights());
      response.json({ ok: true, score });
    } catch (error) { fail(response, error, 'Không thể đổi trạng thái lead.'); }
  });

  router.get('/lead-scoring/pipeline', async (request, response) => {
    try { response.json(await service.pipeline(DEMO, saleScope(request, response))); }
    catch (error) { fail(response, error, 'Không thể tải pipeline.'); }
  });

  router.get('/lead-scoring/model', async (_request, response) => {
    try {
      const active = await service.activeModel(DEMO);
      const runs = await pool.query(`SELECT id,created_at,created_by,algorithm,is_active,
          (metrics->'model'->>'roc_auc')::float AS roc_auc,(metrics->'rules'->>'roc_auc')::float AS rules_roc_auc,
          (metrics->'dataset'->>'leads')::int AS leads
        FROM lead_model_runs WHERE is_demo=$1 ORDER BY id DESC LIMIT 10`, [DEMO]);
      response.json({ active: active ? { id: active.id, created_at: active.created_at, created_by: active.created_by, algorithm: active.algorithm, metrics: active.metrics, thresholds: active.model.thresholds } : null, runs: runs.rows });
    } catch (error) { fail(response, error, 'Không thể tải thông tin mô hình.'); }
  });

  router.post('/lead-scoring/train', async (_request, response) => {
    if (!MANAGERS.includes(user(response).role)) { response.status(403).json({ error: 'Vai trò hiện tại không được huấn luyện mô hình.' }); return; }
    try {
      const result = await service.train(DEMO, user(response).username, await weights());
      await pool.query(`INSERT INTO care_audit(actor,action,detail) VALUES($1,'lead_model.train',$2::jsonb)`, [user(response).username, JSON.stringify(result)]);
      response.json(result);
    } catch (error) { fail(response, error, 'Không thể huấn luyện mô hình.'); }
  });

  router.get('/lead-scoring/sales', async (_request, response) => {
    try { response.json(await workflow.sales(DEMO)); } catch (error) { fail(response, error, 'Không thể tải danh sách sale.'); }
  });

  router.get('/lead-scoring/today', async (request, response) => {
    const sale = saleScope(request, response);
    if (sale === null) { response.status(400).json({ error: 'Chọn sale để xem danh sách hôm nay.' }); return; }
    try { response.json(await workflow.today(DEMO, sale)); } catch (error) { fail(response, error, 'Không thể tải danh sách hôm nay.'); }
  });

  const kpi = createLeadKpi(pool);
  const compare = createLeadCompare(pool);
  router.get('/lead-scoring/compare', async (_request, response) => {
    if (!allow(response, ['admin', 'boss', 'marketing'])) return;
    try { response.json(await compare.report(DEMO, await weights())); } catch (error) { fail(response, error, 'Không thể so sánh hai cách chấm điểm.'); }
  });
  router.get('/lead-scoring/kpi', async (_request, response) => {
    if (!allow(response, ['admin', 'boss'])) return;
    try { response.json(await kpi.report(DEMO)); } catch (error) { fail(response, error, 'Không thể tính chỉ số vận hành.'); }
  });

  router.get('/lead-scoring/overview', async (_request, response) => {
    if (!allow(response, ['admin', 'boss'])) return;
    try { response.json(await workflow.overview(DEMO)); } catch (error) { fail(response, error, 'Không thể tải tổng quan.'); }
  });

  router.get('/lead-scoring/marketing', async (_request, response) => {
    if (!allow(response, ['admin', 'boss', 'marketing'])) return;
    try { response.json(await workflow.marketing(DEMO)); } catch (error) { fail(response, error, 'Không thể tải dữ liệu marketing.'); }
  });

  router.post('/lead-scoring/leads/:id/handoff', async (request, response) => {
    if (!allow(response, ['admin', 'marketing'])) return;
    const id = leadId(request.params.id);
    if (!id) { response.status(400).json({ error: 'Mã lead không hợp lệ.' }); return; }
    try {
      const note = String(request.body?.note ?? '').trim().slice(0, 300) || 'Khách mở hoặc bấm email nuôi dưỡng gần đây.';
      const task = await workflow.handoff(DEMO, id, user(response).username, note);
      if (!task) { response.status(409).json({ error: 'Lead đã đóng hoặc đã được giao lại.' }); return; }
      response.json(task);
    } catch (error) { fail(response, error, 'Không thể giao lại cho sale.'); }
  });

  // "What if" scoring of a lead typed into the form; nothing is stored.
  router.post('/lead-scoring/what-if', async (request, response) => {
    try {
      const run = await service.activeModel(DEMO);
      if (!run) { response.status(409).json({ error: 'Chưa có mô hình. Hãy huấn luyện trước.' }); return; }
      const facts = factsFromInput(request.body);
      response.json({ ...scoreFacts(run.model, facts), rule_score: ruleScore(facts, await weights()), model_run_id: run.id });
    } catch (error) { fail(response, error, 'Không thể chấm điểm.'); }
  });

  return router;
}
