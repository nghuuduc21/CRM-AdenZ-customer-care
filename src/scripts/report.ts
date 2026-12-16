// npm run report: one self-contained HTML file with the evidence for the written report
// (process, glossary, data, test results, KPIs, model evaluation, rule vs model), computed from
// the current data with the same code the app uses. Opens without the server; prints to PDF.
// Aggregates only: no customer names or contact details.
import 'dotenv/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pool } from '../db/pool.js';
import { createSettingsService } from '../modules/settings/settings.service.js';
import { createLeadKpi } from '../modules/lead-scoring/lead-scoring.kpi.js';
import { createLeadCompare } from '../modules/lead-scoring/lead-scoring.compare.js';
import { createAutomationRepository } from '../modules/automations/automation.repository.js';
import { TEMPLATES, simulate } from '../modules/automations/automation.engine.js';
import { createDataQualityRepository } from '../modules/data-quality/data-quality.repository.js';
import { pilotSize, simulateArms, type Holdout } from '../modules/lead-scoring/lead-scoring.simulation.js';
import { RULES_CHANGED, RULES_VERSION, RULE_HOT, RULE_WARM, type Weights } from '../modules/scoring/scoring.constants.js';

const DEMO = true;
const OUT = resolve('docs/bao-cao/bao-cao-cham-diem.html');

type Tier = 'hot' | 'warm' | 'cold';
interface Lift { group: number; leads: number; bookings: number; rate: number; lift: number; captured: number }
interface Month { month: string; leads: number; eligible: number; accepted: number; quoted: number; responded: number; within_1h: number; median_response: number | null; matured: number; booked: number }

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const nf = new Intl.NumberFormat('vi-VN');
const n = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? 'Chưa đo' : nf.format(v));
const pct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined || !Number.isFinite(v) ? 'Chưa đo' : `${(v * 100).toFixed(digits).replace('.', ',')}%`);
const ratio = (a: number, b: number) => (b ? a / b : null);
const hours = (m: number | null) => (m === null ? 'Chưa đo' : m < 60 ? `${Math.round(m)} phút` : `${(m / 60).toFixed(1).replace('.', ',')} giờ`);
const monthLabel = (m: string) => `${Number(m.slice(5))}/${m.slice(0, 4)}`;
const TIER: Record<Tier, string> = { hot: 'Rất tiềm năng', warm: 'Tiềm năng', cold: 'Theo dõi thêm' };
const RULE: Record<Tier, string> = { hot: 'nóng', warm: 'ấm', cold: 'nguội' };
const SEGMENTS: Record<string, string> = {
  vip: 'VIP', loyal: 'Trung thành', new: 'Khách mới', one_time: 'Mua một lần', at_risk: 'Cần giữ chân', dormant: 'Ngủ đông',
  prospect_hot: 'Chưa mua · điểm nóng', prospect_warm: 'Chưa mua · điểm ấm', prospect_cold: 'Chưa mua · điểm nguội',
};

/** A horizontal bar in a table cell; width is share of `max`. */
const bar = (value: number, max: number, color = 'var(--model)') =>
  `<span class="bar"><i style="width:${Math.max(1, Math.round((value / (max || 1)) * 100))}%;background:${color}"></i></span>`;
const table = (head: string[], rows: string[][], cls = '') =>
  `<table class="${cls}"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const stat = (label: string, value: string, note = '') => `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div>${note ? `<div class="note">${note}</div>` : ''}</div>`;

async function main() {
  const weights = (await createSettingsService(pool).load()).weights as Weights;
  const [counts, tiers, segments, run, kpi, compare] = await Promise.all([
    pool.query(`SELECT (SELECT count(*) FROM customers WHERE is_demo=$1)::int AS customers,
        (SELECT count(*) FROM leads WHERE is_demo=$1)::int AS leads,
        (SELECT count(*) FROM orders WHERE is_demo=$1)::int AS orders,
        (SELECT min(created_at)::date FROM leads WHERE is_demo=$1) AS first_lead,
        (SELECT max(created_at)::date FROM leads WHERE is_demo=$1) AS last_lead`, [DEMO]),
    pool.query(`SELECT tier,count(*)::int AS n FROM lead_scores WHERE is_demo=$1 GROUP BY tier`, [DEMO]),
    pool.query(`SELECT segment_code AS segment,count(*)::int AS n,prediction_method AS method FROM customer_insights WHERE is_demo=$1 GROUP BY 1,3`, [DEMO]),
    pool.query(`SELECT id,created_at,metrics FROM lead_model_runs WHERE is_demo=$1 AND is_active ORDER BY id DESC LIMIT 1`, [DEMO]),
    createLeadKpi(pool).report(DEMO),
    createLeadCompare(pool).report(DEMO, weights),
  ]);
  const quality = await createDataQualityRepository(pool).checks(DEMO);
  const c = counts.rows[0];
  const tierN = Object.fromEntries(tiers.rows.map((r) => [r.tier, r.n])) as Record<Tier, number>;
  const openTotal = (tierN.hot ?? 0) + (tierN.warm ?? 0) + (tierN.cold ?? 0);
  const segN = Object.fromEntries(segments.rows.map((r) => [r.segment, r.n])) as Record<string, number>;
  const m = run.rows[0]?.metrics;
  const sections: string[] = [];

  // 1. Process
  const steps: [string, string, string][] = [
    ['Marketing', 'Thu hút khách', 'Quảng cáo, website, Zalo, hội chợ… mang khách để lại thông tin. Mỗi người là một lead trong CRM.'],
    ['Hệ thống', 'Chấm điểm và phân khúc', 'Khách chưa mua được chấm điểm quy tắc (nóng/ấm/nguội); khách đã mua được xếp phân khúc RFM. Lead đang mở có thêm khả năng mua 90 ngày do mô hình học từ lead cũ.'],
    ['Sale', 'Liên hệ đúng người trước', 'Màn hình "Hôm nay": khách chưa ai gọi và khách rất tiềm năng ở trên cùng, kèm lý do và việc nên làm.'],
    ['Sale', 'Ghi lại, đánh giá lại ngay', 'Gọi, gửi báo giá, hẹn gặp… bấm một nút để ghi lại; khả năng mua được tính lại tức thì.'],
    ['Marketing', 'Nuôi dưỡng khách chưa sẵn sàng', 'Khách "Theo dõi thêm" nhận email theo điểm đến quan tâm; ai mở hoặc bấm email được giao lại cho sale.'],
    ['Quản lý', 'Theo dõi và điều chỉnh', 'Màn hình "Tổng quan" và "Chỉ số vận hành": doanh thu dự kiến, tốc độ phản hồi, tỷ lệ chốt, sale nào cần hỗ trợ.'],
  ];
  sections.push(`<h2>1. Quy trình TO-BE trên AdenZ Care</h2>
    <ol class="steps">${steps.map(([who, title, text]) => `<li><b>${title}</b> <span class="tag">${who}</span><div>${text}</div></li>`).join('')}</ol>`);

  // 2. Glossary
  sections.push(`<h2>2. Ba con số, ba câu hỏi khác nhau</h2>
    ${table(['Con số', 'Cho ai', 'Trả lời câu hỏi', 'Các mức'], [
      ['<b>Điểm quy tắc</b> (0–100)', 'Khách chưa mua', 'Khách đang thể hiện nhu cầu rõ đến đâu?', `nóng ≥ ${RULE_HOT} · ấm ${RULE_WARM}–${RULE_HOT - 1} · nguội &lt; ${RULE_WARM}`],
      ['<b>Phân khúc RFM</b>', 'Khách đã có đơn thành công', 'Khách đã mang lại giá trị gì, còn gắn bó không?', 'VIP · Trung thành · Khách mới · Mua một lần · Cần giữ chân · Ngủ đông'],
      ['<b>Khả năng mua 90 ngày</b> (%)', 'Lead đang mở', 'Khả năng khách đặt tour trong 90 ngày tới?', `${TIER.hot} (20% cao nhất) · ${TIER.warm} · ${TIER.cold}`],
    ])}
    <p class="muted">Công thức điểm quy tắc hiện tại: <code>${RULES_VERSION}</code>, đổi ngày ${RULES_CHANGED.split('-').reverse().join('/')}. Ba con số không cộng gộp với nhau.</p>`);

  // 3. Data
  const segOrder = ['vip', 'loyal', 'new', 'one_time', 'at_risk', 'dormant', 'prospect_hot', 'prospect_warm', 'prospect_cold'];
  const segMax = Math.max(...segOrder.map((s) => segN[s] ?? 0));
  sections.push(`<h2>3. Dữ liệu</h2>
    <div class="stats">${stat('Khách hàng', n(c.customers))}${stat('Lead', n(c.leads), `${new Date(c.first_lead).toLocaleDateString('vi-VN')} – ${new Date(c.last_lead).toLocaleDateString('vi-VN')}`)}${stat('Đơn hàng', n(c.orders))}${stat('Lead đang mở', n(openTotal), `${n(tierN.hot)} ${TIER.hot.toLowerCase()} · ${n(tierN.warm)} ${TIER.warm.toLowerCase()} · ${n(tierN.cold)} ${TIER.cold.toLowerCase()}`)}</div>
    <h3>Khách hàng theo phân khúc</h3>
    ${table(['Phân khúc', 'Số khách', ''], segOrder.map((s) => [SEGMENTS[s]!, n(segN[s] ?? 0), bar(segN[s] ?? 0, segMax)]), 'bars')}
    <h3>Chất lượng dữ liệu</h3>
    ${table(['Kiểm tra', 'Số bản ghi', 'Ảnh hưởng'], quality.checks.map((q) => [
      `${esc(q.label)} <span class="muted">· ${q.area}</span>`, q.count ? `<b>${n(q.count)}</b>/${n(q.total)} (${pct(ratio(q.count, q.total), 1)})` : '<span class="ok">không có</span>', esc(q.affects),
    ]))}
    <p class="muted">Dữ liệu thật được nhập qua file CSV đã ẩn danh: file có cột họ tên, số điện thoại, email hoặc số giấy tờ bị từ chối cả file; chỉ giữ cột khách có hay không có số điện thoại, email.</p>`);

  // 4. Tests
  const testFile = resolve('docs/ket-qua-kiem-thu.md');
  if (existsSync(testFile)) {
    const md = readFileSync(testFile, 'utf8');
    const summary = md.split('\n').find((l) => l.startsWith('Chạy tự động')) ?? '';
    const rows = md.split('\n').filter((l) => /^\| TC\d+/.test(l)).map((l) => l.split('|').slice(1, -1).map((x) => esc(x.trim())));
    sections.push(`<h2>4. Kiểm thử chấm điểm quy tắc và phân khúc RFM</h2>
      <p class="muted">${esc(summary.replace(/`/g, ''))}</p>
      ${table(['Mã', 'Kịch bản', 'Kết quả kỳ vọng', 'Kết quả'], rows.map((r) => [r[0]!, r[1]!, r[2]!, r[3] === 'Đạt' ? '<span class="ok">Đạt</span>' : `<span class="bad">${r[3]}</span>`]))}`);
  }

  // 5. KPIs (report 6.2)
  const months = (kpi.months as Month[]);
  const current = new Date().toISOString().slice(0, 7);
  const full = months.filter((x) => x.month < current);
  const last = full[full.length - 1];
  const cohort = [...full].reverse().find((x) => x.leads > 0 && x.matured === x.leads);
  const lift = (rows: Lift[], k: number) => { const g = rows.slice(0, k); const leads = g.reduce((a, x) => a + x.leads, 0); return ratio(g.reduce((a, x) => a + x.bookings, 0), leads); };
  const t = kpi.tasks as { due: number; overdue: number; open: number };
  if (last) {
    sections.push(`<h2>5. Sáu chỉ số vận hành (mục 6.2)</h2>
      <div class="stats">
        ${stat('Thời gian phản hồi đầu (trung vị)', hours(last.median_response), `tháng ${monthLabel(last.month)} · ${pct(ratio(last.within_1h, last.responded))} trong 1 giờ`)}
        ${stat('Tỷ lệ lead được tiếp nhận', pct(ratio(last.accepted, last.eligible)), `${n(last.accepted)}/${n(last.eligible)} lead đủ điều kiện`)}
        ${stat('Độ đầy đủ báo giá', pct(ratio(last.quoted, last.eligible)), `${n(last.quoted)}/${n(last.eligible)}`)}
        ${stat('Chuyển đổi 90 ngày theo cohort', cohort ? pct(ratio(cohort.booked, cohort.matured)) : 'Chưa đo', cohort ? `lead tháng ${monthLabel(cohort.month)}: ${n(cohort.booked)}/${n(cohort.matured)}` : '')}
        ${stat('Precision@20% của mô hình', m ? pct(lift(m.model.lift, 2)) : 'Chưa đo', m ? `điểm quy tắc ${pct(lift(m.rules.lift, 2))} · ngẫu nhiên ${pct(m.dataset.base_rate)}` : '')}
        ${stat('Tác vụ quá hạn', t.due >= 5 ? pct(ratio(t.overdue, t.due)) : 'Chưa đo', `${n(t.overdue)}/${n(t.due)} tác vụ đã đến hạn`)}
      </div>
      <h3>Theo tháng</h3>
      ${table(['Tháng', 'Lead', 'Phản hồi đầu', 'Trong 1 giờ', 'Tiếp nhận', 'Báo giá', 'Chuyển đổi 90 ngày'], months.map((x) => [
        monthLabel(x.month) + (x.month === current ? ' <span class="muted">(đang diễn ra)</span>' : ''), n(x.leads), hours(x.median_response),
        pct(ratio(x.within_1h, x.responded)), pct(ratio(x.accepted, x.eligible)), pct(ratio(x.quoted, x.eligible)),
        x.leads && x.matured === x.leads ? pct(ratio(x.booked, x.matured)) : '<span class="muted">chưa đủ 90 ngày</span>',
      ]), 'num')}
      <p class="muted">Lead đủ điều kiện: mọi lead trừ lead bị hủy trước khi có ai phản hồi (trùng, rác). Chuyển đổi chỉ tính lead đã đủ 90 ngày.</p>`);
  }

  // 6. Model evaluation
  if (m) {
    const ds = m.dataset;
    const maxRate = Math.max(...m.model.lift.map((x: Lift) => x.rate), ...m.rules.lift.map((x: Lift) => x.rate));
    sections.push(`<h2>6. Đánh giá mô hình khả năng mua 90 ngày</h2>
      <p>Logistic Regression, học trên ${n(ds.train_leads)} lead cũ (${ds.train_period.map((d: string) => d.split('-').reverse().join('/')).join(' – ')}),
        kiểm tra trên ${n(ds.test_leads)} lead mới hơn mà mô hình chưa thấy (${ds.test_period.map((d: string) => d.split('-').reverse().join('/')).join(' – ')}).
        Tỷ lệ đặt tour chung: ${pct(ds.base_rate)}. Lần học #${run.rows[0].id}, ${new Date(run.rows[0].created_at).toLocaleDateString('vi-VN')}.</p>
      ${table(['Chỉ số', 'Mô hình', 'Điểm quy tắc', 'Ý nghĩa'], [
        ['ROC-AUC', `<b>${pct(m.model.roc_auc, 1)}</b>`, pct(m.rules.roc_auc, 1), 'Xác suất xếp một người mua lên trước một người không mua (đoán mò 50%)'],
        ['PR-AUC', `<b>${pct(m.model.pr_auc, 1)}</b>`, pct(m.rules.pr_auc, 1), `Độ chính xác trung bình khi đi dần xuống danh sách (đoán mò ${pct(ds.base_rate)})`],
        ['Precision@20%', `<b>${pct(lift(m.model.lift, 2))}</b>`, pct(lift(m.rules.lift, 2)), 'Tỷ lệ đặt tour trong 20% khách đầu danh sách'],
        ['Brier', (m.model.brier ?? 0).toFixed(3).replace('.', ','), '—', 'Sai số xác suất, càng thấp càng tốt'],
      ])}
      <h3>Tỷ lệ đặt tour theo từng 10% danh sách</h3>
      <p class="legend"><span><i style="background:var(--model)"></i>Mô hình</span><span><i style="background:var(--rule)"></i>Điểm quy tắc</span></p>
      ${table(['Nhóm', 'Mô hình', '', 'Điểm quy tắc', ''], m.model.lift.map((x: Lift, i: number) => {
        const r = m.rules.lift[i] as Lift | undefined;
        return [`${i * 10}–${(i + 1) * 10}%`, pct(x.rate), bar(x.rate, maxRate), r ? pct(r.rate) : '—', r ? bar(r.rate, maxRate, 'var(--rule)') : ''];
      }), 'bars')}
      <h3>Yếu tố ảnh hưởng mạnh nhất</h3>
      ${table(['Yếu tố', 'Ảnh hưởng', 'Tỷ số odds'], (m.factors as { label: string; weight: number; odds_ratio: number }[]).slice(0, 12).map((f) => [
        esc(f.label), f.weight > 0 ? '<span class="ok">tăng</span>' : '<span class="bad">giảm</span>', `×${f.odds_ratio.toFixed(2).replace('.', ',')}`,
      ]))}`);
  }

  // 7. Rule vs model
  const ag = compare.test?.agreement as Record<string, { leads: number; bookings: number }> | null;
  if (ag && compare.test) {
    const tiersList: Tier[] = ['hot', 'warm', 'cold'];
    const cell = (r: Tier, mo: Tier) => ag[`${r}:${mo}`] ?? { leads: 0, bookings: 0 };
    const ruleHot = tiersList.reduce((a, mo) => a + cell('hot', mo).leads, 0);
    sections.push(`<h2>7. So sánh điểm quy tắc và mô hình</h2>
      <p>Trên cùng ${n(compare.test.dataset.test_leads)} lead kiểm tra. Ô: tỷ lệ đã đặt tour (số đặt / số lead). Đường chéo là chỗ hai cách đồng ý.</p>
      ${table(['Điểm quy tắc ↓ · Mô hình →', ...tiersList.map((x) => TIER[x])], tiersList.map((r) => [`<b>${RULE[r]}</b>`, ...tiersList.map((mo) => {
        const x = cell(r, mo);
        return x.leads ? `<span class="${r === mo ? 'diag' : ''}"><b>${pct(ratio(x.bookings, x.leads))}</b> <span class="muted">${x.bookings}/${x.leads}</span></span>` : '—';
      })]), 'cross')}
      <ul>
        <li>Điểm quy tắc chấm <b>${n(ruleHot)}/${n(compare.test.dataset.test_leads)} lead (${pct(ratio(ruleHot, compare.test.dataset.test_leads))}) là nóng</b>, quá nhiều để sale ưu tiên.</li>
        <li>Trong nhóm quy tắc chấm nóng: mô hình xếp "${TIER.hot}" đặt tour ${pct(ratio(cell('hot', 'hot').bookings, cell('hot', 'hot').leads))}, xếp "${TIER.cold}" chỉ ${pct(ratio(cell('hot', 'cold').bookings, cell('hot', 'cold').leads))}.</li>
        <li>Trên ${n(compare.open.total)} lead đang mở: ${n(compare.rule_high.count)} lead quy tắc chấm nóng nhưng mô hình xếp thấp hơn; ${n(compare.model_high.count)} lead mô hình xếp "${TIER.hot}" mà quy tắc chưa chấm nóng.</li>
      </ul>
      ${table(['', 'Điểm quy tắc', 'Mô hình'], [
        ['<b>Giải thích</b>', 'Từng điểm cộng trừ rõ ràng, ai cũng kiểm tra được', 'Giải thích bằng các yếu tố tăng/giảm'],
        ['<b>Dữ liệu cần có</b>', 'Không cần lịch sử, dùng được ngay', 'Cần đủ lead cũ đã biết kết quả'],
        ['<b>Thông tin xét đến</b>', 'Trạng thái, báo giá, tương tác, nguồn, email', 'Thêm tuổi lead, tốc độ phản hồi, ngân sách, thời điểm đi, mùa, khách cũ…'],
        ['<b>Trọng số</b>', 'Do người đặt, cần chỉnh tay', 'Học từ dữ liệu, học lại khi có dữ liệu mới'],
        ['<b>Đề xuất</b>', 'Dùng để giải thích cho sale', 'Dùng để xếp thứ tự ưu tiên'],
      ])}`);
  }

  // 8. Simulated control group
  const holdout = m?.holdout as Holdout | undefined;
  if (holdout?.length) {
    const sims = simulateArms(holdout);
    const s20 = sims.find((x) => x.capacity === 0.2)!;
    const perMonth = full.length ? full.reduce((a, x) => a + x.leads, 0) / full.length : 0;
    const need = pilotSize(s20.control, s20.treatment);
    const callsPerMonth = (perMonth / 2) * 0.2;
    const pp = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1).replace('.', ',')} điểm %`;
    sections.push(`<h2>8. Mô phỏng nhóm đối chứng</h2>
      <p>Lấy ${n(holdout.length)} lead kiểm tra (đã biết kết quả, mô hình chưa từng thấy), chia ngẫu nhiên thành hai nhóm bằng nhau như một thử nghiệm thật,
        lặp lại 1.000 lần. <b>Nhóm đối chứng</b> gọi theo cách cũ (điểm quy tắc cao trước), <b>nhóm thử nghiệm</b> gọi theo mô hình.
        Hai nhóm có cùng số cuộc gọi.</p>
      ${table(['Sale gọi được', 'Cuộc gọi mỗi nhóm', 'Đối chứng (quy tắc)', 'Thử nghiệm (mô hình)', 'Chênh lệch (khoảng 95%)', 'Số lần mô hình hơn'], sims.map((x) => [
        `${Math.round(x.capacity * 100)}% khách`, n(x.calls_per_arm), pct(x.control), `<b>${pct(x.treatment)}</b>`,
        `${pp(x.diff.mean)} <span class="muted">(${pp(x.diff.low)} đến ${pp(x.diff.high)})</span>`, pct(x.treatment_wins),
      ]), 'num')}
      <p class="muted">Tỷ lệ là số khách đã đặt tour trên số khách được gọi. Gọi không theo thứ tự: ${pct(s20.random)}.</p>
      <ul>
        <li>Khi sale chỉ gọi kịp 20% khách, mỗi 100 cuộc gọi theo mô hình gặp thêm khoảng <b>${Math.round(s20.diff.mean * 100)} người mua</b> so với gọi theo điểm quy tắc.</li>
        ${s20.diff.low <= 0 ? `<li>Khoảng 95% vẫn chứa 0: với mỗi nhóm chỉ ${n(Math.floor(holdout.length / 2))} lead, ưu thế của mô hình <b>chưa chắc chắn về thống kê</b> trong một lần chia; mô hình hơn quy tắc ở ${pct(s20.treatment_wins)} số lần chia.</li>` : ''}
        <li>Đây là mô phỏng trên dữ liệu đã có: chỉ cho thấy tác động của <i>thứ tự gọi</i>, chưa tính việc sale làm khác đi khi thấy điểm. Muốn khẳng định cần thử nghiệm thật.</li>
        <li><b>Thử nghiệm thật:</b> để phát hiện mức ${pct(s20.control)} → ${pct(s20.treatment)} (mức ý nghĩa 5%, độ mạnh 80%) cần khoảng <b>${n(need)} lượt gọi mỗi nhóm</b>.
          Với khoảng ${n(Math.round(perMonth))} lead mỗi tháng chia đôi và gọi 20% đầu, mỗi nhóm có khoảng ${n(Math.round(callsPerMonth))} lượt gọi/tháng,
          tức cần khoảng <b>${n(Math.ceil(need / Math.max(1, callsPerMonth)))} tháng</b>. Vì vậy nên thử nghiệm trên toàn bộ lead được chăm sóc (không chỉ 20% đầu) hoặc gộp nhiều chi nhánh.</li>
      </ul>`);
  }

  {
    const repo = createAutomationRepository(pool);
    const members = await repo.members(DEMO);
    const rows = TEMPLATES.map((t) => {
      const r = simulate(t.flow, members);
      const count = (kind: string) => r.per_member.reduce((a, m) => a + m.actions.filter((x) => x.kind === kind).length, 0);
      const skipped = Object.values(r.steps).reduce((a, st) => a + Object.values(st.skipped).reduce((x, y) => x + y, 0), 0);
      return [esc(t.name), esc(t.description), n(r.entered), n(count('task') + count('assign')), n(count('email')), n(skipped)];
    });
    sections.push(`<h2>9. Chăm sóc tự động</h2>
      <p>Marketing dựng luồng chăm sóc bằng cách kéo thả các bước: <b>Chờ</b> N ngày, <b>Nếu</b> (rẽ nhánh theo mở email, có báo giá, mức khả năng mua, phân khúc…),
        <b>Gửi email</b>, <b>Việc cho sale</b>, <b>Giao cho sale</b>. Mỗi thay đổi được tính lại ngay trên dữ liệu hôm nay: bao nhiêu khách vào luồng, đi nhánh nào, bị bỏ qua vì sao.</p>
      ${table(['Luồng mẫu', 'Cách làm', 'Khách vào luồng', 'Việc cho sale', 'Email lên lịch', 'Lượt bỏ qua'], rows, 'num')}
      <ul>
        <li>Email chỉ được <b>lên lịch</b>, không gửi thật (mọi chiến dịch chỉ xem trước). Khách không có email hoặc đã từ chối nhận email bị bỏ qua và được đếm riêng.</li>
        <li>Việc cho sale và giao khách được tạo thật trong danh sách việc, đến hạn đúng ngày của bước, và hiện ở màn hình "Hôm nay" của sale khi đến hạn.</li>
        <li>Mỗi khách chỉ vào một luồng một lần, nên chạy lại luồng không giao trùng việc.</li>
      </ul>`);
  }

  const generated = new Date().toLocaleString('vi-VN');
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AdenZ Care · Báo cáo chấm điểm khách hàng tiềm năng</title>
<style>
:root{--text:#1b221c;--muted:#5d675f;--line:#e3e8e3;--soft:#f4f7f3;--accent:#2f7d2a;--model:#2f7d2a;--rule:#175cd3;--bad:#b4471a}
*{box-sizing:border-box}body{margin:0;font:15px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--text);background:#fff}
main{max-width:980px;margin:0 auto;padding:40px 28px 64px}
header{border-bottom:3px solid var(--accent);padding-bottom:16px;margin-bottom:8px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:21px;margin:40px 0 12px;padding-top:8px;border-top:1px solid var(--line)}h3{font-size:16px;margin:20px 0 8px}
.muted{color:var(--muted)}code{background:var(--soft);padding:1px 5px;border-radius:4px}
.badge{display:inline-block;background:#fff4e5;color:#8a4b00;border:1px solid #f3d19e;border-radius:6px;padding:0 8px;font-size:13px}
table{width:100%;border-collapse:collapse;margin:8px 0 12px;font-size:14px}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{background:var(--soft);font-weight:600}table.num td:not(:first-child),table.num th:not(:first-child){text-align:right}
table.bars td:has(.bar){width:34%}table.cross td{text-align:center}table.cross td:first-child{text-align:left}
.bar{display:block;height:10px;background:var(--soft);border-radius:2px}.bar i{display:block;height:10px;border-radius:0 4px 4px 0}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:12px 0}
.stat{border:1px solid var(--line);border-radius:12px;padding:12px 14px}.stat .label{color:var(--muted);font-size:13px}.stat .value{font-size:24px;font-weight:700}.stat .note{color:var(--muted);font-size:13px}
.steps{padding-left:22px}.steps li{margin-bottom:8px}.tag{font-size:12px;border:1px solid var(--line);border-radius:6px;padding:0 6px;color:var(--muted)}
.ok{color:var(--accent);font-weight:600}.bad{color:var(--bad);font-weight:600}.diag{outline:2px solid var(--text);outline-offset:3px;border-radius:4px}
.legend span{margin-right:16px;font-size:13px}.legend i{display:inline-block;width:12px;height:12px;border-radius:2px;margin-right:6px;vertical-align:-1px}
@media print{main{padding:0}h2{break-after:avoid}table,.stats{break-inside:avoid}}
</style></head><body><main>
<header><h1>Chấm điểm khách hàng tiềm năng trên dữ liệu CRM</h1>
<div class="muted">AdenZ Care · tạo lúc ${esc(generated)} bằng <code>npm run report</code> · <span class="badge">Dữ liệu mô phỏng</span></div></header>
${sections.join('\n')}
<p class="muted" style="margin-top:40px">Số liệu được tính lại mỗi lần chạy lệnh từ dữ liệu hiện tại, bằng cùng đoạn code ứng dụng dùng. Báo cáo chỉ chứa số tổng hợp, không có thông tin cá nhân của khách.</p>
</main></body></html>`;
  mkdirSync(resolve('docs/bao-cao'), { recursive: true });
  writeFileSync(OUT, html, 'utf8');
  console.log(`Đã tạo ${OUT}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
