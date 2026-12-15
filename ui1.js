/* =====================================================================
   AD Billing Pro - UI part 1: shared helpers, document preview,
   dashboard, report calculations, Excel/CSV export
   Built by Smart Kanha Tech
   ===================================================================== */
'use strict';

const UI = { year: new Date().getFullYear(), billFilter: 'all', quoteQ: '', billQ: '', progFilter: 'active', repPreset: 'fy', repFrom: '', repTo: '', repClient: '' };
let CHARTS = [];
const COL = { billed: '#1565C0', received: '#2E7D32', pending: '#E65100', gst: '#6A1B9A' };
const sum = a => a.reduce((s, x) => s + num(x), 0);

function toast(msg, kind) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show ' + (kind || '');
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ''; }, 3400);
}
function badge(status) {
  const m = { Paid: 'ok', 'Partly paid': 'warn', Unpaid: 'bad', Open: 'info', Converted: 'ok', Completed: 'ok', 'In progress': 'info', 'On hold': 'warn', 'Not started': '', Declined: 'bad', Expired: 'warn', Overdue: 'bad' };
  return `<span class="badge ${m[status] || ''}">${esc(status)}</span>`;
}
function bar(p) {
  p = Math.max(0, Math.min(100, num(p)));
  return `<div class="bar"><i style="width:${p}%"></i></div>`;
}

/* ---------- on-screen document preview (mirrors the PDF) ---------- */
function docHtml(rec, S) {
  S = S || DB.settings;
  const c = S.company || {};
  const b = S.bank || {};
  const isBill = rec.type === 'FINAL BILL';
  const T = calc(rec.items, rec.gst_rate, rec.hide_gst);
  const rows = rec.items.map((it, idx) => {
    const rs = itemRows(it); const q = num(it.qty), r = num(it.rate);
    return rs.map((row, i) => `<tr>${i === 0 ? `<td rowspan="${rs.length}" class="c">${idx + 1}</td>` : ''}<td>${esc(row.cat)}</td><td>${esc(row.desc)}</td>${i === 0 ? `<td rowspan="${rs.length}" class="r">${esc(it.unit || '')}</td><td rowspan="${rs.length}" class="r">${q}</td><td rowspan="${rs.length}" class="r">${fmt(r)}</td><td rowspan="${rs.length}" class="r">${fmt(q * r)}</td>` : ''}</tr>`).join('');
  }).join('') || `<tr><td colspan="7" class="c muted">No items added yet</td></tr>`;
  const paid = isBill ? paidFor(rec.id) : 0;
  const sched = (rec.schedule || []).filter(r => r.Stage || r.Amount);
  const hasBank = b.bank || b.ac || b.ifsc || b.name;
  return `<div class="doc">
    <div class="doc-head"><div>${S.logo ? `<img src="${S.logo}" alt="logo">` : ''}</div>
      <div class="r"><h2>${esc(c.name || 'Your Company Name')}</h2><div class="small">${esc(c.address || '')}${c.phone ? '<br>Ph: ' + esc(c.phone) : ''}${(!rec.hide_gst && c.gstin) ? '<br>GSTIN: ' + esc(c.gstin) : ''}</div></div></div>
    <hr><h3 class="c">${isBill ? 'BILL' : 'QUOTATION'}</h3>
    <div class="doc-two"><div><b>DOCUMENT DETAILS:</b><br>No: ${esc(rec.id || 'NEW')}<br>Date: ${esc(fmtDate(rec.date))}${isBill ? '<br>Payment due: ' + esc(fmtDate(rec.due || dueOf(rec))) : ''}</div>
      <div><b>TO CLIENT:</b><br><b class="big">${esc(rec.client_name || '')}</b><br>${esc(rec.client_phone || '')}<br>${esc(rec.client_address || '').replace(/\n/g, '<br>')}</div></div>
    <div class="scroll-x"><table class="doc-tbl"><thead><tr><th class="c">#</th><th>Category</th><th>Description</th><th class="r">Unit</th><th class="r">Qty</th><th class="r">Rate (Rs.)</th><th class="r">Amount (Rs.)</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="doc-tot"><div><span>Subtotal:</span><span>Rs. ${fmt(T.sub)}</span></div>
      ${rec.hide_gst ? '' : `<div><span>GST (${esc(rec.gst_rate)}):</span><span>Rs. ${fmt(T.gst)}</span></div>`}
      <div class="b"><span>Total:</span><span>Rs. ${fmt(T.grand)}</span></div>
      ${paid > 0 ? `<div><span>Received:</span><span>Rs. ${fmt(paid)}</span></div><div class="b"><span>Balance due:</span><span>Rs. ${fmt(Math.max(0, T.grand - paid))}</span></div>` : ''}
      <div class="words">${esc(inrWords(T.grand))}</div></div>
    ${sched.length ? `<div class="doc-sec"><b>PAYMENT SCHEDULE:</b><table class="doc-tbl"><thead><tr><th>Stage</th><th>Amount</th><th>Date</th></tr></thead><tbody>${sched.map(r => `<tr><td>${esc(r.Stage || '')}</td><td>${esc(r.Amount || '')}</td><td>${esc(r.Date ? fmtDate(r.Date) : '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="doc-sec"><b>TERMS &amp; CONDITIONS:</b><pre>${esc(rec.terms || '')}</pre></div>
    <div class="doc-foot"><div>${hasBank ? `<b>ACCOUNT DETAILS</b><br>${b.bank ? 'BANK: ' + esc(b.bank) + '<br>' : ''}${b.ac ? 'A/C: ' + esc(b.ac) + '<br>' : ''}${b.ifsc ? 'IFSC: ' + esc(b.ifsc) + '<br>' : ''}${b.name ? 'NAME: ' + esc(b.name) : ''}` : ''}</div>
      <div class="r sign">${S.signature ? `<img src="${S.signature}" alt="signature">` : ''}<b>AUTHORIZED SIGNATORY</b></div></div></div>`;
}

/* ---------- statistics ---------- */
function yearsInData() {
  const ys = new Set([new Date().getFullYear()]);
  DB.invoices.forEach(i => ys.add(+String(i.date).slice(0, 4)));
  DB.payments.forEach(p => ys.add(+String(p.date).slice(0, 4)));
  return [...ys].filter(Boolean).sort((a, b) => b - a);
}
function monthlyStats(year) {
  const billed = Array(12).fill(0), received = Array(12).fill(0), gst = Array(12).fill(0);
  DB.invoices.forEach(i => { if (+String(i.date).slice(0, 4) === year) { const m = +String(i.date).slice(5, 7) - 1; billed[m] += num(i.amount); gst[m] += num(i.tax); } });
  DB.payments.forEach(p => { if (+String(p.date).slice(0, 4) === year) { received[+String(p.date).slice(5, 7) - 1] += num(p.amount); } });
  return { billed: billed.map(r2), received: received.map(r2), gst: gst.map(r2) };
}
function pendingByClient() {
  const m = new Map();
  DB.invoices.forEach(i => { const p = billState(i).pending; if (p > 0.5) m.set(i.client_name, r2((m.get(i.client_name) || 0) + p)); });
  return [...m.entries()].map(([name, pending]) => ({ name, pending })).sort((a, b) => b.pending - a.pending);
}
const totalOutstanding = () => r2(sum(pendingByClient().map(c => c.pending)));

/* ---------- dashboard ---------- */
function viewDashboard() {
  const empty = !DB.invoices.length && !DB.quotations.length && !DB.payments.length;
  const needSetup = !DB.settings.company.name;
  const warn = LOAD_WARNING ? `<div class="alert bad">${esc(LOAD_WARNING)}</div>` : '';
  if (empty) {
    return `${warn}<div class="card hero"><h2>Welcome to ${esc(APP_NAME)}</h2>
      <p>Create quotations and bills, record payments, give receipts, track work progress and see your income, all in one place. Everything is saved on this device and, once connected, backed up to your own Google Drive.</p>
      <div class="actions"><button class="btn primary" data-act="nav" data-v="settings">1. Set up company details</button>
      <button class="btn" data-act="nav" data-v="builder">2. Create first quotation</button>
      <button class="btn ghost" data-act="loadDemo">Load demo data to explore</button></div>
      ${needSetup ? '<p class="muted small">Tip: start with Settings so your name, address, GSTIN, bank details and logo appear on every document.</p>' : ''}</div>`;
  }
  const Y = UI.year, m = monthlyStats(Y);
  const openQ = DB.quotations.filter(q => (q.status || 'Open') === 'Open');
  const active = DB.invoices.filter(i => !i.closed && (i.progress || []).length && overallProgress(i) < 100).length;
  const years = yearsInData();
  const recent = [...DB.payments].sort((a, b) => (b.date + (b._u || 0)).localeCompare(a.date + (a._u || 0))).slice(0, 5);
  return `${warn}${needSetup ? `<div class="alert info">Add your company details in <a href="#/settings">Settings</a> so they appear on bills and receipts.</div>` : ''}
  ${remindersCard(4)}<div class="toolbar"><h2>Dashboard</h2><label class="inline">Year <select id="dashYear" data-act-change="dashYear">${years.map(y => `<option ${y === Y ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
  <div class="kpis">
    <div class="kpi"><span>Billed in ${Y}</span><b style="color:${COL.billed}">Rs. ${fmtShort(sum(m.billed))}</b><small>Rs. ${fmt(sum(m.billed))}</small></div>
    <div class="kpi"><span>Received in ${Y}</span><b style="color:${COL.received}">Rs. ${fmtShort(sum(m.received))}</b><small>Rs. ${fmt(sum(m.received))}</small></div>
    <div class="kpi"><span>Pending (all bills)</span><b style="color:${COL.pending}">Rs. ${fmtShort(totalOutstanding())}</b><small>Rs. ${fmt(totalOutstanding())}</small></div>
    <div class="kpi"><span>GST on bills, ${Y}</span><b style="color:${COL.gst}">Rs. ${fmtShort(sum(m.gst))}</b><small>Rs. ${fmt(sum(m.gst))}</small></div>
    <div class="kpi link" data-act="nav" data-v="quotes"><span>Open quotations</span><b>${openQ.length}</b><small>Rs. ${fmt(sum(openQ.map(q => q.amount)))}</small></div>
    <div class="kpi link" data-act="nav" data-v="progress"><span>Projects in progress</span><b>${active}</b><small>see Progress</small></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Monthly: billed vs received (${Y})</h3><div class="chart"><canvas id="chMonthly"></canvas></div></div>
    <div class="card"><h3>Yearly income (received)</h3><div class="chart"><canvas id="chYearly"></canvas></div></div>
    <div class="card"><h3>Pending by client</h3><div class="chart"><canvas id="chPending"></canvas></div></div>
    <div class="card"><h3>Payment modes (${Y})</h3><div class="chart"><canvas id="chModes"></canvas></div></div>
  </div>
  <div class="card"><h3>Recent payments</h3>${recent.length ? `<table class="tbl"><thead><tr><th>Date</th><th>Client</th><th>Bill</th><th>Mode</th><th class="r">Amount</th></tr></thead><tbody>${recent.map(p => `<tr><td>${fmtDate(p.date)}</td><td>${esc(p.client_name)}</td><td>${esc(p.invoice_id)}</td><td>${esc(p.mode)}</td><td class="r">${fmt(p.amount)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No payments recorded yet.</p>'}</div>`;
}
function destroyCharts() { CHARTS.forEach(c => { try { c.destroy(); } catch (_) { } }); CHARTS = []; }
function afterDashboard() {
  if (typeof Chart === 'undefined' || !$('#chMonthly')) return;
  const Y = UI.year, m = monthlyStats(Y);
  Chart.defaults.font.family = "system-ui, 'Segoe UI', Roboto, sans-serif";
  Chart.defaults.color = '#455A64';
  const money = { callback: v => fmtShort(v) };
  const tip = { callbacks: { label: c => `${c.dataset.label || c.label}: Rs. ${fmt(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } };
  CHARTS.push(new Chart($('#chMonthly'), { type: 'bar', data: { labels: MONTHS, datasets: [{ label: 'Billed', data: m.billed, backgroundColor: COL.billed }, { label: 'Received', data: m.received, backgroundColor: COL.received }] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: money } }, plugins: { tooltip: tip } } }));
  const ys = yearsInData().slice().reverse();
  const yRec = ys.map(y => r2(sum(monthlyStats(y).received))), yBil = ys.map(y => r2(sum(monthlyStats(y).billed)));
  CHARTS.push(new Chart($('#chYearly'), { type: 'bar', data: { labels: ys.map(String), datasets: [{ label: 'Received', data: yRec, backgroundColor: COL.received }, { label: 'Billed', data: yBil, backgroundColor: COL.billed }] }, options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: money } }, plugins: { tooltip: tip } } }));
  const pc = pendingByClient().slice(0, 8);
  if (pc.length) CHARTS.push(new Chart($('#chPending'), { type: 'bar', data: { labels: pc.map(c => c.name), datasets: [{ label: 'Pending', data: pc.map(c => c.pending), backgroundColor: COL.pending }] }, options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { beginAtZero: true, ticks: money } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `Rs. ${fmt(c.parsed.x)}` } } } } }));
  else $('#chPending').parentElement.innerHTML = '<p class="muted center">Nothing pending. All bills are settled.</p>';
  const modes = {};
  DB.payments.filter(p => +String(p.date).slice(0, 4) === Y).forEach(p => { modes[p.mode] = r2((modes[p.mode] || 0) + num(p.amount)); });
  const mk = Object.keys(modes);
  if (mk.length) CHARTS.push(new Chart($('#chModes'), { type: 'doughnut', data: { labels: mk, datasets: [{ data: mk.map(k => modes[k]), backgroundColor: ['#1565C0', '#2E7D32', '#E65100', '#6A1B9A', '#00838F'] }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { label: c => `${c.label}: Rs. ${fmt(c.parsed)}` } } } } }));
  else $('#chModes').parentElement.innerHTML = '<p class="muted center">No payments in this year.</p>';
}

/* ---------- reports ---------- */
function periodRange(preset) {
  const now = new Date(), y = now.getFullYear(), mo = now.getMonth();
  const iso = (yy, mm, dd) => `${yy}-${pad2(mm + 1)}-${pad2(dd)}`;
  const lastDay = (yy, mm) => new Date(yy, mm + 1, 0).getDate();
  const fyStart = mo >= 3 ? y : y - 1;
  switch (preset) {
    case 'month': return { from: iso(y, mo, 1), to: iso(y, mo, lastDay(y, mo)), label: `${MONTHS[mo]} ${y}` };
    case 'quarter': { const q0 = Math.floor(mo / 3) * 3; return { from: iso(y, q0, 1), to: iso(y, q0 + 2, lastDay(y, q0 + 2)), label: `${MONTHS[q0]} to ${MONTHS[q0 + 2]} ${y}` }; }
    case 'year': return { from: iso(y, 0, 1), to: iso(y, 11, 31), label: `Calendar year ${y}` };
    case 'lastfy': return { from: iso(fyStart - 1, 3, 1), to: iso(fyStart, 2, 31), label: `FY ${fyStart - 1}-${String(fyStart).slice(2)}` };
    case 'all': {
      const ds = [...DB.invoices.map(i => i.date), ...DB.payments.map(p => p.date)].filter(Boolean).sort();
      return { from: ds[0] || iso(y, 0, 1), to: ds.length ? (ds[ds.length - 1] > todayStr() ? ds[ds.length - 1] : todayStr()) : todayStr(), label: 'All time' };
    }
    case 'custom': return { from: UI.repFrom || iso(y, 0, 1), to: UI.repTo || todayStr(), label: `${fmtDate(UI.repFrom || iso(y, 0, 1))} to ${fmtDate(UI.repTo || todayStr())}` };
    default: return { from: iso(fyStart, 3, 1), to: iso(fyStart + 1, 2, 31), label: `FY ${fyStart}-${String(fyStart + 1).slice(2)}` };
  }
}
function buildReport(range) {
  const inR = d => d >= range.from && d <= range.to;
  const bills = DB.invoices.filter(i => inR(i.date));
  const pays = DB.payments.filter(p => inR(p.date));
  const months = [];
  let [cy, cm] = range.from.split('-').map(Number);
  const [ey, em] = range.to.split('-').map(Number);
  let guard = 0;
  while ((cy < ey || (cy === ey && cm <= em)) && guard++ < 120) {
    const key = `${cy}-${pad2(cm)}`;
    const mb = bills.filter(i => i.date.startsWith(key)), mp = pays.filter(p => p.date.startsWith(key));
    months.push({ key, label: `${MONTHS[cm - 1]} ${cy}`, billed: r2(sum(mb.map(i => i.amount))), gst: r2(sum(mb.map(i => i.tax))), taxable: r2(sum(mb.map(i => num(i.amount) - num(i.tax)))), received: r2(sum(mp.map(p => p.amount))), count: mb.length });
    cm++; if (cm > 12) { cm = 1; cy++; }
  }
  return {
    label: range.label, from: range.from, to: range.to, bills, pays, months,
    billed: r2(sum(bills.map(i => i.amount))), gst: r2(sum(bills.map(i => i.tax))), received: r2(sum(pays.map(p => p.amount))),
    outstanding: totalOutstanding(), pendingClients: pendingByClient()
  };
}
function agingBuckets() {
  const b = { '0-30 days': 0, '31-60 days': 0, '61-90 days': 0, 'Over 90 days': 0 };
  const now = Date.now();
  DB.invoices.forEach(i => {
    const p = billState(i).pending; if (p <= 0.5) return;
    const age = Math.floor((now - new Date(i.date + 'T00:00:00').getTime()) / 864e5);
    b[age <= 30 ? '0-30 days' : age <= 60 ? '31-60 days' : age <= 90 ? '61-90 days' : 'Over 90 days'] += p;
  });
  Object.keys(b).forEach(k => b[k] = r2(b[k]));
  return b;
}

function viewReports() {
  if (UI.repPreset === 'custom' && !UI.repFrom) { UI.repFrom = periodRange('year').from; UI.repTo = todayStr(); }
  const range = periodRange(UI.repPreset), rep = buildReport(range);
  const ag = agingBuckets();
  const clients = [...clientNames().keys()].sort();
  const presets = [['fy', 'This financial year (Apr-Mar)'], ['lastfy', 'Last financial year'], ['month', 'This month'], ['quarter', 'This quarter'], ['year', 'This calendar year'], ['all', 'All time'], ['custom', 'Custom dates']];
  return `<div class="toolbar"><h2>Reports and summary</h2></div>
  <div class="card"><div class="row wrap">
    <label class="inline">Period <select data-act-change="repPreset">${presets.map(p => `<option value="${p[0]}" ${UI.repPreset === p[0] ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></label>
    ${UI.repPreset === 'custom' ? `<label class="inline">From <input type="date" value="${UI.repFrom}" data-act-change="repFrom"></label><label class="inline">To <input type="date" value="${UI.repTo}" data-act-change="repTo"></label>` : ''}
    <span class="muted">${esc(range.label)}</span></div></div>
  <div class="kpis">
    <div class="kpi"><span>Billed</span><b style="color:${COL.billed}">Rs. ${fmtShort(rep.billed)}</b><small>Rs. ${fmt(rep.billed)}</small></div>
    <div class="kpi"><span>GST on bills</span><b style="color:${COL.gst}">Rs. ${fmtShort(rep.gst)}</b><small>Rs. ${fmt(rep.gst)}</small></div>
    <div class="kpi"><span>Received</span><b style="color:${COL.received}">Rs. ${fmtShort(rep.received)}</b><small>Rs. ${fmt(rep.received)}</small></div>
    <div class="kpi"><span>Pending (to date)</span><b style="color:${COL.pending}">Rs. ${fmtShort(rep.outstanding)}</b><small>Rs. ${fmt(rep.outstanding)}</small></div>
  </div>
  <div class="card"><h3>Month-wise income and GST</h3><div class="scroll-x"><table class="tbl"><thead><tr><th>Month</th><th class="r">Bills</th><th class="r">Taxable value</th><th class="r">GST</th><th class="r">Billed</th><th class="r">Received</th></tr></thead><tbody>
    ${rep.months.map(m => `<tr><td>${m.label}</td><td class="r">${m.count}</td><td class="r">${fmt(m.taxable)}</td><td class="r">${fmt(m.gst)}</td><td class="r">${fmt(m.billed)}</td><td class="r">${fmt(m.received)}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td><td class="r">${rep.bills.length}</td><td class="r">${fmt(sum(rep.months.map(m => m.taxable)))}</td><td class="r">${fmt(rep.gst)}</td><td class="r">${fmt(rep.billed)}</td><td class="r">${fmt(rep.received)}</td></tr></tbody></table></div></div>
  <div class="grid2">
    <div class="card"><h3>Pending by client</h3>${rep.pendingClients.length ? `<table class="tbl"><tbody>${rep.pendingClients.map(c => `<tr><td>${esc(c.name)}</td><td class="r">${fmt(c.pending)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No pending amounts.</p>'}</div>
    <div class="card"><h3>Pending by age</h3><table class="tbl"><tbody>${Object.entries(ag).map(([k, v]) => `<tr><td>${k}</td><td class="r">${fmt(v)}</td></tr>`).join('')}</tbody></table></div>
  </div>
  <div class="card"><h3>Client statement</h3><div class="row wrap"><select id="stClient" data-act-change="repClient"><option value="">Choose a client</option>${clients.map(c => `<option ${UI.repClient === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    <button class="btn" data-act="stmtPdf">Download statement (PDF)</button></div></div>
  <div class="card"><h3>Download</h3><div class="actions">
    <button class="btn primary" data-act="summaryPdf">Summary (PDF)</button>
    <button class="btn" data-act="xlsx" data-all="0">Excel, this period</button>
    <button class="btn" data-act="xlsx" data-all="1">Excel, all data</button>
    <button class="btn ghost" data-act="csv" data-k="bills">Bills (CSV)</button>
    <button class="btn ghost" data-act="csv" data-k="payments">Payments (CSV)</button></div></div>`;
}

/* ---------- exports ---------- */
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  if (/iPad|iPhone|iPod/.test(navigator.userAgent) && window.navigator.standalone) { window.open(url, '_blank'); return; }
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function billRows(list) {
  return list.map(i => { const s = billState(i); const q = DB.quotations.find(x => x.billId === i.id); return { 'Bill No': i.id, Date: i.date, Client: i.client_name, Phone: i.client_phone || '', 'Due date': dueOf(i), 'Taxable value': r2(num(i.amount) - num(i.tax)), GST: num(i.tax), Total: num(i.amount), Paid: s.paid, Pending: s.pending, Status: s.status, 'From quotation': q ? q.id : '' }; });
}
function paymentRows(list) {
  return list.map(p => ({ 'Receipt No': p.receiptNo || '', Date: p.date, Client: p.client_name, 'Bill No': p.invoice_id, Mode: p.mode, Reference: p.note || '', Amount: num(p.amount) }));
}
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const q = v => { v = String(v ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
}
function exportCsv(kind) {
  const rows = kind === 'bills' ? billRows(DB.invoices) : paymentRows(DB.payments);
  if (!rows.length) return toast('Nothing to export yet', 'err');
  downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `${kind}_${todayStr()}.csv`);
}
function exportExcel(all) {
  if (typeof XLSX === 'undefined') return toast('Excel library not loaded', 'err');
  const range = periodRange(all ? 'all' : UI.repPreset), rep = buildReport(range);
  const wb = XLSX.utils.book_new();
  const add = (name, rows, widths) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No data' }]);
    if (widths) ws['!cols'] = widths.map(w => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add('Summary', [
    { Measure: 'Period', Amount: rep.label }, { Measure: 'Billed (incl. GST)', Amount: rep.billed }, { Measure: 'GST on bills', Amount: rep.gst },
    { Measure: 'Payments received', Amount: rep.received }, { Measure: 'Outstanding to date', Amount: rep.outstanding }], [28, 22]);
  add('Monthly', rep.months.map(m => ({ Month: m.label, Bills: m.count, 'Taxable value': m.taxable, GST: m.gst, Billed: m.billed, Received: m.received })), [14, 8, 16, 14, 16, 16]);
  add('Bills', billRows(rep.bills), [18, 12, 24, 14, 12, 16, 12, 14, 14, 14, 12, 16]);
  add('Quotations', DB.quotations.map(q => ({ 'Quotation No': q.id, Date: q.date, Client: q.client_name, Total: num(q.amount), Status: q.status === 'Converted' ? 'Converted to ' + (q.billId || '') : (q.status || 'Open') })), [18, 12, 24, 14, 24]);
  add('Payments', paymentRows(rep.pays), [16, 12, 24, 18, 12, 24, 14]);
  add('Pending by client', rep.pendingClients.map(c => ({ Client: c.name, Pending: c.pending })), [28, 16]);
  const prog = []; DB.invoices.forEach(i => (i.progress || []).forEach(s => prog.push({ 'Bill No': i.id, Client: i.client_name, Stage: s.title, Status: s.status, 'Progress %': num(s.percent), Remarks: s.note || '', Updated: s.updated || '' })));
  add('Work progress', prog, [18, 24, 26, 14, 12, 30, 12]);
  XLSX.writeFile(wb, `AD-Billing_${fileSafe(range.label)}_${todayStr()}.xlsx`);
}

/* ---------- reminders ---------- */
function remindFacts() {
  return {
    cfg: DB.settings.remind,
    bills: DB.invoices.map(i => ({ id: i.id, client: i.client_name, date: i.date, due: i.due || '', pending: billState(i).pending, closed: !!i.closed, snooze: i.snooze || '' })),
    quotes: DB.quotations.map(q => ({ id: q.id, client: q.client_name, date: q.date, amount: num(q.amount), status: q.status || 'Open', snooze: q.snooze || '' }))
  };
}
const currentReminders = () => Remind.compute(remindFacts(), todayStr());
const REM_ICON = { overdue: '⏰', due: '📅', qexpired: '⌛', qfollow: '📞' };

function calendarUrl(it) {
  const isBill = it.kind === 'overdue' || it.kind === 'due';
  const date = it.kind === 'due' ? it.date : todayStr();
  const d1 = date.replace(/-/g, ''), d2 = Remind.addDays(date, 1).replace(/-/g, '');
  const title = isBill ? `Payment: ${it.client} Rs. ${fmt0(it.amount)} (${it.id})` : `Follow up quotation: ${it.client} (${it.id})`;
  const details = `${it.text}\n\nAD Billing Pro: ${location.href.split('#')[0]}#/${isBill ? 'bills' : 'quotes'}`;
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + d1 + '/' + d2 + '&details=' + encodeURIComponent(details);
}
function reminderRow(it) {
  const isBill = it.kind === 'overdue' || it.kind === 'due';
  const k = isBill ? 'invoices' : 'quotations';
  const snoozeLabel = it.kind === 'qfollow' ? 'Followed up' : it.kind === 'qexpired' ? 'Snooze 7 days' : 'Snooze 2 days';
  return `<div class="rem ${it.kind}"><div class="rem-main"><span class="rem-ico" aria-hidden="true">${REM_ICON[it.kind]}</span><div><b>${esc(it.client)}</b> <span class="muted small">${esc(it.id)}</span><div class="small">${esc(it.text)}</div></div></div>
  <div class="rem-act">${isBill
      ? `<button class="btn sm primary" data-act="openBill" data-id="${esc(it.id)}">Record payment</button>`
      : `<button class="btn sm primary" data-act="viewDoc" data-k="quotations" data-id="${esc(it.id)}">View</button><button class="btn sm" data-act="convertQuote" data-id="${esc(it.id)}">Confirm as bill</button>`}
    <button class="btn sm" data-act="remSnooze" data-k="${k}" data-id="${esc(it.id)}" data-kind="${it.kind}">${snoozeLabel}</button>
    ${isBill ? '' : `<button class="btn sm ghost" data-act="quoteDeclined" data-id="${esc(it.id)}">Declined</button>`}
    <button class="btn sm ghost" data-act="remCal" data-key="${esc(it.key)}">Add to calendar</button></div></div>`;
}
function remindersCard(limit) {
  const list = currentReminders();
  if (!list.length) return '';
  return `<div class="card rem-card"><div class="row between"><h3>Reminders <span class="badge bad">${list.length}</span></h3><a href="#/reminders" class="small">${list.length > limit ? 'See all' : 'Open'}</a></div>${list.slice(0, limit).map(reminderRow).join('')}</div>`;
}
function viewReminders() {
  const R = DB.settings.remind, list = currentReminders();
  const groups = [['Payments overdue', 'overdue'], ['Payments due soon', 'due'], ['Quotations past their validity', 'qexpired'], ['Quotations to follow up', 'qfollow']];
  const body = groups.map(([t, k]) => { const l = list.filter(x => x.kind === k); return l.length ? `<div class="card"><h3>${t} <span class="badge">${l.length}</span></h3>${l.map(reminderRow).join('')}</div>` : ''; }).join('');
  return `<div class="toolbar"><h2>Reminders</h2><button class="btn" data-act="nav" data-v="settings">Reminder settings</button></div>
  ${!R.enabled ? '<div class="alert info">Reminders are switched off in Settings.</div>' : ''}
  ${body || (R.enabled ? '<div class="card"><p>All clear. No payments are overdue or due soon, and no quotation needs a follow-up.</p></div>' : '')}
  <p class="muted small">Rules: a bill is due ${R.creditDays} days after its date unless you set a due date. You are reminded ${R.billLeadDays} day(s) before the due date and every day after it until the bill is paid.
  Quotations get a follow-up reminder after ${R.quoteFollowDays || 'no'} day(s) and show as expired after ${R.quoteValidDays || 'no'} day(s). Change these in Settings.</p>`;
}
