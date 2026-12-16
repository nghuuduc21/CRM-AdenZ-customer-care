import { date, activities, states, quotes, service } from '../shared.ts';
import { origin } from './db.ts';
import type { Doc } from './api.ts';
export const code = (prefix: string, id: number) => prefix + String(id).padStart(6, '0');
export const money = (base: number) => ({ base, foreign: null, currency: 'VND' });
export const currency = { code: 'VND' };
export const person = (s: Doc) => ({ id: s.id, name: s.name });
export function customer(id: number, x: Doc, source: Doc, sale: Doc) {
  return {
    id,
    code: code('KH', id),
    name: x.name,
    phone: { primary: x.phone ? { number: x.phone, code: '+84' } : null, secondary: null },
    email: { primary: x.email || null, secondary: null },
    sub_group: x.sub_group,
    type: x.sub_group === 'Doanh nghiệp' ? 'Doanh nghiệp' : 'Cá nhân',
    status: 'Đang chăm sóc',
    medal: x.medal,
    source: person(source),
    sales_person: [person(sale)],
    birthday: x.birthday || null,
    gender: x.gender || null,
    company: null,
    address: null,
    total_care: 0,
    latest_care_timestamp: null,
  };
}
export const status = (n: number) => ({
  status_code: n,
  status_title: states[n],
  state: { id: n, title: states[n] },
});
export function lead(id: number, c: Doc, x: Doc, source: Doc): Doc {
  return {
    id,
    code: code('LD', id),
    customer: { id: c.id, code: c.code },
    ...status(0),
    source: person(source),
    sales_person: c.sales_person,
    service: x.destination ? 'Tour ' + x.destination : 'Tour',
    type: 'tour',
    destination: x.destination ?? null,
    pax_count: x.pax_count,
    budget_per_pax: x.budget_per_pax ?? null,
    travel_month: x.travel_month,
    first_response_at_iso: null,
    lost_reason: null,
    quotes: [],
    link_erp: origin + '/leads/' + id,
  };
}
export function quote(id: number, l: Doc, amount: number, n: number) {
  return {
    id,
    lead: { id: l.id },
    code: code('BG', id),
    status: quotes[n - 1],
    status_code: n,
    currency,
    total_revenue: money(amount),
    pax_summary: { adult: l.pax_count, child: 0 },
  };
}
export function activity(
  id: number,
  l: Doc,
  type: string,
  staff: Doc,
  remind: string | null,
  indirect = false,
) {
  return {
    id,
    customer_id: indirect ? 0 : l.customer.id,
    type,
    action: type,
    channel: type === 'call' ? 'phone' : type,
    title: activities[type],
    source_type: 'lead',
    source_info: { id: l.id, code: l.code, title: l.service, status: l.status_title },
    is_internal: false,
    replies_count: 0,
    status: 'done',
    remind_at: remind,
    creator_id: staff.id,
    creator_name: staff.name,
  };
}
export function payment(total: number, paid: number) {
  return {
    payment_state: paid === 0 ? 'Chưa thanh toán' : paid < total ? 'Còn thiếu tiền' : 'Thanh toán đủ',
    total_payment: money(total),
    total_paid: money(paid),
    total_remaining: money(total - paid),
  };
}
export function order(id: number, l: Doc, at: number, start: string, end: string, items: Doc[], paid = 0) {
  const total = items.reduce((n, i) => n + i.amount, 0);
  return {
    id,
    code: code('DH', id),
    customer: { id: l.customer.id },
    status_code: 1,
    status: 'Thành công',
    order_at: date(at),
    order_at_iso: new Date(at).toISOString(),
    currency,
    ...payment(total, paid),
    source: l.source,
    sales_person: l.sales_person,
    lead: { id: l.id },
    destination: l.destination,
    services: items.map((x, i) => ({
      id: i + 1,
      amount: money(x.amount),
      service_info: { code: x.kind, name: service[x.kind] },
      item_info: { name: x.name, tour_info: { name: x.name, departure_date: start, return_date: end } },
    })),
    link_erp: origin + '/orders/' + id,
  };
}
export function receipt(id: number, o: Doc, amount: number, method: string, at: number, approved: boolean) {
  return {
    id,
    code: code('PT', id),
    transaction_type: 'Khách thanh toán',
    total_amount: money(amount),
    payment_date_iso: new Date(at).toISOString(),
    approve_status: { label: approved ? 'Đã duyệt' : 'Chưa duyệt' },
    method: { name: method },
    references: [{ order_code: o.code, order_payload: { id: o.id } }],
  };
}
export function product(id: number, x: Doc) {
  return {
    id,
    code: code('SP', id),
    name: x.name,
    type: x.type,
    duration: x.duration,
    market: x.market,
    active: 1,
    pricing: { sale_price: null, original_price: null, price_rules: [{ price: x.price }] },
    packages: [],
  };
}
