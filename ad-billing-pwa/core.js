/* =====================================================================
   AD Billing Pro - core: utilities, data store, Google Drive sync
   Built by Smart Kanha Tech
   ===================================================================== */
'use strict';

const APP_COMPANY = 'Smart Kanha Tech';
const APP_NAME = 'AD Billing Pro';
const CFG = Object.assign({
  GOOGLE_CLIENT_ID: '',
  ALLOWED_EMAILS: [],
  DRIVE_FILE_NAME: 'AD-Billing-Data.json',
  BACKUP_PREFIX: 'AD-Billing-Backup-',
  BACKUP_KEEP: 14
}, window.APP_CONFIG || {});

const GST_RATES = { '0%': 0, '5%': 0.05, '12%': 0.12, '18%': 0.18 };
const UNITS = ['Sq.Ft', 'Sq.Mt', 'L/S', 'Nos', 'Job'];
const PAY_MODES = ['UPI', 'Cash', 'Cheque', 'Transfer'];
const STAGE_STATES = ['Not started', 'In progress', 'On hold', 'Completed'];

const DEFAULT_CATALOG = {
  'Site Visit': ['Initial site visit', 'Client discussion', 'Site supervision', 'Chargeable Site Visit'],
  'Architecture & Design': ['Conceptual design', 'Single line layout plan', 'Double line layout plan', 'Architectural working floor drawings', 'Furniture layout', 'Window Details', 'Gate Details', 'Elevation working', 'Facade working details'],
  'Structural Design': ['Construction plan', 'Column grid plan', 'Footing detail', 'Floor beams and slab details', 'Column reinforcement', 'Tank Details (Septic/Water)', 'Compound wall details'],
  'Interior': ['Exterior drawing', 'Working drawing'],
  'Electrical & Plumbing': ['Facade Electrical', 'Conduit drawing', 'Plumbing drawings', 'Bathroom fitting details', 'Chamber location', 'Sewage details'],
  '2D & 3D': ['2D measurement drawing', 'Facade design', 'Facade 3D view']
};
const DEFAULT_TERMS = `- 30% Advance prior to initiation of the work.
- 2 extra changes will be provided free of cost. Further changes will be chargeable as per requirement.
- Site visit will be chargeable (unless specified above).
- The project is to be completed within six months. In case of delay, the agreed price will be revised by 10% for every additional two months.`;

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const fmt = n => num(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = n => Math.round(num(n)).toLocaleString('en-IN');
const pad2 = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtShort(n) {
  n = num(n);
  const a = Math.abs(n);
  if (a >= 1e7) return (n / 1e7).toFixed(2).replace(/\.00$/, '') + ' Cr';
  if (a >= 1e5) return (n / 1e5).toFixed(2).replace(/\.00$/, '') + ' L';
  if (a >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(n));
}
function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = String(s).split('-');
  return d && m ? `${d}-${MONTHS[+m - 1]}-${y}` : s;
}

/* Indian-style amount in words */
function inrWords(amount) {
  amount = r2(num(amount));
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  const ones = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = n => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '');
  const three = n => {
    let s = '';
    if (n >= 100) { s = ones[Math.floor(n / 100)] + ' Hundred'; n %= 100; if (n) s += ' '; }
    if (n) s += two(n);
    return s;
  };
  const inr = n => {
    if (n === 0) return '';
    const parts = [];
    const cr = Math.floor(n / 1e7); n %= 1e7;
    const lk = Math.floor(n / 1e5); n %= 1e5;
    const th = Math.floor(n / 1e3); n %= 1e3;
    if (cr) parts.push(inr(cr) + ' Crore');
    if (lk) parts.push(two(lk) + ' Lakh');
    if (th) parts.push(two(th) + ' Thousand');
    if (n) parts.push(three(n));
    return parts.join(' ');
  };
  let out = rupees === 0 ? 'Zero' : inr(rupees);
  out = 'Rupees ' + out;
  if (paise) out += ' and ' + two(paise) + ' Paise';
  return out + ' Only';
}

/* ---------- money ---------- */
function calc(items, gstKey, hide) {
  let sub = 0;
  (items || []).forEach(i => { sub += num(i.qty) * num(i.rate); });
  sub = r2(sub);
  const rate = hide ? 0 : (GST_RATES[gstKey] ?? 0);
  const gst = r2(sub * rate);
  return { sub, gst, grand: r2(sub + gst) };
}

/* ---------- data store ---------- */
const LS_KEY = 'adb_db_v1';
const LS_PREDEMO = 'adb_pre_demo';

function defaultSettings() {
  return {
    _u: 0,
    company: { name: '', address: '', phone: '', gstin: '' },
    bank: { bank: '', ac: '', ifsc: '', name: '' },
    terms: DEFAULT_TERMS,
    gst: '18%',
    remind: { enabled: true, creditDays: 15, billLeadDays: 3, quoteFollowDays: 7, quoteValidDays: 30 },
    logo: null,
    signature: null,
    catalog: JSON.parse(JSON.stringify(DEFAULT_CATALOG))
  };
}
function emptyDb() {
  return { version: 1, updatedAt: new Date().toISOString(), demo: false, settings: defaultSettings(), quotations: [], invoices: [], payments: [], tomb: {} };
}
function normalizeDb(db) {
  const base = emptyDb();
  const s = db.settings || {};
  const d = defaultSettings();
  return {
    version: 1,
    updatedAt: db.updatedAt || base.updatedAt,
    demo: !!db.demo,
    settings: { ...d, ...s, company: { ...d.company, ...(s.company || {}) }, bank: { ...d.bank, ...(s.bank || {}) }, remind: { ...d.remind, ...(s.remind || {}) }, catalog: s.catalog && Object.keys(s.catalog).length ? s.catalog : d.catalog },
    quotations: Array.isArray(db.quotations) ? db.quotations : [],
    invoices: Array.isArray(db.invoices) ? db.invoices : [],
    payments: Array.isArray(db.payments) ? db.payments : [],
    tomb: db.tomb && typeof db.tomb === 'object' ? db.tomb : {}
  };
}
function isValidDb(x) {
  return x && typeof x === 'object' && Array.isArray(x.invoices) && Array.isArray(x.quotations) && Array.isArray(x.payments);
}

let LOAD_WARNING = '';
function loadLocal() {
  const raw = localStorage.getItem(LS_KEY);
  if (!raw) return emptyDb();
  try {
    const p = JSON.parse(raw);
    if (!isValidDb(p)) throw new Error('shape');
    return normalizeDb(p);
  } catch (e) {
    // never discard silently: keep the unreadable copy aside
    try { localStorage.setItem('adb_db_corrupt_' + Date.now(), raw); } catch (_) { }
    LOAD_WARNING = 'Saved data on this device could not be read. A copy was kept aside; starting empty. Reconnect Google Drive to restore.';
    return emptyDb();
  }
}
let DB = loadLocal();
let SAVE_ERROR = false;
function saveLocal() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); SAVE_ERROR = false; }
  catch (e) { SAVE_ERROR = true; Sync.setStatus('error', 'Device storage is full'); }
}
function touch(rec) { rec._u = Date.now(); return rec; }
function commit() {
  DB.updatedAt = new Date().toISOString();
  saveLocal();
  Sync.schedulePush();
}
function removeRec(kind, id) {
  DB[kind] = DB[kind].filter(r => r.id !== id);
  DB.tomb[id] = Date.now();
}
function nextId(type, dateStr) {
  const prefix = type === 'QUOTATION' ? 'QUOT' : 'INV';
  const y = (dateStr || todayStr()).slice(0, 4);
  const list = type === 'QUOTATION' ? DB.quotations : DB.invoices;
  const re = new RegExp('^' + prefix + '-' + y + '-(\\d+)$');
  let max = 0;
  [...list.map(r => r.id), ...Object.keys(DB.tomb)].forEach(id => { const m = String(id).match(re); if (m) max = Math.max(max, +m[1]); });
  return `${prefix}-${y}-${String(max + 1).padStart(3, '0')}`;
}
function nextReceiptNo(dateStr) {
  const y = (dateStr || todayStr()).slice(0, 4);
  const re = new RegExp('^REC-' + y + '-(\\d+)$');
  let max = 0;
  DB.payments.forEach(p => { const m = String(p.receiptNo || '').match(re); if (m) max = Math.max(max, +m[1]); });
  return `REC-${y}-${String(max + 1).padStart(3, '0')}`;
}

/* ---------- derived values ---------- */
function paidFor(invId) { return r2(DB.payments.filter(p => p.invoice_id === invId).reduce((s, p) => s + num(p.amount), 0)); }
function billState(inv) {
  const paid = paidFor(inv.id);
  let pending = Math.max(0, r2(num(inv.amount) - paid));
  let status;
  if (inv.closed || pending <= 0.5) { status = 'Paid'; if (inv.closed || pending <= 0.5) pending = inv.closed ? 0 : pending; }
  else if (paid > 0) status = 'Partly paid';
  else status = 'Unpaid';
  return { paid, pending, status };
}
const dueOf = inv => inv.due || Remind.addDays(inv.date, DB.settings.remind.creditDays);
function seedProgress(items) {
  const seen = new Set(); const out = [];
  (items || []).forEach(it => {
    const cats = (it.merged_rows && it.merged_rows.length) ? it.merged_rows.map(r => r.cat) : String(it.category || '').split('\n');
    cats.forEach(c => { c = String(c || '').trim(); if (c && !seen.has(c)) { seen.add(c); out.push({ id: uid(), title: c, status: 'Not started', percent: 0, note: '', updated: '' }); } });
  });
  return out;
}
function overallProgress(inv) {
  const st = inv.progress || [];
  if (!st.length) return 0;
  return Math.round(st.reduce((s, x) => s + num(x.percent), 0) / st.length);
}
function itemRows(it) {
  return (it.merged_rows && it.merged_rows.length) ? it.merged_rows : [{ cat: it.category, desc: it.desc }];
}
function clientNames() {
  const set = new Map();
  [...DB.invoices, ...DB.quotations].forEach(r => { if (r.client_name && !set.has(r.client_name)) set.set(r.client_name, r); });
  return set;
}

/* ---------- merge (multi-device safe) ---------- */
function mergeDb(a, b) {
  a = normalizeDb(a); b = normalizeDb(b);
  const out = emptyDb();
  out.tomb = { ...b.tomb };
  Object.keys(a.tomb).forEach(k => { out.tomb[k] = Math.max(out.tomb[k] || 0, a.tomb[k]); });
  out.settings = (b.settings._u || 0) > (a.settings._u || 0) ? b.settings : a.settings;
  ['quotations', 'invoices', 'payments'].forEach(k => {
    const m = new Map();
    [...b[k], ...a[k]].forEach(r => {
      if (!r || !r.id || out.tomb[r.id]) return;
      const o = m.get(r.id);
      if (!o || (r._u || 0) >= (o._u || 0)) m.set(r.id, r);
    });
    out[k] = [...m.values()];
  });
  out.updatedAt = new Date().toISOString();
  return out;
}
const sig = db => JSON.stringify([db.settings, db.quotations, db.invoices, db.payments, db.tomb]);

/* ---------- Google Drive sync ---------- */
const Sync = {
  token: null, tokenExp: 0, email: '', client: null, fileId: null,
  ready: false, busy: false, timer: null, again: false,
  status: 'local', detail: '', listeners: [],
  enabled() { return !!CFG.GOOGLE_CLIENT_ID; },
  connected() { return !!this.token; },
  onChange(fn) { this.listeners.push(fn); },
  setStatus(s, detail = '') { this.status = s; this.detail = detail; this.listeners.forEach(f => f(s, detail)); },

  loadGsi() {
    return new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Could not load Google sign-in (are you online?)'));
      document.head.appendChild(s);
    });
  },
  async getToken(prompt) {
    await this.loadGsi();
    if (!this.client) {
      this.client = google.accounts.oauth2.initTokenClient({
        client_id: CFG.GOOGLE_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
        callback: () => { }
      });
    }
    return new Promise((res, rej) => {
      this.client.callback = r => {
        if (r.error) return rej(new Error(r.error));
        this.token = r.access_token; this.tokenExp = Date.now() + ((r.expires_in || 3600) - 90) * 1000;
        res(r.access_token);
      };
      this.client.error_callback = e => rej(new Error((e && e.type) || 'sign-in cancelled'));
      this.client.requestAccessToken({ prompt });
    });
  },
  async connect(interactive) {
    if (!this.enabled()) throw new Error('Google sign-in is not configured');
    try {
      await this.getToken(interactive ? 'select_account' : '');
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + this.token } });
      const u = r.ok ? await r.json() : {};
      this.email = (u.email || '').toLowerCase();
      const allowed = (CFG.ALLOWED_EMAILS || []).map(x => x.toLowerCase());
      if (allowed.length && !allowed.includes(this.email)) {
        this.token = null; this.email = '';
        localStorage.removeItem('adb_connected');
        throw new Error('This Google account is not allowed to use the app');
      }
      localStorage.setItem('adb_connected', '1');
      this.ready = false;
      await this.syncNow(true);
    } catch (e) {
      this.setStatus(localStorage.getItem('adb_connected') ? 'reconnect' : 'local', e.message);
      throw e;
    }
  },
  disconnect() {
    try { if (this.token && window.google) google.accounts.oauth2.revoke(this.token, () => { }); } catch (_) { }
    this.token = null; this.email = ''; this.ready = false; this.fileId = null;
    localStorage.removeItem('adb_connected');
    this.setStatus('local');
  },
  async api(url, opts = {}, retry = true) {
    if (!this.token || Date.now() > this.tokenExp) await this.getToken('');
    const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + this.token, ...(opts.headers || {}) } });
    if (r.status === 401 && retry) { this.token = null; return this.api(url, opts, false); }
    if (!r.ok) throw new Error('Google Drive error ' + r.status);
    return r;
  },
  async findFile(name) {
    const q = encodeURIComponent(`name='${name}' and trashed=false`);
    const r = await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5`);
    const j = await r.json();
    return (j.files || [])[0] || null;
  },
  async download(id) {
    const r = await this.api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
    const text = await r.text();
    return JSON.parse(text); // throws on corrupt data -> caller aborts, never overwrites
  },
  async createFile(name, obj) {
    const boundary = 'adb' + uid();
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, mimeType: 'application/json' })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj)}\r\n--${boundary}--`;
    const r = await this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
    return r.json();
  },
  async updateFile(id, obj) {
    await this.api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
  },
  async syncNow(first) {
    if (!this.enabled() || DB.demo) return;
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.setStatus('syncing');
    try {
      if (!this.token || Date.now() > this.tokenExp) await this.getToken('');
      let f = null;
      if (this.fileId) f = { id: this.fileId };
      else f = await this.findFile(CFG.DRIVE_FILE_NAME);
      let changedLocal = false;
      if (!f) {
        const created = await this.createFile(CFG.DRIVE_FILE_NAME, DB);
        this.fileId = created.id;
      } else {
        this.fileId = f.id;
        const remote = await this.download(f.id);
        if (!isValidDb(remote)) throw new Error('The Drive data file is not in the expected format. Nothing was changed.');
        const before = sig(DB);
        const merged = mergeDb(DB, remote);
        changedLocal = sig(merged) !== before;
        DB = merged;
        if (changedLocal) saveLocal();
        if (sig(merged) !== sig(normalizeDb(remote))) await this.updateFile(this.fileId, DB);
      }
      this.ready = true;
      await this.dailyBackup();
      this.setStatus('synced', new Date().toLocaleTimeString());
      if (changedLocal && window.onDataPulled) window.onDataPulled();
    } catch (e) {
      const msg = e.message || String(e);
      this.setStatus(/popup|cancel|closed|interaction|access_denied/i.test(msg) ? 'reconnect' : 'error', msg);
    } finally {
      this.busy = false;
      if (this.again) { this.again = false; this.schedulePush(); }
    }
  },
  schedulePush() {
    if (!this.enabled() || DB.demo || !this.token) { if (this.enabled() && !DB.demo && localStorage.getItem('adb_connected')) this.setStatus(navigator.onLine ? 'reconnect' : 'offline'); return; }
    clearTimeout(this.timer);
    this.setStatus('pending');
    this.timer = setTimeout(() => this.syncNow(), 1500);
  },
  async dailyBackup() {
    const day = todayStr();
    if (localStorage.getItem('adb_last_backup') === day) return;
    const name = `${CFG.BACKUP_PREFIX}${day}.json`;
    if (!(await this.findFile(name))) await this.createFile(name, DB);
    localStorage.setItem('adb_last_backup', day);
    const q = encodeURIComponent(`name contains '${CFG.BACKUP_PREFIX}' and trashed=false`);
    const r = await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=100`);
    const files = ((await r.json()).files || []).sort((x, y) => y.name.localeCompare(x.name));
    for (const old of files.slice(CFG.BACKUP_KEEP)) { try { await this.api(`https://www.googleapis.com/drive/v3/files/${old.id}`, { method: 'DELETE' }); } catch (_) { } }
  },
  async listBackups() {
    const q = encodeURIComponent(`name contains '${CFG.BACKUP_PREFIX}' and trashed=false`);
    const r = await this.api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=100`);
    return ((await r.json()).files || []).sort((x, y) => y.name.localeCompare(x.name));
  },
  async overwriteRemote() {
    if (!this.fileId) return;
    await this.updateFile(this.fileId, DB);
  }
};
window.addEventListener('online', () => { if (Sync.connected() || localStorage.getItem('adb_connected')) Sync.syncNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Sync.connected()) Sync.syncNow(); });
setInterval(() => { if (Sync.connected() && document.visibilityState === 'visible') Sync.syncNow(); }, 120000);

/* ---------- image helper ---------- */
function fileToDataUrl(file, maxW = 700) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('Could not read the file'));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error('Not a valid image'));
      im.onload = () => {
        const sc = Math.min(1, maxW / im.naturalWidth);
        const c = document.createElement('canvas');
        c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/png'));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
