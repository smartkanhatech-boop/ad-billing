/* =====================================================================
   SKT Sahayak AI - chat screen, voice, and the link to the app.
   Loaded before ui2.js (which lists the view). Uses the app's globals
   (DB, billState, ACT, PDFX ...) only when something is asked.
   Built by Smart Kanha Tech
   ===================================================================== */
const SH = { eng: null, msgs: [], demoMsgs: [], mode: null, draft: '', drafts: {}, nid: 1, busy: false, rec: null, listening: false, speak: false, lang: 'en-IN' };
const SH_KEY = 'adb_sh_hist';
try { SH.msgs = JSON.parse(localStorage.getItem(SH_KEY) || '[]').filter(m => m && m.r); SH.speak = localStorage.getItem('adb_sh_speak') === '1'; SH.lang = localStorage.getItem('adb_sh_lang') || 'en-IN'; } catch (_) { SH.msgs = []; }

/* ---------- the adapter: what Sahayak may read and do ---------- */
function shAdapter() {
  const today = () => todayStr();
  return {
    today, fmt, fmt0, fmtShort, fmtDate, words: inrWords,
    company: () => DB.settings.company || {}, bankOk: () => !!(DB.settings.bank && DB.settings.bank.bank && DB.settings.bank.ac),
    cfg: () => DB.settings.remind, gstDefault: () => DB.settings.gst || '18%',
    clients: () => [...clientNames().values()].map(r => ({ name: r.client_name, phone: r.client_phone || '' })),
    bills: () => DB.invoices.map(i => {
      const s = billState(i), due = dueOf(i), od = s.pending > 0.5 && !i.closed && due < today() ? Math.abs(Remind.diff(today(), due)) : 0;
      return { id: i.id, client: i.client_name, date: i.date, due, amount: num(i.amount), tax: num(i.tax), paid: s.paid, pending: s.pending, status: s.status, closed: !!i.closed, overdueDays: od, progress: overallProgress(i), quotationId: i.quotationId || null, desc: (i.items || []).map(x => x.desc).join(' '), stages: (i.progress || []).map(x => ({ id: x.id, title: x.title, status: x.status, percent: num(x.percent), updated: x.updated || '' })) };
    }),
    quotes: () => DB.quotations.map(q => ({ id: q.id, client: q.client_name, date: q.date, amount: num(q.amount), status: q.status || 'Open', billId: q.billId || null, desc: (q.items || []).map(x => x.desc).join(' ') })),
    payments: () => DB.payments.map(p => ({ id: p.id, billId: p.invoice_id, client: p.client_name, amount: num(p.amount), date: p.date, mode: p.mode, receiptNo: p.receiptNo || '' })),
    reminders: () => (DB.settings.remind && DB.settings.remind.enabled === false) ? [] : currentReminders(),
    catalog: () => DB.settings.catalog,
    exec: shExec
  };
}
async function shExec(name, a) {
  a = a || {};
  switch (name) {
    case 'nav': goto(a.view); return {};
    case 'openBill': goto('bills'); setTimeout(() => billModal(a.id), 60); return {};
    case 'viewDoc': openDocPreview(a.k, a.id); return {};
    case 'pdfDoc': await pdfFor(a.k, a.id); return {};
    case 'receiptPdf': await ACT.receiptPdf({ dataset: { id: a.id } }); return {};
    case 'progressPdf': await ACT.progressPdf({ dataset: { id: a.id } }); return {};
    case 'statementPdf': { const doc = await PDFX.statement(a.client, DB.settings); savePdf(doc, `Statement_${fileSafe(a.client)}.pdf`); return {}; }
    case 'summaryPdf': { const doc = await PDFX.summary(buildReport({ from: a.from, to: a.to, label: a.label }), DB.settings); savePdf(doc, `Summary_${todayStr()}.pdf`); return {}; }
    case 'exportExcel': exportExcel(true); return {};
    case 'exportCsv': exportCsv(a.kind); return {};
    case 'backup': ACT.backupDownload(); return {};
    case 'syncNow': if (!Sync.enabled || !Sync.enabled()) return { msg: 'Google Drive is not connected. Connect it in Settings.' }; await Sync.syncNow(); render(false); return { msg: 'Sync done.' };
    case 'recordPayment': {
      const inv = findRec('invoices', a.billId); if (!inv) throw new Error('Bill not found');
      const s = billState(inv), amt = r2(num(a.amount));
      if (!(amt > 0)) throw new Error('Amount must be more than zero');
      if (amt > s.pending + 0.5) throw new Error('Amount is more than the pending balance');
      const date = a.date || todayStr();
      const p = { id: 'PAY-' + uid(), invoice_id: inv.id, client_name: inv.client_name, invoice_date: inv.date, amount: amt, date, mode: a.mode || 'UPI', note: a.note || '', receiptNo: nextReceiptNo(date) };
      touch(p); DB.payments.push(p); commit(); render(false);
      return { receiptNo: p.receiptNo, payId: p.id, pending: billState(inv).pending };
    }
    case 'convertQuote': { const inv = convertQuoteCore(a.id); if (!inv) throw new Error('Quotation not found or already converted'); render(false); return { billId: inv.id }; }
    case 'declineQuote': case 'reopenQuote': {
      const q = findRec('quotations', a.id); if (!q) throw new Error('Quotation not found');
      q.status = name === 'declineQuote' ? 'Declined' : 'Open'; if (name === 'reopenQuote') q.snooze = ''; touch(q); commit(); render(false); return {};
    }
    case 'snooze': {
      const r = findRec(a.k, a.id); if (!r) throw new Error('Not found');
      const R = DB.settings.remind, days = a.kind === 'qfollow' ? (R.quoteFollowDays || 7) : a.kind === 'qexpired' ? 7 : 2;
      r.snooze = Remind.addDays(todayStr(), days); touch(r); commit(); render(false); toast(`Reminder paused for ${days} days`); return {};
    }
    case 'setStage': {
      const inv = findRec('invoices', a.billId); if (!inv) throw new Error('Bill not found');
      (inv.progress || []).forEach(s => {
        if (a.stageId && s.id !== a.stageId) return;
        if (a.status === 'Completed') { s.status = 'Completed'; s.percent = 100; }
        else if (a.status) { s.status = a.status; if (a.status === 'In progress' && !s.percent) s.percent = 10; }
        else if (a.percent != null) { s.percent = Math.max(0, Math.min(100, Math.round(a.percent))); s.status = s.percent === 100 ? 'Completed' : s.percent > 0 ? 'In progress' : 'Not started'; }
        s.updated = todayStr();
      });
      touch(inv); commit(); render(false); return { overall: overallProgress(inv) };
    }
    case 'closeBill': { const i = findRec('invoices', a.id); if (!i) throw new Error('Bill not found'); i.closed = !!a.closed; touch(i); commit(); render(false); return {}; }
    case 'prefillBuilder': {
      B = newBuilder(); B.type = a.type; B.name = a.name || ''; B.phone = a.phone || ''; if (a.gst) B.gst = a.gst; if (a.date) B.date = a.date;
      B.items = JSON.parse(JSON.stringify(a.items || [])); return {};
    }
    case 'setSetting': { DB.settings.remind[a.key] = a.value; touch(DB.settings); commit(); render(false); return {}; }
    case 'copy': return shCopy(a.text);
    case 'whatsapp': window.open(`https://wa.me/${a.phone || ''}?text=${encodeURIComponent(a.text)}`, '_blank', 'noopener'); return {};
  }
  throw new Error('Unknown action ' + name);
}
async function shCopy(t) {
  try { await navigator.clipboard.writeText(t); }
  catch (_) { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); try { document.execCommand('copy'); } catch (e) { } x.remove(); }
  toast('Copied'); return {};
}

/* ---------- engine, history ---------- */
function shEngine() {
  const mode = DB.demo ? 'demo' : 'real';
  if (!SH.eng || SH.mode !== mode) { SH.eng = Sahayak.create(shAdapter()); SH.mode = mode; SH.demoMsgs = []; }
  return SH.eng;
}
const shMsgs = () => DB.demo ? SH.demoMsgs : SH.msgs;
function shSave() {
  if (DB.demo) return;
  try { localStorage.setItem(SH_KEY, JSON.stringify(SH.msgs.slice(-40).map((m, i, a) => (m.r === 'b' && i < a.length - 1) ? { r: 'b', resp: Object.assign({}, m.resp, { chips: [] }) } : m))); } catch (_) { }
}

/* ---------- drawing a reply ---------- */
function shMd(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\n/g, '<br>'); }
function shBtn(a, cls) {
  const label = esc(a.label);
  if (a.say != null) return `<button type="button" class="${cls || 'chip'}" data-act="shSay" data-say="${esc(a.say)}">${label}</button>`;
  return `<button type="button" class="${cls || 'chip'}" data-act="shDo" data-do="${esc(a.do)}" data-args="${esc(JSON.stringify(a.args || {}))}">${label}</button>`;
}
function shPart(p) {
  switch (p.t) {
    case 'text': return p.v ? `<p>${shMd(p.v)}</p>` : '';
    case 'kpi': return `<div class="sh-kpis">${p.items.map(i => `<div class="sh-kpi ${esc(i.tone || '')}"><span>${esc(i.label)}</span><b>${esc(i.value)}</b></div>`).join('')}</div>`;
    case 'table': return `<div class="scroll-x"><table class="tbl sh-tbl"><thead><tr>${p.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r => `<tr>${r.map((c, i) => `<td class="${i >= r.length - 1 && /^[-+\d,.\s%]+$/.test(c) ? 'r' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>${p.foot ? `<tfoot><tr>${p.foot.map(c => `<td><b>${esc(c)}</b></td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
    case 'list': return `<ul class="sh-list">${p.items.map(i => `<li><div class="sh-li"><div><b>${esc(i.title)}</b>${i.sub ? `<div class="small muted">${esc(i.sub)}</div>` : ''}</div>${i.tag ? `<span class="badge ${esc(i.tone || '')}">${esc(i.tag)}</span>` : ''}</div>${(i.actions || []).length ? `<div class="sh-acts">${i.actions.map(a => shBtn(a, 'btn sm')).join('')}</div>` : ''}</li>`).join('')}</ul>`;
    case 'bar': return `<div class="sh-bar"><div class="small">${esc(p.label)} <b>${Math.round(p.pct)}%</b></div><div class="bar"><i style="width:${Math.max(0, Math.min(100, p.pct))}%"></i></div></div>`;
    case 'draft': { const id = 'd' + (SH.nid++); SH.drafts[id] = p; return `<pre class="sh-draft">${esc(p.v)}</pre><div class="sh-acts"><button type="button" class="btn sm primary" data-act="shCopy" data-d="${id}">Copy</button><button type="button" class="btn sm" data-act="shWa" data-d="${id}">Open WhatsApp</button></div>`; }
  }
  return '';
}
function shBot(resp, last) {
  return `<div class="sh-row bot"><div class="sh-av">🤖</div><div class="sh-bub">${resp.parts.map(shPart).join('')}${last && resp.chips && resp.chips.length ? `<div class="sh-chips">${resp.chips.map(c => shBtn(c)).join('')}</div>` : ''}</div></div>`;
}
function shLogHtml() {
  const ms = shMsgs();
  const html = ms.map((m, i) => m.r === 'u' ? `<div class="sh-row me"><div class="sh-bub">${esc(m.text)}</div></div>` : shBot(m.resp, i === ms.length - 1)).join('');
  return html + (SH.busy ? '<div class="sh-row bot"><div class="sh-av">🤖</div><div class="sh-bub sh-typing"><i></i><i></i><i></i></div></div>' : '');
}
function shPlain(resp) {
  return resp.parts.filter(p => p.t === 'text').map(p => p.v).join('. ').replace(/\*\*/g, '').replace(/\bRs\.\s?/g, 'rupees ').replace(/\n+/g, '. ').slice(0, 400);
}

/* ---------- the screen ---------- */
function viewSahayak() {
  const eng = shEngine();
  if (!shMsgs().length) shMsgs().push({ r: 'b', resp: eng.greeting() });
  const canMic = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `<div class="sh-wrap">
    <div class="sh-head"><div><h2>🤖 SKT Sahayak AI</h2><div class="small muted">Offline billing assistant · by Smart Kanha Tech</div></div>
      <div class="sh-tools"><button type="button" class="btn sm ghost" data-act="shSpeak" title="Read answers aloud" aria-pressed="${SH.speak}">${SH.speak ? '🔊' : '🔈'}</button><button type="button" class="btn sm ghost" data-act="shClear">Clear chat</button></div></div>
    <div id="shLog" class="sh-log" aria-live="polite">${shLogHtml()}</div>
    <form id="shForm" class="sh-form" autocomplete="off">
      <button type="button" id="shMic" class="sh-mic ${SH.listening ? 'on' : ''}" data-act="shMic" ${canMic ? '' : 'disabled title="Voice needs Chrome, Edge or Safari"'} aria-label="Speak">🎤</button>
      <button type="button" class="sh-lang" data-act="shLang" title="Voice language">${SH.lang === 'hi-IN' ? 'हि' : 'EN'}</button>
      <input id="shInput" type="text" enterkeyhint="send" placeholder="${SH.listening ? 'Listening...' : 'Ask or tell me what to do...'}" value="${esc(SH.draft)}" autocomplete="off" autocapitalize="sentences">
      <button type="submit" class="btn primary">Send</button></form>
    <p class="small muted center sh-foot">Works offline on your own data. I always ask Yes / No before saving anything.</p></div>`;
}
function shScroll() { const l = $('#shLog'); if (l) l.scrollTop = l.scrollHeight; }
function shRedrawLog() { const l = $('#shLog'); if (l) { l.innerHTML = shLogHtml(); shScroll(); } }

async function shSend(text) {
  text = String(text || '').trim(); if (!text || SH.busy) return;
  const eng = shEngine(), ms = shMsgs();
  ms.push({ r: 'u', text }); SH.draft = ''; SH.busy = true;
  const inp = $('#shInput'); if (inp) inp.value = '';
  shRedrawLog();
  let resp;
  try { resp = await eng.handle(text); }
  catch (e) { console.error(e); resp = { parts: [{ t: 'text', v: 'Sorry, something went wrong: ' + (e && e.message ? e.message : e) }], chips: [] }; }
  SH.busy = false;
  shMsgs().push({ r: 'b', resp }); shSave(); shRedrawLog();
  if (SH.speak && 'speechSynthesis' in window) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(shPlain(resp)); u.lang = SH.lang; speechSynthesis.speak(u); } catch (_) { } }
}
function shMicToggle() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('Voice is not supported in this browser. Typing works everywhere.', 'err');
  if (SH.listening && SH.rec) { try { SH.rec.stop(); } catch (_) { } return; }
  const r = new SR(); r.lang = SH.lang; r.interimResults = true; r.maxAlternatives = 1; r.continuous = false;
  let finalText = '';
  r.onstart = () => { SH.listening = true; const m = $('#shMic'); if (m) m.classList.add('on'); const i = $('#shInput'); if (i) i.placeholder = 'Listening...'; };
  r.onresult = e => { let t = ''; for (let k = e.resultIndex; k < e.results.length; k++) { t += e.results[k][0].transcript; if (e.results[k].isFinal) finalText = t; } const i = $('#shInput'); if (i) i.value = t; SH.draft = t; };
  r.onerror = e => { const m = { 'not-allowed': 'Microphone permission was denied. Allow it in the browser settings.', 'network': 'Voice needs an internet connection.', 'no-speech': 'I did not hear anything. Try again.', 'audio-capture': 'No microphone found.' }; toast(m[e.error] || 'Voice problem: ' + e.error, 'err'); };
  r.onend = () => { SH.listening = false; SH.rec = null; const m = $('#shMic'); if (m) m.classList.remove('on'); const i = $('#shInput'); if (i) i.placeholder = 'Ask or tell me what to do...'; if (finalText.trim()) shSend(finalText); };
  SH.rec = r; try { r.start(); } catch (e) { toast('Could not start the microphone', 'err'); }
}

/* ---------- floating button + wiring ---------- */
function shEnsureFab() {
  let f = document.getElementById('shFab');
  if (!f) { f = document.createElement('button'); f.id = 'shFab'; f.type = 'button'; f.className = 'sh-fab'; f.setAttribute('aria-label', 'Open SKT Sahayak AI'); f.title = 'SKT Sahayak AI'; f.textContent = '🤖'; f.addEventListener('click', () => goto('sahayak')); document.body.appendChild(f); }
  return f;
}
window.onAfterRender = function (v) {
  shEnsureFab().hidden = (v === 'sahayak');
  if (v === 'sahayak') {
    shScroll();
    const i = $('#shInput'); if (i && window.matchMedia && window.matchMedia('(hover:hover)').matches) i.focus();
  }
};
document.addEventListener('DOMContentLoaded', () => {
  ACT.shSay = el => { if (currentView() !== 'sahayak') goto('sahayak'); shSend(el.dataset.say); };
  ACT.shDo = async el => {
    let args = {}; try { args = JSON.parse(el.dataset.args || '{}'); } catch (_) { }
    try { const r = await shExec(el.dataset.do, args); if (r && r.msg) toast(r.msg); } catch (e) { toast(e.message, 'err'); }
  };
  ACT.shCopy = el => { const d = SH.drafts[el.dataset.d]; if (d) shCopy(d.v); };
  ACT.shWa = el => { const d = SH.drafts[el.dataset.d]; if (d) shExec('whatsapp', { phone: d.phone, text: d.v }); };
  ACT.shClear = () => { shMsgs().length = 0; if (shEngine()) SH.eng.reset(); SH.draft = ''; shSave(); render(false); };
  ACT.shMic = () => shMicToggle();
  ACT.shLang = () => { SH.lang = SH.lang === 'hi-IN' ? 'en-IN' : 'hi-IN'; try { localStorage.setItem('adb_sh_lang', SH.lang); } catch (_) { } const i = $('#shInput'); SH.draft = i ? i.value : ''; render(false); };
  ACT.shSpeak = () => { SH.speak = !SH.speak; try { localStorage.setItem('adb_sh_speak', SH.speak ? '1' : '0'); if (!SH.speak && 'speechSynthesis' in window) speechSynthesis.cancel(); } catch (_) { } const i = $('#shInput'); SH.draft = i ? i.value : ''; render(false); };
  document.addEventListener('submit', e => { if (e.target.id === 'shForm') { e.preventDefault(); shSend($('#shInput').value); } });
  document.addEventListener('input', e => { if (e.target.id === 'shInput') SH.draft = e.target.value; });
});
