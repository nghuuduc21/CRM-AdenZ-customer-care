import { Router, type Response } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import { TEMPLATES, validateFlow, type Flow } from './automation.engine.js';
import { createAutomationRepository } from './automation.repository.js';

const DEMO = true;
const user = (response: Response) => response.locals.user as CareUser;
const allowed = (response: Response) => {
  if (['admin', 'marketing'].includes(user(response).role)) return true;
  response.status(403).json({ error: 'Chỉ marketing và quản trị dùng được chăm sóc tự động.' });
  return false;
};
const idOf = (raw: string) => { const id = Number(raw); return Number.isSafeInteger(id) && id > 0 ? id : null; };
const fail = (response: Response, fallback: string) => response.status(500).json({ error: fallback });
/** Step stats plus a few customers per flow, without contact details. */
const summary = (preview: Awaited<ReturnType<ReturnType<typeof createAutomationRepository>['preview']>>) => ({
  entered: preview.result.entered, already: preview.already, actions: preview.result.actions, steps: preview.result.steps,
  sample: preview.result.per_member.slice(0, 6).map(({ member: m, actions }) => ({ name: m.name, sale_name: m.sale_name, segment: m.segment, lead_tier: m.lead_tier, actions })),
});

export function createAutomationRouter(pool: Pool) {
  const router = Router(), repo = createAutomationRepository(pool);
  const body = (raw: unknown) => {
    const b = (raw ?? {}) as { name?: unknown; flow?: unknown; status?: unknown };
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 120) : '';
    const error = !name ? 'Luồng cần có tên.' : validateFlow(b.flow);
    const status = ['draft', 'active', 'paused'].includes(String(b.status)) ? String(b.status) : 'draft';
    return { name, flow: b.flow as Flow, status, error };
  };
  const audit = (response: Response, action: string, detail: unknown) =>
    pool.query('INSERT INTO care_audit(actor,action,detail) VALUES($1,$2,$3::jsonb)', [user(response).username, action, JSON.stringify(detail)]);

  router.get('/automations/templates', (_request, response) => { if (allowed(response)) response.json(TEMPLATES); });
  router.get('/automations', async (_request, response) => {
    if (!allowed(response)) return;
    try { response.json(await repo.list(DEMO)); } catch { fail(response, 'Không thể tải các luồng chăm sóc.'); }
  });
  router.get('/automations/:id', async (request, response) => {
    if (!allowed(response)) return;
    const id = idOf(request.params.id);
    try {
      const a = id ? await repo.get(DEMO, id) : null;
      if (!a) { response.status(404).json({ error: 'Không tìm thấy luồng.' }); return; }
      response.json(a);
    } catch { fail(response, 'Không thể tải luồng.'); }
  });
  router.post('/automations', async (request, response) => {
    if (!allowed(response)) return;
    const b = body(request.body);
    if (b.error) { response.status(400).json({ error: b.error }); return; }
    try { const id = await repo.create(DEMO, b.name, b.flow, user(response).username); await audit(response, 'automation.create', { id }); response.json({ id }); }
    catch { fail(response, 'Không thể tạo luồng.'); }
  });
  router.put('/automations/:id', async (request, response) => {
    if (!allowed(response)) return;
    const id = idOf(request.params.id), b = body(request.body);
    if (!id || b.error) { response.status(400).json({ error: b.error ?? 'Mã luồng không hợp lệ.' }); return; }
    try {
      if (!(await repo.update(DEMO, id, b.name, b.flow, b.status))) { response.status(404).json({ error: 'Không tìm thấy luồng.' }); return; }
      await audit(response, 'automation.update', { id, status: b.status }); response.json({ ok: true });
    } catch { fail(response, 'Không thể lưu luồng.'); }
  });
  router.delete('/automations/:id', async (request, response) => {
    if (!allowed(response)) return;
    const id = idOf(request.params.id);
    try {
      if (!id || !(await repo.remove(DEMO, id))) { response.status(404).json({ error: 'Không tìm thấy luồng.' }); return; }
      await audit(response, 'automation.delete', { id }); response.json({ ok: true });
    } catch { fail(response, 'Không thể xóa luồng.'); }
  });
  router.post('/automations/preview', async (request, response) => {
    if (!allowed(response)) return;
    const { flow, id } = (request.body ?? {}) as { flow?: unknown; id?: unknown };
    const error = validateFlow(flow);
    if (error) { response.status(400).json({ error }); return; }
    try { response.json(summary(await repo.preview(DEMO, flow as Flow, idOf(String(id ?? ''))))); } catch { fail(response, 'Không thể xem trước luồng.'); }
  });
  router.post('/automations/:id/run', async (request, response) => {
    if (!allowed(response)) return;
    const id = idOf(request.params.id);
    try {
      const a = id ? await repo.get(DEMO, id) : null;
      if (!a) { response.status(404).json({ error: 'Không tìm thấy luồng.' }); return; }
      const result = await repo.run(DEMO, id!, a.flow as Flow);
      await audit(response, 'automation.run', { id, ...result }); response.json(result);
    } catch { fail(response, 'Không thể chạy luồng.'); }
  });
  return router;
}
