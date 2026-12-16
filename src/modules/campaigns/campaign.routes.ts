// Campaigns: marketing writes and sends, a manager or the admin approves in between.
import { Router, type Response } from 'express';
import type { Pool } from 'pg';
import type { CareUser } from '../auth/auth.types.js';
import { cleanAudience, readyError, validateCampaign } from './campaign.audience.js';
import { createCampaignRepository } from './campaign.repository.js';

const DEMO = true;
const user = (response: Response) => response.locals.user as CareUser;
const WRITERS = ['admin', 'marketing'], REVIEWERS = ['admin', 'boss'], VIEWERS = ['admin', 'marketing', 'boss'];
const allow = (response: Response, roles: string[], what: string) => {
  if (roles.includes(user(response).role)) return true;
  response.status(403).json({ error: `Vai trò hiện tại không được ${what}.` });
  return false;
};
const idOf = (raw: string) => { const id = Number(raw); return Number.isSafeInteger(id) && id > 0 ? id : null; };

export function createCampaignRouter(pool: Pool) {
  const router = Router(), repo = createCampaignRepository(pool);
  const audit = (response: Response, action: string, detail: unknown) =>
    pool.query('INSERT INTO care_audit(actor,action,detail) VALUES($1,$2,$3::jsonb)', [user(response).username, action, JSON.stringify(detail)]);
  const conflict = (response: Response, message: string) => response.status(409).json({ error: message });
  const failed = (response: Response, message: string) => response.status(500).json({ error: message });

  router.get('/campaigns', async (_request, response) => {
    if (!allow(response, VIEWERS, 'xem chiến dịch')) return;
    try { response.json(await repo.list(DEMO)); } catch { failed(response, 'Không thể tải chiến dịch.'); }
  });
  router.get('/campaigns/destinations', async (_request, response) => {
    if (!allow(response, VIEWERS, 'xem chiến dịch')) return;
    try { response.json(await repo.destinations(DEMO)); } catch { failed(response, 'Không thể tải điểm đến.'); }
  });
  router.post('/campaigns/audience', async (request, response) => {
    if (!allow(response, VIEWERS, 'xem chiến dịch')) return;
    try { response.json(await repo.audience(DEMO, cleanAudience(request.body?.audience))); } catch { failed(response, 'Không thể tính nhóm người nhận.'); }
  });
  router.get('/campaigns/:id', async (request, response) => {
    if (!allow(response, VIEWERS, 'xem chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      const c = id ? await repo.get(DEMO, id) : null;
      if (!c) { response.status(404).json({ error: 'Không tìm thấy chiến dịch.' }); return; }
      response.json(c);
    } catch { failed(response, 'Không thể tải chiến dịch.'); }
  });
  router.post('/campaigns', async (request, response) => {
    if (!allow(response, WRITERS, 'tạo chiến dịch')) return;
    const { value, error } = validateCampaign(request.body);
    if (error) { response.status(400).json({ error }); return; }
    try { const id = await repo.create(DEMO, value, user(response).username); await audit(response, 'campaign.create', { id }); response.json({ id }); }
    catch { failed(response, 'Không thể tạo chiến dịch.'); }
  });
  router.put('/campaigns/:id', async (request, response) => {
    if (!allow(response, WRITERS, 'sửa chiến dịch')) return;
    const id = idOf(request.params.id), { value, error } = validateCampaign(request.body);
    if (!id || error) { response.status(400).json({ error: error ?? 'Mã chiến dịch không hợp lệ.' }); return; }
    try { if (!(await repo.update(DEMO, id, value))) { conflict(response, 'Chỉ sửa được chiến dịch đang soạn hoặc chờ duyệt.'); return; } response.json({ ok: true }); }
    catch { failed(response, 'Không thể lưu chiến dịch.'); }
  });
  router.delete('/campaigns/:id', async (request, response) => {
    if (!allow(response, WRITERS, 'xóa chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      if (!id || !(await repo.remove(DEMO, id))) { conflict(response, 'Chỉ xóa được chiến dịch chưa gửi và chưa được duyệt.'); return; }
      await audit(response, 'campaign.delete', { id }); response.json({ ok: true });
    } catch { failed(response, 'Không thể xóa chiến dịch.'); }
  });
  router.post('/campaigns/:id/duplicate', async (request, response) => {
    if (!allow(response, WRITERS, 'nhân bản chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      const copy = id ? await repo.duplicate(DEMO, id, user(response).username) : null;
      if (!copy) { response.status(404).json({ error: 'Không tìm thấy chiến dịch.' }); return; }
      response.json({ id: copy });
    } catch { failed(response, 'Không thể nhân bản chiến dịch.'); }
  });
  router.post('/campaigns/:id/submit', async (request, response) => {
    if (!allow(response, WRITERS, 'gửi duyệt chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      const c = id ? await repo.get(DEMO, id) : null;
      if (!c) { response.status(404).json({ error: 'Không tìm thấy chiến dịch.' }); return; }
      const error = readyError({ ...c, audience: cleanAudience(c.audience) });
      if (error) { response.status(400).json({ error }); return; }
      if (!(await repo.audience(DEMO, cleanAudience(c.audience))).eligible) { response.status(400).json({ error: 'Không có khách nào đủ điều kiện nhận email.' }); return; }
      if (!(await repo.submit(DEMO, id!, user(response).username))) { conflict(response, 'Chỉ gửi duyệt được chiến dịch đang soạn.'); return; }
      await audit(response, 'campaign.submit', { id }); response.json({ ok: true });
    } catch { failed(response, 'Không thể gửi duyệt.'); }
  });
  router.post('/campaigns/:id/approve', async (request, response) => {
    if (!allow(response, REVIEWERS, 'duyệt chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      if (!id || !(await repo.approve(DEMO, id, user(response).username))) { conflict(response, 'Chỉ duyệt được chiến dịch đang chờ duyệt.'); return; }
      await audit(response, 'campaign.approve', { id }); response.json({ ok: true });
    } catch { failed(response, 'Không thể duyệt chiến dịch.'); }
  });
  router.post('/campaigns/:id/reject', async (request, response) => {
    if (!allow(response, REVIEWERS, 'trả lại chiến dịch')) return;
    const id = idOf(request.params.id), note = String(request.body?.note ?? '').trim().slice(0, 500);
    if (!note) { response.status(400).json({ error: 'Ghi lý do trả lại để marketing sửa.' }); return; }
    try {
      if (!id || !(await repo.reject(DEMO, id, note))) { conflict(response, 'Chỉ trả lại được chiến dịch đang chờ duyệt.'); return; }
      await audit(response, 'campaign.reject', { id }); response.json({ ok: true });
    } catch { failed(response, 'Không thể trả lại chiến dịch.'); }
  });
  router.post('/campaigns/:id/cancel', async (request, response) => {
    if (!allow(response, [...new Set([...WRITERS, ...REVIEWERS])], 'hủy chiến dịch')) return;
    const id = idOf(request.params.id);
    try {
      if (!id || !(await repo.cancel(DEMO, id))) { conflict(response, 'Chỉ hủy được chiến dịch đã duyệt mà chưa gửi.'); return; }
      await audit(response, 'campaign.cancel', { id }); response.json({ ok: true });
    } catch { failed(response, 'Không thể hủy chiến dịch.'); }
  });
  router.post('/campaigns/:id/send', async (request, response) => {
    if (!allow(response, WRITERS, 'gửi chiến dịch')) return;
    const id = idOf(request.params.id);
    if (!id) { response.status(400).json({ error: 'Mã chiến dịch không hợp lệ.' }); return; }
    try {
      const r = await repo.send(DEMO, id, user(response).username);
      if ('error' in r) { response.status(r.status!).json({ error: r.error }); return; }
      await audit(response, 'campaign.send', { id, sent: r.sent, simulated: true }); response.json({ ...r, simulated: true });
    } catch { failed(response, 'Không thể gửi chiến dịch.'); }
  });
  return router;
}
