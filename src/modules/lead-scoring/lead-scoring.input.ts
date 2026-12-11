// Validates a lead described by a caller (UI "thử chấm điểm" form or the public
// API) and turns it into the same facts the model sees for CRM leads.
import { DESTINATIONS, SOURCES } from './lead-scoring.constants.js';
import type { LeadFacts } from './lead-scoring.features.js';

export class InputError extends Error { status = 400; }

const int = (v: unknown, name: string, min: number, max: number, fallback?: number) => {
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new InputError(`Thiếu trường ${name}.`);
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new InputError(`${name} phải là số từ ${min} đến ${max}.`);
  return Math.round(n);
};
const bool = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1' || v === 'on';

export function factsFromInput(body: any): LeadFacts {
  if (!body || typeof body !== 'object') throw new InputError('Dữ liệu lead phải là JSON object.');
  const source = String(body.source_name ?? '');
  if (!SOURCES[source]) throw new InputError(`source_name phải là một trong: ${Object.keys(SOURCES).join(', ')}.`);
  const destination = String(body.destination ?? '');
  if (!DESTINATIONS[destination]) throw new InputError(`destination phải là một trong: ${Object.keys(DESTINATIONS).join(', ')}.`);
  const monthsAhead = int(body.months_ahead, 'months_ahead', 0, 24, 2);
  const now = new Date();
  const travelMonth = ((now.getUTCMonth() + monthsAhead) % 12) + 1;
  const response = body.response_minutes === null || body.response_minutes === undefined || body.response_minutes === ''
    ? null : int(body.response_minutes, 'response_minutes', 0, 60 * 24 * 60);
  return {
    lead_id: 0, as_of: now.toISOString(), customer_id: null, code: 'WHAT-IF', customer_name: null, sale_name: null,
    status_title: 'Đang xử lý', created_at: now.toISOString(),
    observed_days: int(body.lead_age_days, 'lead_age_days', 0, 365, 3),
    matured: false, booked_before: false, is_open: true, label: null,
    source_name: source, destination,
    pax_count: int(body.pax_count, 'pax_count', 1, 200, 2),
    budget_per_pax: int(body.budget_per_pax, 'budget_per_pax', 0, 1_000_000_000, DESTINATIONS[destination].price),
    months_ahead: monthsAhead, travel_month: travelMonth, response_minutes: response,
    touches: int(body.touches, 'touches', 0, 100, response === null ? 0 : 1),
    replies: bool(body.replied) ? 1 : 0, quote_sent: bool(body.quote_sent), meeting: bool(body.meeting),
    email_opened: bool(body.email_opened), email_clicked: bool(body.email_clicked),
    prior_orders: int(body.prior_orders, 'prior_orders', 0, 100, 0), prior_spend: 0,
    has_email: body.has_email === undefined ? true : bool(body.has_email),
    has_phone: body.has_phone === undefined ? true : bool(body.has_phone),
  };
}
