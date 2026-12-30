/* =====================================================================
   AD Billing Pro - UI part 2: builder, quotations, bills, payments,
   progress, settings, demo data, actions and start-up
   Built by Smart Kanha Tech
   ===================================================================== */
'use strict';

/* ---------- builder state ---------- */
function newBuilder() {
  return { editId: null, type: 'QUOTATION', date: todayStr(), due: '', gst: DB.settings.gst || '18%', hide: false, name: '', phone: '', addr: '', items: [], schedule: [], terms: DB.settings.terms || DEFAULT_TERMS, sel: {}, cust: '', qty: 1, rate: 0, unit: 'Sq.Ft', fromQuote: null };
}
let B = newBuilder();

const builderDue = () => B.due || Remind.addDays(B.date, DB.settings.remind.creditDays);
const dueHintText = () => B.due ? 'Reminders count from this date.' : `Empty means ${DB.settings.remind.creditDays} days after the bill date (${fmtDate(builderDue())}).`;
function recFromBuilder() {
  const T = calc(B.items, B.gst, B.hide);
  return { id: B.editId || 'NEW', type: B.type, date: B.date, due: B.type === 'FINAL BILL' ? builderDue() : '', client_name: B.name, client_phone: B.phone, client_address: B.addr, items: B.items, gst_rate: B.gst, hide_gst: B.hide, schedule: B.schedule, terms: B.terms, amount: T.grand, tax: T.gst };
}
const bannerHtml = () => B.editId ? `<span class="badge info">Editing ${esc(B.editId)}</span>` : '';

function adderHtml() {
  const cat = DB.settings.catalog, cats = Object.keys(cat);
  const chips = cats.map((c, i) => `<button type="button" class="chip ${B.sel[c] ? 'on' : ''}" data-act="toggleCat" data-ci="${i}">${esc(c)}</button>`).join('');
  const lists = Object.keys(B.sel).filter(c => cat[c]).map(c => {
    const ci = cats.indexOf(c);
    return `<fieldset><legend>${esc(c)}</legend>${cat[c].map((d, di) => `<label class="chk"><input type="checkbox" data-act-change="toggleDesc" data-ci="${ci}" data-di="${di}" ${B.sel[c].has(d) ? 'checked' : ''}> ${esc(d)}</label>`).join('')}</fieldset>`;
  }).join('');
  return `<p class="muted small">Choose one category for a simple row, or several to combine them into one priced row.</p>
    <div class="chips">${chips}</div>${lists}
    <label>Custom description (optional)<input data-b="cust" value="${esc(B.cust)}" placeholder="e.g. Revised elevation"></label>
    <div class="grid3"><label>Qty<input type="number" step="any" min="0" inputmode="decimal" data-b="qty" value="${esc(B.qty)}"></label>
      <label>Rate (Rs.)<input type="number" step="any" min="0" inputmode="decimal" data-b="rate" value="${esc(B.rate)}"></label>
      <label>Unit<select data-b="unit">${UNITS.map(u => `<option ${B.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
    <button type="button" class="btn primary" data-act="addItem">+ Add to document</button>`;
}
function itemsHtml() {
  if (!B.items.length) return '<p class="muted">No items yet. Add work above.</p>';
  const T = calc(B.items, B.gst, B.hide);
  return `<div class="scroll-x"><table class="tbl"><thead><tr><th>#</th><th>Work</th><th>Unit</th><th>Qty</th><th>Rate</th><th class="r">Amount</th><th></th></tr></thead><tbody>
  ${B.items.map((it, i) => `<tr><td>${i + 1}</td><td>${itemRows(it).map(r => `<b>${esc(r.cat)}</b>: ${esc(r.desc)}`).join('<br>')}</td>
    <td><select data-act-change="itemF" data-i="${i}" data-f="unit">${UNITS.map(u => `<option ${it.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></td>
    <td><input class="num" type="number" step="any" min="0" value="${esc(it.qty)}" data-act-change="itemF" data-i="${i}" data-f="qty"></td>
    <td><input class="num" type="number" step="any" min="0" value="${esc(it.rate)}" data-act-change="itemF" data-i="${i}" data-f="rate"></td>
    <td class="r">${fmt(num(it.qty) * num(it.rate))}</td><td><button type="button" class="icon" title="Remove" data-act="delItem" data-i="${i}">✕</button></td></tr>`).join('')}</tbody></table></div>
  <div class="totals"><div><span>Subtotal</span><b>Rs. ${fmt(T.sub)}</b></div>${B.hide ? '' : `<div><span>GST (${esc(B.gst)})</span><b>Rs. ${fmt(T.gst)}</b></div>`}<div class="grand"><span>Total</span><b>Rs. ${fmt(T.grand)}</b></div></div>`;
}
function schedHtml() {
  return `${B.schedule.map((r, i) => `<div class="sched"><input placeholder="Stage (e.g. Advance)" value="${esc(r.Stage)}" data-sched="${i}" data-f="Stage"><input placeholder="Amount / %" value="${esc(r.Amount)}" data-sched="${i}" data-f="Amount"><input type="date" value="${esc(r.Date)}" data-sched="${i}" data-f="Date"><button type="button" class="icon" data-act="delSched" data-i="${i}">✕</button></div>`).join('')}
  <button type="button" class="btn ghost" data-act="addSched">+ Add stage</button>`;
}
function viewBuilder() {
  const known = [...clientNames().keys()];
  return `<div class="toolbar"><h2>Quotation / Bill</h2><div id="bBanner">${bannerHtml()}</div></div>
  <div class="builder"><div class="bform">
    <div class="card"><div class="grid4">
      <label>Type<select data-b="type" ${B.editId ? 'disabled' : ''}><option value="QUOTATION" ${B.type === 'QUOTATION' ? 'selected' : ''}>Quotation</option><option value="FINAL BILL" ${B.type === 'FINAL BILL' ? 'selected' : ''}>Bill</option></select></label>
      <label>Date<input type="date" data-b="date" value="${esc(B.date)}"></label>
      <label>GST<select data-b="gst">${Object.keys(GST_RATES).map(g => `<option ${B.gst === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
      <label class="chk pad"><input type="checkbox" data-b="hide" ${B.hide ? 'checked' : ''}> Hide GST</label></div>${B.type === 'FINAL BILL' ? `<label>Payment due date<input type="date" data-b="due" value="${esc(B.due)}"><span id="dueHint" class="small muted">${esc(dueHintText())}</span></label>` : ''}</div>
    <div class="card"><h3>Client</h3>
      <label>Name<input data-b="name" list="clientList" autocomplete="off" value="${esc(B.name)}"></label><datalist id="clientList">${known.map(k => `<option value="${esc(k)}">`).join('')}</datalist>
      <label>Mobile<input data-b="phone" inputmode="tel" value="${esc(B.phone)}"></label>
      <label>Address<textarea data-b="addr" rows="2">${esc(B.addr)}</textarea></label></div>
    <div class="card"><h3>Add work</h3><div id="bAdder">${adderHtml()}</div></div>
    <div class="card"><h3>Items</h3><div id="bItems">${itemsHtml()}</div></div>
    <div class="card"><h3>Payment schedule (optional)</h3><div id="bSched">${schedHtml()}</div></div>
    <div class="card"><h3>Terms</h3><textarea data-b="terms" rows="5">${esc(B.terms)}</textarea></div>
  </div><div class="bprev"><h3>Live preview</h3><div id="bPreview">${docHtml(recFromBuilder())}</div></div></div>
  <div class="actionbar"><button type="button" class="btn primary" data-act="saveDoc">${B.editId ? 'Update' : 'Save'}</button><button type="button" class="btn" data-act="pdfBuilder">Download PDF</button><button type="button" class="btn ghost" data-act="newDoc">New document</button></div>`;
}
const refreshPreview = () => { const e = $('#bPreview'); if (e) e.innerHTML = docHtml(recFromBuilder()); };
const refreshItems = () => { const e = $('#bItems'); if (e) e.innerHTML = itemsHtml(); refreshPreview(); };

function saveDoc() {
  const name = B.name.trim();
  if (!name) return toast('Client name is required', 'err');
  if (!B.items.length) return toast('Add at least one item', 'err');
  const T = calc(B.items, B.gst, B.hide);
  const base = { date: B.date, client_name: name, client_phone: B.phone.trim(), client_address: B.addr.trim(), amount: T.grand, tax: T.gst, items: JSON.parse(JSON.stringify(B.items)), gst_rate: B.gst, hide_gst: B.hide, schedule: B.schedule.filter(r => r.Stage || r.Amount).map(r => ({ ...r })), terms: B.terms };
  if (B.type === 'FINAL BILL') base.due = builderDue();
  const kind = B.type === 'QUOTATION' ? 'quotations' : 'invoices';
  let rec = B.editId ? DB[kind].find(r => r.id === B.editId) : null;
  if (rec) {
    Object.assign(rec, base);
    if (kind === 'invoices') {
      DB.payments.filter(p => p.invoice_id === rec.id).forEach(p => { p.client_name = name; touch(p); });
      if (!rec.progress || !rec.progress.length) rec.progress = seedProgress(rec.items);
    }
    touch(rec);
  } else {
    rec = { id: nextId(B.type, B.date), type: B.type, ...base };
    if (kind === 'invoices') { rec.closed = false; rec.progress = seedProgress(base.items); rec.quotationId = B.fromQuote || null; }
    else rec.status = 'Open';
    touch(rec); DB[kind].push(rec); B.editId = rec.id;
  }
  commit();
  toast(`Saved ${rec.id}`, 'ok');
  const bn = $('#bBanner'); if (bn) bn.innerHTML = bannerHtml();
  const ab = $('.actionbar .primary'); if (ab) ab.textContent = 'Update';
  const ty = $('[data-b="type"]'); if (ty) ty.disabled = true;
  refreshPreview();
}

/* ---------- quotations ---------- */
const catSummary = rec => [...new Set(rec.items.flatMap(it => itemRows(it).map(r => r.cat)))].join(', ');
function quoteStatus(r) {
  if (r.status === 'Converted') return 'Converted';
  if (r.status === 'Declined') return 'Declined';
  const v = DB.settings.remind.quoteValidDays;
  return v > 0 && Remind.diff(r.date, todayStr()) >= v ? 'Expired' : 'Open';
}
function quoteList() {
  const q = UI.quoteQ.trim().toLowerCase();
  const list = [...DB.quotations].filter(r => !q || (r.client_name + ' ' + r.id).toLowerCase().includes(q)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (!list.length) return '<p class="muted">No quotations found.</p>';
  return list.map(r => `<div class="rec"><div class="rec-main"><b>${esc(r.client_name)}</b> <span class="muted">${esc(r.id)} · ${fmtDate(r.date)}</span><div class="small muted">${esc(catSummary(r))}</div></div>
    <div class="rec-amt">Rs. ${fmt(r.amount)}<br>${badge(quoteStatus(r))}${r.billId ? `<div class="small muted">${esc(r.billId)}</div>` : ''}</div>
    <div class="rec-act"><button class="btn sm" data-act="viewDoc" data-k="quotations" data-id="${esc(r.id)}">View</button><button class="btn sm" data-act="pdfDoc" data-k="quotations" data-id="${esc(r.id)}">PDF</button>
    <button class="btn sm" data-act="editDoc" data-k="quotations" data-id="${esc(r.id)}">Edit</button>
    ${r.status === 'Converted' ? `<button class="btn sm" data-act="openBill" data-id="${esc(r.billId)}">Open bill</button>`
      : r.status === 'Declined' ? `<button class="btn sm" data-act="quoteReopen" data-id="${esc(r.id)}">Reopen</button>`
        : `<button class="btn sm primary" data-act="convertQuote" data-id="${esc(r.id)}">Confirm as bill</button><button class="btn sm ghost" data-act="quoteDeclined" data-id="${esc(r.id)}">Declined</button>`}
    <button class="btn sm danger" data-act="delDoc" data-k="quotations" data-id="${esc(r.id)}">Delete</button></div></div>`).join('');
}
const viewQuotes = () => `<div class="toolbar"><h2>Quotations</h2><button class="btn primary" data-act="newQuote">+ New quotation</button></div>
  <div class="card"><input type="search" placeholder="Search client or number" value="${esc(UI.quoteQ)}" data-act-input="quoteQ"><div id="quoteList">${quoteList()}</div></div>`;

/* ---------- bills ---------- */
const isOverdue = (r, s) => s.pending > 0.5 && !r.closed && dueOf(r) < todayStr();
const dueCell = (r, s) => `${fmtDate(dueOf(r))}${isOverdue(r, s) ? ' <span class="badge bad">Overdue</span>' : ''}`;
function dueRowHtml(inv, s) {
  if (!(s.pending > 0.5) || inv.closed) return '';
  return `<div class="row wrap duerow"><label class="inline">Payment due <input type="date" value="${esc(dueOf(inv))}" data-act-change="billDue" data-id="${esc(inv.id)}"></label>${isOverdue(inv, s) ? '<span class="badge bad">Overdue</span>' : ''}<span class="muted small">Reminders follow this date.</span></div>`;
}
function billList() {
  const q = UI.billQ.trim().toLowerCase();
  const list = DB.invoices.filter(r => (!q || (r.client_name + ' ' + r.id).toLowerCase().includes(q)) && (UI.billFilter === 'all' || billState(r).status === UI.billFilter)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (!list.length) return '<p class="muted">No bills found.</p>';
  return `<div class="scroll-x"><table class="tbl click"><thead><tr><th>Bill</th><th>Date</th><th>Due</th><th>Client</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Pending</th><th>Status</th></tr></thead><tbody>
  ${list.map(r => { const s = billState(r); return `<tr data-act="openBill" data-id="${esc(r.id)}"><td>${esc(r.id)}</td><td>${fmtDate(r.date)}</td><td>${dueCell(r, s)}</td><td>${esc(r.client_name)}</td><td class="r">${fmt(r.amount)}</td><td class="r">${fmt(s.paid)}</td><td class="r">${fmt(s.pending)}</td><td>${badge(s.status)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
const viewBills = () => `<div class="toolbar"><h2>Bills and payments</h2><button class="btn primary" data-act="newBill">+ New bill</button></div>
  <div class="card"><div class="row wrap"><input type="search" placeholder="Search client or number" value="${esc(UI.billQ)}" data-act-input="billQ">
  <select data-act-change="billFilter">${[['all', 'All bills'], ['Unpaid', 'Unpaid'], ['Partly paid', 'Partly paid'], ['Paid', 'Paid']].map(o => `<option value="${o[0]}" ${UI.billFilter === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
  <div id="billList">${billList()}</div></div>`;

function showModal(html) {
  const m = $('#modal'); m.innerHTML = `<div class="modal-back" data-act="closeModalBack"><div class="modal" role="dialog" aria-modal="true"><button type="button" class="modal-x" data-act="closeModal" aria-label="Close">✕</button>${html}</div></div>`;
  m.hidden = false; document.body.classList.add('noscroll');
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; document.body.classList.remove('noscroll'); }

function billModal(id) {
  const inv = DB.invoices.find(i => i.id === id);
  if (!inv) return toast('Bill not found', 'err');
  const s = billState(inv);
  const pays = DB.payments.filter(p => p.invoice_id === id).sort((a, b) => a.date.localeCompare(b.date) || (a._u || 0) - (b._u || 0));
  showModal(`<h2>${esc(inv.id)} ${badge(s.status)}</h2><p><b>${esc(inv.client_name)}</b> <span class="muted">${esc(inv.client_phone || '')} · ${fmtDate(inv.date)}</span></p>
  <div class="kpis small"><div class="kpi"><span>Bill total</span><b>Rs. ${fmt(inv.amount)}</b></div><div class="kpi"><span>Received</span><b style="color:${COL.received}">Rs. ${fmt(s.paid)}</b></div><div class="kpi"><span>Pending</span><b style="color:${COL.pending}">Rs. ${fmt(s.pending)}</b></div></div>
  ${dueRowHtml(inv, s)}<h3>Payments</h3>${pays.length ? `<div class="scroll-x"><table class="tbl"><thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Ref</th><th class="r">Amount</th><th></th></tr></thead><tbody>${pays.map(p => `<tr><td>${esc(p.receiptNo || '-')}</td><td>${fmtDate(p.date)}</td><td>${esc(p.mode)}</td><td>${esc(p.note || '')}</td><td class="r">${fmt(p.amount)}</td><td class="nowrap"><button class="btn sm" data-act="receiptPdf" data-id="${esc(p.id)}">Receipt</button> <button class="icon" title="Delete payment" data-act="delPayment" data-id="${esc(p.id)}">✕</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No payments recorded yet.</p>'}
  ${s.pending > 0.5 && !inv.closed ? `<h3>Record a payment</h3><div class="grid4 payform" data-inv="${esc(id)}">
    <label>Amount<input id="payAmt" type="number" step="any" min="0" inputmode="decimal" value="${s.pending}"></label>
    <label>Date<input id="payDate" type="date" value="${todayStr()}"></label>
    <label>Mode<select id="payMode">${PAY_MODES.map(m => `<option>${m}</option>`).join('')}</select></label>
    <label>Reference<input id="payNote" placeholder="UPI ref / cheque no."></label></div>
    <button class="btn primary" data-act="addPayment" data-id="${esc(id)}">Save payment</button>` : ''}
  <div class="actions mt"><button class="btn" data-act="viewDoc" data-k="invoices" data-id="${esc(id)}">View bill</button><button class="btn" data-act="pdfDoc" data-k="invoices" data-id="${esc(id)}">Bill PDF</button><button class="btn" data-act="editDoc" data-k="invoices" data-id="${esc(id)}">Edit</button>
  <button class="btn" data-act="gotoProgress" data-id="${esc(id)}">Work progress</button><button class="btn ghost" data-act="toggleClose" data-id="${esc(id)}">${inv.closed ? 'Reopen bill' : 'Mark as settled'}</button><button class="btn danger" data-act="delDoc" data-k="invoices" data-id="${esc(id)}">Delete</button></div>`);
}

/* ---------- work progress ---------- */
function viewProgress() {
  let list = DB.invoices.filter(i => (i.progress || []).length || !i.progress);
  list.forEach(i => { if (!i.progress) i.progress = seedProgress(i.items); });
  const f = UI.progFilter;
  list = list.filter(i => f === 'all' ? true : f === 'done' ? overallProgress(i) >= 100 : (overallProgress(i) < 100 && !i.closed)).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="toolbar"><h2>Work progress</h2><select data-act-change="progFilter">${[['active', 'In progress'], ['done', 'Completed'], ['all', 'All projects']].map(o => `<option value="${o[0]}" ${f === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
  ${list.length ? list.map(i => { const o = overallProgress(i); return `<div class="card" id="pj-${esc(i.id)}"><div class="row between"><div><b>${esc(i.client_name)}</b> <span class="muted">${esc(i.id)} · ${fmtDate(i.date)}</span></div><div class="nowrap"><b>${o}%</b></div></div>${bar(o)}
    ${i.progress.map(s => `<div class="stage"><div class="st-title">${esc(s.title)}</div>
      <select data-act-change="stageF" data-inv="${esc(i.id)}" data-st="${esc(s.id)}" data-f="status">${STAGE_STATES.map(x => `<option ${s.status === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <label class="inline pct"><input type="number" min="0" max="100" value="${num(s.percent)}" data-act-change="stageF" data-inv="${esc(i.id)}" data-st="${esc(s.id)}" data-f="percent"> %</label>
      <input class="note" placeholder="Remarks" value="${esc(s.note || '')}" data-act-change="stageF" data-inv="${esc(i.id)}" data-st="${esc(s.id)}" data-f="note">
      <button class="icon" title="Remove stage" data-act="delStage" data-inv="${esc(i.id)}" data-st="${esc(s.id)}">✕</button></div>`).join('')}
    <div class="actions mt"><button class="btn sm" data-act="addStage" data-id="${esc(i.id)}">+ Add stage</button><button class="btn sm primary" data-act="progressPdf" data-id="${esc(i.id)}">Progress report (PDF)</button><button class="btn sm ghost" data-act="openBill" data-id="${esc(i.id)}">Open bill</button></div></div>`; }).join('') : '<div class="card"><p class="muted">No projects here yet. Progress stages are created automatically from the work categories when you save a bill.</p></div>'}`;
}

/* ---------- settings ---------- */
function remindSettingsHtml() {
  const R = DB.settings.remind;
  const fld = (k, label, hint) => `<label>${label}<input type="number" min="0" step="1" inputmode="numeric" data-s="remind.${k}" value="${esc(R[k])}"><span class="small muted">${hint}</span></label>`;
  const supported = Notifier.supported(), perm = supported ? Notification.permission : 'unsupported';
  const dev = !supported ? '<p class="muted small">This browser cannot show device notifications. The bell and the Reminders screen still work.</p>'
    : Notifier.on() ? '<p>Device notifications are <b>on</b> for this device.</p><div class="actions"><button class="btn" data-act="notifyTest">Send a test</button><button class="btn ghost" data-act="notifyOff">Turn off</button></div>'
      : perm === 'denied' ? '<div class="alert bad">Notifications are blocked for this site. Allow them in the browser or phone settings, then return here.</div>'
        : '<button class="btn primary" data-act="notifyOn">Turn on device notifications</button>';
  return `<div class="card"><h3>Reminders</h3>
  <label class="chk"><input type="checkbox" data-s="remind.enabled" ${R.enabled ? 'checked' : ''}> Reminders on</label>
  <div class="grid2">${fld('creditDays', 'Payment due after (days)', 'Used when a bill has no due date of its own')}${fld('billLeadDays', 'Remind before the due date (days)', '0 = from the due date only')}${fld('quoteFollowDays', 'Quotation follow-up after (days)', '0 = no follow-up reminders')}${fld('quoteValidDays', 'Quotation expires after (days)', '0 = never expires')}</div>
  <h3>This device</h3>${dev}
  <p class="muted small">A notification appears at most once a day, and only when something needs action. It shows when the app is opened, and on Android Chrome also in the background roughly once a day. On iPhone and iPad it needs the app added to the Home Screen (iOS 16.4 or newer) and shows when the app is opened. For an alert that is guaranteed while the app is closed, use <b>Add to calendar</b> on a reminder.</p></div>`;
}
const catalogToText = c => Object.entries(c).map(([k, v]) => `${k}: ${v.join('; ')}`).join('\n');
function textToCatalog(t) {
  const out = {};
  t.split('\n').forEach(l => { const i = l.indexOf(':'); if (i < 1) return; const k = l.slice(0, i).trim(); const v = l.slice(i + 1).split(';').map(x => x.trim()).filter(Boolean); if (k && v.length) out[k] = v; });
  return out;
}
let DEFERRED_INSTALL = null;
function viewSettings() {
  const S = DB.settings;
  const inp = (path, label, ph = '') => { const [a, b] = path.split('.'); return `<label>${label}<input data-s="${path}" value="${esc(S[a][b])}" placeholder="${esc(ph)}"></label>`; };
  const syncCard = !Sync.enabled()
    ? `<p>Google Drive backup is <b>not set up yet</b>, so data lives on this device only. Follow the setup guide (SETUP.md) to switch it on; it takes about 10 minutes and is free.</p>`
    : Sync.connected() ? `<p>Connected as <b>${esc(Sync.email || 'Google account')}</b>. Changes are saved to a file in your Google Drive and shared between your devices. A dated backup is kept daily (last ${CFG.BACKUP_KEEP}).</p><div class="actions"><button class="btn primary" data-act="syncNow">Sync now</button><button class="btn" data-act="listBackups">Drive backups</button><button class="btn ghost" data-act="disconnect">Disconnect</button></div><div id="driveBackups"></div>`
      : `<p>Sign in with Google to keep your data safe in Drive and use it on all your devices.</p><button class="btn primary" data-act="connect">Connect Google Drive</button>`;
  return `<div class="toolbar"><h2>Settings</h2></div>
  ${DB.demo ? `<div class="alert info">Demo mode is on. This sample data is not synced. <button class="btn sm" data-act="exitDemo">Exit demo</button></div>` : ''}
  <div class="grid2">
  <div class="card"><h3>Company (printed on documents)</h3>${inp('company.name', 'Name')}${inp('company.address', 'Address')}${inp('company.phone', 'Phone')}${inp('company.gstin', 'GSTIN')}</div>
  <div class="card"><h3>Bank details</h3>${inp('bank.bank', 'Bank')}${inp('bank.ac', 'Account number')}${inp('bank.ifsc', 'IFSC')}${inp('bank.name', 'Account name')}</div>
  <div class="card"><h3>Logo and signature</h3>
    <div class="imgrow">${S.logo ? `<img class="thumb" src="${S.logo}" alt="logo">` : '<span class="muted">No logo</span>'}<label class="btn sm">Upload logo<input type="file" accept="image/*" hidden data-act-change="logoFile"></label>${S.logo ? '<button class="btn sm ghost" data-act="clearLogo">Remove</button>' : ''}</div>
    <div class="imgrow">${S.signature ? `<img class="thumb" src="${S.signature}" alt="signature">` : '<span class="muted">No signature</span>'}<label class="btn sm">Upload signature<input type="file" accept="image/*" hidden data-act-change="signFile"></label>${S.signature ? '<button class="btn sm ghost" data-act="clearSign">Remove</button>' : ''}</div></div>
  <div class="card"><h3>Defaults</h3><label>Default GST<select data-s="gst">${Object.keys(GST_RATES).map(g => `<option ${S.gst === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
    <label>Default terms<textarea data-s="terms" rows="6">${esc(S.terms)}</textarea></label></div></div>
  <div class="card"><h3>Work catalogue</h3><p class="muted small">One category per line: <code>Category: item one; item two; item three</code></p><textarea rows="8" data-act-change="catalog">${esc(catalogToText(S.catalog))}</textarea></div>
  ${remindSettingsHtml()}
  <div class="card"><h3>Google Drive sync and backup</h3>${syncCard}</div>
  <div class="card"><h3>Backup file</h3><p class="muted small">Download a copy of all data, or restore from one.</p><div class="actions"><button class="btn" data-act="backupDownload">Download backup (.json)</button><label class="btn">Restore from file<input type="file" accept=".json,application/json" hidden data-act-change="restoreFile"></label></div></div>
  <div class="card"><h3>Install on your phone or tablet</h3>${DEFERRED_INSTALL ? '<button class="btn primary" data-act="install">Install app</button>' : ''}<p class="small">Android (Chrome): open the menu and choose <b>Install app</b> or <b>Add to Home screen</b>.<br>iPhone / iPad (Safari): tap <b>Share</b>, then <b>Add to Home Screen</b>.</p></div>
  <div class="card"><h3>Demo and reset</h3><div class="actions">${DB.demo ? '<button class="btn" data-act="exitDemo">Exit demo and restore my data</button>' : '<button class="btn" data-act="loadDemo">Load demo data</button>'}${DB.demo ? '' : '<button class="btn danger" data-act="resetAll">Delete all bills, quotations and payments</button>'}</div></div>
  <p class="muted center small">${esc(APP_NAME)} · Built by ${esc(APP_COMPANY)}</p>`;
}

/* ---------- demo data ---------- */
function demoDb() {
  let seed = 42; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const d = emptyDb(); d.demo = true;
  d.settings.company = { name: 'AD STRUCTURAL ENGINEER (DEMO)', address: 'MP Nagar, Bhopal, M.P. (462011)', phone: '+91-98000-00000', gstin: '23ABCDE1234F1Z5' };
  d.settings.bank = { bank: 'DEMO BANK', ac: '0000000000', ifsc: 'DEMO0000001', name: 'AD STRUCTURAL ENGINEER (DEMO)' };
  d.settings._u = Date.now();
  const clients = [['Rajesh Verma', '98260 11122', 'Arera Colony, Bhopal'], ['Sunita Agrawal', '94250 33445', 'Kolar Road, Bhopal'], ['Mohit Jain', '99770 55667', 'Shahpura, Bhopal'], ['Anita Sharma', '98930 77889', 'Bawadiya Kalan, Bhopal'], ['Deepak Tiwari', '97550 99001', 'Govindpura, Bhopal'], ['Farhan Khan', '93000 22334', 'Old City, Bhopal'], ['Kavita Singh', '94240 44556', 'Ayodhya Bypass, Bhopal'], ['Rohit Malviya', '98270 66778', 'Hoshangabad Road, Bhopal']];
  const cats = Object.keys(d.settings.catalog);
  const now = new Date(), today = todayStr();
  const mk = (mb, day) => { const dt = new Date(now.getFullYear(), now.getMonth() - mb, day); let s = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`; return s > today ? today : s; };
  const addDays = (s, n) => { const dt = new Date(s + 'T00:00:00'); dt.setDate(dt.getDate() + n); const r = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`; return r > today ? today : r; };
  const cnt = {}; const nid = (p, date) => { const y = date.slice(0, 4), k = p + y; cnt[k] = (cnt[k] || 0) + 1; return `${p}-${y}-${String(cnt[k]).padStart(3, '0')}`; };
  const makeItems = () => {
    const n = 1 + Math.floor(rnd() * 2), items = [];
    for (let k = 0; k < n; k++) {
      const chosen = rnd() > 0.55 ? [pick(cats), pick(cats)].filter((c, i, a) => a.indexOf(c) === i) : [pick(cats)];
      const rows = chosen.map(c => ({ cat: c, desc: d.settings.catalog[c].slice(0, 2 + Math.floor(rnd() * 3)).join(', ') }));
      items.push({ category: rows.map(r => r.cat).join('\n'), desc: rows.length > 1 ? rows.map(r => `${r.cat} (${r.desc})`).join('\n') : rows[0].desc, unit: 'Sq.Ft', qty: 800 + Math.floor(rnd() * 3700), rate: 12 + Math.floor(rnd() * 48), merged_rows: rows });
    }
    return items;
  };
  const base = (id, type, date, c, items) => { const T = calc(items, '18%', false); return { id, type, date, client_name: c[0], client_phone: c[1], client_address: c[2], amount: T.grand, tax: T.gst, items, gst_rate: '18%', hide_gst: false, schedule: [], terms: DEFAULT_TERMS, _u: Date.now() }; };
  const invs = [];
  for (let i = 0; i < 16; i++) {
    const mb = 15 - i, c = clients[i % clients.length], date = mk(mb, 3 + Math.floor(rnd() * 22));
    const items = makeItems(), inv = base(nid('INV', date), 'FINAL BILL', date, c, items);
    inv.closed = false; inv.progress = seedProgress(items); inv.quotationId = null;
    const age = mb; inv.progress.forEach(s => { if (age >= 4) { s.status = 'Completed'; s.percent = 100; } else { const r = rnd(); if (r > 0.66) { s.status = 'Completed'; s.percent = 100; } else if (r > 0.25) { s.status = 'In progress'; s.percent = 20 + Math.floor(rnd() * 6) * 10; } } s.updated = addDays(date, 14); });
    const pat = [0, 1, 0, 1, 4, 0, 1, 0, 4, 0, 1, 2, 2, 3, 4, 3][i], add = (frac, off, mode, note) => { const amt = r2(inv.amount * frac); const pd = addDays(date, off); d.payments.push({ id: 'PAY-' + uid() + i + off, invoice_id: inv.id, client_name: inv.client_name, invoice_date: date, amount: amt, date: pd, mode, note: note || '', receiptNo: nid('REC', pd), _u: Date.now() }); };
    if (pat === 0) add(1, 12, pick(['UPI', 'Transfer']), 'Full payment');
    else if (pat === 1) { add(0.5, 3, 'UPI', 'Advance'); add(0.5, 40, 'Transfer', 'Balance'); }
    else if (pat === 2) add(0.4, 5, 'Cheque', 'Advance');
    else if (pat === 4) { add(0.3, 2, 'Cash', 'Advance'); add(0.7, 30, 'UPI', 'Balance'); }
    invs.push(inv);
  }
  invs.forEach(i => d.invoices.push(i));
  const T0 = todayStr(); invs[11].due = Remind.addDays(T0, -38); invs[12].due = Remind.addDays(T0, -4); invs[13].due = Remind.addDays(T0, 2); invs[15].due = Remind.addDays(T0, 9);
  // quotations: two converted to the latest bills, three still open
  [invs[14], invs[15]].forEach(inv => { const qd = addDays(inv.date, -6); const q = base(nid('QUOT', qd), 'QUOTATION', qd, [inv.client_name, inv.client_phone, inv.client_address], JSON.parse(JSON.stringify(inv.items))); q.status = 'Converted'; q.billId = inv.id; inv.quotationId = q.id; d.quotations.push(q); });
  for (let i = 0; i < 3; i++) { const qd = mk(i, 5 + i * 6), c = clients[(i + 3) % clients.length]; const q = base(nid('QUOT', qd), 'QUOTATION', qd, c, makeItems()); q.status = 'Open'; d.quotations.push(q); }
  return d;
}
function loadDemo() {
  if (DB.demo) return;
  if (DB.invoices.length || DB.quotations.length || DB.payments.length || DB.settings.company.name) { try { localStorage.setItem(LS_PREDEMO, JSON.stringify(DB)); } catch (_) { } }
  else localStorage.removeItem(LS_PREDEMO);
  const keepLogo = DB.settings.logo; DB = demoDb(); DB.settings.logo = keepLogo || null; saveLocal(); B = newBuilder(); Sync.setStatus('demo'); render(false); toast('Demo data loaded. Nothing is synced in demo mode.');
}
function exitDemo() {
  let back = null;
  try { back = JSON.parse(localStorage.getItem(LS_PREDEMO)); } catch (_) { }
  DB = back && isValidDb(back) ? normalizeDb(back) : emptyDb(); DB.demo = false;
  localStorage.removeItem(LS_PREDEMO); saveLocal(); B = newBuilder(); loadDefaultLogo();
  Sync.setStatus(Sync.connected() ? 'pending' : 'local'); render(false);
  if (Sync.connected()) Sync.syncNow();
  toast('Demo closed.');
}

/* ---------- actions ---------- */
const findRec = (k, id) => DB[k].find(r => r.id === id);
const goto = v => { location.hash = '#/' + v; };
function openDocPreview(k, id) {
  const rec = findRec(k, id); if (!rec) return;
  showModal(`<div class="actions mt"><button class="btn primary" data-act="pdfDoc" data-k="${k}" data-id="${esc(id)}">Download PDF</button></div>${docHtml(rec)}`);
}
async function pdfFor(k, id) {
  const rec = findRec(k, id); if (!rec) return;
  try { const doc = await PDFX.bill(rec, DB.settings, DB.payments); savePdf(doc, `${fileSafe(rec.id)}_${fileSafe(rec.client_name)}.pdf`); }
  catch (e) { console.error(e); toast('Could not create the PDF: ' + e.message, 'err'); }
}
function editDoc(k, id) {
  const r = findRec(k, id); if (!r) return;
  B = { ...newBuilder(), editId: r.id, type: r.type, date: r.date, gst: r.gst_rate || '18%', hide: !!r.hide_gst, due: r.due || '', name: r.client_name, phone: r.client_phone || '', addr: r.client_address || '', items: JSON.parse(JSON.stringify(r.items)), schedule: JSON.parse(JSON.stringify(r.schedule || [])), terms: r.terms || DB.settings.terms };
  closeModal(); goto('builder');
}
function convertQuoteCore(id) {
  const q = findRec('quotations', id); if (!q || q.status === 'Converted') return null;
  const date = todayStr();
  const inv = { ...JSON.parse(JSON.stringify(q)), id: nextId('FINAL BILL', date), type: 'FINAL BILL', date, closed: false, quotationId: q.id };
  delete inv.status; delete inv.billId; delete inv.snooze; inv.due = Remind.addDays(date, DB.settings.remind.creditDays); inv.progress = seedProgress(inv.items); touch(inv);
  DB.invoices.push(inv); q.status = 'Converted'; q.billId = inv.id; touch(q); commit();
  return inv;
}
function convertQuote(id) {
  const q = findRec('quotations', id); if (!q || q.status === 'Converted') return;
  if (!confirm(`Confirm ${q.id} as a bill for ${q.client_name}? The quotation is kept and marked as converted.`)) return;
  const inv = convertQuoteCore(id); if (!inv) return;
  toast(`Created ${inv.id}`, 'ok'); goto('bills'); setTimeout(() => billModal(inv.id), 50);
}
function deleteDoc(k, id) {
  const r = findRec(k, id); if (!r) return;
  const n = k === 'invoices' ? DB.payments.filter(p => p.invoice_id === id).length : 0;
  if (!confirm(`Delete ${r.id} (${r.client_name})?${n ? `\nThis also deletes ${n} payment(s) recorded against it.` : ''}\nThis cannot be undone.`)) return;
  if (k === 'invoices') {
    DB.payments.filter(p => p.invoice_id === id).forEach(p => removeRec('payments', p.id));
    DB.quotations.filter(q => q.billId === id).forEach(q => { q.status = 'Open'; q.billId = null; touch(q); });
  }
  removeRec(k, id); if (B.editId === id) B = newBuilder();
  commit(); closeModal(); render(false); toast('Deleted');
}
function addPayment(id) {
  const inv = findRec('invoices', id); if (!inv) return;
  const s = billState(inv), amt = r2(num($('#payAmt').value)), date = $('#payDate').value || todayStr();
  if (!(amt > 0)) return toast('Enter the amount received', 'err');
  if (amt > s.pending + 0.5) return toast(`Amount is more than the pending Rs. ${fmt(s.pending)}`, 'err');
  const p = { id: 'PAY-' + uid(), invoice_id: id, client_name: inv.client_name, invoice_date: inv.date, amount: amt, date, mode: $('#payMode').value, note: $('#payNote').value.trim(), receiptNo: nextReceiptNo(date) };
  touch(p); DB.payments.push(p); commit(); billModal(id); render(false); toast(`Payment saved. Receipt ${p.receiptNo} is ready.`, 'ok');
}
function setStage(invId, stId, field, val) {
  const inv = findRec('invoices', invId); if (!inv) return;
  const s = (inv.progress || []).find(x => x.id === stId); if (!s) return;
  if (field === 'percent') { s.percent = Math.max(0, Math.min(100, Math.round(num(val)))); if (s.percent === 100) s.status = 'Completed'; else if (s.percent > 0 && s.status === 'Not started') s.status = 'In progress'; else if (s.percent < 100 && s.status === 'Completed') s.status = 'In progress'; }
  else if (field === 'status') { s.status = val; if (val === 'Completed') s.percent = 100; else if (val === 'Not started') s.percent = 0; else if (val === 'In progress' && s.percent === 0) s.percent = 10; }
  else s[field] = val;
  s.updated = todayStr(); touch(inv); commit(); render(false);
}

const ACT = {
  nav: el => goto(el.dataset.v),
  closeModal: () => closeModal(),
  closeModalBack: (el, e) => { if (e.target === el) closeModal(); },
  loadDemo, exitDemo,
  resetAll: () => {
    if (prompt('This deletes ALL bills, quotations and payments (settings stay). Type DELETE to confirm.') !== 'DELETE') return;
    const now = Date.now(); ['quotations', 'invoices', 'payments'].forEach(k => { DB[k].forEach(r => { DB.tomb[r.id] = now; }); DB[k] = []; });
    B = newBuilder(); commit(); render(false); toast('All records deleted');
  },
  toggleCat: el => { const c = Object.keys(DB.settings.catalog)[+el.dataset.ci]; if (B.sel[c]) delete B.sel[c]; else B.sel[c] = new Set(DB.settings.catalog[c]); $('#bAdder').innerHTML = adderHtml(); },
  addItem: () => {
    const cat = DB.settings.catalog, rows = [];
    Object.keys(B.sel).forEach(c => { if (!cat[c]) return; const ds = cat[c].filter(x => B.sel[c].has(x)); if (ds.length) rows.push({ cat: c, desc: ds.join(', ') }); });
    const cust = String(B.cust || '').trim();
    if (!rows.length && !cust) return toast('Select some work or type a custom description', 'err');
    if (!(num(B.qty) > 0)) return toast('Quantity must be more than zero', 'err');
    if (cust) { if (rows.length === 1) rows[0].desc += ', ' + cust; else rows.push({ cat: 'Additional', desc: cust }); }
    B.items.push({ category: rows.map(r => r.cat).join('\n'), desc: rows.length > 1 ? rows.map(r => `${r.cat} (${r.desc})`).join('\n') : rows[0].desc, unit: B.unit, qty: num(B.qty), rate: num(B.rate), merged_rows: rows });
    B.sel = {}; B.cust = ''; B.qty = 1; B.rate = 0;
    $('#bAdder').innerHTML = adderHtml(); refreshItems(); toast('Item added');
  },
  delItem: el => { B.items.splice(+el.dataset.i, 1); refreshItems(); },
  addSched: () => { B.schedule.push({ Stage: '', Amount: '', Date: '' }); $('#bSched').innerHTML = schedHtml(); },
  delSched: el => { B.schedule.splice(+el.dataset.i, 1); $('#bSched').innerHTML = schedHtml(); refreshPreview(); },
  saveDoc,
  pdfBuilder: async () => {
    if (!B.name.trim() || !B.items.length) return toast('Enter the client name and add items first', 'err');
    try { const doc = await PDFX.bill(recFromBuilder(), DB.settings, DB.payments); savePdf(doc, `${fileSafe(B.editId || 'draft')}_${fileSafe(B.name)}.pdf`); }
    catch (e) { console.error(e); toast('Could not create the PDF: ' + e.message, 'err'); }
  },
  newDoc: () => { B = newBuilder(); render(false); },
  newQuote: () => { B = newBuilder(); B.type = 'QUOTATION'; goto('builder'); render(false); },
  newBill: () => { B = newBuilder(); B.type = 'FINAL BILL'; goto('builder'); render(false); },
  viewDoc: el => openDocPreview(el.dataset.k, el.dataset.id),
  pdfDoc: el => pdfFor(el.dataset.k, el.dataset.id),
  editDoc: el => editDoc(el.dataset.k, el.dataset.id),
  convertQuote: el => convertQuote(el.dataset.id),
  delDoc: el => deleteDoc(el.dataset.k, el.dataset.id),
  openBill: el => billModal(el.dataset.id),
  addPayment: el => addPayment(el.dataset.id),
  receiptPdf: async el => {
    const p = DB.payments.find(x => x.id === el.dataset.id); if (!p) return;
    try { const doc = await PDFX.receipt(p, findRec('invoices', p.invoice_id), DB.settings); savePdf(doc, `${fileSafe(p.receiptNo || 'receipt')}_${fileSafe(p.client_name)}.pdf`); }
    catch (e) { console.error(e); toast('Could not create the receipt: ' + e.message, 'err'); }
  },
  delPayment: el => {
    const p = DB.payments.find(x => x.id === el.dataset.id); if (!p) return;
    if (!confirm(`Delete payment of Rs. ${fmt(p.amount)} (${p.receiptNo || p.id})?`)) return;
    removeRec('payments', p.id); commit(); billModal(p.invoice_id); render(false);
  },
  toggleClose: el => { const i = findRec('invoices', el.dataset.id); if (!i) return; i.closed = !i.closed; touch(i); commit(); billModal(i.id); render(false); },
  gotoProgress: el => { closeModal(); UI.progFilter = 'all'; goto('progress'); setTimeout(() => { const e = document.getElementById('pj-' + el.dataset.id); if (e) e.scrollIntoView({ block: 'start' }); }, 80); },
  addStage: el => { const t = prompt('Name of the new work stage'); if (!t || !t.trim()) return; const i = findRec('invoices', el.dataset.id); if (!i) return; (i.progress = i.progress || []).push({ id: uid(), title: t.trim(), status: 'Not started', percent: 0, note: '', updated: todayStr() }); touch(i); commit(); render(false); },
  delStage: el => { const i = findRec('invoices', el.dataset.inv); if (!i || !confirm('Remove this stage?')) return; i.progress = i.progress.filter(s => s.id !== el.dataset.st); touch(i); commit(); render(false); },
  progressPdf: async el => {
    const i = findRec('invoices', el.dataset.id); if (!i) return;
    try { const doc = await PDFX.progress(i, DB.settings); savePdf(doc, `Progress_${fileSafe(i.id)}_${fileSafe(i.client_name)}.pdf`); } catch (e) { console.error(e); toast('Could not create the report: ' + e.message, 'err'); }
  },
  stmtPdf: async () => {
    if (!UI.repClient) return toast('Choose a client first', 'err');
    try { const doc = await PDFX.statement(UI.repClient, DB.settings); savePdf(doc, `Statement_${fileSafe(UI.repClient)}.pdf`); } catch (e) { console.error(e); toast('Could not create the statement: ' + e.message, 'err'); }
  },
  summaryPdf: async () => {
    try { const doc = await PDFX.summary(buildReport(periodRange(UI.repPreset)), DB.settings); savePdf(doc, `Summary_${todayStr()}.pdf`); } catch (e) { console.error(e); toast('Could not create the summary: ' + e.message, 'err'); }
  },
  xlsx: el => { try { exportExcel(el.dataset.all === '1'); } catch (e) { console.error(e); toast('Excel export failed: ' + e.message, 'err'); } },
  csv: el => exportCsv(el.dataset.k),
  connect: async () => { try { await Sync.connect(true); render(false); toast('Connected to Google Drive', 'ok'); } catch (e) { toast(e.message, 'err'); render(false); } },
  disconnect: () => { if (confirm('Disconnect from Google Drive? Your data stays on this device.')) { Sync.disconnect(); render(false); } },
  syncNow: async () => { await Sync.syncNow(); render(false); },
  backupDownload: () => downloadBlob(new Blob([JSON.stringify(DB, null, 1)], { type: 'application/json' }), `AD-Billing-backup_${todayStr()}.json`),
  listBackups: async () => {
    const box = $('#driveBackups'); box.innerHTML = '<p class="muted">Loading...</p>';
    try { const l = await Sync.listBackups(); box.innerHTML = l.length ? `<table class="tbl"><tbody>${l.map(f => `<tr><td>${esc(f.name)}</td><td class="r"><button class="btn sm" data-act="restoreDrive" data-fid="${esc(f.id)}">Restore</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No backups yet. The first one is made on the next sync.</p>'; }
    catch (e) { box.innerHTML = `<p class="alert bad">${esc(e.message)}</p>`; }
  },
  restoreDrive: async el => {
    if (!confirm('Replace ALL current data with this backup?')) return;
    try { await restoreFromObject(await Sync.download(el.dataset.fid)); } catch (e) { toast('Restore failed: ' + e.message, 'err'); }
  },
  remSnooze: el => {
    const r = findRec(el.dataset.k, el.dataset.id); if (!r) return;
    const R = DB.settings.remind, kind = el.dataset.kind;
    const days = kind === 'qfollow' ? (R.quoteFollowDays || 7) : kind === 'qexpired' ? 7 : 2;
    r.snooze = Remind.addDays(todayStr(), days); touch(r); commit(); render(false); toast(`Reminder paused for ${days} days`);
  },
  quoteDeclined: el => { const q = findRec('quotations', el.dataset.id); if (!q) return; if (!confirm(`Mark ${q.id} (${q.client_name}) as declined by the client?`)) return; q.status = 'Declined'; touch(q); commit(); render(false); toast('Marked as declined'); },
  quoteReopen: el => { const q = findRec('quotations', el.dataset.id); if (!q) return; q.status = 'Open'; q.snooze = ''; touch(q); commit(); render(false); toast('Quotation reopened'); },
  remCal: el => { const it = currentReminders().find(x => x.key === el.dataset.key); if (it) window.open(calendarUrl(it), '_blank', 'noopener'); },
  notifyOn: async () => { const ok = await Notifier.enable(); render(false); toast(ok ? 'Device notifications are on' : 'Notifications were not allowed', ok ? 'ok' : 'err'); },
  notifyOff: async () => { await Notifier.disable(); render(false); toast('Device notifications turned off'); },
  notifyTest: async () => { try { await Notifier.test(); toast('Test notification sent'); } catch (e) { toast('Could not show a notification: ' + e.message, 'err'); } },
  clearLogo: () => { DB.settings.logo = null; touch(DB.settings); commit(); render(false); },
  clearSign: () => { DB.settings.signature = null; touch(DB.settings); commit(); render(false); },
  install: async () => { if (!DEFERRED_INSTALL) return; DEFERRED_INSTALL.prompt(); await DEFERRED_INSTALL.userChoice; DEFERRED_INSTALL = null; render(false); }
};
async function restoreFromObject(obj) {
  if (!isValidDb(obj)) throw new Error('This is not an AD Billing backup file');
  const nd = normalizeDb(obj); nd.demo = false; nd.tomb = {};
  const now = Date.now(); ['quotations', 'invoices', 'payments'].forEach(k => nd[k].forEach(r => { r._u = now; })); nd.settings._u = now;
  DB = nd; B = newBuilder(); saveLocal();
  if (Sync.ready) { try { await Sync.overwriteRemote(); } catch (_) { } }
  commit(); render(false); toast('Backup restored', 'ok');
}

/* change / input handlers */
const CHG = {
  dashYear: el => { UI.year = +el.value; render(false); },
  repPreset: el => { UI.repPreset = el.value; render(false); },
  repFrom: el => { UI.repFrom = el.value; render(false); },
  repTo: el => { UI.repTo = el.value; render(false); },
  repClient: el => { UI.repClient = el.value; },
  billFilter: el => { UI.billFilter = el.value; $('#billList').innerHTML = billList(); },
  progFilter: el => { UI.progFilter = el.value; render(false); },
  toggleDesc: el => { const c = Object.keys(DB.settings.catalog)[+el.dataset.ci], d = DB.settings.catalog[c][+el.dataset.di]; if (el.checked) B.sel[c].add(d); else B.sel[c].delete(d); },
  itemF: el => { const it = B.items[+el.dataset.i]; if (!it) return; const f = el.dataset.f; it[f] = f === 'unit' ? el.value : Math.max(0, num(el.value)); refreshItems(); },
  billDue: el => { const i = findRec('invoices', el.dataset.id); if (!i || !el.value) return; i.due = el.value; touch(i); commit(); billModal(i.id); render(false); toast('Due date saved', 'ok'); },
  stageF: el => setStage(el.dataset.inv, el.dataset.st, el.dataset.f, el.value),
  catalog: el => { const c = textToCatalog(el.value); if (!Object.keys(c).length) return toast('Catalogue not changed: use lines like  Category: item; item', 'err'); DB.settings.catalog = c; touch(DB.settings); commit(); toast('Catalogue saved', 'ok'); },
  logoFile: async el => { try { if (el.files[0]) { DB.settings.logo = await fileToDataUrl(el.files[0], 700); touch(DB.settings); commit(); render(false); } } catch (e) { toast(e.message, 'err'); } },
  signFile: async el => { try { if (el.files[0]) { DB.settings.signature = await fileToDataUrl(el.files[0], 500); touch(DB.settings); commit(); render(false); } } catch (e) { toast(e.message, 'err'); } },
  restoreFile: async el => {
    const f = el.files[0]; if (!f) return;
    try { const obj = JSON.parse(await f.text()); if (!isValidDb(obj)) throw new Error('This is not an AD Billing backup file'); if (!confirm('Replace ALL current data with this backup file?')) { el.value = ''; return; } await restoreFromObject(obj); }
    catch (e) { toast('Restore failed: ' + e.message, 'err'); }
    el.value = '';
  }
};
const INP = {
  quoteQ: el => { UI.quoteQ = el.value; $('#quoteList').innerHTML = quoteList(); },
  billQ: el => { UI.billQ = el.value; $('#billList').innerHTML = billList(); }
};
function onBind(e) {
  const el = e.target;
  if (el.dataset.b) {
    const k = el.dataset.b; B[k] = el.type === 'checkbox' ? el.checked : el.value;
    if (k === 'type') { render(false); return; }
    if (['name', 'phone', 'addr', 'terms', 'date', 'due', 'gst', 'hide'].includes(k)) { if (k === 'gst' || k === 'hide') refreshItems(); else refreshPreview(); }
    if (k === 'date' || k === 'due') { const h = $('#dueHint'); if (h) h.textContent = dueHintText(); }
    if (k === 'name' && e.type === 'change') {
      const r = clientNames().get(B.name);
      if (r && !B.phone && !B.addr) { B.phone = r.client_phone || ''; B.addr = r.client_address || ''; const p = $('[data-b="phone"]'), a = $('[data-b="addr"]'); if (p) p.value = B.phone; if (a) a.value = B.addr; refreshPreview(); }
    }
  } else if (el.dataset.sched !== undefined) {
    B.schedule[+el.dataset.sched][el.dataset.f] = el.value; refreshPreview();
  } else if (el.dataset.s) {
    if (e.type !== 'change') return;
    const [a, b] = el.dataset.s.split('.');
    const v = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, Math.round(num(el.value))) : el.value;
    if (b) DB.settings[a][b] = v; else DB.settings[a] = v;
    touch(DB.settings); commit(); toast('Saved', 'ok'); if (a === 'remind') renderBell();
  }
}

/* ---------- shell, routing, start-up ---------- */
const VIEWS = { dashboard: viewDashboard, reminders: viewReminders, builder: viewBuilder, quotes: viewQuotes, bills: viewBills, progress: viewProgress, reports: viewReports, settings: viewSettings, sahayak: viewSahayak };
const NAV = [['dashboard', '📊', 'Dashboard'], ['builder', '✏️', 'New'], ['quotes', '📝', 'Quotes'], ['bills', '🧾', 'Bills'], ['progress', '🏗️', 'Progress'], ['reports', '📈', 'Reports'], ['sahayak', '🤖', 'Sahayak'], ['settings', '⚙️', 'Settings']];
const currentView = () => { const v = (location.hash.replace(/^#\/?/, '') || 'dashboard'); return VIEWS[v] ? v : 'dashboard'; };

function renderSync() {
  const el = $('#syncStatus'); if (!el) return;
  const s = DB.demo ? 'demo' : Sync.status;
  const map = { local: Sync.enabled() ? ['Not connected', 'warn'] : ['Saved on this device', ''], demo: ['Demo mode', 'info'], syncing: ['Syncing...', 'info'], pending: ['Saving...', 'info'], synced: ['Synced ' + (Sync.detail || ''), 'ok'], offline: ['Offline, will sync', 'warn'], reconnect: ['Tap to reconnect', 'warn'], error: ['Sync problem', 'bad'] };
  const [txt, cls] = map[s] || map.local;
  el.className = 'sync ' + cls; el.textContent = txt; el.title = Sync.detail || '';
  el.dataset.mode = s;
}
function renderBrand() {
  const l = $('#brandLogo'); if (!l) return;
  if (DB.settings.logo) { l.src = DB.settings.logo; l.hidden = false; } else l.hidden = true;
  const t = $('#brandName'); if (t) t.textContent = DB.settings.company.name || APP_NAME;
}
function renderBell() {
  const n = currentReminders().length;
  const b = $('#bellN'); if (b) b.textContent = n ? (n > 99 ? '99+' : String(n)) : '';
  const bell = $('#bell'); if (bell) { bell.classList.toggle('has', n > 0); bell.setAttribute('aria-label', n ? `Reminders, ${n} need attention` : 'Reminders'); }
}

/* device notifications: the page publishes the facts, the service worker decides and shows (once a day) */
const Notifier = {
  supported() { return 'Notification' in window && 'serviceWorker' in navigator && location.protocol.startsWith('http'); },
  on() { return this.supported() && Notification.permission === 'granted' && localStorage.getItem('adb_notify') === '1'; },
  facts() { const f = remindFacts(); f.notify = this.on() && !DB.demo; return f; },
  async reg() { if (!('serviceWorker' in navigator)) return null; try { return await navigator.serviceWorker.ready; } catch (_) { return null; } },
  async publish(check) {
    try {
      if (!('caches' in window)) return;
      const c = await caches.open('adb-remind');
      await c.put('facts.json', new Response(JSON.stringify(this.facts()), { headers: { 'Content-Type': 'application/json' } }));
      if (check && this.on() && !DB.demo) { const r = await this.reg(); if (r && r.active) r.active.postMessage({ type: 'check' }); }
    } catch (_) { }
  },
  async periodic(on) {
    try { const r = await this.reg(); if (r && r.periodicSync) { if (on) await r.periodicSync.register('adb-daily', { minInterval: 12 * 3600 * 1000 }); else await r.periodicSync.unregister('adb-daily'); } } catch (_) { }
  },
  async enable() {
    if (!this.supported()) return false;
    let p = Notification.permission;
    if (p === 'default') p = await Notification.requestPermission();
    if (p !== 'granted') return false;
    localStorage.setItem('adb_notify', '1');
    await this.periodic(true); await this.publish(true);
    return true;
  },
  async disable() { localStorage.removeItem('adb_notify'); await this.periodic(false); await this.publish(false); },
  async test() {
    const r = await this.reg(); if (!r) throw new Error('the app is not installed for offline use yet');
    await r.showNotification('AD Billing Pro', { body: 'Notifications are working on this device.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'adb-test' });
  }
};

function render(toTop) {
  const v = currentView();
  destroyCharts();
  $('#view').innerHTML = VIEWS[v]();
  $('#nav').innerHTML = NAV.map(n => `<a href="#/${n[0]}" class="${n[0] === v ? 'on' : ''}"><span>${n[1]}</span>${n[2]}</a>`).join('');
  if (v === 'dashboard') afterDashboard();
  renderBrand(); renderSync(); renderBell(); Notifier.publish(false);
  $('#demoBar').hidden = !DB.demo;
  if (toTop) window.scrollTo(0, 0);
  if (window.onAfterRender) window.onAfterRender(v, toTop);
}
window.onDataPulled = () => render(false);

async function loadDefaultLogo() {
  if (DB.settings.logo || DB.demo) return;
  try {
    const r = await fetch('Logo.png', { cache: 'no-cache' }); if (!r.ok) return;
    const b = await r.blob(); if (!/image/.test(b.type)) return;
    DB.settings.logo = await fileToDataUrl(b, 700); touch(DB.settings); commit(); renderBrand();
  } catch (_) { }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.tagName === 'A') e.preventDefault();
  const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act-change]');
  if (el && CHG[el.dataset.actChange]) { CHG[el.dataset.actChange](el, e); return; }
  onBind(e);
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-act-input]');
  if (el && INP[el.dataset.actInput]) { INP[el.dataset.actInput](el, e); return; }
  if (e.target.dataset.s) return;
  onBind(e);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
window.addEventListener('hashchange', () => { closeModal(); render(true); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); DEFERRED_INSTALL = e; if (currentView() === 'settings') render(false); });

function start() {
  Sync.onChange(() => renderSync());
  $('#syncStatus').addEventListener('click', async () => {
    const m = $('#syncStatus').dataset.mode;
    if (m === 'reconnect') { try { await Sync.connect(true); render(false); } catch (e) { toast(e.message, 'err'); } }
    else goto('settings');
  });
  $('#exitDemoBtn').addEventListener('click', exitDemo);
  $('#bell').addEventListener('click', () => goto('reminders'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Notifier.publish(true); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').then(() => Notifier.publish(true)).catch(() => { });
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.go) goto(e.data.go); });
  }
  if (DB.demo) Sync.setStatus('demo');
  render(true);
  loadDefaultLogo();
  if (Sync.enabled() && localStorage.getItem('adb_connected') && !DB.demo) {
    Sync.setStatus('reconnect', 'Signing in...');
    Sync.connect(false).then(() => render(false)).catch(() => { });
  }
}
document.addEventListener('DOMContentLoaded', start);
