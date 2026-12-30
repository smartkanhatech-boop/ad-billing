/* =====================================================================
   SKT Sahayak AI - language engine (offline, rule based).
   Understands English, Hinglish and simple Hindi. Pure functions only:
   no DOM, no app data, so it can be tested in Node.
   Built by Smart Kanha Tech
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SahayakNLP = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MON_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MON_ALIAS = { sept: 8, janvary: 0, febuary: 1, feburary: 1, janaury: 0, agust: 7 };
  const MON_HI = { 'जनवरी': 0, 'फरवरी': 1, 'मार्च': 2, 'अप्रैल': 3, 'मई': 4, 'जून': 5, 'जुलाई': 6, 'अगस्त': 7, 'सितंबर': 8, 'अक्टूबर': 9, 'नवंबर': 10, 'दिसंबर': 11 };
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();

  /* ---------- text basics ---------- */
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/₹/g, ' rs ').replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D]/g, '"')
      .replace(/\s+/g, ' ').trim();
  }
  function tokens(s) { return norm(s).match(/[\p{L}\p{M}\p{N}]+/gu) || []; }

  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = new Array(b.length + 1), cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      const t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }
  /* are two single words "the same word with a typo"? */
  function close(a, b) {
    if (a === b) return true;
    const n = Math.min(a.length, b.length);
    if (n < 4) return false;
    const d = lev(a, b);
    return n >= 8 ? d <= 2 : d <= 1;
  }
  const sim = (a, b) => { const m = Math.max(a.length, b.length) || 1; return 1 - lev(a, b) / m; };

  /* ---------- ids, dates, numbers ---------- */
  function findIds(text) {
    const out = [], t = norm(text);
    let m; const full = /\b(inv|quot|rec)[-\s]?(\d{4})[-\s]?(\d{1,4})\b/g;
    while ((m = full.exec(t))) out.push({ kind: m[1].toUpperCase(), year: m[2], seq: +m[3], id: `${m[1].toUpperCase()}-${m[2]}-${String(+m[3]).padStart(3, '0')}`, at: m.index });
    const gen = /\b(bill|invoice|quotation|quote|quot|receipt|inv|rec|bil)\s*(?:no\.?|number|#|num)?\s*#?\s*(\d{1,3})\b/g;
    while ((m = gen.exec(t))) {
      if (out.some(o => Math.abs(o.at - m.index) < 4)) continue;
      const w = m[1], kind = /^(quotation|quote|quot)$/.test(w) ? 'QUOT' : /^(receipt|rec)$/.test(w) ? 'REC' : 'INV';
      out.push({ kind, year: null, seq: +m[2], id: null, at: m.index });
    }
    return out;
  }

  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  function monthIndex(w) {
    if (MON_HI[w] != null) return MON_HI[w];
    if (MON_ALIAS[w] != null) return MON_ALIAS[w];
    const i = MON.indexOf(w.slice(0, 3));
    return i;
  }
  /* explicit calendar dates found in the text -> ["2026-03-05", ...] in order */
  function parseDates(text, today) {
    const t = norm(text), y0 = +today.slice(0, 4), out = [];
    let m;
    const a = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
    while ((m = a.exec(t))) out.push({ at: m.index, s: iso(+m[1], +m[2] - 1, +m[3]), len: m[0].length });
    const b = /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/g;
    while ((m = b.exec(t))) { if (/^\d{4}-/.test(t.slice(m.index))) continue; let yy = +m[3]; if (yy < 100) yy += 2000; out.push({ at: m.index, s: iso(yy, +m[2] - 1, +m[1]), len: m[0].length }); }
    const c = new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH_RE + '\\b(?:[\\s,]+(\\d{4}))?', 'g');
    while ((m = c.exec(t))) out.push({ at: m.index, s: iso(m[3] ? +m[3] : y0, monthIndex(m[2]), +m[1]), len: m[0].length });
    const d = new RegExp('\\b' + MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*[:\\d])(?:[\\s,]+(\\d{4}))?', 'g');
    while ((m = d.exec(t))) { if (+m[2] > 31 || +m[2] < 1) continue; if (out.some(o => Math.abs(o.at - m.index) < 3)) continue; out.push({ at: m.index, s: iso(m[3] ? +m[3] : y0, monthIndex(m[1]), +m[2]), len: m[0].length }); }
    out.sort((p, q) => p.at - q.at);
    return out.filter(o => /^\d{4}-\d{2}-\d{2}$/.test(o.s) && +o.s.slice(5, 7) >= 1 && +o.s.slice(5, 7) <= 12 && +o.s.slice(8) >= 1 && +o.s.slice(8) <= 31);
  }

  /* blank out ids, dates, phone numbers, percents so they are not read as money */
  function mask(text, today) {
    let t = norm(text);
    t = t.replace(/\b(inv|quot|rec)[-\s]?\d{4}[-\s]?\d{1,4}\b/g, m => ' '.repeat(m.length));
    t = t.replace(/\b(bill|invoice|quotation|quote|quot|receipt|inv|rec|bil)\s*(?:no\.?|number|#|num)?\s*#?\s*\d{1,3}\b/g, m => ' '.repeat(m.length));
    t = t.replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, m => ' '.repeat(m.length));
    t = t.replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\b/g, m => ' '.repeat(m.length));
    t = t.replace(new RegExp('\\b\\d{1,2}(?:st|nd|rd|th)?\\s+' + MONTH_RE + '\\b(?:[\\s,]+\\d{4})?', 'g'), m => ' '.repeat(m.length));
    t = t.replace(new RegExp('\\b' + MONTH_RE + '\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:[\\s,]+\\d{4})?', 'g'), m => ' '.repeat(m.length));
    t = t.replace(new RegExp('\\b' + MONTH_RE + '\\s+\\d{4}\\b', 'g'), m => ' '.repeat(m.length));
    t = t.replace(/\b(?:fy|f\.y\.?)\s*\d{2,4}(?:\s*[-\/]\s*\d{2,4})?/g, m => ' '.repeat(m.length));
    t = t.replace(/\b20\d\d\s*[-\/]\s*\d{2,4}\b/g, m => ' '.repeat(m.length));
    t = t.replace(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/g, m => ' '.repeat(m.length));
    t = t.replace(/\d+(?:\.\d+)?\s*(?:%|percent|pct|prati?shat|प्रतिशत)/g, m => ' '.repeat(m.length));
    t = t.replace(/\b(?:last|past|pichle|pichhle|previous|next)\s+\d+\s*(?:days?|din|weeks?|hafte?|months?|mahine?|years?|saal)\b/g, m => ' '.repeat(m.length));
    return t;
  }

  const UNIT_WORDS = '(?:sq\\.?\\s*ft|sqft|sft|sq\\.?\\s*m(?:t|tr)?|sqm|square\\s*(?:feet|foot|meters?|metres?)|nos?|pcs|units?|days?|din|weeks?|hafte?|months?|mahine?|years?|saal|floors?|rooms?|bhk|storey|story|marla|bigha|sq\\.?\\s*yd|gaj)\\b';
  /* money amounts: 5000, 5k, 2.5 lakh, rs 12,500 ... -> [{value, cur, at}] */
  function parseAmounts(text, today) {
    const t = mask(text, today), out = [];
    const re = /(rs\.?|inr|rupees?|rupaye|rupay|रुपये|रुपए|₹)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazar|hajar|हज़ार|हजार|lakhs?|lacs?|lac|लाख|crores?|cr|करोड़|rs\.?|inr|rupees?|rupaye|rupay|रुपये|रुपए|\/-)?(?![\p{L}\p{N}])/gu;
    let m;
    while ((m = re.exec(t))) {
      let v = parseFloat(m[2].replace(/,/g, '')); if (!Number.isFinite(v)) continue;
      const suf = m[3] || '', after = t.slice(re.lastIndex).trim();
      if (new RegExp('^' + UNIT_WORDS).test(after) && !m[1] && !/^(rs|inr|rupee|rupaye|rupay|रुपये|रुपए|\/-)/.test(suf)) continue;
      let mult = 1;
      if (/^(k|thousand|hazar|hajar|हज़ार|हजार)$/.test(suf)) mult = 1e3;
      else if (/^(lakhs?|lacs?|lac|लाख)$/.test(suf)) mult = 1e5;
      else if (/^(crores?|cr|करोड़)$/.test(suf)) mult = 1e7;
      const cur = !!m[1] || /^(rs|inr|rupee|rupaye|rupay|रुपये|रुपए|\/-)/.test(suf);
      const before = t.slice(0, m.index).trim().split(' ').pop();
      if (!cur && mult === 1 && v >= 2000 && v <= 2100 && Number.isInteger(v) && /^(of|in|for|since|during|year|fy|saal|sal|से|में)$/.test(before)) continue;
      out.push({ value: Math.round(v * mult * 100) / 100, cur, at: m.index });
    }
    return out;
  }
  function parsePercent(text) {
    const m = norm(text).match(/(\d+(?:\.\d+)?)\s*(?:%|percent|pct|prati?shat|प्रतिशत)/);
    return m ? parseFloat(m[1]) : null;
  }

  /* ---------- periods ---------- */
  function fyOf(y, mo) { return mo >= 3 ? y : y - 1; }
  function fyRange(s) { return { from: iso(s, 3, 1), to: iso(s + 1, 2, 31), label: `FY ${s}-${String(s + 1).slice(2)}` }; }
  function addDaysIso(s, n) { const d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + n); return iso(d.getFullYear(), d.getMonth(), d.getDate()); }
  const dayLabel = s => `${+s.slice(8)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;

  function parsePeriod(text, today) {
    const t = norm(text), y = +today.slice(0, 4), mo = +today.slice(5, 7) - 1, dd = +today.slice(8, 10);
    const T = ' ' + t + ' ';
    const w = (...ws) => ws.some(x => T.includes(' ' + x + ' '));
    const dts = parseDates(text, today);
    if (dts.length >= 2 && /\b(to|till|until|through|se|tak|-)\b|से|तक/.test(t)) { const a = dts[0].s, b = dts[1].s; return a <= b ? { from: a, to: b, label: `${dayLabel(a)} to ${dayLabel(b)}`, kind: 'range' } : { from: b, to: a, label: `${dayLabel(b)} to ${dayLabel(a)}`, kind: 'range' }; }
    const fy = t.match(/\b(?:fy|f\.y\.?|financial year)\s*(\d{2,4})(?:\s*[-\/]\s*(\d{2,4}))?/) || t.match(/\b(20\d\d)\s*[-\/]\s*(\d{2,4})\b/);
    if (fy) { let a = +fy[1]; if (a < 100) a += 2000; return Object.assign(fyRange(a), { kind: 'fy' }); }
    let m = t.match(/\b(?:last|past|pichle|pichhle|previous)\s+(\d+)\s*(days?|din|weeks?|hafte?|months?|mahine?|years?|saal)\b/);
    if (m) {
      const n = +m[1], u = m[2];
      if (/^(day|din)/.test(u)) return { from: addDaysIso(today, -(n - 1)), to: today, label: `last ${n} days`, kind: 'days' };
      if (/^(week|hafte)/.test(u)) return { from: addDaysIso(today, -(n * 7 - 1)), to: today, label: `last ${n} weeks`, kind: 'days' };
      if (/^(month|mahine)/.test(u)) { const d = new Date(y, mo - n + 1, 1); return { from: iso(d.getFullYear(), d.getMonth(), 1), to: today, label: `last ${n} months`, kind: 'months' }; }
      return { from: iso(y - n + 1, 0, 1), to: today, label: `last ${n} years`, kind: 'years' };
    }
    if (w('today', 'aaj', 'आज')) return { from: today, to: today, label: 'today', kind: 'day' };
    if (w('yesterday', 'kal', 'कल')) { const s = addDaysIso(today, -1); return { from: s, to: s, label: 'yesterday', kind: 'day' }; }
    if (w('this', 'current', 'is', 'iss', 'ye', 'yeh', 'इस') && w('week', 'hafte', 'hafta', 'haftे', 'सप्ताह', 'हफ्ते')) { const wd = (new Date(y, mo, dd).getDay() + 6) % 7, a = addDaysIso(today, -wd); return { from: a, to: addDaysIso(a, 6), label: 'this week', kind: 'week' }; }
    if (w('last', 'previous', 'pichle', 'pichhle', 'pichla', 'पिछले', 'पिछला') && w('week', 'hafte', 'hafta', 'सप्ताह', 'हफ्ते')) { const wd = (new Date(y, mo, dd).getDay() + 6) % 7, a = addDaysIso(today, -wd - 7); return { from: a, to: addDaysIso(a, 6), label: 'last week', kind: 'week' }; }
    if (w('last', 'previous', 'pichle', 'pichhle', 'pichla', 'पिछले', 'पिछला') && w('month', 'mahine', 'mahina', 'mahinay', 'महीने', 'महीना')) { const d = new Date(y, mo - 1, 1); return { from: iso(d.getFullYear(), d.getMonth(), 1), to: iso(d.getFullYear(), d.getMonth(), lastDay(d.getFullYear(), d.getMonth())), label: `${MON_FULL[d.getMonth()]} ${d.getFullYear()}`, kind: 'month' }; }
    if (w('last', 'previous', 'pichle', 'pichhle', 'pichla', 'पिछले', 'पिछला') && w('quarter')) { const q = Math.floor(((mo + 9) % 12) / 3); let fs = fyOf(y, mo), qq = q - 1; if (qq < 0) { qq = 3; fs -= 1; } const a = new Date(fs, 3 + qq * 3, 1); return { from: iso(a.getFullYear(), a.getMonth(), 1), to: iso(new Date(a.getFullYear(), a.getMonth() + 3, 0).getFullYear(), new Date(a.getFullYear(), a.getMonth() + 3, 0).getMonth(), new Date(a.getFullYear(), a.getMonth() + 3, 0).getDate()), label: `Q${qq + 1} FY ${fs}-${String(fs + 1).slice(2)}`, kind: 'quarter' }; }
    if (w('this', 'current', 'is', 'iss', 'इस') && w('quarter')) { const q = Math.floor(((mo + 9) % 12) / 3), fs = fyOf(y, mo), a = new Date(fs, 3 + q * 3, 1), e = new Date(a.getFullYear(), a.getMonth() + 3, 0); return { from: iso(a.getFullYear(), a.getMonth(), 1), to: iso(e.getFullYear(), e.getMonth(), e.getDate()), label: `Q${q + 1} FY ${fs}-${String(fs + 1).slice(2)}`, kind: 'quarter' }; }
    if (w('last', 'previous', 'pichle', 'pichhle', 'pichla', 'पिछले', 'पिछला') && w('fy', 'financial')) return Object.assign(fyRange(fyOf(y, mo) - 1), { kind: 'fy' });
    if (w('this', 'current', 'is', 'iss', 'इस') && w('fy', 'financial')) return Object.assign(fyRange(fyOf(y, mo)), { kind: 'fy' });
    if (w('fy', 'financial') && !w('year') && w('last', 'previous')) return Object.assign(fyRange(fyOf(y, mo) - 1), { kind: 'fy' });
    if (w('financial') && w('year')) return Object.assign(fyRange(fyOf(y, mo)), { kind: 'fy' });
    if (w('last', 'previous', 'pichle', 'pichhle', 'pichla', 'पिछले', 'पिछला') && w('year', 'saal', 'sal', 'varsh', 'साल', 'वर्ष')) return { from: iso(y - 1, 0, 1), to: iso(y - 1, 11, 31), label: `${y - 1}`, kind: 'year' };
    if (w('this', 'current', 'is', 'iss', 'इस') && w('year', 'saal', 'sal', 'varsh', 'साल', 'वर्ष')) return { from: iso(y, 0, 1), to: iso(y, 11, 31), label: `${y}`, kind: 'year' };
    if (w('this', 'current', 'is', 'iss', 'इस') && w('month', 'mahine', 'mahina', 'महीने', 'महीना')) return { from: iso(y, mo, 1), to: iso(y, mo, lastDay(y, mo)), label: `${MON_FULL[mo]} ${y}`, kind: 'month' };
    /* a month name, with or without a year */
    const mm = t.match(new RegExp('\\b' + MONTH_RE + '\\b(?:[\\s,]+(\\d{4}))?')) || t.match(/(जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)/);
    if (mm) {
      const mi = monthIndex(mm[1]);
      if (mi >= 0 && !(mm[1] === 'may' && !/\b(in|for|during|of|ka|ke|ki)\s+may\b|\bmay\s+(20\d\d|month)\b|\bmay\s*$/.test(t))) {
        const yr = mm[2] ? +mm[2] : (mi <= mo ? y : y - 1);
        return { from: iso(yr, mi, 1), to: iso(yr, mi, lastDay(yr, mi)), label: `${MON_FULL[mi]} ${yr}`, kind: 'month' };
      }
    }
    if (dts.length === 1) return { from: dts[0].s, to: dts[0].s, label: dayLabel(dts[0].s), kind: 'day' };
    const yr = t.match(/\b(?:in|for|during|of|year|saal|sal)\s+(20\d\d)\b/) || t.match(/^(20\d\d)$/);
    if (yr) return { from: iso(+yr[1], 0, 1), to: iso(+yr[1], 11, 31), label: yr[1], kind: 'year' };
    if (w('all', 'overall', 'ever', 'total', 'lifetime', 'sab', 'sabhi', 'sara', 'saara', 'abhi', 'tak') && (w('time', 'till', 'now', 'date', 'tak', 'ever', 'overall', 'lifetime', 'sab', 'total') || w('abhi'))) return { from: '0000-01-01', to: '9999-12-31', label: 'all time', kind: 'all' };
    return null;
  }

  /* ---------- work description: quantity, unit, rate ---------- */
  const UNIT_MAP = [
    [/^(sq\.?\s*ft|sqft|sft|sq ft|square\s*(?:feet|foot)|sq\.?\s*feet)$/, 'Sq.Ft'],
    [/^(sq\.?\s*m(?:t|tr)?|sqm|sq mt|square\s*(?:meters?|metres?))$/, 'Sq.Mt'],
    [/^(nos?|pcs|pieces?|units?)$/, 'Nos'],
    [/^(job|jobs)$/, 'Job'],
    [/^(l\/s|ls|lump\s*sum|lumpsum|l s|lump)$/, 'L/S']
  ];
  function unitOf(w) { const s = String(w).trim().toLowerCase(); for (const [re, u] of UNIT_MAP) if (re.test(s)) return u; return null; }

  function parseQtyRate(text, today) {
    const t = mask(text, today).replace(/\bat the rate of\b/g, ' at ');
    const out = { qty: null, unit: null, rate: null, lump: null };
    const uRe = '(sq\\.?\\s*ft|sqft|sft|square\\s*(?:feet|foot)|sq\\.?\\s*m(?:t|tr)?|sqm|square\\s*(?:meters?|metres?)|nos?|pcs|pieces?|units?|jobs?)';
    let m = t.match(new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + uRe + '\\b'));
    if (m) { out.qty = parseFloat(m[1]); out.unit = unitOf(m[2]); }
    const after = m ? t.slice(m.index + m[0].length) : t;
    const rm = after.match(/(?:@|\bat\b|\brate\b|\bper\b|\bx\b|\*|×|\bke hisab se\b|\bke rate se\b)\s*(?:rs\.?|inr|₹)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazar)?/);
    if (rm) { out.rate = parseFloat(rm[1].replace(/,/g, '')) * (rm[2] ? 1e3 : 1); }
    else if (m) {
      const am = after.match(/(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazar)?(?:\s*\/\s*(?:sq\.?\s*ft|sqft|sft|sqm|nos?|unit))?/) || after.match(/\b(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazar)?\s*(?:\/\s*(?:sq\.?\s*ft|sqft|sft|sqm|nos?|unit)|rs\b)/);
      if (am) out.rate = parseFloat(am[1].replace(/,/g, '')) * (am[2] ? 1e3 : 1);
    }
    if (out.qty == null || out.rate == null) {
      const lm = t.match(/\b(?:lump\s*sum|lumpsum|l\/s|fixed|flat|package|job|total|for|of|ka|ke liye)\b[^\d]{0,12}(?:rs\.?|inr|₹)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazar|lakhs?|lacs?|lac)?/);
      if (lm && out.qty == null) { let v = parseFloat(lm[1].replace(/,/g, '')); if (lm[2]) v *= /^(k|thousand|hazar)$/.test(lm[2]) ? 1e3 : 1e5; out.lump = v; }
    }
    return out;
  }

  /* ---------- payment mode ---------- */
  function findMode(text) {
    const T = ' ' + norm(text) + ' ';
    const any = (...ws) => ws.some(x => T.includes(' ' + x + ' ') || T.includes(x + ' ') && x.length > 5);
    if (any('upi', 'gpay', 'google pay', 'phonepe', 'phone pe', 'paytm', 'bhim', 'qr')) return 'UPI';
    if (any('cheque', 'check', 'chq', 'cheq', 'चेक')) return 'Cheque';
    if (any('cash', 'nakad', 'nagad', 'cash mein', 'नकद', 'कैश')) return 'Cash';
    if (any('transfer', 'neft', 'rtgs', 'imps', 'bank', 'online', 'net banking', 'netbanking', 'ट्रांसफर')) return 'Transfer';
    return null;
  }

  /* ---------- yes / no ---------- */
  const YES = new Set(['yes', 'y', 'yeah', 'yep', 'yup', 'ok', 'okay', 'sure', 'confirm', 'confirmed', 'proceed', 'correct', 'right', 'haan', 'han', 'ha', 'haa', 'hanji', 'haanji', 'ji', 'theek', 'thik', 'sahi', 'kardo', 'karo', 'kar', 'done', 'save', 'हाँ', 'हां', 'जी', 'ठीक', 'सही', 'करो']);
  const YES_PH = ['go ahead', 'do it', 'kar do', 'theek hai', 'thik hai', 'ok hai', 'yes please', 'please do', 'sounds good', 'कर दो', 'ठीक है', 'हाँ जी', 'हां जी'];
  const NO = new Set(['no', 'n', 'nope', 'nah', 'cancel', 'stop', 'nahi', 'nahin', 'nhi', 'mat', 'ruko', 'abort', 'na', 'नहीं', 'नही', 'रुको', 'मत']);
  const NO_PH = ['dont', "don't", 'do not', 'leave it', 'never mind', 'nevermind', 'rehne do', 'rahne do', 'chhod do', 'chod do', 'रहने दो', 'छोड़ दो'];
  function isYes(text) {
    const t = norm(text), tk = tokens(t);
    if (!tk.length || tk.length > 5) return false;
    if (NO_PH.some(p => t.includes(p)) || tk.some(x => NO.has(x))) return false;
    return tk.some(x => YES.has(x)) || YES_PH.some(p => t.includes(p));
  }
  function isNo(text) {
    const t = norm(text), tk = tokens(t);
    if (!tk.length || tk.length > 6) return false;
    return tk.some(x => NO.has(x)) || NO_PH.some(p => t.includes(p));
  }

  /* ---------- clients ---------- */
  const STOP = new Set(('a an the of for to from in on at by with and or is are was be am do does did me my mine you your i we our us it this that these those there here please pls kindly can could would should will shall tell show give get make create new add record received receive got paid pay payment payments mark set open view see check list find search lookup send share draft write full all any some each every about regarding against re ' +
    'bill bills invoice invoices quote quotes quotation quotations receipt receipts statement pending outstanding balance due overdue amount total income collection collected revenue gst tax client clients customer customers party work progress stage status reminder reminders summary report reports pdf excel csv backup sync today yesterday tomorrow week month year quarter last next previous current how what which who whom when where why much many kitna kitne kitni kya kaun kab kahan kaise kyun ' +
    'ka ki ke ko ne se me mein par pe hai hain tha thi the ho hua hui hue kar karo kardo kar do de do diya diye diyo dena liya liye lo lena aur ya bhi nahi nahin sab sabhi abhi ab phir fir bas jo jis jise wala wali wale wo woh yeh ye is iss us uss ek do teen ' +
    'baki baaki bakaya bakaaya dikhao dikha batao bata bhejo bhej banao bana likho likh khol kholo dekho dekh jama aya aaya mila mili milega milegi dena dedo hisab hisaab payment ' +
    'rs inr rupees rupee rupaye rs. k lakh lac crore cr thousand hazar upi cash cheque transfer bank online gpay paytm phonepe neft rtgs ' +
    'status update change edit delete remove cancel convert confirm decline declined converted open closed settle settled close paid unpaid partly part full half rest remaining balance ' +
    'whatsapp message text msg reminder polite firm gentle follow followup follow-up thanks thank ' +
    'sq ft sqft nos unit units job lump sum rate at per qty quantity one ones thing something').split(/\s+/));
  const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'shri', 'shree', 'smt', 'sri', 'dr', 'er', 'ar', 'm/s', 'ms.', 'mr.', 'mrs.', 'dr.', 'sh', 'ji', 'sir', 'madam', 'bhai', 'saab', 'sahab', 'sahib']);

  function nameTokens(name) { return tokens(name).filter(x => !TITLES.has(x) && x.length > 1); }
  function wordMatch(a, b) {
    if (a === b) return 1;
    if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)) && Math.min(a.length, b.length) >= 3) return 0.9;
    if (close(a, b)) return 0.85;
    return 0;
  }
  /* names: array of client names. returns [{name, score, exact}] best first */
  function matchClients(text, names) {
    const raw = tokens(text).filter(x => !/^\d/.test(x));
    const tk = raw.filter(x => !STOP.has(x));
    if (!tk.length) return [];
    const t = ' ' + norm(text) + ' ';
    const out = [];
    (names || []).forEach(name => {
      const nt = nameTokens(name); if (!nt.length) return;
      const full = norm(name);
      if (full.length >= 3 && t.includes(' ' + full + ' ')) { out.push({ name, score: 1.2 + full.length / 100, exact: true }); return; }
      let got = 0, tot = 0, strong = 0;
      nt.forEach(n => {
        const wgt = Math.max(1, n.length); tot += wgt;
        let best = 0; tk.forEach(x => { const s = wordMatch(x, n); if (s > best) best = s; });
        if (best > 0) { got += wgt * best; if (n.length >= 3) strong++; }
      });
      if (!strong) return;
      /* a text word that is not part of the name lowers the score a little only when the name has one word */
      let score = got / tot;
      /* every word the user typed is part of this name (e.g. just "rahul") */
      const covered = tk.filter(x => nt.some(n => wordMatch(x, n) > 0)).length;
      if (covered === tk.length) score = Math.max(score, 0.55 + 0.4 * (got / tot));
      /* one distinctive word of the name typed exactly (e.g. "anil ne 5000 bheje") */
      else if (nt.some(n => n.length >= 4 && tk.some(x => x === n))) score = Math.max(score, 0.55 + 0.4 * (got / tot));
      if (score >= 0.5) out.push({ name, score, exact: false });
    });
    out.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return out;
  }
  /* words in the text that look like a person/company name but match nobody */
  function leftoverWords(text) {
    return tokens(text).filter(x => !/^\d+$/.test(x) && !STOP.has(x) && x.length > 2);
  }

  /* ---------- language ---------- */
  const HING = new Set('kya hai hain kitna kitne kitni baki baaki bakaya bhejo bhej dikhao dikha batao bata banao bana karo kardo kar ka ki ke ko ne se mein par aaj kal abhi sab sabhi mujhe mera meri hamara nahi nahin haan han theek thik chahiye chahie diya diye mila mili aya aaya wala wali kab kaun kahan kaise kyun jama hisab hisaab paisa paise rupaye pichle pichhle mahine hafte din saal dedo dena likho khol kholo dekho'.split(' '));
  function isHinglish(text) {
    if (/[\u0900-\u097F]/.test(text)) return true;
    const tk = tokens(text); let n = 0;
    tk.forEach(x => { if (HING.has(x)) n++; });
    return n >= 1 && n / Math.max(1, tk.length) >= 0.15;
  }

  /* ---------- tying it together ---------- */
  function parse(text, today) {
    const raw = String(text == null ? '' : text).trim();
    const n = norm(raw), tk = tokens(raw);
    return {
      raw, n, tokens: tk, tokset: new Set(tk), nt: tk.join(' '), today,
      ids: findIds(raw), amounts: parseAmounts(raw, today), pct: parsePercent(raw),
      period: parsePeriod(raw, today), dates: parseDates(raw, today), mode: findMode(raw),
      qr: parseQtyRate(raw, today), hing: isHinglish(raw)
    };
  }
  /* does the sentence contain any of these words / phrases? (typo tolerant for long words) */
  function has(P, list) {
    const T = ' ' + P.nt + ' ';
    for (const w of list) {
      if (w.indexOf(' ') >= 0 || w.indexOf("'") >= 0 || w.indexOf('-') >= 0 || w.indexOf('/') >= 0) { const ph = tokens(w).join(' '); if (ph.indexOf(' ') < 0) { if (P.tokset.has(ph)) return true; continue; } if (T.includes(' ' + ph + ' ')) return true; continue; }
      if (P.tokset.has(w)) return true;
      if (w.length >= 6) for (const x of P.tokens) if (x.length >= 5 && close(x, w)) return true;
    }
    return false;
  }
  /* "starts with a verb like..." helper */
  const LEAD = /^(?:(?:please|pls|plz|kindly|can you|could you|would you|will you|hey|hi|ok|okay|sahayak|bhai|zara|zra)\s+)+/;
  const leadText = P => P.nt.replace(LEAD, '');
  const startsWith = (P, list) => { const t = leadText(P); return list.some(w => { const ph = tokens(w).join(' '); return t === ph || t.startsWith(ph + ' '); }); };

  return { norm, tokens, lev, sim, close, findIds, parseDates, mask, parseAmounts, parsePercent, parsePeriod, parseQtyRate, unitOf, findMode, isYes, isNo, matchClients, leftoverWords, isHinglish, parse, has, startsWith, addDaysIso, fyRange, fyOf, STOP, MON_FULL };
});
