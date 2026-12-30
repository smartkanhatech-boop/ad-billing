/* =====================================================================
   SKT Sahayak AI - the brain: skills, conversation state, answers.
   Works offline. It never talks to an AI server and never saves anything
   without asking "Yes / No" first. It reads and changes the app only through
   the small "app" adapter given to Sahayak.create(app), so it can be tested
   in Node with a pretend app.
   Built by Smart Kanha Tech
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sahayak-nlp.js'));
  else root.Sahayak = factory(root.SahayakNLP);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';

  function create(app) {
    const S = { pending: null, last: { client: null, billId: null, quoteId: null }, depth: 0 };
    let hingNow = false;

    /* ---------- tiny builders ---------- */
    const text = v => ({ t: 'text', v });
    const kpis = items => ({ t: 'kpi', items });
    const table = (head, rows, foot) => ({ t: 'table', head, rows, foot: foot || null });
    const list = items => ({ t: 'list', items });
    const draft = (v, phone) => ({ t: 'draft', v, phone: phone || '' });
    const bar = (label, pct) => ({ t: 'bar', label, pct });
    const say = (label, s) => ({ label, say: s == null ? label : s });
    const act = (label, name, args) => ({ label, do: name, args: args || {} });
    const reply = (parts, chips, o) => Object.assign({ parts: [].concat(parts), chips: chips || [] }, o || {});
    const H = (en, hi) => (hingNow && hi) ? hi : en;
    const rs = n => 'Rs. ' + app.fmt(n);
    const rs0 = n => 'Rs. ' + app.fmt0(n);
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

    /* ---------- data snapshot ---------- */
    function snap() {
      const today = app.today();
      const bills = app.bills(), quotes = app.quotes(), pays = app.payments(), clients = app.clients();
      const names = new Map();
      clients.forEach(c => names.set(c.name, c));
      bills.concat(quotes).forEach(r => { if (r.client && !names.has(r.client)) names.set(r.client, { name: r.client, phone: '' }); });
      return { today, bills, quotes, pays, clients, names: [...names.keys()], cmap: names };
    }
    const inR = (d, per) => !!d && (!per || (d >= per.from && d <= per.to));
    const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
    const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
    const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));

    /* ---------- context: client, bill, quote ---------- */
    const PRON = ['his', 'her', 'their', 'him', 'uska', 'uski', 'uske', 'iska', 'iski', 'iske', 'unka', 'unki', 'inka', 'usko', 'isko', 'same client', 'same party', 'this client', 'is client', 'us client', 'उसका', 'उसकी', 'इसका', 'इसकी'];
    function resolveClient(P, D) {
      const m = N.matchClients(P.raw, D.names);
      if (m.length) {
        const top = m[0];
        const tie = m.filter(x => top.score - x.score < 0.08 && !(top.exact && !x.exact));
        return { name: top.name, tie: tie.length > 1 ? tie.map(x => x.name) : null, fuzzy: !top.exact && top.score < 0.99 };
      }
      if (S.last.client && D.names.includes(S.last.client) && N.has(P, PRON)) return { name: S.last.client, tie: null, ctx: true };
      return null;
    }
    function resolveIds(P, D) {
      const out = { bill: null, quote: null, rec: null, ambiguous: null };
      P.ids.forEach(x => {
        const pick = (arr, prefix) => {
          if (x.id) return arr.find(r => r.id === x.id) || null;
          const c = arr.filter(r => new RegExp('^' + prefix + '-\\d{4}-0*' + x.seq + '$').test(r.id)).sort((a, b) => b.id.localeCompare(a.id));
          return c[0] || null;
        };
        if (x.kind === 'INV') out.bill = out.bill || pick(D.bills, 'INV');
        else if (x.kind === 'QUOT') out.quote = out.quote || pick(D.quotes, 'QUOT');
        else { const p = D.pays.find(p => (x.id && p.receiptNo === x.id) || (!x.id && new RegExp('^REC-\\d{4}-0*' + x.seq + '$').test(p.receiptNo || ''))); out.rec = out.rec || p || null; }
      });
      return out;
    }
    const noteBill = b => { if (b) { S.last.billId = b.id; S.last.client = b.client; } };
    const noteClient = c => { if (c) S.last.client = c; };

    /* ---------- asking back ---------- */
    function ask(P, skillId, question, chips) {
      if (S.depth >= 2) { S.pending = null; return reply(text(H('I could not work out the answer. Let us start again: say what you want in one line, for example "received 5000 from Rahul".', 'Samajh nahi aaya. Ek line me dobara bataiye, jaise "Rahul se 5000 mile".')), helpChips()); }
      S.pending = { type: 'ask', skill: skillId, base: P.raw, depth: S.depth + 1 };
      return reply(text(question), chips);
    }
    function askClient(P, skillId, tie) {
      const D = snap();
      const pool = tie || D.names.slice(0, 8);
      return ask(P, skillId, tie ? H(`Which one do you mean?`, 'Kaun sa wala?') : H('Which client?', 'Kis client ka?'), pool.slice(0, 8).map(n => say(n)));
    }
    function confirm(summary, action, o) {
      S.pending = { type: 'confirm', action, tweak: o && o.tweak };
      const chips = [say(H('Yes, do it', 'Haan, kar do'), 'yes'), say(H('No, cancel', 'Nahi, rehne do'), 'no')].concat((o && o.extra) || []);
      return reply([text(summary)], chips);
    }

    /* ---------- chips ---------- */
    function helpChips() {
      return [say('Pending payments'), say('Income this month'), say('Reminders'), say('New quotation'), say('What can you do?')];
    }

    /* ---------- skills ---------- */
    const skills = [];
    const add = s => skills.push(s);
    const W = {
      pending: ['pending', 'outstanding', 'baki', 'baaki', 'bakaya', 'unpaid', 'owe', 'owes', 'owing', 'dues', 'due amount', 'amount due', 'payment due', 'receivable', 'receivables', 'बाकी', 'बकाया', 'पेंडिंग', 'kitna dena', 'dena hai', 'lena hai', 'lene hain'],
      income: ['income', 'collection', 'collections', 'collected', 'revenue', 'earned', 'earning', 'earnings', 'kamai', 'kamaai', 'aamdani', 'amdani', 'turnover', 'sales', 'आमदनी', 'कमाई', 'billed', 'invoiced', 'received total', 'kitna aaya', 'kitna mila', 'kitna kamaya'],
      bill: ['bill', 'bills', 'invoice', 'invoices', 'final bill', 'बिल'],
      quote: ['quote', 'quotes', 'quotation', 'quotations', 'estimate', 'estimates', 'quot', 'कोटेशन'],
      pay: ['paid', 'received', 'receive', 'got', 'collected', 'diye', 'diya', 'aaya', 'aaye', 'mila', 'mile', 'jama', 'deposited', 'credited', 'दिए', 'दिया', 'मिला', 'आया', 'जमा', 'dediye', 'de diye', 'bheje', 'bheja', 'bhej diye', 'transferred'],
      payNoun: ['payment', 'payments', 'pay', 'advance', 'installment', 'instalment', 'भुगतान'],
      listV: ['show', 'list', 'all', 'dikhao', 'dikha', 'display', 'see', 'view', 'give me', 'batao', 'bata', 'dekho', 'fetch', 'दिखाओ', 'बताओ'],
      create: ['create', 'make', 'new', 'prepare', 'generate', 'banao', 'bana', 'naya', 'nayi', 'draw up', 'raise', 'बनाओ', 'नया', 'नई', 'issue'],
      draftV: ['draft', 'write', 'compose', 'message', 'msg', 'whatsapp', 'text', 'sms', 'likho', 'likh', 'bhejo', 'send', 'sandesh', 'भेजो', 'लिखो', 'email', 'mail'],
      remindV: ['remind', 'reminder', 'reminders', 'yaad', 'याद'],
      nav: ['open', 'go to', 'goto', 'go', 'take me', 'navigate', 'jao', 'khol', 'kholo', 'chalo', 'switch to', 'खोलो', 'जाओ']
    };

    /* ---- small talk and help ---- */
    add({
      id: 'smalltalk',
      score(P) {
        const tk = P.tokens.length;
        if (tk <= 4 && N.has(P, ['hi', 'hello', 'hey', 'namaste', 'namaskar', 'hii', 'hiii', 'helo', 'good morning', 'good afternoon', 'good evening', 'good night', 'नमस्ते', 'नमस्कार', 'jai shree krishna', 'ram ram', 'sat sri akal', 'salaam'])) return 0.95;
        if (tk <= 8 && N.has(P, ['thanks', 'thank you', 'thankyou', 'thx', 'shukriya', 'dhanyavad', 'dhanyawad', 'tysm', 'धन्यवाद', 'शुक्रिया']) && !N.has(P, ['message', 'msg', 'note', 'whatsapp', 'draft', 'write', 'likho', 'bhejo', 'send', 'for'])) return 0.95;
        if (N.has(P, ['who are you', 'your name', 'what are you', 'tum kaun ho', 'aap kaun ho', 'aap kaun hain', 'tera naam', 'tumhara naam', 'aapka naam', 'kaun ho tum', 'आप कौन हैं', 'तुम कौन हो']) ) return 0.95;
        if (N.has(P, ['help', 'madad', 'commands', 'what can you do', 'what do you do', 'kya kar sakte', 'kya kar sakta', 'kya kar sakti', 'kya kya kar', 'features', 'मदद', 'how do i use you', 'how to use you'])) return 0.9;
        if (tk <= 5 && N.has(P, ['bye', 'goodbye', 'see you', 'alvida', 'tata'])) return 0.9;
        if (tk <= 6 && N.has(P, ['how are you', 'kaise ho', 'kaisa hai', 'kya haal', 'whats up', "what's up", 'sup'])) return 0.9;
        if (tk <= 4 && N.has(P, ['ok', 'okay', 'cool', 'great', 'nice', 'good', 'badhiya', 'accha', 'achha', 'theek', 'thik']) && !N.isYes(P.raw)) return 0.6;
        return 0;
      },
      run(P) {
        const n = P.n;
        if (N.has(P, ['thanks', 'thank you', 'thankyou', 'thx', 'shukriya', 'dhanyavad', 'dhanyawad', 'tysm', 'धन्यवाद', 'शुक्रिया'])) return reply(text(H('You are welcome! Tell me if you need anything else.', 'Koi baat nahi! Aur kuch chahiye to bataiye.')), helpChips());
        if (N.has(P, ['bye', 'goodbye', 'see you', 'alvida', 'tata'])) return reply(text(H('Goodbye! I will be here whenever you need me.', 'Phir milte hain! Zaroorat ho to bula lijiye.')));
        if (N.has(P, ['who are you', 'your name', 'what are you', 'tum kaun ho', 'aap kaun ho', 'aap kaun hain', 'tera naam', 'tumhara naam', 'aapka naam', 'kaun ho tum', 'आप कौन हैं', 'तुम कौन हो'])) return reply(text('I am **SKT Sahayak AI**, the assistant inside this billing app, made by Smart Kanha Tech. I work offline on your own data: I find numbers, prepare bills and quotations, record payments, write reminder messages and check your records. I always ask "Yes / No" before I change anything.'), helpChips());
        if (N.has(P, ['how are you', 'kaise ho', 'kaisa hai', 'kya haal', 'whats up', "what's up", 'sup'])) return reply(text(H('I am ready to work. What shall we do?', 'Main taiyaar hoon. Bataiye kya karna hai?')), helpChips());
        if (N.has(P, ['help', 'madad', 'commands', 'what can you do', 'what do you do', 'kya kar sakte', 'kya kar sakta', 'kya kar sakti', 'kya kya kar', 'features', 'मदद', 'how do i use you', 'how to use you'])) return helpReply();
        if (/^(good|hi|hello|hey|namaste|namaskar|hii|helo)/.test(n) || N.has(P, ['नमस्ते', 'नमस्कार'])) {
          if (/namaste|namaskar|नमस्/.test(n)) hingNow = true;
          const D = snap(), rem = app.reminders();
          const line = rem.length ? H(`You have **${plural(rem.length, 'reminder')}** waiting.`, `Aapke **${rem.length} reminder** baaki hain.`) : H('Nothing urgent right now.', 'Abhi koi zaroori kaam nahi hai.');
          return reply(text(H('Hello! I am **SKT Sahayak AI**. ', 'Namaste! Main **SKT Sahayak AI** hoon. ') + line), helpChips());
        }
        return reply(text(H('Okay. What next?', 'Theek hai. Ab kya karein?')), helpChips());
      }
    });
    function helpReply() {
      return reply([text('I am **SKT Sahayak AI**. Type or speak in English, Hinglish or Hindi. For example:'), list([
        { title: 'Money', sub: '"pending of Rahul", "income last month", "who owes me the most?", "gst this quarter"' },
        { title: 'Payments', sub: '"received 25k from Priya by UPI", "Anil paid full"' },
        { title: 'Documents', sub: '"new quotation for Mehta 800 sqft structural design at 40", "convert QUOT-2026-004 to bill", "pdf of INV-2026-010"' },
        { title: 'Follow-up', sub: '"reminders", "what should I do today?", "write a reminder for Rahul in Hinglish"' },
        { title: 'Work progress', sub: '"progress of Gupta", "set Column grid plan to 60%", "mark Rahul footing completed"' },
        { title: 'Checks and tools', sub: '"check my data", "gst on 25000", "50000 in words", "set credit days to 20", "backup"' },
        { title: 'Help', sub: '"how do I record a part payment?", "where is my data saved?"' }
      ]), text('I never save or delete anything without asking you first.')], helpChips());
    }

    /* ---- navigation ---- */
    const VIEWS = [
      ['dashboard', ['dashboard', 'home', 'main screen', 'home screen', 'डैशबोर्ड']],
      ['reminders', ['reminders', 'reminder page', 'reminder screen', 'notifications']],
      ['builder', ['new bill', 'new quotation', 'new quote', 'builder', 'new document', 'form', 'create page']],
      ['quotes', ['quotes', 'quotations', 'quotation', 'quote list', 'कोटेशन']],
      ['bills', ['bills', 'invoices', 'bill list', 'बिल']],
      ['progress', ['progress', 'work progress', 'projects', 'project list']],
      ['reports', ['reports', 'report', 'statements', 'charts', 'analytics', 'रिपोर्ट']],
      ['settings', ['settings', 'setting', 'preferences', 'setup', 'company details', 'bank details', 'सेटिंग']]
    ];
    add({
      id: 'nav',
      score(P) {
        if (P.ids.length || P.amounts.length) return 0;
        const verb = N.startsWith(P, W.nav.concat(['show me the', 'show my'])) && !N.startsWith(P, ['show']) || N.has(P, ['go to', 'take me to', 'take me', 'switch to', 'navigate to']);
        const hit = VIEWS.find(v => N.has(P, v[1]));
        if (!hit) return 0;
        if (verb) return 0.9;
        if (P.tokens.length <= 2) return 0.72;
        return 0;
      },
      run(P) {
        const hit = VIEWS.find(v => N.has(P, v[1]));
        app.exec('nav', { view: hit[0] });
        return reply(text(H(`Opening **${cap(hit[0] === 'builder' ? 'new document' : hit[0])}**.`, `**${cap(hit[0] === 'builder' ? 'new document' : hit[0])}** khol raha hoon.`)));
      }
    });

    /* ---- create quotation / bill ---- */
    function guessNewClientName(raw) {
      const m = raw.match(/(?:\bfor\b|\bto\b|\bke liye\b|\bka\b|\bki\b|\bke\b|\bclient\b|\bparty\b)\s+(?:mr\.?|mrs\.?|ms\.?|shri|smt\.?|dr\.?|m\/s)?\s*([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F .'&-]{1,40})/i);
      if (!m) return null;
      const words = m[1].trim().split(/\s+/), out = [];
      for (const w of words) {
        const lw = w.toLowerCase().replace(/[.,]/g, '');
        if (!lw || N.STOP.has(lw) || /^\d/.test(lw) || ['structural', 'design', 'drawing', 'plan', 'layout', 'elevation', 'interior', 'site', 'visit', 'facade', 'electrical', 'plumbing', 'architecture', 'architectural', '3d', '2d', 'work', 'house', 'home', 'building', 'residence', 'villa', 'shop', 'office', 'flat'].includes(lw)) break;
        out.push(w.replace(/[.,]$/, ''));
        if (out.length >= 4) break;
      }
      return out.length ? out.map(cap).join(' ') : null;
    }
    function matchWork(P, catalog) {
      const tk = P.tokens.filter(x => !N.STOP.has(x) && !/^\d+$/.test(x));
      const rows = [];
      Object.keys(catalog).forEach(cat => {
        const ct = N.tokens(cat).filter(x => x.length > 2 && x !== 'and');
        const catHit = ct.length && ct.every(c => tk.some(x => x === c || N.close(x, c) || (x.length >= 4 && c.startsWith(x))));
        let best = null;
        (catalog[cat] || []).forEach(d => {
          const dt = N.tokens(d).filter(x => x.length > 2 && !['and', 'the', 'for'].includes(x));
          if (!dt.length) return;
          const hit = dt.filter(c => tk.some(x => x === c || N.close(x, c) || (x.length >= 4 && c.startsWith(x)))).length;
          const cov = hit / dt.length;
          if (cov >= 0.6 && hit >= 1 && (!best || cov > best.cov)) best = { d, cov };
        });
        if (best) rows.push({ cat, desc: best.d });
        else if (catHit) rows.push({ cat, desc: (catalog[cat] || [])[0] || cat });
      });
      /* a few natural words */
      const syn = [[['structural', 'structure', 'rcc'], 'Structural Design'], [['architect', 'architecture', 'architectural', 'plan', 'layout', 'planning'], 'Architecture & Design'], [['interior', 'interiors'], 'Interior'], [['electrical', 'plumbing', 'electric'], 'Electrical & Plumbing'], [['3d', '2d', 'facade', 'elevation', 'render'], '2D & 3D'], [['site', 'visit', 'supervision'], 'Site Visit']];
      if (!rows.length) syn.forEach(([ws, cat]) => { if (catalog[cat] && ws.some(w => tk.includes(w)) && !rows.find(r => r.cat === cat)) rows.push({ cat, desc: catalog[cat][0] }); });
      return rows;
    }
    function itemFromWork(rows, qr, amt) {
      let qty = qr.qty, rate = qr.rate, unit = qr.unit;
      if (qty == null && qr.lump != null) { qty = 1; rate = qr.lump; unit = 'L/S'; }
      else if (qty == null && amt != null) { qty = 1; rate = amt; unit = 'L/S'; }
      if (qty == null) return null;
      if (rate == null) rate = 0;
      const rr = rows.length ? rows : [{ cat: 'Additional', desc: 'Work as discussed' }];
      return { category: rr.map(r => r.cat).join('\n'), desc: rr.length > 1 ? rr.map(r => `${r.cat} (${r.desc})`).join('\n') : rr[0].desc, unit: unit || 'Sq.Ft', qty, rate, merged_rows: rr };
    }
    /* "800 sqft structural at 40 and interior 25" -> one item per work part */
    function parseItems(P, catalog) {
      const segs = P.raw.split(/\s*(?:,|;|\+|&|\band\b|\baur\b|\bplus\b)\s*/i).filter(x => x.trim());
      const items = []; let pq = null, pu = null;
      segs.forEach((seg, i) => {
        const SP = N.parse(seg, P.today), rows = matchWork(SP, catalog), qr = SP.qr;
        const nums = SP.amounts.map(a => a.value);
        if (!rows.length && qr.qty == null && qr.lump == null) return;
        let it = null;
        if (qr.qty != null) { it = itemFromWork(rows, qr, null); pq = qr.qty; pu = it.unit; }
        else if (rows.length && qr.lump == null && nums.length && pq != null && !/\b(lump|fixed|flat|package|l\/s)\b/.test(SP.n)) it = itemFromWork(rows, { qty: pq, unit: pu, rate: nums[nums.length - 1], lump: null }, null);
        else if (rows.length && (qr.lump != null || nums.length)) it = itemFromWork(rows, { qty: null, unit: null, rate: null, lump: qr.lump != null ? qr.lump : nums[nums.length - 1] }, null);
        if (it) items.push(it);
      });
      return items;
    }
    add({
      id: 'create_doc',
      score(P) {
        const isBill = N.has(P, W.bill), isQuote = N.has(P, W.quote);
        const verb = N.has(P, W.create) || N.startsWith(P, ['add bill', 'add quotation', 'add quote']);
        if ((isBill || isQuote) && N.startsWith(P, ['quotation for', 'quote for', 'bill for', 'invoice for', 'quotation to', 'quote to']) && P.amounts.length && !N.has(P, W.pay)) return 0.85;
        if ((isBill || isQuote) && verb && !N.has(P, ['convert', 'confirm', 'reject', 'decline', 'cancel']) && !P.ids.length) return 0.88;
        if (N.has(P, ['create', 'make', 'new', 'banao', 'bana', 'naya', 'nayi']) && !isBill && !isQuote && !P.ids.length && !P.amounts.length && N.matchClients(P.raw, snapNames()).length && P.tokens.length <= 8 && !N.has(P, W.pay) && !N.has(P, ['reminder', 'message', 'msg', 'whatsapp', 'receipt', 'statement'])) return 0.62;
        if (verb && N.has(P, ['for']) && P.amounts.length && N.has(P, ['sqft', 'sq ft', 'lump sum', 'lumpsum']) && !N.has(P, W.pay)) return 0.7;
        return 0;
      },
      run(P) {
        const D = snap();
        const type = N.has(P, W.quote) ? 'QUOTATION' : N.has(P, W.bill) ? 'FINAL BILL' : null;
        if (!type) return ask(P, 'create_doc', H('A quotation or a bill?', 'Quotation ya bill?'), [say('Quotation', 'quotation'), say('Bill', 'bill')]);
        const cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'create_doc', cl.tie);
        let name = cl ? cl.name : guessNewClientName(P.raw), isNew = false;
        if (!name) return ask(P, 'create_doc', H(`Who is the client for this ${type === 'QUOTATION' ? 'quotation' : 'bill'}?`, `Ye ${type === 'QUOTATION' ? 'quotation' : 'bill'} kis client ke liye hai?`), D.names.slice(0, 6).map(n => say(n)));
        if (!cl) isNew = true;
        noteClient(isNew ? null : name);
        const c = D.cmap.get(name);
        const items = parseItems(P, app.catalog());
        const gstKey = (P.pct != null && ['0%', '5%', '12%', '18%'].includes(P.pct + '%')) ? P.pct + '%' : null;
        const args = { type, name, phone: c ? c.phone || '' : '', items, gst: gstKey, date: P.dates.length === 1 && !P.period ? P.dates[0].s : null };
        app.exec('prefillBuilder', args);
        const total = items.reduce((t, it) => t + it.qty * it.rate, 0);
        const gst = gstKey || app.gstDefault();
        const lines = [`I filled the form for **${name}**${isNew ? ' (new client)' : ''}: ${type === 'QUOTATION' ? 'quotation' : 'bill'}.`];
        items.forEach(item => lines.push(`• ${item.merged_rows.map(r => r.cat).join(' + ')}: ${item.qty} ${item.unit} × ${rs0(item.rate)} = **${rs0(item.qty * item.rate)}**`));
        if (items.length) lines.push(`Total before GST **${rs0(total)}** (GST ${gst} is added in the form).`);
        else lines.push('I did not catch the work or the amount, so please add the items in the form.');
        lines.push('Nothing is saved yet. Check it and press **Save**.');
        const item = items[0];
        const chips = [act('Open the form', 'nav', { view: 'builder' })];
        if (!item) chips.push(say('Cancel', 'ok'));
        return reply(text(lines.join('\n')), chips);
      }
    });

    /* ---- record payment ---- */
    function payQuestion(P) {
      const q = N.has(P, ['kitna', 'kitne', 'how much', 'how many', 'kya', 'what', 'which', 'kaun', 'who', 'when', 'kab', 'total', 'list', 'show', 'dikhao', 'history', 'balance']);
      return q;
    }
    add({
      id: 'record_payment',
      score(P) {
        const D = null;
        const past = N.has(P, W.pay), noun = N.has(P, W.payNoun);
        const money = P.amounts.length > 0;
        const recVerb = N.startsWith(P, ['record', 'add', 'enter', 'save', 'log', 'mark', 'note']);
        if (N.has(P, ['full payment', 'fully paid', 'paid in full', 'paid full', 'poora', 'pura', 'poori', 'pura de diya', 'sab de diya', 'clear'] ) && (past || noun)) return 0.9;
        if (past && money && !payQuestion(P) && !N.has(P, ['pending', 'baki', 'baaki'])) return 0.95;
        if (recVerb && noun && !payQuestion(P)) return 0.9;
        if (past && !money && !payQuestion(P) && P.tokens.length <= 7 && N.matchClients(P.raw, snapNames()).length && !N.has(P, W.listV) && !N.has(P, ['bills', 'bill', 'quote', 'quotation'])) return 0.8;
        return 0;
      },
      run(P) { return runPayment(P); }
    });
    function snapNames() { return snap().names; }
    function runPayment(P) {
      const D = snap();
      const ids = resolveIds(P, D);
      let bill = ids.bill;
      let cl = resolveClient(P, D);
      if (!bill) {
        if (cl && cl.tie) return askClient(P, 'record_payment', cl.tie);
        if (!cl && S.last.billId && !P.tokens.some(x => false)) {
          const lb = D.bills.find(b => b.id === S.last.billId);
          if (lb && N.has(P, ['this', 'it', 'is', 'isme', 'isko', 'same', 'uska', 'iska', 'uspe']) ) bill = lb;
        }
        if (!bill && !cl) return ask(P, 'record_payment', H('Who paid? Give the client name or the bill number.', 'Kisne diya? Client ka naam ya bill number bataiye.'), D.bills.filter(b => b.pending > 0.5).sort((a, b) => b.pending - a.pending).slice(0, 5).map(b => say(`${b.client} (${rs0(b.pending)})`, b.client)));
        if (!bill) {
          const open = D.bills.filter(b => b.client === cl.name && b.pending > 0.5 && !b.closed);
          noteClient(cl.name);
          if (!open.length) return reply(text(H(`**${cl.name}** has no pending bill. Nothing to record against.`, `**${cl.name}** ka koi bill baaki nahi hai.`)), [say(`Statement of ${cl.name}`, `statement of ${cl.name}`), say('Pending payments')]);
          const amt0 = P.amounts.length ? P.amounts[0].value : null;
          const byAmt = amt0 != null ? open.filter(b => Math.abs(b.pending - amt0) < 0.5) : [];
          if (open.length === 1) bill = open[0];
          else if (byAmt.length === 1) bill = byAmt[0];
          else return ask(P, 'record_payment', H(`**${cl.name}** has ${open.length} unpaid bills. Which one?`, `**${cl.name}** ke ${open.length} bill baaki hain. Kaun sa?`), open.sort(byDateDesc).slice(0, 6).map(b => say(`${b.id}: ${rs0(b.pending)} pending`, b.id)));
        }
      }
      noteBill(bill);
      if (bill.pending <= 0.5 || bill.closed) return reply(text(H(`**${bill.id}** (${bill.client}) is already fully paid.`, `**${bill.id}** (${bill.client}) ka poora payment mil chuka hai.`)), [act('Open bill', 'openBill', { id: bill.id })]);
      /* amount */
      let amount = P.amounts.length ? P.amounts.filter(a => !(a.value === bill.pending && false))[0].value : null;
      if (amount != null && /\b(\d+)\s*(?:rs|rupees?)?\b/.test('') ) amount = amount;
      if (amount == null) {
        if (N.has(P, ['full', 'fully', 'poora', 'pura', 'poori', 'sab', 'all', 'complete', 'clear', 'settle', 'remaining', 'rest', 'baki', 'baaki'])) amount = bill.pending;
        else if (N.has(P, ['half', 'aadha', 'adha', 'aadhe'])) amount = r2(bill.pending / 2);
      }
      if (amount == null) return ask(P, 'record_payment', H(`How much did **${bill.client}** pay against **${bill.id}**? Pending is ${rs(bill.pending)}.`, `**${bill.client}** ne **${bill.id}** me kitna diya? Baki ${rs(bill.pending)} hai.`), [say(`Full ${rs0(bill.pending)}`, String(bill.pending)), say(`Half ${rs0(bill.pending / 2)}`, String(r2(bill.pending / 2)))]);
      if (!(amount > 0)) return reply(text('The amount must be more than zero.'));
      const mode = P.mode || 'UPI';
      let date = app.today();
      if (P.period && P.period.kind === 'day') date = P.period.from; else if (P.dates.length === 1) date = P.dates[0].s;
      if (date > app.today()) date = app.today();
      const over = amount > bill.pending + 0.5;
      const build = (amount, mode, date, modeDefault) => {
        const summary = `Record this payment?\n**${bill.client}** · ${bill.id}\nAmount: **${rs(amount)}**\nMode: **${mode}**${modeDefault ? ' (tell me if it was cash, cheque or transfer)' : ''}\nDate: **${app.fmtDate(date)}**\nPending after this: **${rs(Math.max(0, bill.pending - amount))}**`;
        return confirm(summary, {
          name: 'recordPayment', args: { billId: bill.id, amount, date, mode, note: 'Added via Sahayak' },
          after: res => reply([text(`Saved. Receipt **${res.receiptNo}** is ready. Pending on ${bill.id}: **${rs(res.pending)}**.`)], [act('Receipt PDF', 'receiptPdf', { id: res.payId }), say('Thank-you message', `thank you message for ${bill.id}`), act('Open bill', 'openBill', { id: bill.id })])
        }, {
          tweak: P2 => {
            const m = P2.mode, a = P2.amounts.length ? P2.amounts[0].value : null, d = P2.period && P2.period.kind === 'day' ? P2.period.from : null;
            if (!m && a == null && !d && !N.has(P2, ['full', 'poora', 'pura'])) return null;
            const na = N.has(P2, ['full', 'poora', 'pura']) ? bill.pending : (a != null ? a : amount);
            if (na > bill.pending + 0.5) return reply(text(`That is more than the pending ${rs(bill.pending)}. I will use the pending amount instead.`)), build(bill.pending, m || mode, d || date, false);
            return build(na, m || mode, d || date, false);
          },
          extra: ['Cash', 'Cheque', 'Transfer', 'UPI'].filter(x => x !== mode).map(x => say(`Mode: ${x}`, `mode ${x.toLowerCase()}`))
        });
      };
      if (over) {
        S.pending = null;
        const r = build(bill.pending, mode, date, !P.mode);
        r.parts.unshift(text(`${rs(amount)} is more than the pending ${rs(bill.pending)} on ${bill.id}, so I set the amount to the pending balance.`));
        return r;
      }
      return build(amount, mode, date, !P.mode);
    }

    /* ---- pending / overdue ---- */
    add({
      id: 'pending',
      score(P) {
        const D = null;
        const p = N.has(P, W.pending), od = N.has(P, ['overdue', 'late payment', 'late', 'delayed', 'lapsed', 'past due', 'der se', 'ladde']);
        if (N.has(P, W.quote) && !N.has(P, W.bill)) return 0;
        if (N.has(P, ['work pending', 'kaam baki', 'kaam pending', 'stage pending', 'progress pending'])) return 0;
        if (p && N.has(P, W.pay) && P.amounts.length && !payQuestion(P)) return 0;
        if (od && (N.has(P, W.bill) || N.has(P, W.payNoun) || P.tokens.length <= 4 || N.has(P, ['client', 'clients', 'kaun', 'who']))) return 0.92;
        if (p) return 0.86;
        if (N.has(P, ['kitna lena', 'kitna dena', 'kisne nahi diya', 'kisne paisa nahi diya', 'who has not paid', 'who hasnt paid', "who hasn't paid", 'not paid', 'who owes', 'owes me', 'biggest dues'])) return 0.9;
        return 0;
      },
      run(P) {
        const D = snap(), today = D.today;
        const od = N.has(P, ['overdue', 'late', 'delayed', 'lapsed', 'past due', 'der se']);
        const cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'pending', cl.tie);
        let bills = D.bills.filter(b => b.pending > 0.5 && !b.closed);
        if (P.period && P.period.kind !== 'all' && !['day'].includes(P.period.kind)) bills = bills.filter(b => inR(b.date, P.period));
        if (od) bills = bills.filter(b => b.due && b.due < today);
        if (cl) { noteClient(cl.name); bills = bills.filter(b => b.client === cl.name); }
        const total = sum(bills, b => b.pending), overdue = sum(bills.filter(b => b.due && b.due < today), b => b.pending);
        if (!bills.length) return reply(text(cl ? H(`**${cl.name}** has nothing ${od ? 'overdue' : 'pending'}.`, `**${cl.name}** ka kuch ${od ? 'overdue' : 'baki'} nahi hai.`) : H(od ? 'Nothing is overdue. 🎉' : 'No pending payments. Everything is collected. 🎉', od ? 'Kuch overdue nahi hai.' : 'Koi payment baki nahi hai.')), helpChips());
        const k = kpis([{ label: od ? 'Overdue' : 'Pending', value: rs0(total), tone: 'bad' }, { label: 'Of which overdue', value: rs0(overdue), tone: overdue ? 'warn' : 'ok' }, { label: 'Bills', value: String(bills.length) }]);
        if (cl) {
          bills.sort((a, b) => (a.due || '').localeCompare(b.due || ''));
          const rows = bills.map(b => [b.id, app.fmtDate(b.date), (b.due && b.due < today ? '⚠ ' : '') + app.fmtDate(b.due), app.fmt0(b.amount), app.fmt0(b.paid), app.fmt0(b.pending)]);
          const ph = D.cmap.get(cl.name);
          return reply([text(H(`**${cl.name}** owes **${rs(total)}** across ${plural(bills.length, 'bill')}.`, `**${cl.name}** ka **${rs(total)}** baki hai (${bills.length} bill).`)), k, table(['Bill', 'Date', 'Due', 'Amount', 'Paid', 'Pending'], rows, ['Total', '', '', '', '', app.fmt0(total)])],
            [say(`Write reminder for ${cl.name}`, `write payment reminder for ${cl.name}`), say(`Received from ${cl.name}`, `received payment from ${cl.name}`), say(`Statement PDF`, `statement of ${cl.name}`)]);
        }
        const by = new Map();
        bills.forEach(b => { const e = by.get(b.client) || { client: b.client, pending: 0, n: 0, od: 0, oldest: null }; e.pending += b.pending; e.n++; if (b.due && b.due < today) { e.od += b.pending; if (!e.oldest || b.due < e.oldest) e.oldest = b.due; } by.set(b.client, e); });
        const rows = [...by.values()].sort((a, b) => b.pending - a.pending);
        const top = rows.slice(0, 8);
        return reply([text(H(`${od ? 'Overdue' : 'Pending'} payments: **${rs(total)}** from ${plural(rows.length, 'client')}.`, `${od ? 'Overdue' : 'Baki'} payment: **${rs(total)}**, ${rows.length} client se.`)), k,
          list(top.map(e => ({ title: e.client, sub: `${plural(e.n, 'bill')}${e.od ? ` · overdue ${rs0(e.od)} (oldest due ${app.fmtDate(e.oldest)})` : ''}`, tag: rs0(e.pending), tone: e.od ? 'bad' : 'warn', actions: [say('Details', `pending of ${e.client}`), say('Remind', `write payment reminder for ${e.client}`)] }))),
          rows.length > 8 ? text(`...and ${rows.length - 8} more client(s). Ask "pending of <name>" for details.`) : text('')],
          [say('Overdue only', 'overdue bills'), say('Reminders'), say('Income this month')]);
      }
    });

    /* ---- income, collection, top clients, compare ---- */
    function monthsOf(per) {
      const out = []; let [y, m] = per.from.split('-').map(Number); const [ey, em] = per.to.split('-').map(Number);
      while ((y < ey || (y === ey && m <= em)) && out.length < 36) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
      return out;
    }
    function stats(D, per, client) {
      let pays = D.pays.filter(p => inR(p.date, per)), bills = D.bills.filter(b => inR(b.date, per)), quotes = D.quotes.filter(q => inR(q.date, per));
      if (client) { pays = pays.filter(p => p.client === client); bills = bills.filter(b => b.client === client); quotes = quotes.filter(q => q.client === client); }
      return {
        collected: r2(sum(pays, p => p.amount)), nPays: pays.length,
        billed: r2(sum(bills, b => b.amount)), nBills: bills.length,
        pendingOnThese: r2(sum(bills.filter(b => !b.closed), b => b.pending)),
        gst: r2(sum(bills, b => b.tax)), quotesN: quotes.length, quotesV: r2(sum(quotes, q => q.amount)),
        pays, bills, quotes
      };
    }
    const prevPeriod = per => {
      const k = per.kind;
      if (k === 'year') { const y = +per.from.slice(0, 4) - 1; return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y), kind: 'year' }; }
      if (k === 'fy') { const s = +per.from.slice(0, 4) - 1; return Object.assign(N.fyRange(s), { kind: 'fy' }); }
      if (k === 'quarter') { const a = new Date(+per.from.slice(0, 4), +per.from.slice(5, 7) - 4, 1), e = new Date(a.getFullYear(), a.getMonth() + 3, 0); const f = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { from: f(a), to: f(e), label: 'previous quarter', kind: 'quarter' }; }
      const a = new Date(+per.from.slice(0, 4), +per.from.slice(5, 7) - 2, 1), e = new Date(a.getFullYear(), a.getMonth() + 1, 0); const f = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { from: f(a), to: f(e), label: `${N.MON_FULL[a.getMonth()]} ${a.getFullYear()}`, kind: 'month' };
    };
    const thisMonth = today => { const y = +today.slice(0, 4), m = +today.slice(5, 7); const last = new Date(y, m, 0).getDate(); return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: `${y}-${String(m).padStart(2, '0')}-${last}`, label: `${N.MON_FULL[m - 1]} ${y}`, kind: 'month' }; };
    const thisFy = today => Object.assign(N.fyRange(N.fyOf(+today.slice(0, 4), +today.slice(5, 7) - 1)), { kind: 'fy' });
    add({
      id: 'income',
      score(P) {
        const inc = N.has(P, W.income);
        const top = N.has(P, ['top', 'best', 'biggest', 'highest', 'sabse zyada', 'sabse bada', 'sabse bade']) && N.has(P, ['client', 'clients', 'customer', 'customers', 'party', 'parties']);
        const cmp = N.has(P, ['compare', 'comparison', 'versus', 'vs', 'compared']) && !N.has(P, ['quote', 'quotation']);
        if (top) return 0.92;
        if (cmp && (inc || P.period || N.has(P, ['month', 'year', 'quarter']))) return 0.92;
        if (inc && !N.has(P, ['gst', 'tax'])) return 0.88;
        if (N.has(P, ['kitna', 'how much']) && N.has(P, ['aaya', 'mila', 'kamaya', 'earned', 'made', 'collected', 'received', 'came in']) && !P.amounts.length) return 0.85;
        if (N.has(P, ['business', 'performance', 'how is business', 'how are we doing', 'business kaisa', 'kaisa chal raha']) && P.tokens.length <= 8) return 0.8;
        return 0;
      },
      run(P) {
        const D = snap(), today = D.today;
        const cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'income', cl.tie);
        const cmp = N.has(P, ['compare', 'comparison', 'versus', 'vs', 'compared']);
        const top = N.has(P, ['top', 'best', 'biggest', 'highest', 'sabse zyada', 'sabse bada', 'sabse bade']) && N.has(P, ['client', 'clients', 'customer', 'customers', 'party', 'parties']);
        let per = P.period && P.period.kind !== 'day' ? P.period : (P.period || null);
        if (cl) noteClient(cl.name);
        if (top) {
          per = per || thisFy(today);
          const m = new Map(); D.pays.filter(p => inR(p.date, per)).forEach(p => m.set(p.client, (m.get(p.client) || 0) + p.amount));
          const rows = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
          if (!rows.length) return reply(text(`No payments received in ${per.label}.`), helpChips());
          const tot = rows.reduce((s, r) => s + r[1], 0), all = sum(D.pays.filter(p => inR(p.date, per)), p => p.amount);
          return reply([text(`Top clients by money received in **${per.label}**:`), list(rows.map((r, i) => ({ title: `${i + 1}. ${r[0]}`, sub: `${Math.round(r[1] / all * 100)}% of all collection`, tag: rs0(r[1]), tone: 'ok', actions: [say('Details', `status of ${r[0]}`)] }))), text(`Top ${rows.length} bring in ${Math.round(tot / all * 100)}% of ${rs0(all)}.`)], [say('Income this month'), say('Pending payments')]);
        }
        if (cmp) {
          let a = per || thisMonth(today);
          if (/\b(last|previous|pichle|pichhle)\b/.test(P.n) && /\b(this|current|is|iss)\b/.test(P.n)) a = N.parsePeriod(P.n.replace(/\b(last|previous|pichle|pichhle)\b/g, 'this'), today) || a;
          else if (/\b(last|previous|pichle|pichhle)\b/.test(P.n) && !P.period) a = thisMonth(today);
          const b = prevPeriod(a), A = stats(D, a, cl && cl.name), B2 = stats(D, b, cl && cl.name);
          const A0 = a; const row = (l, x, y) => [l, app.fmt0(x), app.fmt0(y), (x - y >= 0 ? '+' : '-') + app.fmt0(Math.abs(x - y)), y ? Math.round((x - y) / y * 100) + '%' : '-'];
          return reply([text(`**${a.label}** compared with **${b.label}**${cl ? ' for ' + cl.name : ''}:`), table(['', a.label, b.label, 'Change', '%'], [row('Collected', A.collected, B2.collected), row('Billed', A.billed, B2.billed), row('Quotes value', A.quotesV, B2.quotesV)])],
            [say('Top clients'), say('Pending payments')]);
        }
        const perUse = per || thisMonth(today);
        const st = stats(D, perUse, cl && cl.name);
        const parts = [text(`${cl ? `**${cl.name}** · ` : ''}**${perUse.label}**${perUse.kind === 'all' ? '' : ` (${app.fmtDate(perUse.from)} to ${app.fmtDate(perUse.to)})`}`),
          kpis([{ label: 'Received', value: rs0(st.collected), tone: 'ok' }, { label: 'Billed', value: rs0(st.billed) }, { label: 'Still pending on these bills', value: rs0(st.pendingOnThese), tone: st.pendingOnThese ? 'warn' : 'ok' }, { label: 'GST on bills', value: rs0(st.gst) }, { label: 'Quotes sent', value: `${st.quotesN} · ${rs0(st.quotesV)}` }])];
        if (!per) parts.unshift(text(H('You did not give a period, so I used this month.', 'Period nahi bataya, isliye is mahine ka dikha raha hoon.')));
        const months = monthsOf(perUse.kind === 'all' ? { from: D.bills.concat(D.pays).map(x => x.date).filter(Boolean).sort()[0] || today, to: today } : perUse);
        if (months.length > 1 && months.length <= 24) {
          const rows = months.map(mo => { const mm = { from: mo + '-01', to: mo + '-31' }; const s2 = stats(D, mm, cl && cl.name); return [N.MON_FULL[+mo.slice(5) - 1].slice(0, 3) + ' ' + mo.slice(0, 4), app.fmt0(s2.billed), app.fmt0(s2.collected)]; });
          parts.push(table(['Month', 'Billed', 'Received'], rows, ['Total', app.fmt0(st.billed), app.fmt0(st.collected)]));
        }
        if (!cl && st.pays.length) {
          const m = new Map(); st.pays.forEach(p => m.set(p.client, (m.get(p.client) || 0) + p.amount));
          const rows = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
          parts.push(text('Top payers: ' + rows.map(r => `${r[0]} (${rs0(r[1])})`).join(', ')));
        }
        return reply(parts, [say('Last month', 'income last month'), say('This financial year', 'income this financial year'), say('Compare with previous', `compare ${perUse.label}`), act('PDF summary', 'summaryPdf', perUse)]);
      }
    });

    /* ---- gst ---- */
    add({
      id: 'gst',
      score(P) {
        if (!N.has(P, ['gst', 'tax', 'taxes'])) return 0;
        if (P.amounts.length && !P.period) return 0;
        if (N.has(P, ['how', 'kaise', 'where', 'kahan', 'change default', 'set default'])) return 0;
        return 0.85;
      },
      run(P) {
        const D = snap(), per = P.period || thisFy(D.today), cl = resolveClient(P, D);
        let bills = D.bills.filter(b => inR(b.date, per)); if (cl && !cl.tie) bills = bills.filter(b => b.client === cl.name);
        const gst = r2(sum(bills, b => b.tax)), total = r2(sum(bills, b => b.amount));
        const withGst = bills.filter(b => b.tax > 0);
        return reply([text(`GST on bills dated **${per.label}**${cl && !cl.tie ? ' for ' + cl.name : ''}:`), kpis([{ label: 'Taxable value', value: rs0(total - gst) }, { label: 'GST', value: rs0(gst), tone: 'warn' }, { label: 'Bill total', value: rs0(total) }]),
          text(`${withGst.length} of ${bills.length} bills carry GST. Bills made with "Hide GST" show 0. This is the GST printed on bills, not a GST return.`)], [say('GST this month', 'gst this month'), say('GST last quarter', 'gst last quarter')]);
      }
    });

    /* ---- lookup: one bill, quote, receipt or client ---- */
    function billCard(b, D) {
      const od = b.due && b.due < D.today && b.pending > 0.5 && !b.closed;
      const lines = [`**${b.id}** · ${b.client}`, `Date ${app.fmtDate(b.date)} · due ${app.fmtDate(b.due)}${od ? ' (overdue ' + b.overdueDays + ' days)' : ''}`];
      return reply([text(lines.join('\n')), kpis([{ label: 'Amount', value: rs0(b.amount) }, { label: 'Paid', value: rs0(b.paid), tone: 'ok' }, { label: 'Pending', value: rs0(b.pending), tone: b.pending > 0.5 ? (od ? 'bad' : 'warn') : 'ok' }]), bar(`Work progress`, b.progress), text(`Status: **${b.closed ? 'Settled' : b.status}**${b.quotationId ? ' · from ' + b.quotationId : ''}`)],
        [act('Open', 'openBill', { id: b.id }), act('PDF', 'pdfDoc', { k: 'invoices', id: b.id })].concat(b.pending > 0.5 && !b.closed ? [say('Record payment', `received payment on ${b.id}`), say('Reminder message', `write payment reminder for ${b.id}`)] : [])
      );
    }
    function clientCard(name, D) {
      const bills = D.bills.filter(b => b.client === name), quotes = D.quotes.filter(q => q.client === name), pays = D.pays.filter(p => p.client === name);
      const billed = sum(bills, b => b.amount), paid = sum(pays, p => p.amount), pend = sum(bills.filter(b => !b.closed), b => b.pending);
      const last = pays.sort(byDateDesc)[0], c = D.cmap.get(name) || {};
      const od = sum(bills.filter(b => b.due && b.due < D.today && b.pending > 0.5 && !b.closed), b => b.pending);
      const open = quotes.filter(q => q.status === 'Open');
      noteClient(name);
      return reply([text(`**${name}**${c.phone ? ' · ' + c.phone : ' · no phone saved'}`), kpis([{ label: 'Billed', value: rs0(billed) }, { label: 'Received', value: rs0(paid), tone: 'ok' }, { label: 'Pending', value: rs0(pend), tone: pend > 0.5 ? 'warn' : 'ok' }]),
        text(`${plural(bills.length, 'bill')}, ${plural(quotes.length, 'quotation')}${open.length ? ` (${open.length} open)` : ''}${od ? ` · **${rs0(od)} overdue**` : ''}${last ? `\nLast payment: ${rs0(last.amount)} on ${app.fmtDate(last.date)} (${last.mode})` : '\nNo payment received yet.'}`)],
        [say('Pending bills', `pending of ${name}`), say('Statement PDF', `statement of ${name}`), say('Progress', `progress of ${name}`)].concat(pend > 0.5 ? [say('Reminder message', `write payment reminder for ${name}`)] : []));
    }
    add({
      id: 'lookup',
      score(P) {
        if (P.ids.length && !N.has(P, W.pay) && !N.has(P, ['convert', 'confirm', 'decline', 'reject', 'close', 'settle', 'pdf', 'download', 'print', 'remind', 'message', 'progress', 'stage', 'delete', 'set', 'update', 'mark', 'change', 'reopen', 'declined', 'receipt', 'statement'])) return 0.9;
        if (N.has(P, ['status', 'details', 'detail', 'info', 'about', 'summary', 'profile', 'history', 'card', 'record', 'kaisa', 'kya hua', 'hisab', 'hisaab', 'हिसाब']) && N.matchClients(P.raw, snapNames()).length && !N.has(P, ['progress', 'stage', 'work'])) return 0.82;
        if (N.matchClients(P.raw, snapNames()).length && P.tokens.length <= 4 && !P.amounts.length) return 0.65;
        return 0;
      },
      run(P) {
        const D = snap(), ids = resolveIds(P, D);
        if (P.ids.length) {
          if (ids.bill) { noteBill(ids.bill); return billCard(ids.bill, D); }
          if (ids.quote) { const q = ids.quote; S.last.quoteId = q.id; noteClient(q.client); return reply([text(`**${q.id}** · ${q.client}\nDate ${app.fmtDate(q.date)} · Amount **${rs0(q.amount)}** · Status **${q.status}**${q.billId ? ' → ' + q.billId : ''}`)], [act('View', 'viewDoc', { k: 'quotations', id: q.id }), act('PDF', 'pdfDoc', { k: 'quotations', id: q.id })].concat(q.status === 'Open' ? [say('Convert to bill', `convert ${q.id} to bill`), say('Mark declined', `${q.id} declined`)] : q.status === 'Declined' ? [say('Reopen', `reopen ${q.id}`)] : []));
          }
          if (ids.rec) { const p = ids.rec; noteClient(p.client); return reply([text(`Receipt **${p.receiptNo}** · ${p.client}\n${rs(p.amount)} on ${app.fmtDate(p.date)} by ${p.mode} against ${p.billId}`)], [act('Receipt PDF', 'receiptPdf', { id: p.id }), act('Open bill', 'openBill', { id: p.billId })]); }
          return reply(text(H('I could not find that number. Check the bill number or ask me "list bills".', 'Ye number nahi mila. Bill number check kijiye ya "list bills" bolo.')), [say('List bills', 'list bills'), say('List quotations', 'list quotations')]);
        }
        const cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'lookup', cl.tie);
        if (cl) return clientCard(cl.name, D);
        return reply(text('Which client or bill?'), helpChips());
      }
    });

    /* ---- list documents, payments, clients ---- */
    add({
      id: 'list_docs',
      score(P) {
        const lv = N.has(P, W.listV) || N.startsWith(P, ['bills', 'quotes', 'quotations', 'payments', 'receipts', 'clients']);
        const noun = N.has(P, W.bill) || N.has(P, W.quote) || N.has(P, ['payments', 'receipts', 'clients', 'customers', 'parties', 'projects']);
        if (lv && noun && !N.has(P, ['pdf', 'excel', 'csv', 'download', 'export'])) return 0.76;
        if (noun && P.tokens.length <= 3 && !N.has(P, W.nav)) return 0.6;
        return 0;
      },
      run(P) {
        const D = snap(), cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'list_docs', cl.tie);
        const per = P.period && P.period.kind !== 'all' ? P.period : null;
        if (N.has(P, ['clients', 'customers', 'parties']) && !N.has(P, W.bill)) {
          const rows = D.names.map(n => { const bs = D.bills.filter(b => b.client === n); return { n, billed: sum(bs, b => b.amount), pend: sum(bs.filter(b => !b.closed), b => b.pending) }; }).sort((a, b) => b.billed - a.billed);
          if (!rows.length) return reply(text('No clients yet. A client is added when you save the first quotation or bill.'));
          return reply([text(`You have **${plural(rows.length, 'client')}**:`), list(rows.slice(0, 12).map(r => ({ title: r.n, sub: `Billed ${rs0(r.billed)}`, tag: r.pend > 0.5 ? rs0(r.pend) + ' pending' : 'clear', tone: r.pend > 0.5 ? 'warn' : 'ok', actions: [say('Details', `status of ${r.n}`)] }))), rows.length > 12 ? text(`...and ${rows.length - 12} more.`) : text('')]);
        }
        if (N.has(P, ['payments', 'receipts', 'payment', 'receipt']) && !N.has(P, W.bill) && !N.has(P, W.quote)) {
          let ps = D.pays.slice(); if (cl) { ps = ps.filter(p => p.client === cl.name); noteClient(cl.name); } if (per) ps = ps.filter(p => inR(p.date, per));
          ps.sort(byDateDesc);
          if (!ps.length) return reply(text('No payments found for that.'), helpChips());
          return reply([text(`**${plural(ps.length, 'payment')}**${cl ? ' from ' + cl.name : ''}${per ? ' in ' + per.label : ''}, total **${rs0(sum(ps, p => p.amount))}**${ps.length > 10 ? ' (latest 10 shown)' : ''}:`), table(['Date', 'Client', 'Mode', 'Receipt', 'Amount'], ps.slice(0, 10).map(p => [app.fmtDate(p.date), p.client, p.mode, p.receiptNo || '-', app.fmt0(p.amount)]))], ps.slice(0, 3).map(p => act(`Receipt ${p.receiptNo || ''}`.trim(), 'receiptPdf', { id: p.id })));
        }
        if (N.has(P, W.quote) && !N.has(P, W.bill)) {
          let qs = D.quotes.slice(); if (cl) { qs = qs.filter(q => q.client === cl.name); noteClient(cl.name); } if (per) qs = qs.filter(q => inR(q.date, per));
          const st = N.has(P, ['open', 'pending', 'waiting', 'unconfirmed', 'baki']) ? 'Open' : N.has(P, ['declined', 'rejected', 'lost']) ? 'Declined' : N.has(P, ['converted', 'confirmed', 'approved', 'accepted']) ? 'Converted' : null;
          if (st) qs = qs.filter(q => q.status === st);
          qs.sort(byDateDesc);
          if (!qs.length) return reply(text(`No ${st ? st.toLowerCase() + ' ' : ''}quotations found.`), helpChips());
          return reply([text(`**${plural(qs.length, st ? st.toLowerCase() + ' quotation' : 'quotation')}**${cl ? ' for ' + cl.name : ''}, worth **${rs0(sum(qs, q => q.amount))}**${qs.length > 10 ? ' (latest 10 shown)' : ''}:`), table(['Quote', 'Date', 'Client', 'Status', 'Amount'], qs.slice(0, 10).map(q => [q.id, app.fmtDate(q.date), q.client, q.status, app.fmt0(q.amount)]))],
            qs.filter(q => q.status === 'Open').slice(0, 3).map(q => say(`Convert ${q.id}`, `convert ${q.id} to bill`)));
        }
        let bs = D.bills.slice(); if (cl) { bs = bs.filter(b => b.client === cl.name); noteClient(cl.name); } if (per) bs = bs.filter(b => inR(b.date, per));
        const st = N.has(P, ['unpaid']) ? 'Unpaid' : N.has(P, ['partly', 'partial', 'part']) ? 'Partly paid' : N.has(P, ['paid', 'cleared', 'settled']) ? 'Paid' : null;
        if (st) bs = bs.filter(b => (st === 'Paid' ? (b.status === 'Paid' || b.closed) : b.status === st && !b.closed));
        bs.sort(byDateDesc);
        if (!bs.length) return reply(text('No bills found for that.'), helpChips());
        return reply([text(`**${plural(bs.length, st ? st.toLowerCase() + ' bill' : 'bill')}**${cl ? ' for ' + cl.name : ''}${per ? ' in ' + per.label : ''}, billed **${rs0(sum(bs, b => b.amount))}**, pending **${rs0(sum(bs.filter(b => !b.closed), b => b.pending))}**${bs.length > 10 ? ' (latest 10 shown)' : ''}:`),
          table(['Bill', 'Date', 'Client', 'Amount', 'Pending'], bs.slice(0, 10).map(b => [b.id, app.fmtDate(b.date), b.client, app.fmt0(b.amount), app.fmt0(b.pending)]))], bs.slice(0, 3).map(b => say(b.id, b.id)));
      }
    });

    /* ---- reminders, today, suggestions ---- */
    add({
      id: 'reminders',
      score(P) {
        if ((N.has(P, W.remindV) || N.has(P, ['follow up', 'followup', 'follow-up'])) && (P.ids.length || N.matchClients(P.raw, snapNames()).length)) return 0;
        if (N.has(P, ['reminders', 'reminder', 'due today', 'due soon', 'follow up', 'followup', 'follow-up', 'follow ups', 'to do', 'todo', 'agenda', 'priorities', 'priority', 'kya karna hai', 'aaj ka kaam', 'what should i do', 'what to do', 'what next', 'suggest', 'suggestion', 'suggestions', 'advice', 'kya karun', 'aaj kya', 'mera din', 'my day', 'whats due', "what's due", 'needs attention', 'attention'])) return N.has(P, W.draftV) && N.has(P, ['reminder']) ? 0.3 : 0.88;
        if (N.has(P, ['due']) && P.tokens.length <= 4 && !N.has(P, W.pending)) return 0.8;
        return 0;
      },
      run(P) {
        const D = snap(), rem = app.reminders();
        const iss = dataIssues(D);
        if (!rem.length && !iss.length) return reply(text(H('You are all caught up. No reminders and no problems in your data. 👍', 'Sab theek hai. Koi reminder ya data problem nahi hai. 👍')), helpChips());
        const icon = { overdue: '⏰', due: '📅', qexpired: '⌛', qfollow: '📞' };
        const items = rem.slice(0, 7).map(r => ({
          title: `${icon[r.kind] || '•'} ${r.client}`, sub: r.text, tag: r.amount ? rs0(r.amount) : '', tone: r.sev >= 2 || r.kind === 'overdue' ? 'bad' : 'warn',
          actions: [say('Message', `write ${r.kind === 'overdue' || r.kind === 'due' ? 'payment reminder' : 'quotation follow-up'} for ${r.id}`), act('Snooze', 'snooze', { k: r.kind === 'qfollow' || r.kind === 'qexpired' ? 'quotations' : 'invoices', id: r.id, kind: r.kind })]
        }));
        const parts = [];
        parts.push(text(rem.length ? H(`**${plural(rem.length, 'reminder')}** need attention:`, `**${rem.length} reminder** par dhyan dena hai:`) : 'No reminders today.'));
        if (items.length) parts.push(list(items));
        if (rem.length > 7) parts.push(text(`...and ${rem.length - 7} more on the Reminders screen.`));
        if (iss.length) parts.push(text(`Also, I found **${plural(iss.length, 'thing')}** to check in your data. Say "check my data" to see them.`));
        return reply(parts, [act('Open reminders', 'nav', { view: 'reminders' }), say('Pending payments'), say('Check my data')]);
      }
    });

    /* ---- message drafts ---- */
    function waPhone(ph) { const d = String(ph || '').replace(/\D/g, ''); if (d.length === 10) return '91' + d; if (d.length === 12 && d.startsWith('91')) return d; return d.length >= 11 ? d : ''; }
    function buildDraft(kind, lang, o) {
      const co = app.company().name || 'our office', nm = o.client;
      const hi = lang === 'hi';
      if (kind === 'thanks') return hi
        ? `Namaste ${nm} ji,\n${o.bill} ke liye ${rs(o.amount)} ${o.mode ? '(' + o.mode + ') ' : ''}${app.fmtDate(o.date)} ko mil gaye. Dhanyavaad!${o.pending > 0.5 ? `\nBaki rakam: ${rs(o.pending)}.` : '\nAapka payment poora ho gaya hai.'}\n\n- ${co}`
        : `Dear ${nm},\nThank you. We have received ${rs(o.amount)} ${o.mode ? 'by ' + o.mode + ' ' : ''}on ${app.fmtDate(o.date)} against ${o.bill}.${o.receipt ? ' Receipt: ' + o.receipt + '.' : ''}${o.pending > 0.5 ? `\nBalance pending: ${rs(o.pending)}.` : '\nYour account for this bill is now fully settled.'}\n\nRegards,\n${co}`;
      if (kind === 'quote') return hi
        ? `Namaste ${nm} ji,\nHamne ${app.fmtDate(o.date)} ko quotation ${o.id} (${rs(o.amount)}) bheja tha. Kya aap apna nirnay bata sakte hain? Koi badlav chahiye to zaroor bataiye.\n\nDhanyavaad,\n${co}`
        : `Dear ${nm},\nWe shared quotation ${o.id} for ${rs(o.amount)} on ${app.fmtDate(o.date)}. Could you please let us know your decision? We are happy to discuss any changes.\n\nThank you,\n${co}`;
      const list2 = o.bills.map(b => `${b.id} (${rs0(b.pending)}${b.due ? ', due ' + app.fmtDate(b.due) : ''})`).join(', ');
      if (kind === 'firm') return hi
        ? `Namaste ${nm} ji,\nAapka ${rs(o.total)} ${list2} ke liye abhi tak baki hai${o.days > 0 ? ` (${o.days} din se overdue)` : ''}. Kripya ise jald se jald, ${app.fmtDate(o.deadline)} tak, clear kar dein. Payment milne tak aage ka kaam rok diya jayega.\nPehle hi bhej diya ho to batayein.\n\nDhanyavaad,\n${co}`
        : `Dear ${nm},\nThis is a follow-up regarding the outstanding amount of ${rs(o.total)} against ${list2}${o.days > 0 ? `, overdue by ${o.days} days` : ''}. Kindly clear it by ${app.fmtDate(o.deadline)}. Further work may be put on hold until the payment is received.\nIf you have already paid, please share the details.\n\nRegards,\n${co}`;
      return hi
        ? `Namaste ${nm} ji,\nAapka ${rs(o.total)} ${list2} ke liye baki hai. Kripya suvidha anusaar payment kar dein. Agar pehle hi bhej diya ho to is message ko ignore karein.\n\nDhanyavaad,\n${co}`
        : `Dear ${nm},\nHope you are well. This is a gentle reminder that ${rs(o.total)} is pending against ${list2}. Kindly arrange the payment at your earliest convenience. If you have already paid, please ignore this message.\n\nThank you,\n${co}`;
    }
    add({
      id: 'draft_message',
      score(P) {
        const ms = N.has(P, W.draftV), rm = N.has(P, W.remindV);
        const ent = P.ids.length || N.matchClients(P.raw, snapNames()).length;
        if (N.has(P, ['follow up', 'followup', 'follow-up']) && ent) return 0.88;
        if (N.has(P, ['thank you message', 'thanks message', 'thank you note', 'thanks note', 'dhanyavad message'])) return 0.95;
        if ((ms && rm) || N.has(P, ['follow up message', 'follow-up message', 'followup message', 'payment message', 'reminder message', 'reminder msg', 'dunning'])) return 0.93;
        if (rm && ent && !P.tokset.has('reminders') && !N.has(P, ['snooze', 'pause'])) return 0.88;
        if (ms && ent && N.has(P, ['whatsapp', 'message', 'msg', 'text', 'draft', 'likho', 'sms', 'email', 'mail'])) return 0.86;
        return 0;
      },
      run(P) {
        const D = snap(), ids = resolveIds(P, D);
        const lang = (P.hing || N.has(P, ['hinglish', 'hindi', 'हिंदी'])) && !N.has(P, ['english']) ? 'hi' : 'en';
        const wantFirm = N.has(P, ['firm', 'final', 'strict', 'last', 'urgent', 'strong', 'serious', 'sakht', 'strictly', 'legal']);
        const wantThanks = N.has(P, ['thank', 'thanks', 'thankyou', 'thank you', 'dhanyavad', 'shukriya', 'धन्यवाद']);
        const wantQuote = N.has(P, W.quote) || !!ids.quote;
        let cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'draft_message', cl.tie);
        let client = cl ? cl.name : (ids.bill ? ids.bill.client : ids.quote ? ids.quote.client : ids.rec ? ids.rec.client : null);
        if (!client && S.last.billId) { const lb = D.bills.find(b => b.id === S.last.billId); if (lb && wantThanks) client = lb.client; }
        if (!client) {
          const owing = new Map(); D.bills.filter(b => b.pending > 0.5 && !b.closed).forEach(b => owing.set(b.client, (owing.get(b.client) || 0) + b.pending));
          return ask(P, 'draft_message', H('For which client should I write the message?', 'Kis client ke liye message likhun?'), [...owing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(e => say(`${e[0]} (${rs0(e[1])})`, e[0])));
        }
        noteClient(client);
        const phone = waPhone((D.cmap.get(client) || {}).phone);
        const finish = (txt, label) => reply([text(`${label} for **${client}**${phone ? '' : ' (no phone saved, so WhatsApp opens without a number)'}:`), draft(txt, phone)], [say(lang === 'hi' ? 'In English' : 'In Hinglish', `${lang === 'hi' ? 'english ' : 'hinglish '}${wantFirm ? 'firm ' : wantThanks ? 'thank you ' : ''}message for ${client}`), say(wantFirm ? 'Polite version' : 'Firmer version', `${wantFirm ? '' : 'firm '}payment reminder for ${client}`)]);
        if (wantThanks) {
          const p = (ids.rec && ids.rec) || D.pays.filter(x => x.client === client && (!ids.bill || x.billId === ids.bill.id)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || 0)[0];
          if (!p) return reply(text(`I could not find a payment from ${client}.`), helpChips());
          const b = D.bills.find(x => x.id === p.billId) || {};
          return finish(buildDraft('thanks', lang, { client, bill: p.billId, amount: p.amount, mode: p.mode, date: p.date, receipt: p.receiptNo, pending: b.pending || 0 }), 'Thank-you message');
        }
        if (wantQuote) {
          const q = ids.quote || D.quotes.filter(x => x.client === client && x.status === 'Open').sort(byDateDesc)[0];
          if (!q) return reply(text(`${client} has no open quotation to follow up.`), helpChips());
          return finish(buildDraft('quote', lang, q), 'Quotation follow-up');
        }
        const bills = ids.bill ? [ids.bill] : D.bills.filter(b => b.client === client && b.pending > 0.5 && !b.closed).sort((a, b) => (a.due || '').localeCompare(b.due || ''));
        if (!bills.length) return reply(text(H(`**${client}** has nothing pending, so no reminder is needed. Want a thank-you message instead?`, `**${client}** ka kuch baki nahi hai. Dhanyavaad message likhun?`)), [say('Thank-you message', `thank you message for ${client}`)]);
        const days = Math.max(0, ...bills.map(b => b.overdueDays || 0));
        const deadline = N.addDaysIso(D.today, 3);
        return finish(buildDraft(wantFirm ? 'firm' : 'polite', lang, { client, bills, total: sum(bills, b => b.pending), days, deadline }), wantFirm ? 'Firm payment reminder' : 'Payment reminder');
      }
    });

    /* ---- quotation actions ---- */
    add({
      id: 'quote_actions',
      score(P) {
        const conv = N.has(P, ['convert', 'confirm', 'confirmed', 'approved', 'accepted', 'approve', 'accept', 'badlo', 'finalise', 'finalize', 'make it a bill', 'turn into bill', 'into bill', 'to bill', 'bill mein', 'bill me', 'bill bana']);
        const dec = N.has(P, ['declined', 'decline', 'rejected', 'reject', 'refused', 'lost', 'not interested', 'said no', 'cancelled', 'cancel', 'mana kar diya', 'mana kiya', 'nahi chahiye', 'reject kar']);
        const reop = N.has(P, ['reopen', 're-open', 'undo decline', 'reopened']);
        const q = N.has(P, W.quote) || P.ids.some(x => x.kind === 'QUOT');
        if (q && (conv || dec || reop) && !N.has(P, ['pdf', 'download'])) return 0.92;
        if (conv && N.has(P, ['bill']) && P.ids.some(x => x.kind === 'QUOT')) return 0.95;
        return 0;
      },
      run(P) {
        const D = snap(), ids = resolveIds(P, D);
        const reop = N.has(P, ['reopen', 're-open', 'undo decline', 'reopened']);
        const dec = !reop && N.has(P, ['declined', 'decline', 'rejected', 'reject', 'refused', 'lost', 'not interested', 'said no', 'cancelled', 'cancel', 'mana kar diya', 'mana kiya', 'nahi chahiye', 'reject kar']);
        let q = ids.quote;
        if (!q) {
          const cl = resolveClient(P, D);
          if (cl && cl.tie) return askClient(P, 'quote_actions', cl.tie);
          const want = reop ? 'Declined' : 'Open';
          let pool = D.quotes.filter(x => x.status === want);
          if (cl) { pool = pool.filter(x => x.client === cl.name); noteClient(cl.name); }
          else if (S.last.quoteId && pool.find(x => x.id === S.last.quoteId) && N.has(P, ['this', 'it', 'is', 'isko', 'same'])) pool = pool.filter(x => x.id === S.last.quoteId);
          if (!pool.length) return reply(text(`I found no ${want.toLowerCase()} quotation${cl ? ' for ' + cl.name : ''}.`), [say('List quotations', 'list quotations')]);
          if (pool.length > 1) return ask(P, 'quote_actions', H('Which quotation?', 'Kaun si quotation?'), pool.sort(byDateDesc).slice(0, 6).map(x => say(`${x.id} · ${x.client} · ${rs0(x.amount)}`, x.id)));
          q = pool[0];
        }
        S.last.quoteId = q.id; noteClient(q.client);
        if (reop) {
          if (q.status !== 'Declined') return reply(text(`${q.id} is ${q.status.toLowerCase()}, not declined, so there is nothing to reopen.`));
          return confirm(`Reopen **${q.id}** (${q.client}, ${rs0(q.amount)})?`, { name: 'reopenQuote', args: { id: q.id }, after: () => reply(text(`Done. ${q.id} is open again.`), [say('Follow-up message', `quotation follow-up for ${q.id}`)]) });
        }
        if (dec) {
          if (q.status !== 'Open') return reply(text(`${q.id} is already ${q.status.toLowerCase()}.`));
          return confirm(`Mark **${q.id}** (${q.client}, ${rs0(q.amount)}) as **declined** by the client? Reminders for it will stop.`, { name: 'declineQuote', args: { id: q.id }, after: () => reply(text(`Done. ${q.id} is marked as declined.`), [say('Reopen', `reopen ${q.id}`)]) });
        }
        if (q.status === 'Converted') return reply(text(`${q.id} is already converted${q.billId ? ' to ' + q.billId : ''}.`), q.billId ? [say(`Open ${q.billId}`, q.billId)] : []);
        if (q.status === 'Declined') return reply(text(`${q.id} was declined. Reopen it first if the client has changed their mind.`), [say('Reopen', `reopen ${q.id}`)]);
        return confirm(`Convert **${q.id}** (${q.client}, ${rs0(q.amount)}) into a **bill** dated today? The quotation is kept and marked as converted. The payment due date will be ${app.fmtDate(N.addDaysIso(D.today, app.cfg().creditDays))}.`,
          { name: 'convertQuote', args: { id: q.id }, after: res => { S.last.billId = res.billId; return reply(text(`Done. Created **${res.billId}** for ${q.client}.`), [act('Open bill', 'openBill', { id: res.billId }), say('Record advance', `received advance on ${res.billId}`)]); } });
      }
    });

    /* ---- work progress ---- */
    function matchStage(raw, stages) {
      const tk = N.tokens(raw).filter(x => !N.STOP.has(x) && !/^\d+$/.test(x));
      let best = null;
      stages.forEach(s => {
        const st = N.tokens(s.title).filter(x => x.length > 2 && x !== 'and');
        if (!st.length) return;
        const hit = st.filter(c => tk.some(x => x === c || N.close(x, c) || (x.length >= 4 && c.startsWith(x)))).length;
        const cov = hit / st.length;
        if (hit && (!best || cov > best.cov)) best = { s, cov };
      });
      return best && best.cov >= 0.5 ? best.s : null;
    }
    add({
      id: 'progress',
      score(P) {
        const setv = N.has(P, ['set', 'update', 'mark', 'change', 'make', 'complete', 'completed', 'done', 'finished', 'finish', 'start', 'started', 'hold', 'poora', 'pura', 'shuru']);
        const topic = N.has(P, ['progress', 'stage', 'stages', 'work', 'project', 'projects', 'kaam', 'column', 'footing', 'elevation', 'drawing', 'drawings', 'layout']);
        if (N.has(P, ['progress', 'stage', 'stages', 'projects', 'kaam', 'work status', 'work pending']) && !N.has(P, ['progress pdf', 'progress report']) && !N.has(P, ['pdf'])) return 0.88;
        if (setv && P.pct != null && (N.matchClients(P.raw, snapNames()).length || P.ids.length)) return 0.9;
        if (setv && topic && (N.matchClients(P.raw, snapNames()).length || P.ids.length) && N.has(P, ['completed', 'complete', 'done', 'finished', 'started', 'hold', 'poora', 'pura', 'shuru'])) return 0.88;
        return 0;
      },
      run(P) {
        const D = snap(), ids = resolveIds(P, D);
        const cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'progress', cl.tie);
        let bills = D.bills;
        if (ids.bill) bills = [ids.bill]; else if (cl) { bills = bills.filter(b => b.client === cl.name); noteClient(cl.name); }
        const wantSet = N.has(P, ['set', 'update', 'mark', 'change', 'complete', 'completed', 'done', 'finished', 'finish', 'start', 'started', 'hold', 'poora', 'pura', 'shuru']) && (P.pct != null || N.has(P, ['completed', 'complete', 'done', 'finished', 'finish', 'started', 'start', 'hold', 'poora', 'pura', 'shuru']));
        if (!ids.bill && !cl && !wantSet) {
          const act2 = bills.filter(b => !b.closed && b.progress < 100 && b.stages && b.stages.length).sort((a, b) => b.progress - a.progress);
          if (!act2.length) return reply(text('No projects are running right now.'), helpChips());
          return reply([text(`**${plural(act2.length, 'project')}** in progress:`), list(act2.slice(0, 8).map(b => ({ title: `${b.client} · ${b.id}`, sub: `${b.stages.filter(s => s.status === 'Completed').length}/${b.stages.length} stages done`, tag: b.progress + '%', tone: b.progress >= 70 ? 'ok' : 'warn', actions: [say('Stages', `progress of ${b.id}`)] })))], [act('Open progress', 'nav', { view: 'progress' })]);
        }
        if (!ids.bill && !cl && S.last.billId) { const lb = D.bills.find(b => b.id === S.last.billId); if (lb) bills = [lb]; }
        bills = bills.filter(b => b.stages && b.stages.length);
        if (!bills.length) return reply(text('I found no project with work stages for that.'), [act('Open progress', 'nav', { view: 'progress' })]);
        let bill = bills.length === 1 ? bills[0] : null;
        if (!bill) {
          const open = bills.filter(b => !b.closed && b.progress < 100);
          if (open.length === 1) bill = open[0];
          else return ask(P, 'progress', H('Which project?', 'Kaun sa project?'), bills.sort(byDateDesc).slice(0, 6).map(b => say(`${b.id} · ${b.client} · ${b.progress}%`, b.id)));
        }
        noteBill(bill);
        if (!wantSet) {
          return reply([text(`**${bill.client}** · ${bill.id}: overall **${bill.progress}%**`), ...bill.stages.map(s => bar(`${s.title} · ${s.status}`, s.percent))], [act('Progress report PDF', 'progressPdf', { id: bill.id }), act('Open progress', 'nav', { view: 'progress' }), say('Mark all completed', `mark all stages completed for ${bill.id}`)]);
        }
        const status = N.has(P, ['completed', 'complete', 'done', 'finished', 'finish', 'poora', 'pura']) ? 'Completed' : N.has(P, ['hold', 'paused', 'ruko']) ? 'On hold' : N.has(P, ['started', 'start', 'shuru', 'begin']) && P.pct == null ? 'In progress' : null;
        let pct = P.pct != null ? Math.max(0, Math.min(100, P.pct)) : null;
        if (pct == null && !status) { const a = P.amounts.find(x => !x.cur && x.value >= 0 && x.value <= 100); if (a) pct = a.value; }
        if (pct == null && !status) return ask(P, 'progress', 'What percent is done?', [25, 50, 75, 100].map(n => say(n + '%', String(n) + '%')));
        const all = N.has(P, ['all', 'every', 'sab', 'sabhi', 'saare']);
        const stage = all ? null : matchStage(P.raw, bill.stages);
        if (!all && !stage) return ask(P, 'progress', H('Which stage?', 'Kaun sa stage?'), bill.stages.slice(0, 8).map(s => say(`${s.title} (${s.percent}%)`, s.title)));
        const what = status ? `**${status}**` : `**${pct}%**`;
        return confirm(`Update **${bill.client}** · ${bill.id}:\n${all ? 'All stages' : '**' + stage.title + '**'} → ${what}`, { name: 'setStage', args: { billId: bill.id, stageId: stage ? stage.id : null, percent: status ? null : pct, status }, after: res => reply([text(`Done. Overall progress of ${bill.id} is now **${res.overall}%**.`)], [say('Show stages', `progress of ${bill.id}`)]) });
      }
    });

    /* ---- settle / reopen bill ---- */
    add({
      id: 'close_bill',
      score(P) {
        const closeW = N.has(P, ['settle', 'settled', 'close', 'closed', 'waive', 'write off', 'writeoff', 'band karo', 'band kar do']);
        const reopenW = N.has(P, ['reopen', 're-open']) && (N.has(P, W.bill) || P.ids.some(x => x.kind === 'INV'));
        if (closeW && (N.has(P, W.bill) || P.ids.some(x => x.kind === 'INV')) && !N.has(P, W.quote)) return 0.9;
        if (reopenW) return 0.92;
        return 0;
      },
      run(P) {
        const D = snap(), ids = resolveIds(P, D), reopen = N.has(P, ['reopen', 're-open']);
        let bill = ids.bill;
        if (!bill) {
          const cl = resolveClient(P, D);
          if (cl && cl.tie) return askClient(P, 'close_bill', cl.tie);
          let pool = D.bills.filter(b => reopen ? b.closed : (!b.closed && b.pending > 0.5 || (!b.closed && b.status === 'Paid')));
          if (cl) pool = pool.filter(b => b.client === cl.name);
          else if (S.last.billId) pool = pool.filter(b => b.id === S.last.billId);
          if (!pool.length) return ask(P, 'close_bill', 'Which bill? Give the client name or bill number.', []);
          if (pool.length > 1) return ask(P, 'close_bill', 'Which bill?', pool.sort(byDateDesc).slice(0, 6).map(b => say(`${b.id} · ${b.client} · ${rs0(b.pending)}`, b.id)));
          bill = pool[0];
        }
        noteBill(bill);
        if (reopen) { if (!bill.closed) return reply(text(`${bill.id} is not settled, so there is nothing to reopen.`)); return confirm(`Reopen **${bill.id}** (${bill.client})?`, { name: 'closeBill', args: { id: bill.id, closed: false }, after: () => reply(text(`Done. ${bill.id} is open again.`)) }); }
        if (bill.closed) return reply(text(`${bill.id} is already settled.`), [say('Reopen', `reopen ${bill.id}`)]);
        return confirm(`Mark **${bill.id}** (${bill.client}) as **settled**?${bill.pending > 0.5 ? `\nIts pending balance of **${rs(bill.pending)}** will count as zero (written off) and reminders will stop.` : ''}`, { name: 'closeBill', args: { id: bill.id, closed: true }, after: () => reply(text(`Done. ${bill.id} is settled.`)) });
      }
    });

    /* ---- pdf, excel, csv, backup, sync ---- */
    add({
      id: 'docs',
      score(P) {
        const ex = N.has(P, ['pdf', 'download', 'print', 'export', 'excel', 'xlsx', 'csv', 'spreadsheet', 'backup', 'back up', 'sync', 'statement', 'receipt', 'receipts']);
        if (!ex) return 0;
        if (N.has(P, ['how', 'kaise', 'where', 'kahan', 'what is', 'kya hai']) && !P.ids.length) return 0;
        if (N.has(P, ['payments', 'list', 'show', 'all receipts']) && N.has(P, ['receipts']) && !N.has(P, ['pdf'])) return 0;
        if (N.has(P, ['thank']) || (N.has(P, W.pay) && P.amounts.length)) return 0;
        return 0.87;
      },
      async run(P) {
        const D = snap(), ids = resolveIds(P, D), cl = resolveClient(P, D);
        if (cl && cl.tie) return askClient(P, 'docs', cl.tie);
        const done = (m, chips) => reply(text(m), chips);
        if (N.has(P, ['backup', 'back up'])) { await app.exec('backup', {}); return done('Backup file downloaded. Keep it somewhere safe.'); }
        if (N.has(P, ['sync']) && !N.has(P, ['excel', 'pdf'])) { const r = await app.exec('syncNow', {}); return done(r && r.msg ? r.msg : 'Sync started. Watch the status at the top.'); }
        if (N.has(P, ['excel', 'xlsx', 'spreadsheet'])) { await app.exec('exportExcel', { all: N.has(P, ['all', 'everything', 'sab', 'sabhi']) || !P.period }); return done('Excel file is downloading.'); }
        if (N.has(P, ['csv'])) { await app.exec('exportCsv', { kind: N.has(P, ['payments', 'payment']) ? 'payments' : 'bills' }); return done('CSV file is downloading.'); }
        if (N.has(P, ['statement'])) {
          const c = cl ? cl.name : S.last.client;
          if (!c) return askClient(P, 'docs');
          noteClient(c); await app.exec('statementPdf', { client: c }); return done(`Statement for **${c}** is being created as a PDF.`);
        }
        if (N.has(P, ['receipt', 'receipts'])) {
          let p = ids.rec;
          if (!p) {
            let ps = D.pays.slice(); if (ids.bill) ps = ps.filter(x => x.billId === ids.bill.id); else if (cl) ps = ps.filter(x => x.client === cl.name); else if (S.last.client) ps = ps.filter(x => x.client === S.last.client);
            ps.sort(byDateDesc);
            if (!ps.length) return done('I found no payment to make a receipt for.');
            if (ps.length > 1 && !N.has(P, ['latest', 'last', 'recent', 'new'])) return ask(P, 'docs', 'Which payment?', ps.slice(0, 5).map(x => say(`${x.receiptNo} · ${rs0(x.amount)} · ${app.fmtDate(x.date)}`, x.receiptNo)));
            p = ps[0];
          }
          noteClient(p.client); await app.exec('receiptPdf', { id: p.id }); return done(`Receipt **${p.receiptNo}** (${rs0(p.amount)} from ${p.client}) is being created.`);
        }
        if (N.has(P, ['progress']) ) {
          let b = ids.bill; if (!b) { const pool = D.bills.filter(x => cl ? x.client === cl.name : x.id === S.last.billId); b = pool.sort(byDateDesc)[0]; }
          if (!b) return ask(P, 'docs', 'Which project? Give the client name or bill number.', []);
          noteBill(b); await app.exec('progressPdf', { id: b.id }); return done(`Progress report for **${b.id}** is being created.`);
        }
        if (N.has(P, ['summary', 'report', 'income', 'collection'])) { const per = P.period || thisFy(D.today); await app.exec('summaryPdf', { from: per.from, to: per.to, label: per.label }); return done(`Summary report for **${per.label}** is being created.`); }
        /* a bill or quotation pdf */
        let doc = ids.bill ? { k: 'invoices', r: ids.bill } : ids.quote ? { k: 'quotations', r: ids.quote } : null;
        if (!doc) {
          const wantQ = N.has(P, W.quote) && !N.has(P, W.bill);
          let pool = (wantQ ? D.quotes : D.bills).slice();
          if (cl) pool = pool.filter(x => x.client === cl.name); else if (S.last.billId && !wantQ) pool = pool.filter(x => x.id === S.last.billId);
          pool.sort(byDateDesc);
          if (!pool.length) return ask(P, 'docs', 'Which bill or quotation? Give the number or the client name.', []);
          if (pool.length > 1 && cl && !N.has(P, ['latest', 'last', 'recent', 'new'])) return ask(P, 'docs', 'Which one?', pool.slice(0, 6).map(x => say(`${x.id} · ${rs0(x.amount)} · ${app.fmtDate(x.date)}`, x.id)));
          doc = { k: wantQ ? 'quotations' : 'invoices', r: pool[0] };
        }
        if (doc.k === 'invoices') noteBill(doc.r); else { S.last.quoteId = doc.r.id; noteClient(doc.r.client); }
        await app.exec('pdfDoc', { k: doc.k, id: doc.r.id });
        return done(`PDF of **${doc.r.id}** (${doc.r.client}) is being created.`);
      }
    });

    /* ---- data check ---- */
    function dataIssues(D) {
      const out = [];
      const co = app.company();
      D.bills.forEach(b => { if (!(b.amount > 0)) out.push({ sev: 2, text: `${b.id} (${b.client}) has a zero amount`, say: b.id }); });
      D.quotes.forEach(q => { if (!(q.amount > 0)) out.push({ sev: 1, text: `${q.id} (${q.client}) has a zero amount`, say: q.id }); });
      const seen = new Map();
      D.bills.forEach(b => { const k = [b.client, b.date, b.amount].join('|'); if (seen.has(k)) out.push({ sev: 2, text: `${b.id} and ${seen.get(k)} look like duplicates (same client, date and amount)`, say: b.id }); else seen.set(k, b.id); });
      D.pays.forEach(p => { const b = D.bills.find(x => x.id === p.billId); if (b && p.date < b.date) out.push({ sev: 1, text: `Payment ${p.receiptNo || ''} from ${p.client} is dated before its bill ${b.id}`, say: b.id }); });
      D.bills.forEach(b => { if (b.pending > 0.5 && !b.closed && b.due && b.overdueDays > 90) out.push({ sev: 2, text: `${b.id} (${b.client}) is ${b.overdueDays} days overdue (${rs0(b.pending)})`, say: b.id }); });
      D.bills.forEach(b => { if (b.pending <= 0.5 && b.stages && b.stages.length && b.progress < 100 && !b.closed) out.push({ sev: 0, text: `${b.id} (${b.client}) is fully paid but work is only ${b.progress}% done`, say: `progress of ${b.id}` }); if (b.pending > 0.5 && b.stages && b.stages.length && b.progress >= 100 && !b.closed) out.push({ sev: 1, text: `${b.id} (${b.client}) has 100% work done but ${rs0(b.pending)} is unpaid`, say: b.id }); });
      D.bills.forEach(b => (b.stages || []).forEach(s => { if (s.status === 'In progress' && s.updated && N.addDaysIso(s.updated, 45) < D.today) out.push({ sev: 0, text: `Stage "${s.title}" of ${b.id} (${b.client}) has not changed for over 45 days`, say: `progress of ${b.id}` }); }));
      const noPhone = D.names.filter(n => D.bills.some(b => b.client === n && b.pending > 0.5 && !b.closed) && !((D.cmap.get(n) || {}).phone));
      if (noPhone.length) out.push({ sev: 0, text: `No phone number for ${noPhone.slice(0, 4).join(', ')}${noPhone.length > 4 ? ' and ' + (noPhone.length - 4) + ' more' : ''}, so WhatsApp reminders cannot go straight to them`, say: null });
      const miss = []; if (!co.name) miss.push('company name'); if (!co.phone) miss.push('phone'); if (!co.address) miss.push('address'); if (!(app.bankOk && app.bankOk())) miss.push('bank details');
      if (miss.length) out.push({ sev: 1, text: `Settings are missing your ${miss.join(', ')}. These print on every bill`, say: 'open settings' });
      return out.sort((a, b) => b.sev - a.sev);
    }
    add({
      id: 'data_check',
      score(P) {
        if (N.has(P, ['check my data', 'data check', 'check data', 'audit', 'mistakes', 'errors', 'problems', 'health check', 'kuch galat', 'galti', 'review my data', 'review data', 'anything wrong', 'something wrong', 'sanity check', 'verify my data', 'check everything', 'check my records', 'check my bills', 'inconsistencies', 'duplicates', 'duplicate'])) return 0.92;
        if (N.has(P, ['check']) && P.tokens.length <= 4 && !P.ids.length) return 0.7;
        return 0;
      },
      run() {
        const D = snap(), iss = dataIssues(D);
        if (!iss.length) return reply(text(`I checked ${plural(D.bills.length, 'bill')}, ${plural(D.quotes.length, 'quotation')} and ${plural(D.pays.length, 'payment')}. Everything looks consistent. ✅`), helpChips());
        const tone = s => s >= 2 ? 'bad' : s === 1 ? 'warn' : '';
        return reply([text(`I checked ${plural(D.bills.length, 'bill')}, ${plural(D.quotes.length, 'quotation')} and ${plural(D.pays.length, 'payment')} and found **${plural(iss.length, 'thing')}** to look at:`),
          list(iss.slice(0, 10).map(i => ({ title: i.text, tone: tone(i.sev), actions: i.say ? [say('Look', i.say)] : [] }))), iss.length > 10 ? text(`...and ${iss.length - 10} more.`) : text('')], [say('Reminders'), say('Pending payments')]);
      }
    });

    /* ---- settings ---- */
    const SETTING_KEYS = [
      ['creditDays', 'payment due days after the bill date', ['credit', 'credit days', 'payment terms', 'due days', 'due after', 'payment period', 'credit period']],
      ['billLeadDays', 'days of warning before a bill is due', ['lead', 'before due', 'advance warning', 'warn', 'warning', 'pehle']],
      ['quoteFollowDays', 'days before following up an open quotation', ['follow', 'followup', 'follow-up', 'follow up', 'quotation follow']],
      ['quoteValidDays', 'days a quotation stays valid', ['validity', 'valid', 'expire', 'expiry', 'expires']]
    ];
    add({
      id: 'settings',
      score(P) {
        const setv = N.has(P, ['set', 'change', 'make', 'update', 'turn', 'switch', 'enable', 'disable', 'badlo', 'kar do', 'kardo', 'chalu', 'band']);
        if (setv && N.has(P, ['reminders', 'reminder', 'notifications']) && N.has(P, ['on', 'off', 'enable', 'disable', 'chalu', 'band', 'start', 'stop'])) return 0.92;
        if (setv && /\d/.test(P.n) && N.has(P, ['days', 'din']) && SETTING_KEYS.some(k => N.has(P, k[2]))) return 0.92;
        return 0;
      },
      run(P) {
        const cfg = app.cfg();
        if (N.has(P, ['reminders', 'reminder', 'notifications']) && N.has(P, ['on', 'off', 'enable', 'disable', 'chalu', 'band', 'start', 'stop'])) {
          const on = N.has(P, ['on', 'enable', 'chalu', 'start']) && !N.has(P, ['off', 'disable', 'band', 'stop']);
          return confirm(`Turn reminders **${on ? 'on' : 'off'}**?`, { name: 'setSetting', args: { key: 'enabled', value: on }, after: () => reply(text(`Reminders are now ${on ? 'on' : 'off'}.`)) });
        }
        const key = SETTING_KEYS.find(k => N.has(P, k[2]));
        const nums = P.n.match(/\b(\d{1,3})\b/);
        const v = nums ? +nums[1] : null;
        if (!key || v == null) return ask(P, 'settings', 'Which setting and how many days?', [say('Credit days 15', 'set credit days to 15'), say('Follow up after 7 days', 'set quotation follow-up to 7 days')]);
        return confirm(`Change **${key[1]}** from **${cfg[key[0]]}** to **${v}** days?`, { name: 'setSetting', args: { key: key[0], value: v }, after: () => reply(text(`Saved. ${cap(key[1])}: ${v} days.`)) });
      }
    });

    /* ---- calculator ---- */
    function evalExpr(raw) {
      let e = raw.toLowerCase().replace(/[,₹]/g, '').replace(/x|×/g, '*').replace(/÷/g, '/').replace(/\bplus\b/g, '+').replace(/\bminus\b/g, '-').replace(/\bmultiplied by\b|\btimes\b/g, '*').replace(/\bdivided by\b|\bby\b/g, '/');
      e = e.replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/g, '($1/100*$2)');
      if (!/^[\d\s+\-*/().]+$/.test(e) || !/\d\s*[+\-*/]\s*\d/.test(e)) return null;
      try { const v = Function('"use strict";return (' + e + ')')(); return Number.isFinite(v) ? v : null; } catch (_) { return null; }
    }
    add({
      id: 'calc',
      score(P) {
        const amt = P.amounts.length;
        if (N.has(P, ['gst', 'tax']) && amt && !N.has(P, ['this month', 'last month', 'quarter', 'financial year', 'this year']) && !N.has(P, ['how', 'kaise'])) return 0.93;
        if (N.has(P, ['in words', 'into words', 'shabdon mein', 'likh do words']) && amt) return 0.93;
        if (/%\s*of\s*\d|percent of \d|percent\s+of/.test(P.n) && /\d/.test(P.n)) return 0.9;
        if (N.has(P, ['discount']) && amt && P.pct != null) return 0.9;
        if (evalExpr(P.raw.replace(/^(calculate|calc|what is|whats|what's|solve|kitna hota hai|compute)\s*/i, '')) != null) return 0.9;
        if (N.has(P, ['calculate', 'calc', 'compute']) && /\d/.test(P.n)) return 0.8;
        return 0;
      },
      run(P) {
        const a = P.amounts.length ? P.amounts[0].value : null;
        if (N.has(P, ['in words', 'into words', 'shabdon mein', 'likh do words']) && a != null) return reply(text(`**${rs(a)}**\n${app.words(a)}`));
        if (N.has(P, ['gst', 'tax']) && a != null) {
          const rate = P.pct != null ? P.pct : parseFloat(app.gstDefault());
          const rev = N.has(P, ['inclusive', 'including', 'included', 'include', 'incl', 'remove', 'exclude', 'excluding', 'reverse', 'nikalo', 'nikal', 'se gst', 'wala', 'andar', 'with gst']) && !N.has(P, ['add', 'plus', 'extra', 'upar']);
          if (rev) { const base = r2(a / (1 + rate / 100)), g = r2(a - base); return reply([text(`**${rs(a)}** includes GST at ${rate}%:`), kpis([{ label: 'Base amount', value: rs(base) }, { label: `GST ${rate}%`, value: rs(g), tone: 'warn' }, { label: 'Total', value: rs(a) }])]); }
          const g = r2(a * rate / 100);
          return reply([text(`GST at ${rate}% on **${rs(a)}**:`), kpis([{ label: 'Amount', value: rs(a) }, { label: `GST ${rate}%`, value: rs(g), tone: 'warn' }, { label: 'Total', value: rs(a + g), tone: 'ok' }]), text(app.words(r2(a + g)))], [say('Remove GST instead', `remove ${rate}% gst from ${a}`)]);
        }
        if (N.has(P, ['discount']) && a != null && P.pct != null) { const d = r2(a * P.pct / 100); return reply([text(`${P.pct}% discount on **${rs(a)}**:`), kpis([{ label: 'Discount', value: rs(d) }, { label: 'You pay', value: rs(a - d), tone: 'ok' }])]); }
        const m = P.n.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*of\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lac)?/);
        if (m) { let base = parseFloat(m[2].replace(/,/g, '')); if (m[3]) base *= m[3] === 'k' ? 1e3 : 1e5; const v = r2(base * parseFloat(m[1]) / 100); return reply(text(`${m[1]}% of ${app.fmt(base)} = **${app.fmt(v)}**`)); }
        const v = evalExpr(P.raw.replace(/^(calculate|calc|what is|whats|what's|solve|kitna hota hai|compute)\s*/i, ''));
        if (v != null) return reply(text(`**${app.fmt(r2(v))}**`));
        return reply(text('Tell me the calculation, for example "gst on 25000", "15% of 80000" or "12500 + 3200".'));
      }
    });

    /* ---- how-to / FAQ ---- */
    const FAQ = [
      { k: ['install', 'add to home screen', 'home screen', 'phone par', 'mobile par', 'download app', 'apk'], a: 'To install: on **Android (Chrome)** open the menu and choose **Install app**. On **iPhone or iPad (Safari)** tap **Share**, then **Add to Home Screen**. On a laptop use the install icon in the Chrome or Edge address bar. There is no APK; this is a web app that installs itself.' },
      { k: ['where is my data', 'data saved', 'data store', 'data stored', 'kahan save', 'data kahan', 'data safe', 'privacy', 'private', 'secure'], a: 'Your data is saved **on this device** and, if you connect Google Drive, also in your **own Google Drive** (a file only this app can see). Nothing goes to our servers. I run on your device too and do not send your questions anywhere.' },
      { k: ['connect google drive', 'connect drive', 'google drive', 'sync', 'multiple devices', 'another device', 'second device', 'dusre phone', 'doosre phone'], a: 'Go to **Settings > Google Drive sync and backup** and sign in with your Google account. Do the same on each device and they stay in step. A dated backup is kept in Drive daily (the last 14).' },
      { k: ['backup', 'back up', 'restore', 'recover', 'lost data', 'data gaya'], a: 'In **Settings** you can download a backup file and restore from one. With Google Drive connected, a backup is also made daily and you can restore any of the last 14 from the same screen.' },
      { k: ['part payment', 'partial payment', 'advance', 'installment', 'instalment', 'record payment', 'add payment'], a: 'Open the bill (**Bills** tab > tap the bill) and use **Record a payment**. You can add many part payments; each gets a receipt number. Or just tell me: "received 25000 from Rahul by UPI".' },
      { k: ['receipt', 'acknowledgement', 'acknowledgment'], a: 'Every payment has a **Receipt** button inside the bill. It makes a PDF with the receipt number. You can also say "receipt of Rahul".' },
      { k: ['edit bill', 'edit quotation', 'edit quote', 'change bill', 'change quotation', 'modify', 'correct bill', 'galti sudhar'], a: 'Open **Quotes** or **Bills**, tap the document and press **Edit**. The form opens with everything filled in; press **Update** to save. Payments already recorded stay.' },
      { k: ['delete bill', 'delete quotation', 'delete quote', 'remove bill', 'delete payment'], a: 'Open the bill or quotation and press **Delete**. Deleting a bill also deletes its payments, so the app asks you to confirm. To keep the record but stop reminders, mark it **settled** or **declined** instead.' },
      { k: ['convert quotation', 'quotation to bill', 'confirm quotation', 'make bill from quotation'], a: 'In **Quotes** press **Confirm as bill**. The quotation is kept and marked converted. Or tell me "convert QUOT-2026-004 to bill".' },
      { k: ['reminder', 'notification', 'notifications', 'alert', 'alerts', 'bell'], a: 'The 🔔 bell shows bills near or past their due date and quotations waiting for an answer. Change the days in **Settings > Reminders**. Device notifications work best on Android Chrome; on iPhone add the app to the Home Screen first. With no server, a closed app cannot be pushed to, so open the app daily or use "Add to calendar" on a reminder.' },
      { k: ['logo', 'signature', 'bank details', 'company details', 'company name', 'address on bill', 'gstin'], a: 'Go to **Settings**: company name, address, phone, GSTIN, bank details, logo and signature are all there. They print on every PDF.' },
      { k: ['terms', 'conditions', 'terms and conditions'], a: 'The default terms are in **Settings** and appear in the **Terms** box of each new quotation or bill, where you can edit them for that document.' },
      { k: ['catalogue', 'catalog', 'work categories', 'categories', 'add work type', 'new work'], a: 'The list of work types is in **Settings > Work catalogue**, one line per category like `Category: item one; item two`. It feeds the "Add work" chips in the form.' },
      { k: ['gst rate', 'hide gst', 'without gst', 'no gst', 'default gst'], a: 'Pick the GST rate (0, 5, 12 or 18%) in the form, or tick **Hide GST** to print no GST. The default rate is in **Settings > Defaults**.' },
      { k: ['demo', 'sample data', 'example data', 'show to others', 'dummy data'], a: 'Use **Settings > Load demo data** to fill the app with sample clients. It never touches your Google Drive, and **Exit demo** brings your real data back.' },
      { k: ['offline', 'no internet', 'without internet'], a: 'The app works offline: you can make bills, record payments and ask me things. It syncs to Google Drive when the internet is back. Only voice input and Google sign-in need internet.' },
      { k: ['excel', 'export', 'report', 'reports', 'statement', 'monthly report'], a: 'Open **Reports**: pick a period, then download an Excel workbook, a summary PDF or a client statement. You can also say "income last month" or "statement of Rahul".' },
      { k: ['update the app', 'new version', 'update app', 'latest version', 'refresh app'], a: 'The app updates itself when you open it with internet. If it looks old, close it fully and open it again. On a laptop press Ctrl+Shift+R.' },
      { k: ['voice', 'speak', 'microphone', 'mic', 'bolkar', 'bol ke'], a: 'Tap the 🎤 button and speak in English or Hindi (switch with the EN/हि button). Voice recognition uses your browser\'s speech service, so it needs internet. Typing always works offline.' },
      { k: ['who made', 'who built', 'who created', 'developer', 'smart kanha tech', 'kisne banaya'], a: 'This app and I were built by **Smart Kanha Tech**.' },
      { k: ['due date', 'credit days', 'payment terms', 'change due'], a: 'Each bill has a **Payment due date** in the form. If you leave it empty it is the bill date plus your credit days (**Settings > Reminders**). You can also change the due date from the bill screen.' }
    ];
    add({
      id: 'faq',
      score(P) {
        const how = N.has(P, ['how', 'kaise', 'kese', 'where', 'kahan', 'kaha', 'what is', 'kya hai', 'can i', 'can we', 'is it', 'does it', 'why', 'kyun', 'kya', 'how do i', 'how to', 'help me', 'explain', 'steps', 'tarika', 'tareeka']);
        let best = 0;
        FAQ.forEach(f => { if (N.has(P, f.k)) best = Math.max(best, how ? 0.84 : 0.55); });
        return best;
      },
      run(P) {
        const hits = FAQ.filter(f => N.has(P, f.k));
        const f = hits.sort((a, b) => b.k.filter(w => N.has(P, [w])).length - a.k.filter(w => N.has(P, [w])).length)[0];
        return reply(text(f.a), [say('What can you do?'), say('Reminders')]);
      }
    });

    /* ---- search fallback ---- */
    function searchAll(P, D) {
      const tk = P.tokens.filter(x => x.length > 2 && !N.STOP.has(x) && !/^\d+$/.test(x));
      if (!tk.length) return [];
      const hits = [];
      const test = s => { const t = N.norm(s); return tk.filter(x => t.includes(x)).length / tk.length; };
      D.bills.forEach(b => { const sc = Math.max(test(b.client), test((b.desc || '') + ' ' + b.id)); if (sc >= 0.6) hits.push({ sc, title: `${b.id} · ${b.client}`, sub: `Bill ${rs0(b.amount)} · pending ${rs0(b.pending)}`, say: b.id }); });
      D.quotes.forEach(q => { const sc = Math.max(test(q.client), test((q.desc || '') + ' ' + q.id)); if (sc >= 0.6) hits.push({ sc, title: `${q.id} · ${q.client}`, sub: `Quotation ${rs0(q.amount)} · ${q.status}`, say: q.id }); });
      D.names.forEach(n => { if (test(n) >= 0.6) hits.push({ sc: 1, title: n, sub: 'Client', say: `status of ${n}` }); });
      return hits.sort((a, b) => b.sc - a.sc).slice(0, 8);
    }

    /* ---------- routing ---------- */
    function pickSkill(P) {
      let best = null;
      skills.forEach(s => { let sc = 0; try { sc = s.score(P) || 0; } catch (e) { sc = 0; } if (!best || sc > best.sc) best = { s, sc }; });
      return best;
    }
    async function runSkill(s, P) {
      hingNow = P.hing;
      try { return await s.run(P); }
      catch (e) { console.error('Sahayak skill error', s.id, e); return reply(text('Sorry, something went wrong while doing that: ' + (e && e.message ? e.message : e)), helpChips()); }
    }
    function fallback(P, best) {
      const D = snap();
      const hits = searchAll(P, D);
      if (hits.length) return reply([text(`I did not catch a command, but these match **"${P.raw}"**:`), list(hits.map(h => ({ title: h.title, sub: h.sub, actions: [say('Open', h.say)] })))], helpChips());
      const c = [];
      if (best && best.sc >= 0.3) c.push(say(`Did you mean: ${best.s.id.replace(/_/g, ' ')}?`, best.s.id.replace(/_/g, ' ')));
      return reply(text(H('I am not sure what you mean. I can find numbers, record payments, make quotations and bills, write reminders and check your data. Try one of these:', 'Mujhe samajh nahi aaya. In me se kuch try kijiye:')), c.concat(helpChips()));
    }

    async function handle(input) {
      const raw = String(input == null ? '' : input).trim();
      if (!raw) return reply(text('Say or type what you need.'), helpChips());
      const P = N.parse(raw, app.today());
      hingNow = P.hing;
      /* 1. waiting for a Yes / No */
      if (S.pending && S.pending.type === 'confirm') {
        const pd = S.pending;
        if (N.isYes(raw)) {
          S.pending = null;
          try { const res = await app.exec(pd.action.name, pd.action.args); return pd.action.after(res || {}); }
          catch (e) { return reply(text('I could not do that: ' + (e && e.message ? e.message : e)), helpChips()); }
        }
        if (N.isNo(raw)) { S.pending = null; return reply(text(H('Okay, cancelled. Nothing was changed.', 'Theek hai, cancel kar diya. Kuch nahi badla.')), helpChips()); }
        if (pd.tweak) { const r = pd.tweak(P); if (r) return r; }
        S.pending = null; /* a new question: forget the old confirmation */
      }
      /* 2. waiting for an answer to my question */
      if (S.pending && S.pending.type === 'ask') {
        const pd = S.pending; S.pending = null;
        if (N.isNo(raw) && P.tokens.length <= 3) return reply(text(H('Okay, cancelled.', 'Theek hai, cancel.')), helpChips());
        const best = pickSkill(P);
        const numeric = ['record_payment', 'progress', 'settings', 'create_doc'].includes(pd.skill);
        const entity = P.ids.length || P.mode || N.matchClients(raw, snap().names).length || (numeric && (P.amounts.length || P.pct != null));
        const newTopic = best && best.sc >= 0.85 && best.s.id !== pd.skill && !entity && P.tokens.length > 2;
        if (!newTopic) {
          const sk = skills.find(s => s.id === pd.skill);
          S.depth = pd.depth;
          const merged = N.parse(pd.base + ' ' + raw, app.today());
          const out = await runSkill(sk, merged);
          S.depth = 0;
          return out;
        }
      }
      S.depth = 0;
      /* 3. normal routing */
      const best = pickSkill(P);
      if (!best || best.sc < 0.5) return fallback(P, best);
      return runSkill(best.s, P);
    }

    function greeting() {
      const D = snap(), rem = app.reminders();
      const pend = sum(D.bills.filter(b => !b.closed), b => b.pending);
      const parts = [text(H('Hello, I am **SKT Sahayak AI**. Ask me anything about your bills, payments and work, or tell me what to do. I work offline and ask before I change anything.', 'Namaste, main **SKT Sahayak AI** hoon. Bills, payment aur kaam ke baare me kuch bhi poochiye ya kaam bataiye. Main offline chalta hoon aur kuch badalne se pehle poochta hoon.'))];
      if (D.bills.length || D.quotes.length) parts.push(kpis([{ label: 'Pending', value: rs0(pend), tone: pend > 0.5 ? 'warn' : 'ok' }, { label: 'Reminders', value: String(rem.length), tone: rem.length ? 'bad' : 'ok' }]));
      return reply(parts, helpChips());
    }
    function reset() { S.pending = null; S.last = { client: null, billId: null, quoteId: null }; S.depth = 0; }

    function scores(input) { const P = N.parse(String(input || ''), app.today()); return skills.map(s => [s.id, +(s.score(P) || 0).toFixed(2)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]); }
    return { handle, greeting, reset, scores, state: S, skills: skills.map(s => s.id) };
  }
  return { create };
});
