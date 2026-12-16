// Chấm điểm khách hàng tiềm năng: danh sách lead xếp hạng, pipeline, thẻ mô hình.
// Nạp sau app.js và dùng chung các hàm $, esc, api, page, V, ALL_TABS, ROLE_TABS.
'use strict';

ALL_TABS.splice(1, 0, ['leadscore', 'Chấm điểm tiềm năng'], ['pipeline', 'Pipeline lead'], ['model', 'Mô hình dự đoán']);
ROLE_TABS.sale.push('leadscore', 'pipeline');
ROLE_TABS.marketing.push('leadscore', 'pipeline', 'model');
ROLE_TABS.boss.push('leadscore', 'pipeline', 'model');

const TIER = { hot: 'Nóng', warm: 'Ấm', cold: 'Nguội' };
const LS = { options: null };
const pct = (x, d = 0) => (x === null || x === undefined ? 'Chưa đo' : (x * 100).toFixed(d).replace('.', ',') + '%');
const num = (x, d = 3) => (x === null || x === undefined ? 'Chưa đo' : Number(x).toFixed(d).replace('.', ','));
const tierPill = (t) => `<span class="tier ${esc(t)}">${esc(TIER[t] || t)}</span>`;
const scoreBadge = (s, t) => `<span class="score-badge ${esc(t)}" title="Xác suất đặt tour trong 90 ngày">${s}</span>`;
const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
async function lsOptions() { return (LS.options ||= await api('GET', '/api/lead-scoring/options')); }

// Tooltip dùng chung cho các phần tử có data-tip (biểu đồ, thanh yếu tố).
function bindTips(root) {
  let tip = $('#viz-tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'viz-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  $$('[data-tip]', root).forEach((el) => {
    el.addEventListener('mouseenter', () => { tip.innerHTML = el.dataset.tip; tip.style.display = 'block'; });
    el.addEventListener('mousemove', (e) => { tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = e.clientY + 14 + 'px'; });
    el.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  });
}

function factorList(factors) {
  if (!factors?.length) return '<p class="hint">Chưa đủ thông tin để giải thích.</p>';
  const max = Math.max(...factors.map((f) => Math.abs(f.impact)), 0.5);
  return `<ul class="factors">${factors.map((f) => `<li data-tip="${esc(f.label)}: ${sign(f.impact)}${Math.abs(f.impact).toFixed(2)} log-odds so với lead trung bình">
    <span class="fl">${esc(f.label)}</span>
    <span class="fbar"><i class="${f.impact >= 0 ? 'pos' : 'neg'}" style="width:${(Math.abs(f.impact) / max) * 50}%;${f.impact >= 0 ? 'left:50%' : `right:50%`}"></i></span>
    <span class="fv">${f.impact >= 0 ? '▲' : '▼'} ${sign(f.impact)}${Math.abs(f.impact).toFixed(2)}</span></li>`).join('')}</ul>`;
}

// ---------- Chấm điểm tiềm năng ----------
V.leadscore = async function () {
  const tier = lsGet('lsTier') || '', q = lsGet('lsQ') || '';
  const [data, model] = await Promise.all([
    api('GET', `/api/lead-scoring/leads?limit=300&tier=${encodeURIComponent(tier)}&q=${encodeURIComponent(q)}`),
    api('GET', '/api/lead-scoring/model'),
  ]);
  if (!model.active) {
    page('Chấm điểm tiềm năng', '', `<div class="card"><h2>Chưa có mô hình</h2><p class="hint">Chạy <code>npm run seed:crm</code> hoặc vào <a href="#" data-go="model">Mô hình dự đoán</a> để huấn luyện.</p></div>`);
    return;
  }
  const by = Object.fromEntries(data.summary.map((s) => [s.tier, s]));
  const tile = (t) => `<button class="stat tier-tile ${t} ${tier === t ? 'on' : ''}" data-tier="${t}"><div class="k">${TIER[t]}</div><div class="v">${by[t]?.leads ?? 0} lead</div><div class="hint" style="margin:0">Doanh thu kỳ vọng ${short(by[t]?.expected_revenue || 0)}</div></button>`;
  const th = model.active.thresholds;
  page('Chấm điểm tiềm năng',
    `Lead đang mở, xếp theo xác suất đặt tour trong 90 ngày. Nóng ≥ ${pct(th.hot)} · Ấm ≥ ${pct(th.warm)}. Mô hình #${model.active.id}, huấn luyện ${dt(model.active.created_at)}.`,
    `<div class="grid" style="margin-bottom:16px">${tile('hot')}${tile('warm')}${tile('cold')}</div>
    <div class="filters"><input id="ls-q" type="text" placeholder="Tìm mã lead, tên khách, điểm đến" value="${esc(q)}" style="min-width:280px"><button id="ls-go">Tìm</button>${tier || q ? '<button id="ls-clear">Bỏ lọc</button>' : ''}<span class="hint" style="margin:6px 0 0 auto">${data.leads.length} lead</span></div>
    <div class="card scroll" style="padding:0"><table class="t lead-table"><tr><th>Điểm</th><th>Lead</th><th>Nhu cầu</th><th>Nguồn · Sale</th><th>Lý do chính</th><th>Việc nên làm</th><th title="Điểm theo quy tắc cũ, để so sánh">Quy tắc</th></tr>
    ${data.leads.map((l) => `<tr class="click" data-lead="${l.id}"><td>${scoreBadge(l.score, l.tier)}<div>${tierPill(l.tier)}</div></td>
      <td><b>${esc(l.code)}</b><div class="hint" style="margin:0">${esc(l.customer_name || '')}</div><div class="hint" style="margin:0">${esc(l.status_title)} · nhận ${day(l.created_at)}</div></td>
      <td>${esc(l.destination || '–')}<div class="hint" style="margin:0">${l.pax_count || '–'} khách · ${l.budget_per_pax ? short(l.budget_per_pax) + '/khách' : 'chưa rõ ngân sách'}</div></td>
      <td>${esc(l.source_name || '–')}<div class="hint" style="margin:0">${esc(l.sale_name || '')}</div></td>
      <td><ul class="mini-reasons">${(l.factors || []).slice(0, 3).map((f) => `<li class="${f.impact >= 0 ? 'pos' : 'neg'}">${f.impact >= 0 ? '▲' : '▼'} ${esc(f.label)}</li>`).join('')}</ul></td>
      <td>${esc(l.next_action || '')}</td><td class="muted-num">${l.rule_score ?? '–'}</td></tr>`).join('') || '<tr><td colspan="7" class="hint">Không có lead phù hợp.</td></tr>'}</table></div>`);
  $$('[data-tier]').forEach((b) => (b.onclick = () => { lsSet('lsTier', tier === b.dataset.tier ? '' : b.dataset.tier); render(); }));
  const search = () => { lsSet('lsQ', $('#ls-q').value.trim()); render(); };
  $('#ls-go').onclick = search;
  $('#ls-q').onkeydown = (e) => e.key === 'Enter' && search();
  if ($('#ls-clear')) $('#ls-clear').onclick = () => { lsSet('lsTier', ''); lsSet('lsQ', ''); render(); };
  $$('[data-lead]').forEach((r) => (r.onclick = () => openLead(Number(r.dataset.lead))));
};

async function openLead(id, change) {
  closeDrawer();
  const [d, opt] = await Promise.all([api('GET', '/api/lead-scoring/leads/' + id), lsOptions()]);
  const f = d.facts, s = d.score;
  const el = document.createElement('div');
  el.id = 'drawer'; el.className = 'drawer';
  const open = ['Chưa tiếp nhận', 'Đang xử lý'].includes(f.status_title);
  const resp = f.response_minutes === null ? 'Chưa liên hệ' : f.response_minutes < 60 ? `${Math.round(f.response_minutes)} phút` : f.response_minutes < 1440 ? `${(f.response_minutes / 60).toFixed(1).replace('.', ',')} giờ` : `${Math.round(f.response_minutes / 1440)} ngày`;
  el.innerHTML = `<button class="close" aria-label="Đóng">✕</button>
  <h2 style="margin-bottom:2px">${esc(f.code)} · ${esc(f.customer_name || '')}</h2><p class="hint">${esc(f.status_title)} · ${esc(f.sale_name || '')} · nhận ${dt(f.created_at)}</p>
  ${change ? `<div class="banner ok">Đã ghi nhận. Điểm ${change.before ?? '–'} → <b>${change.after?.score ?? '–'}</b></div>` : ''}
  ${s ? `<div class="score-head">${scoreBadge(s.score, s.tier)}<div><div>${tierPill(s.tier)} Xác suất đặt tour trong 90 ngày: <b>${pct(Number(s.probability), 1)}</b></div>
    <div class="hint" style="margin:2px 0 0">Điểm quy tắc cũ: ${s.rule_score ?? '–'}/100${s.expected_revenue ? ` · Doanh thu kỳ vọng ${short(Number(s.expected_revenue))}` : ''}</div></div></div>
    <div class="next-action"><b>Việc nên làm:</b> ${esc(s.next_action || '')}</div>
    <h3>Vì sao có điểm này</h3>${factorList(s.factors)}` : '<div class="banner warn">Lead đã đóng nên không còn chấm điểm.</div>'}
  ${open ? `<h3>Ghi nhận chăm sóc</h3><div class="actions quick-log">${Object.entries(opt.activity_types).map(([k, v]) => `<button data-log="${k}">${esc(v)}</button>`).join('')}</div>` : ''}
  <h3>Thông tin lead</h3><div class="kv">
    <div>Nguồn</div><div>${esc(f.source_name || '–')}</div><div>Điểm đến</div><div>${esc(f.destination || '–')}</div>
    <div>Số khách</div><div>${f.pax_count ?? '–'}</div><div>Ngân sách/khách</div><div>${f.budget_per_pax ? vnd(f.budget_per_pax) : '–'}</div>
    <div>Dự định đi</div><div>${f.months_ahead === null ? '–' : f.months_ahead === 0 ? 'Trong tháng nhận lead' : `Sau ${f.months_ahead} tháng (tháng ${f.travel_month})`}</div>
    <div>Phản hồi lần đầu</div><div>${resp}</div><div>Số lần chăm sóc</div><div>${f.touches} · khách phản hồi ${f.replies} lần</div>
    <div>Báo giá / hẹn gặp</div><div>${f.quote_sent ? 'Đã gửi báo giá' : 'Chưa báo giá'} · ${f.meeting ? 'đã hẹn gặp' : 'chưa hẹn gặp'}</div>
    <div>Email</div><div>${f.email_clicked ? 'Đã bấm' : f.email_opened ? 'Đã mở' : 'Chưa tương tác'}</div>
    <div>Lịch sử mua</div><div>${f.prior_orders ? `${f.prior_orders} đơn · ${short(f.prior_spend)}` : 'Khách mới'}</div></div>
  <h3>Dòng thời gian (${d.timeline.length})</h3><ul class="reasons">${d.timeline.map((a) => `<li>${dt(a.created_at)} · <b>${esc(opt.activity_types[a.activity_type] || a.activity_type)}</b> · ${esc(a.title)}</li>`).join('') || '<li class="hint">Chưa có hoạt động.</li>'}</ul>`;
  document.body.appendChild(el);
  $('.close', el).onclick = closeDrawer;
  bindTips(el);
  $$('[data-log]', el).forEach((b) => (b.onclick = async () => {
    const r = await act(b, () => api('POST', `/api/lead-scoring/leads/${id}/activities`, { type: b.dataset.log }));
    if (!r) return;
    await openLead(id, r);
    if (S.tab === 'leadscore') V.leadscore(); // the drawer lives on <body>, so it stays open
    if (S.tab === 'pipeline') V.pipeline();
  }));
}

// ---------- Pipeline ----------
V.pipeline = async function () {
  const [rows, opt] = await Promise.all([api('GET', '/api/lead-scoring/pipeline'), lsOptions()]);
  const cols = [['new', 'Chưa tiếp nhận'], ['working', 'Đang xử lý'], ['won', 'Thành công'], ['lost', 'Đã hủy']];
  const card = (l) => `<div class="kcard" draggable="true" data-id="${l.id}">${l.score !== null ? scoreBadge(l.score, l.tier) : '<span class="score-badge none">–</span>'}
    <div><b>${esc(l.code)}</b> · ${esc(l.customer_name || '')}<div class="hint" style="margin:0">${esc(l.destination || '–')} · ${l.pax_count || '–'} khách · ${esc(l.sale_name || '')}</div></div></div>`;
  page('Pipeline lead', 'Kéo thẻ sang cột khác để đổi trạng thái lead. Thành công và Đã hủy hiển thị lead đóng trong 30 ngày gần đây.',
    `<div class="kanban">${cols.map(([k, t]) => { const list = rows.filter((r) => r.status_title === t), total = list[0]?.column_total ?? 0; return `<section class="kcol" data-col="${k}"><h3>${t} <span class="pill">${total}</span></h3>${list.map(card).join('')}${total > list.length ? `<p class="hint">và ${total - list.length} lead khác</p>` : ''}</section>`; }).join('')}</div>
    <dialog id="lost-dlg"><form method="dialog"><h3>Lý do mất lead</h3><select id="lost-reason">${opt.lost_reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select><div class="actions"><button value="cancel">Hủy</button><button class="primary" value="ok">Xác nhận</button></div></form></dialog>`);
  let dragged = null;
  $$('.kcard').forEach((c) => {
    c.ondragstart = (e) => { dragged = c.dataset.id; e.dataTransfer.setData('text/plain', dragged); c.classList.add('dragging'); };
    c.ondragend = () => c.classList.remove('dragging');
    c.onclick = () => openLead(Number(c.dataset.id));
  });
  $$('.kcol').forEach((col) => {
    col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
    col.ondragleave = () => col.classList.remove('over');
    col.ondrop = async (e) => {
      e.preventDefault(); col.classList.remove('over');
      const id = e.dataTransfer.getData('text/plain') || dragged, status = col.dataset.col;
      const body = { status };
      if (status === 'lost') {
        const dlg = $('#lost-dlg'); dlg.showModal();
        const ok = await new Promise((res) => (dlg.onclose = () => res(dlg.returnValue === 'ok')));
        if (!ok) return;
        body.lost_reason = $('#lost-reason').value;
      }
      if (await act(null, () => api('PATCH', `/api/lead-scoring/leads/${id}/status`, body), 'Đã cập nhật trạng thái lead')) V.pipeline();
    };
  });
};

// ---------- Mô hình dự đoán ----------
function gainsChart(model, rules) {
  const W = 520, H = 300, L = 48, R = 16, T = 16, B = 40, iw = W - L - R, ih = H - T - B;
  const x = (v) => L + v * iw, y = (v) => T + ih - v * ih;
  const pts = (lift) => [[0, 0], ...lift.map((g, i) => [(i + 1) / lift.length, g.captured])];
  const line = (p) => p.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(' ');
  const pm = pts(model), pr = pts(rules);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((v) => `<line x1="${L}" x2="${L + iw}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v * 100}%</text><text x="${x(v)}" y="${T + ih + 18}" text-anchor="middle" class="ax">${v * 100}%</text>`).join('');
  const hits = pm.slice(1).map(([a, b], i) => `<rect class="hit" x="${x(a) - iw / 20}" y="${T}" width="${iw / 10}" height="${ih}" data-tip="<b>Gọi ${Math.round(a * 100)}% lead điểm cao nhất</b><br>Mô hình: bắt được ${pct(b)} số đơn<br>Quy tắc: ${pct(pr[i + 1][1])}<br>Ngẫu nhiên: ${Math.round(a * 100)}%"/>`).join('');
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Đường thu gom đơn: mô hình so với quy tắc và ngẫu nhiên">
    ${grid}<line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" class="random"/>
    <polyline points="${line(pr)}" class="s-rule"/><polyline points="${line(pm)}" class="s-model"/>
    ${pm.slice(1).map(([a, b]) => `<circle cx="${x(a)}" cy="${y(b)}" r="4" class="d-model"/>`).join('')}
    <text x="${x(pm[3][0]) - 8}" y="${y(pm[3][1]) - 10}" text-anchor="end" class="lab">Mô hình</text>
    <text x="${x(pr[3][0]) + 8}" y="${y(pr[3][1]) + 16}" class="lab">Quy tắc cũ</text>
    <text x="${x(0.62)}" y="${y(0.55)}" class="lab muted">Ngẫu nhiên</text>
    <text x="${L + iw / 2}" y="${H - 4}" text-anchor="middle" class="ax">Tỷ lệ lead được gọi (theo thứ tự điểm)</text>
    <text transform="translate(12 ${T + ih / 2}) rotate(-90)" text-anchor="middle" class="ax">Tỷ lệ đơn bắt được</text>${hits}</svg>`;
}

function decileChart(lift, base) {
  const W = 520, H = 260, L = 44, R = 12, T = 16, B = 40, iw = W - L - R, ih = H - T - B;
  const max = Math.max(...lift.map((g) => g.rate), base) * 1.1, bw = iw / lift.length;
  const y = (v) => T + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75].filter((v) => v <= max).map((v) => `<line x1="${L}" x2="${L + iw}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v * 100}%</text>`).join('');
  const bars = lift.map((g, i) => { const h = T + ih - y(g.rate), bx = L + i * bw + 2; return `<path class="b-model" d="M${bx},${T + ih} v${-Math.max(h - 4, 0)} q0,-4 4,-4 h${bw - 12} q4,0 4,4 v${Math.max(h - 4, 0)} z"/><rect class="hit" x="${L + i * bw}" y="${T}" width="${bw}" height="${ih}" data-tip="<b>Nhóm ${g.group}</b> (10% lead thứ ${g.group})<br>${g.bookings}/${g.leads} lead đặt tour: ${pct(g.rate)}<br>Gấp ${num(g.lift, 1)} lần trung bình"/><text x="${L + i * bw + bw / 2}" y="${T + ih + 16}" text-anchor="middle" class="ax">${g.group}</text>`; }).join('');
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tỷ lệ đặt tour theo nhóm điểm">${ticks}${bars}
    <line x1="${L}" x2="${L + iw}" y1="${y(base)}" y2="${y(base)}" class="baseline"/><text x="${L + iw}" y="${y(base) - 5}" text-anchor="end" class="lab">Trung bình ${pct(base)}</text>
    <text x="${L + iw / 2}" y="${H - 4}" text-anchor="middle" class="ax">Nhóm 10% lead, từ điểm cao nhất (1) đến thấp nhất (10)</text></svg>`;
}

function factorChart(factors) {
  const rows = factors.filter((f) => Math.abs(Math.log(f.odds_ratio)) >= 0.05);
  const W = 960, rowH = 24, L = 300, R = 90, T = 8, iw = W - L - R, H = T + rows.length * rowH + 24;
  const max = Math.max(...rows.map((f) => Math.abs(Math.log(f.odds_ratio)))), mid = L + iw / 2, sx = (v) => (v / max) * (iw / 2);
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mức ảnh hưởng của từng yếu tố">
    <line x1="${mid}" x2="${mid}" y1="${T}" y2="${H - 20}" class="axis0"/>
    ${rows.map((f, i) => { const v = Math.log(f.odds_ratio), w = Math.max(sx(Math.abs(v)), 2), yy = T + i * rowH; return `<text x="${L - 8}" y="${yy + 16}" text-anchor="end" class="lab">${esc(f.label)}</text>
      <rect class="${v >= 0 ? 'b-model' : 'b-neg'}" x="${v >= 0 ? mid + 1 : mid - w - 1}" y="${yy + 5}" width="${w}" height="14" rx="3"/>
      <text x="${v >= 0 ? mid + w + 6 : mid - w - 6}" y="${yy + 16}" text-anchor="${v >= 0 ? 'start' : 'end'}" class="ax">×${num(f.odds_ratio, 2)}</text>
      <rect class="hit" x="0" y="${yy}" width="${W}" height="${rowH}" data-tip="<b>${esc(f.label)}</b><br>${f.binary ? 'Khi có yếu tố này' : 'Mỗi đơn vị tăng thêm'}, khả năng chốt (odds) ×${num(f.odds_ratio, 2)}"/>`; }).join('')}
    <text x="${mid - 6}" y="${H - 4}" text-anchor="end" class="ax">◀ giảm khả năng chốt</text><text x="${mid + 6}" y="${H - 4}" class="ax">tăng khả năng chốt ▶</text></svg>`;
}

V.model = async function () {
  const { active, runs } = await api('GET', '/api/lead-scoring/model');
  const canTrain = ['admin', 'boss', 'marketing'].includes(S.user.role), isAdmin = S.user.role === 'admin';
  const opt = await lsOptions();
  const trainBtn = canTrain ? '<button class="primary" id="train">Huấn luyện lại</button>' : '';
  if (!active) { page('Mô hình dự đoán', '', `<div class="card"><h2>Chưa có mô hình</h2>${trainBtn}</div>`); bindTrain(); return; }
  const m = active.metrics, ds = m.dataset, mm = m.model, rr = m.rules, c = mm.confusion_at_hot;
  const top20 = (x) => x.lift[1].captured;
  page('Mô hình dự đoán', `Hồi quy logistic, mô hình #${active.id}, huấn luyện ${dt(active.created_at)} bởi ${esc(active.created_by)}. Dữ liệu CRM mô phỏng.`,
  `<div class="grid" style="margin-bottom:16px">
    <div class="stat"><div class="k">AUC mô hình</div><div class="v">${num(mm.roc_auc)}</div><div class="hint" style="margin:0">Quy tắc cũ: ${num(rr.roc_auc)} · ngẫu nhiên: 0,5</div></div>
    <div class="stat"><div class="k">20% lead điểm cao nhất chứa</div><div class="v">${pct(top20(mm))} số đơn</div><div class="hint" style="margin:0">Quy tắc cũ: ${pct(top20(rr))} · ngẫu nhiên: 20%</div></div>
    <div class="stat"><div class="k">Tỷ lệ chốt trong nhóm Nóng</div><div class="v">${pct(c.precision)}</div><div class="hint" style="margin:0">Tỷ lệ chốt chung ${pct(ds.base_rate)}</div></div>
    <div class="stat"><div class="k">Dữ liệu</div><div class="v">${ds.leads.toLocaleString('vi-VN')} lead</div><div class="hint" style="margin:0">${ds.snapshots.toLocaleString('vi-VN')} mốc quan sát · kiểm tra trên ${ds.test_leads} lead mới nhất</div></div>
  </div>
  <div class="two">
    <div class="card"><h2>Gọi theo điểm thì bắt được bao nhiêu đơn</h2>
      <div class="legend-row"><span><i class="sw model"></i>Mô hình</span><span><i class="sw rule"></i>Quy tắc cũ</span><span><i class="sw random"></i>Ngẫu nhiên</span></div>${gainsChart(mm.lift, rr.lift)}
      <p class="hint">Tập kiểm tra: ${ds.test_leads} lead nhận từ ${day(ds.test_period[0])} đến ${day(ds.test_period[1])}, quan sát ở ngày thứ ${ds.report_age}.</p></div>
    <div class="card"><h2>Tỷ lệ đặt tour theo nhóm điểm</h2>${decileChart(mm.lift, ds.base_rate)}</div>
  </div>
  <div class="card"><h2>Yếu tố ảnh hưởng đến khả năng chốt</h2>${factorChart(m.factors)}
    <details><summary>Xem dạng bảng</summary><table class="t"><tr><th>Yếu tố</th><th>Hệ số (chuẩn hóa)</th><th>Tỷ số odds</th></tr>${m.factors.map((f) => `<tr><td>${esc(f.label)}</td><td>${num(f.weight, 2)}</td><td>×${num(f.odds_ratio, 2)}</td></tr>`).join('')}</table></details></div>
  <div class="two">
    <div class="card"><h2>Ma trận nhầm lẫn: nhóm Nóng</h2><table class="t confusion"><tr><th></th><th>Thực tế đặt tour</th><th>Thực tế không đặt</th></tr>
      <tr><th>Xếp Nóng</th><td class="good">${c.tp}<div class="hint">đúng: nên gọi</div></td><td>${c.fp}<div class="hint">gọi nhưng không chốt</div></td></tr>
      <tr><th>Không xếp Nóng</th><td>${c.fn}<div class="hint">bỏ sót</div></td><td class="good">${c.tn}<div class="hint">đúng: ưu tiên sau</div></td></tr></table>
      <p class="hint">Precision ${pct(c.precision)} · Recall ${pct(c.recall)} · PR-AUC ${num(mm.pr_auc)} (quy tắc ${num(rr.pr_auc)}) · Brier ${num(mm.brier)}</p></div>
    <div class="card"><h2>Xác suất dự đoán so với thực tế</h2><table class="t"><tr><th>Nhóm</th><th>Dự đoán trung bình</th><th>Thực tế</th><th>Số lead</th></tr>
      ${mm.calibration.map((b, i) => `<tr><td>${i + 1}</td><td>${pct(b.predicted, 1)}</td><td>${pct(b.actual, 1)}</td><td>${b.leads}</td></tr>`).join('')}</table>
      <p class="hint">Hai cột càng gần nhau thì xác suất càng đáng tin để tính doanh thu kỳ vọng.</p></div>
  </div>
  <div class="two">
    <form class="card" id="whatif"><h2>Thử chấm điểm một lead mới</h2><div class="row2">
      <label class="f"><span>Nguồn</span><select name="source_name">${opt.sources.map((s) => `<option>${esc(s)}</option>`).join('')}</select></label>
      <label class="f"><span>Điểm đến</span><select name="destination">${opt.destinations.map((s) => `<option>${esc(s)}</option>`).join('')}</select></label>
      <label class="f"><span>Số khách</span><input type="number" name="pax_count" min="1" value="2"></label>
      <label class="f"><span>Ngân sách/khách (VND)</span><input type="number" name="budget_per_pax" min="0" step="500000" placeholder="theo giá tour"></label>
      <label class="f"><span>Đi sau mấy tháng</span><input type="number" name="months_ahead" min="0" max="24" value="2"></label>
      <label class="f"><span>Sale phản hồi sau (phút, để trống nếu chưa)</span><input type="number" name="response_minutes" min="0" value="20"></label>
      <label class="f"><span>Số lần chăm sóc</span><input type="number" name="touches" min="0" value="1"></label>
      <label class="f"><span>Lead đã nhận (ngày)</span><input type="number" name="lead_age_days" min="0" value="3"></label></div>
      <div class="chips">${[['replied', 'Khách đã phản hồi'], ['quote_sent', 'Đã gửi báo giá'], ['meeting', 'Đã hẹn gặp'], ['email_opened', 'Mở email'], ['email_clicked', 'Bấm email']].map(([k, t]) => `<label><input type="checkbox" name="${k}"> ${t}</label>`).join('')}
        <label><input type="number" name="prior_orders" min="0" value="0" style="width:56px"> đơn đã mua trước</label></div>
      <div class="actions"><button class="primary">Chấm điểm</button></div><div id="whatif-out"></div></form>
    <div class="card"><h2>Lịch sử huấn luyện</h2><table class="t"><tr><th>#</th><th>Lúc</th><th>Người chạy</th><th>Lead</th><th>AUC</th><th>Quy tắc</th></tr>
      ${runs.map((r) => `<tr><td>${r.id}${r.is_active ? ' <span class="pill ok">đang dùng</span>' : ''}</td><td>${dt(r.created_at)}</td><td>${esc(r.created_by)}</td><td>${r.leads ?? '–'}</td><td>${num(r.roc_auc)}</td><td>${num(r.rules_roc_auc)}</td></tr>`).join('')}</table>
      <div class="actions">${trainBtn}<span class="msg" id="train-msg"></span></div></div>
  </div>
  ${isAdmin ? `<div class="card" id="api-card"><div class="settings-title"><div><h2>Tích hợp API</h2><p class="hint">Hệ thống khác (CRM, website, chatbot) gọi <code>/api/v1</code> bằng header <code>X-API-Key</code>. <a href="/api-docs.html" target="_blank" rel="noopener">Xem tài liệu API</a></p></div></div><div id="api-keys"></div>
    <form id="new-key" class="actions"><input name="label" placeholder="Tên ứng dụng, ví dụ: Website đặt tour" required maxlength="80" style="min-width:260px"><button class="primary">Tạo API key</button></form><div id="new-key-out"></div></div>` : ''}`);
  bindTips($('#main'));
  bindTrain();
  $('#whatif').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target), body = Object.fromEntries(fd);
    for (const k of ['replied', 'quote_sent', 'meeting', 'email_opened', 'email_clicked']) body[k] = fd.has(k);
    if (body.response_minutes === '') body.response_minutes = null;
    if (body.budget_per_pax === '') delete body.budget_per_pax;
    const r = await act(e.submitter, () => api('POST', '/api/lead-scoring/what-if', body));
    if (r) { $('#whatif-out').innerHTML = `<div class="score-head">${scoreBadge(r.score, r.tier)}<div>${tierPill(r.tier)} Xác suất ${pct(r.probability, 1)} · quy tắc cũ ${r.rule_score}/100<div class="hint" style="margin:2px 0 0">${esc(r.next_action)}</div></div></div>${factorList(r.factors)}`; bindTips($('#whatif-out')); }
  };
  if (isAdmin) loadKeys();
};

function bindTrain() {
  if (!$('#train')) return;
  $('#train').onclick = async (e) => {
    const msg = $('#train-msg'); if (msg) msg.textContent = 'Đang huấn luyện…';
    const r = await act(e.target, () => api('POST', '/api/lead-scoring/train'), (x) => `Đã huấn luyện mô hình #${x.run_id}, chấm ${x.scored} lead đang mở`);
    if (r) V.model(); else if (msg) msg.textContent = '';
  };
}

async function loadKeys() {
  const keys = await api('GET', '/api/api-keys');
  $('#api-keys').innerHTML = keys.length ? `<table class="t"><tr><th>Tên</th><th>Key</th><th>Quyền</th><th>Tạo lúc</th><th>Dùng gần nhất</th><th></th></tr>${keys.map((k) => `<tr><td>${esc(k.label)}</td><td><code>${esc(k.key_prefix)}…</code></td><td>${esc(k.scopes.join(', '))}</td><td>${dt(k.created_at)}</td><td>${k.last_used_at ? dt(k.last_used_at) : 'Chưa dùng'}</td><td>${k.revoked_at ? '<span class="pill">Đã thu hồi</span>' : `<button data-revoke="${k.id}">Thu hồi</button>`}</td></tr>`).join('')}</table>` : '<p class="hint">Chưa có API key.</p>';
  $$('[data-revoke]').forEach((b) => (b.onclick = async () => { if (confirm('Thu hồi API key này? Ứng dụng đang dùng sẽ bị từ chối ngay.') && await act(b, () => api('DELETE', '/api/api-keys/' + b.dataset.revoke), 'Đã thu hồi')) loadKeys(); }));
  $('#new-key').onsubmit = async (e) => {
    e.preventDefault();
    const r = await act(e.submitter, () => api('POST', '/api/api-keys', { label: e.target.label.value }));
    if (r) { e.target.reset(); $('#new-key-out').innerHTML = `<div class="banner warn">Sao chép key ngay, key chỉ hiện một lần: <code id="fresh-key">${esc(r.key)}</code> <button type="button" id="copy-key">Sao chép</button></div>`; $('#copy-key').onclick = () => navigator.clipboard.writeText(r.key).then(() => toast('Đã sao chép')); loadKeys(); }
  };
}
