// Synthetic travel CRM for the lead scoring demo.
//
// Every customer, lead, activity, email and order generated here is fictional.
// Each lead gets a hidden purchase intent and a conversion probability built
// from the business rules in GROUND_TRUTH, so a model trained on the data has a
// known signal to learn and its findings can be checked against these rules.
// Events dated after "today" are not written, so recent leads stay open, just
// like in a live CRM.
import type { PoolClient } from 'pg';
import {
  DESTINATIONS, LEAD_STATUS, LOST_REASONS, OUTCOME_DAYS, SOURCES, type SourceGroup,
} from '../modules/lead-scoring/lead-scoring.constants.js';

export const SIM_SCENARIO = 'crm_sim_v1';
const KEY = 'sim-';
const DAY = 86_400_000;

// Effects on the log-odds of booking within 90 days. Documented in docs/lead-scoring.md.
export const GROUND_TRUTH = {
  base: -2.85,
  intent: 1.0, // hidden purchase intent, N(0,1); only visible through behaviour
  source: { referral: 1.0, returning: 1.1, website: 0.25, paid_ads: -0.45, social: 0, offline: 0.6 } as Record<SourceGroup, number>,
  responseWithin15m: 0.55,
  responseWithin1h: 0.3,
  responseAfter1d: -0.6,
  noResponse: -1.3,
  quoteSent: 0.8,
  customerReplied: 0.5,
  priorBooking: 0.45,
  budgetBelow70pct: -0.9,
  budgetAbove120pct: 0.25,
  travelIn1to3Months: 0.45,
  travelBeyond6Months: -0.55,
  peakSeason: 0.3,
  groupOf10Plus: 0.25,
  saleSkill: [0.35, 0.15, 0, -0.1, -0.3], // not given to the model
};

const SALES = [
  { id: 9101, name: 'Sale Minh Anh' },
  { id: 9102, name: 'Sale Quốc Bảo' },
  { id: 9103, name: 'Sale Thu Hà' },
  { id: 9104, name: 'Sale Đức Long' },
  { id: 9105, name: 'Sale Ngọc Mai' },
];

const SOURCE_WEIGHTS: [string, number][] = [
  ['Facebook Ads', 26], ['Google Ads', 12], ['Website', 16], ['Zalo OA', 12], ['Fanpage', 8],
  ['Khách cũ giới thiệu', 12], ['Hội chợ du lịch', 5], ['Văn phòng', 5],
];
const DEST_WEIGHTS: [string, number][] = [
  ['Nhật Bản', 16], ['Hàn Quốc', 15], ['Thái Lan', 11], ['Đài Loan', 9], ['Trung Quốc', 7], ['Singapore', 6],
  ['Bali', 5], ['Phú Quốc', 10], ['Đà Nẵng', 8], ['Châu Âu', 6], ['Úc', 4], ['Dubai', 3],
];
const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Ngọc', 'Hữu', 'Thanh', 'Gia', 'Quang', 'Thu', 'Đức', 'Khánh', 'Bảo'];
const GIVEN = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Hải', 'Hiếu', 'Hoa', 'Huy', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam', 'Nga', 'Nhi', 'Phong', 'Phúc', 'Quân', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến'];

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return {
    next,
    normal,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)],
    weighted: (items: [string, number][]) => {
      const total = items.reduce((s, [, w]) => s + w, 0);
      let r = next() * total;
      for (const [v, w] of items) { r -= w; if (r <= 0) return v; }
      return items[items.length - 1][0];
    },
    chance: (p: number) => next() < p,
    poisson: (lambda: number) => { let k = 0, p = 1; const l = Math.exp(-lambda); do { k++; p *= next(); } while (p > l); return k - 1; },
  };
}
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

type Row = Record<string, unknown>;

export interface SimulationOptions { customers?: number; days?: number; seed?: number; now?: Date }

export async function simulateCrm(client: PoolClient, options: SimulationOptions = {}) {
  const customerCount = options.customers ?? 2600;
  const historyDays = options.days ?? 720;
  const now = options.now ?? new Date();
  const r = rng(options.seed ?? 20261211);
  const at = (ms: number) => new Date(ms).toISOString();
  const isPast = (ms: number) => ms <= now.getTime();

  await deleteSimulation(client);

  const customers: Row[] = [], leads: Row[] = [], activities: Row[] = [], orders: Row[] = [], messages: Row[] = [], prefs: Row[] = [];
  let leadSeq = 0, actSeq = 0, orderSeq = 0, msgSeq = 0;

  for (let c = 1; c <= customerCount; c++) {
    const key = `${KEY}customer-${String(c).padStart(5, '0')}`;
    const name = `${r.pick(FAMILY)} ${r.pick(MIDDLE)} ${r.pick(GIVEN)}`;
    const hasEmail = r.chance(0.82), hasPhone = r.chance(0.93);
    const firstSource = r.weighted(SOURCE_WEIGHTS);
    const sale = r.pick(SALES);
    customers.push({
      demo_key: key, demo_scenario: SIM_SCENARIO, is_demo: true,
      code: `SIM-KH${String(c).padStart(5, '0')}`, name,
      email_primary: hasEmail ? `khach.sim${c}@example.com` : null,
      phone_primary: hasPhone ? `09${String(10_000_000 + c * 37).slice(-8)}` : null,
      sub_group: r.chance(0.06) ? 'Doanh nghiệp' : 'Cá nhân', customer_type: 'Khách lẻ',
      customer_status: 'Đang hoạt động', source_name: firstSource, sale_id: sale.id, sale_name: sale.name,
      tourwell_created_at: null, last_synced_at: at(now.getTime()), services: [],
    });
    prefs.push({ customer_key: key, email_marketing_allowed: !r.chance(0.05) });

    // Some customers already travelled with the company before the CRM window.
    const history: { at: number; total: number }[] = [];
    if (r.chance(0.18)) {
      const trips = r.int(1, 3);
      for (let t = 0; t < trips; t++) {
        const dest = r.weighted(DEST_WEIGHTS), pax = r.int(1, 4);
        const orderAt = now.getTime() - (historyDays + r.int(30, 900)) * DAY;
        const total = Math.round(DESTINATIONS[dest].price * pax * (0.9 + r.next() * 0.3) / 100_000) * 100_000;
        history.push({ at: orderAt, total });
        orders.push(order(++orderSeq, key, null, dest, pax, total, orderAt, orderAt + r.int(15, 60) * DAY, sale));
      }
    }

    // One to three enquiries per customer, in time order.
    const enquiries = r.chance(0.68) ? 1 : r.chance(0.7) ? 2 : 3;
    const createdTimes = Array.from({ length: enquiries }, () => now.getTime() - r.next() * historyDays * DAY).sort((a, b) => a - b);
    for (let e = 0; e < enquiries; e++) {
      const created = createdTimes[e] - (createdTimes[e] % 60_000);
      const priorBookings = history.filter((h) => h.at < created).length;
      const source = e === 0 ? firstSource : priorBookings > 0 && r.chance(0.6) ? 'Khách quay lại' : r.weighted(SOURCE_WEIGHTS);
      const group = SOURCES[source];
      const dest = r.weighted(DEST_WEIGHTS), info = DESTINATIONS[dest];
      const pax = r.chance(0.05) ? r.int(10, 30) : r.chance(0.35) ? r.int(3, 6) : r.int(1, 2);
      const budgetRatio = Math.exp(r.normal() * 0.28) * (group === 'paid_ads' ? 0.88 : 1);
      const budget = Math.round(info.price * budgetRatio / 100_000) * 100_000;
      const createdDate = new Date(created);
      const monthsAhead = r.weighted([['0', 8], ['1', 20], ['2', 22], ['3', 18], ['4', 10], ['5', 7], ['6', 5], ['8', 6], ['10', 4]]);
      const travel = new Date(Date.UTC(createdDate.getUTCFullYear(), createdDate.getUTCMonth() + Number(monthsAhead), 1));
      const travelMonth = travel.getUTCMonth() + 1;
      const saleIndex = r.int(0, SALES.length - 1), sale = SALES[saleIndex];
      const intent = r.normal();

      // Sales behaviour: response time and follow-up effort.
      const responded = r.chance(0.94 - saleIndex * 0.015);
      const responseMinutes = responded ? Math.max(2, Math.round(Math.exp(3.6 + saleIndex * 0.25 + r.normal() * 1.25))) : null;
      const firstResponse = responseMinutes === null ? null : created + responseMinutes * 60_000;
      const engaged = sigmoid(intent * 1.3 + (group === 'referral' || group === 'returning' ? 0.6 : 0));
      const replied = responded && r.chance(0.2 + 0.65 * engaged);
      const quoteSent = responded && r.chance(0.18 + 0.6 * engaged);
      const quoteDay = 0.5 + r.next() * (r.chance(0.7) ? 6 : 14);

      // Ground truth conversion probability.
      const g = GROUND_TRUTH;
      let logit = g.base + g.intent * intent + g.source[group];
      if (responseMinutes === null) logit += g.noResponse;
      else if (responseMinutes <= 15) logit += g.responseWithin15m;
      else if (responseMinutes <= 60) logit += g.responseWithin1h;
      else if (responseMinutes > 1440) logit += g.responseAfter1d;
      if (quoteSent) logit += g.quoteSent;
      if (replied) logit += g.customerReplied;
      if (priorBookings > 0) logit += g.priorBooking;
      if (budgetRatio < 0.7) logit += g.budgetBelow70pct; else if (budgetRatio > 1.2) logit += g.budgetAbove120pct;
      const ahead = Number(monthsAhead);
      if (ahead >= 1 && ahead <= 3) logit += g.travelIn1to3Months; else if (ahead > 6) logit += g.travelBeyond6Months;
      if (info.peak.includes(travelMonth)) logit += g.peakSeason;
      if (pax >= 10) logit += g.groupOf10Plus;
      logit += g.saleSkill[saleIndex];
      const willBook = r.chance(sigmoid(logit));

      const leadKey = `${KEY}lead-${String(++leadSeq).padStart(6, '0')}`;
      // Bookings land after the one-week decision point, so the snapshot never sees the outcome.
      const bookAt = willBook ? created + Math.max(quoteSent ? quoteDay + 1 : 8, 8 + r.next() * 60) * DAY : null;
      const booked = bookAt !== null && isPast(bookAt);
      const lostAt = !willBook ? created + (20 + r.next() * (OUTCOME_DAYS - 20)) * DAY : null;
      const lost = lostAt !== null && isPast(created + OUTCOME_DAYS * DAY);
      const status = booked ? LEAD_STATUS.won : lost ? LEAD_STATUS.lost
        : firstResponse !== null && isPast(firstResponse) ? LEAD_STATUS.working : LEAD_STATUS.new;
      const lastEvent = booked ? bookAt! : lost ? lostAt! : Math.min(now.getTime(), created + 3 * DAY);
      leads.push({
        demo_key: leadKey, customer_key: key, code: `SIM-LD${String(leadSeq).padStart(6, '0')}`,
        status_code: status.code, status_title: status.title, source_name: source,
        service: `Tư vấn tour ${dest}`, destination: dest, pax_count: pax, budget_per_pax: budget,
        travel_month: travel.toISOString().slice(0, 10),
        quote_status: quoteSent && isPast(created + quoteDay * DAY) ? 'Đã gửi báo giá' : null,
        quotes_source: quoteSent && isPast(created + quoteDay * DAY) ? [{ status: 'Đã tính giá xong', sent_at: at(created + quoteDay * DAY) }] : [],
        created_at: at(created), updated_at: at(lastEvent),
        first_response_at: firstResponse !== null && isPast(firstResponse) ? at(firstResponse) : null,
        lost_reason: lost ? (responded ? r.pick(LOST_REASONS) : 'Không phản hồi') : null,
        sale_id: sale.id, sale_name: sale.name, is_demo: true, demo_scenario: SIM_SCENARIO,
      });

      // Activity timeline. Effort grows with engagement; customers who never
      // hear back get nothing.
      const pushActivity = (type: string, title: string, when: number, internal: boolean) => {
        if (!isPast(when)) return;
        activities.push({
          demo_key: `${KEY}act-${++actSeq}`, customer_key: key, lead_key: leadKey, activity_type: type, kind: type,
          title, created_at: at(when), at: at(when), status: 'done', sale_id: sale.id, sale_name: sale.name,
          is_internal: internal, source_type: internal ? 'note' : type === 'reply' ? 'customer' : 'sale', is_demo: true,
        });
      };
      if (firstResponse !== null) {
        pushActivity(r.chance(0.6) ? 'call' : 'zalo', `Liên hệ lần đầu về tour ${dest}`, firstResponse, false);
        const followUps = r.poisson(0.8 + 2.2 * engaged);
        for (let f = 0; f < followUps; f++) {
          pushActivity(r.pick(['call', 'zalo', 'email', 'zalo']), `Theo dõi nhu cầu tour ${dest}`, firstResponse + (0.3 + r.next() * 20) * DAY, false);
        }
        if (replied) pushActivity('reply', `Khách phản hồi, hỏi thêm lịch trình ${dest}`, firstResponse + (0.05 + r.next() * 4) * DAY, false);
        if (quoteSent) pushActivity('quote', `Gửi báo giá tour ${dest} cho ${pax} khách`, created + quoteDay * DAY, false);
        if (quoteSent && engaged > 0.6 && r.chance(0.4)) pushActivity('meeting', `Hẹn gặp tư vấn tại văn phòng`, created + (quoteDay + 1 + r.next() * 5) * DAY, false);
        if (r.chance(0.3)) pushActivity('note', 'Ghi chú nội bộ', created + r.next() * 10 * DAY, true);
      }

      // Nurture emails: opens and clicks follow engagement.
      const emails = hasEmail ? r.int(0, 3) : 0;
      for (let m = 0; m < emails; m++) {
        const sent = created + (1 + m * 5 + r.next() * 3) * DAY;
        if (!isPast(sent)) continue;
        const opened = r.chance(0.15 + 0.6 * engaged), clicked = opened && r.chance(0.15 + 0.5 * engaged);
        const openAt = sent + r.next() * 2 * DAY, clickAt = openAt + r.next() * 3_600_000;
        messages.push({
          demo_key: `${KEY}msg-${++msgSeq}`, customer_key: key, journey: 'lead_nurture', subject: `Gợi ý lịch trình ${dest}`,
          to_addr: `khach.sim${c}@example.com`, marketing: true, status: 'sent', channel: 'email', created_at: at(sent), sent_at: at(sent),
          opened_at: opened && isPast(openAt) ? at(openAt) : null, clicked_at: clicked && isPast(clickAt) ? at(clickAt) : null, is_demo: true,
        });
      }

      if (booked) {
        const total = Math.round(budget * pax * (0.95 + r.next() * 0.15) / 100_000) * 100_000;
        let departure = travel.getTime() + r.int(0, 25) * DAY;
        if (departure < bookAt! + 10 * DAY) departure = bookAt! + r.int(14, 45) * DAY;
        orders.push(order(++orderSeq, key, leadKey, dest, pax, total, bookAt!, departure, sale));
        history.push({ at: bookAt!, total });
      }
    }
  }

  function order(seq: number, customerKey: string, leadKey: string | null, dest: string, pax: number, total: number, orderAt: number, departure: number, sale: { id: number; name: string }): Row {
    const done = departure + 5 * DAY < now.getTime();
    return {
      demo_key: `${KEY}order-${String(seq).padStart(6, '0')}`, customer_key: customerKey, lead_key: leadKey,
      code: `SIM-DH${String(seq).padStart(6, '0')}`, status_code: 1, status_title: done ? 'Hoàn tất' : 'Thành công',
      order_at: at(orderAt), departure: at(departure).slice(0, 10), return_date: at(departure + 5 * DAY).slice(0, 10),
      total_amount: total, paid_amount: done ? total : Math.round(total * 0.5), remaining_amount: done ? 0 : total - Math.round(total * 0.5),
      total, paid: done ? total : Math.round(total * 0.5), remaining: done ? 0 : total - Math.round(total * 0.5),
      trip_name: `Tour ${dest} ${pax} khách`, destination: dest, sale_id: sale.id, sale_name: sale.name,
      service_kinds: ['Tour trọn gói'], is_b2b: false, is_demo: true, demo_scenario: SIM_SCENARIO,
    };
  }

  // Insert in dependency order, resolving generated keys to database ids.
  const customerIds = await insertReturning(client, 'customers', customers, 'customer_id');
  const withCustomer = (rows: Row[]): Row[] => rows.map(({ customer_key, ...rest }) => ({ ...rest, customer_id: customerIds.get(customer_key as string) }));
  await insert(client, 'customer_contact_preferences', prefs.map(({ customer_key, email_marketing_allowed }) => ({
    customer_id: customerIds.get(customer_key as string), email_marketing_allowed, consent_basis: 'synthetic_demo',
    consented_at: at(now.getTime()), unsubscribed_at: email_marketing_allowed ? null : at(now.getTime()), is_demo: true,
  })));
  const leadIds = await insertReturning(client, 'leads', withCustomer(leads), 'id');
  const withLead = (rows: Row[]) => withCustomer(rows).map(({ lead_key, ...rest }) => ({ ...rest, lead_id: lead_key ? leadIds.get(lead_key as string) : null }));
  await insert(client, 'orders', withLead(orders));
  await insert(client, 'activities', withLead(activities));
  await insert(client, 'messages', withCustomer(messages));

  const won = leads.filter((l) => l.status_title === LEAD_STATUS.won.title).length;
  const lost = leads.filter((l) => l.status_title === LEAD_STATUS.lost.title).length;
  return { customers: customers.length, leads: leads.length, won, lost, open: leads.length - won - lost, orders: orders.length, activities: activities.length, messages: messages.length };
}

export async function deleteSimulation(client: PoolClient) {
  const sim = `SELECT customer_id FROM customers WHERE demo_key LIKE '${KEY}%'`;
  await client.query(`DELETE FROM activities WHERE customer_id IN (${sim})`);
  await client.query(`DELETE FROM messages WHERE customer_id IN (${sim})`);
  await client.query(`DELETE FROM care_tasks WHERE customer_id IN (${sim})`);
  await client.query(`DELETE FROM orders WHERE customer_id IN (${sim})`);
  await client.query(`DELETE FROM leads WHERE customer_id IN (${sim})`);
  await client.query(`DELETE FROM customers WHERE demo_key LIKE '${KEY}%'`);
}

async function insert(client: PoolClient, table: string, rows: Row[]) {
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000);
    const columns = Object.keys(chunk[0] ?? {});
    if (!columns.length) return;
    const list = columns.map((c) => `"${c}"`).join(',');
    await client.query(`INSERT INTO ${table} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${table}, $1::json)`, [JSON.stringify(chunk)]);
  }
}

async function insertReturning(client: PoolClient, table: string, rows: Row[], idColumn: string) {
  const ids = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000);
    const columns = Object.keys(chunk[0]);
    const list = columns.map((c) => `"${c}"`).join(',');
    const result = await client.query<{ id: string; demo_key: string }>(
      `INSERT INTO ${table} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::${table}, $1::json) RETURNING ${idColumn}::text AS id, demo_key`,
      [JSON.stringify(chunk)],
    );
    for (const row of result.rows) ids.set(row.demo_key, Number(row.id));
  }
  return ids;
}
