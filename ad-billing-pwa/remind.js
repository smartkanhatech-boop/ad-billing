/* =====================================================================
   AD Billing Pro - reminder rules.
   Shared by the page and the service worker, so both give the same answer.
   Built by Smart Kanha Tech
   ===================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const parse = s => { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const fmtD = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => fmtD(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmtD(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5); // whole days from a to b
  const inr = n => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const DEFAULTS = { enabled: true, creditDays: 15, billLeadDays: 3, quoteFollowDays: 7, quoteValidDays: 30 };

  /* facts: { cfg, bills:[{id,client,date,due,pending,closed,snooze}], quotes:[{id,client,date,amount,status,snooze}] }
     returns reminders, most urgent first */
  function compute(f, day) {
    day = day || today();
    const R = Object.assign({}, DEFAULTS, f.cfg || {});
    if (!R.enabled) return [];
    const out = [];

    (f.bills || []).forEach(b => {
      if (b.closed || !(b.pending > 0.5)) return;
      if (b.snooze && b.snooze > day) return;
      const due = b.due || addDays(b.date, R.creditDays);
      const left = diff(day, due);
      const base = { key: 'bill:' + b.id, id: b.id, client: b.client, amount: b.pending, date: due };
      if (left < 0) out.push(Object.assign(base, { kind: 'overdue', sev: 1, n: -left, text: `Rs. ${inr(b.pending)} overdue by ${plural(-left, 'day')}` }));
      else if (left <= R.billLeadDays) out.push(Object.assign(base, { kind: 'due', sev: 2, n: left, text: left === 0 ? `Rs. ${inr(b.pending)} is due today` : `Rs. ${inr(b.pending)} is due in ${plural(left, 'day')}` }));
    });

    (f.quotes || []).forEach(q => {
      if ((q.status || 'Open') !== 'Open') return;
      if (q.snooze && q.snooze > day) return;
      const age = diff(q.date, day);
      const base = { key: 'quote:' + q.id, id: q.id, client: q.client, amount: q.amount, date: q.date, n: age };
      if (R.quoteValidDays > 0 && age >= R.quoteValidDays) out.push(Object.assign(base, { kind: 'qexpired', sev: 3, text: `Quotation of Rs. ${inr(q.amount)} is ${plural(age, 'day')} old, past its ${R.quoteValidDays}-day validity` }));
      else if (R.quoteFollowDays > 0 && age >= R.quoteFollowDays) out.push(Object.assign(base, { kind: 'qfollow', sev: 4, text: `Quotation of Rs. ${inr(q.amount)} sent ${plural(age, 'day')} ago, no reply yet. Time to follow up` }));
    });

    out.sort((a, b) => a.sev - b.sev || ((a.kind === 'overdue' || a.kind === 'qexpired') ? b.n - a.n : (a.kind === 'due' ? a.n - b.n : b.n - a.n)));
    return out;
  }

  root.Remind = { compute, addDays, diff, today, parse, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Remind;
})(typeof self !== 'undefined' ? self : this);
