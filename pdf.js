/* =====================================================================
   AD Billing Pro - PDF generation (jsPDF + autoTable)
   Built by Smart Kanha Tech
   ===================================================================== */
'use strict';

const PDFX = (() => {
  const BLUE = [21, 101, 192];
  const GREY = [240, 240, 240];

  // jsPDF's built-in fonts only cover Latin-1, so map or drop other characters
  const clean = s => String(s ?? '')
    .replace(/₹/g, 'Rs. ').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[•·]/g, '-')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');

  const imgCache = new Map();
  function imgSize(url) {
    return new Promise(res => {
      if (!url) return res(null);
      if (imgCache.has(url)) return res(imgCache.get(url));
      const im = new Image();
      im.onload = () => { const o = { w: im.naturalWidth, h: im.naturalHeight }; imgCache.set(url, o); res(o); };
      im.onerror = () => res(null);
      im.src = url;
    });
  }
  const imgType = url => /^data:image\/jpe?g/i.test(url) ? 'JPEG' : 'PNG';

  function newDoc(opts, title) {
    const { jsPDF } = window.jspdf;
    const d = new jsPDF(opts);
    d.setProperties({ title: clean(title || APP_NAME), author: APP_COMPANY, creator: `${APP_NAME} by ${APP_COMPANY}` });
    return d;
  }

  async function header(doc, S, W, M, hideGst) {
    const c = S.company || {};
    const y = 10;
    if (S.logo) {
      const sz = await imgSize(S.logo);
      if (sz) {
        let h = 24, w = h * sz.w / sz.h;
        if (w > 58) { w = 58; h = w * sz.h / sz.w; }
        doc.addImage(S.logo, imgType(S.logo), M, y, w, h);
      }
    }
    doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(...BLUE);
    doc.text(clean(c.name || 'Your Company Name'), W - M, y + 6, { align: 'right' });
    doc.setFont('times', 'normal'); doc.setFontSize(9.5); doc.setTextColor(0);
    let yy = y + 12;
    [c.address, c.phone ? 'Ph: ' + c.phone : '', (!hideGst && c.gstin) ? 'GSTIN: ' + c.gstin : ''].filter(Boolean).forEach(t => {
      doc.splitTextToSize(clean(t), 110).forEach(l => { doc.text(l, W - M, yy, { align: 'right' }); yy += 4.5; });
    });
    const ruleY = Math.max(y + 24, yy) + 2;
    doc.setDrawColor(0); doc.setLineWidth(0.4); doc.line(M, ruleY, W - M, ruleY);
    return ruleY;
  }

  function pageNumbers(doc, W, H) {
    const n = doc.getNumberOfPages();
    if (n < 2) return;
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFont('times', 'italic'); doc.setFontSize(8); doc.setTextColor(110);
      doc.text(`Page ${i} of ${n}`, W / 2, H - 5, { align: 'center' });
    }
    doc.setTextColor(0);
  }

  async function signatureBlock(doc, S, x, y) {
    if (S.signature) {
      const sz = await imgSize(S.signature);
      if (sz) { let h = 14, w = h * sz.w / sz.h; if (w > 45) { w = 45; h = w * sz.h / sz.w; } doc.addImage(S.signature, imgType(S.signature), x - w, y - h - 1, w, h); }
    }
    doc.setFont('times', 'bold'); doc.setFontSize(10); doc.setTextColor(0);
    doc.text('AUTHORIZED SIGNATORY', x, y + 4, { align: 'right' });
  }

  /* ---------- bill / quotation ---------- */
  async function bill(rec, S, payments) {
    const doc = newDoc({ unit: 'mm', format: 'a4' }, `${rec.id} ${rec.client_name}`);
    const W = 210, H = 297, M = 12;
    let y = await header(doc, S, W, M, rec.hide_gst);
    const isBill = rec.type === 'FINAL BILL';

    y += 9; doc.setFont('times', 'bold'); doc.setFontSize(16); doc.setTextColor(0);
    doc.text(isBill ? 'BILL' : 'QUOTATION', W / 2, y, { align: 'center' });

    y += 9;
    const yInfo = y;
    doc.setFontSize(10); doc.text('DOCUMENT DETAILS:', M, y);
    doc.setFont('times', 'normal');
    doc.text(clean('No: ' + rec.id), M, y + 5.5);
    doc.text('Date: ' + fmtDate(rec.date), M, y + 11);
    const dueStr = isBill ? (rec.due || dueOf(rec)) : '';
    if (dueStr) doc.text('Payment due: ' + fmtDate(dueStr), M, y + 16.5);
    doc.setFont('times', 'bold'); doc.text('TO CLIENT:', 112, y);
    doc.setFontSize(12); doc.text(clean(rec.client_name), 112, y + 6);
    doc.setFont('times', 'normal'); doc.setFontSize(10);
    const cl = doc.splitTextToSize(clean([rec.client_phone, rec.client_address].filter(Boolean).join('\n')), 85);
    doc.text(cl, 112, y + 11.5);
    y = Math.max(yInfo + (dueStr ? 21.5 : 16), yInfo + 11.5 + cl.length * 4.5) + 4;

    const body = [];
    rec.items.forEach((it, idx) => {
      const rows = itemRows(it);
      const q = num(it.qty), r = num(it.rate);
      const span = rows.length;
      const right = { halign: 'right', valign: 'middle' };
      rows.forEach((row, i) => {
        const cells = [];
        if (i === 0) cells.push({ content: String(idx + 1), rowSpan: span, styles: { halign: 'center', valign: 'middle' } });
        cells.push(clean(row.cat), clean(row.desc));
        if (i === 0) {
          cells.push({ content: clean(it.unit || ''), rowSpan: span, styles: right });
          cells.push({ content: String(q), rowSpan: span, styles: right });
          cells.push({ content: fmt(r), rowSpan: span, styles: right });
          cells.push({ content: fmt(q * r), rowSpan: span, styles: right });
        }
        body.push(cells);
      });
    });
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 18 },
      head: [['#', 'Category', 'Description', 'Unit', 'Qty', 'Rate (Rs.)', 'Amount (Rs.)']],
      body,
      theme: 'grid',
      styles: { font: 'times', fontSize: 9, cellPadding: 1.8, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0, valign: 'top' },
      headStyles: { fillColor: GREY, textColor: 0, fontStyle: 'bold', halign: 'left' },
      columnStyles: { 0: { cellWidth: 8 }, 1: { cellWidth: 30 }, 2: { cellWidth: 64 }, 3: { cellWidth: 15 }, 4: { cellWidth: 17 }, 5: { cellWidth: 25 }, 6: { cellWidth: 27 } },
      didParseCell: d => { if (d.section === 'head' && d.column.index >= 3) d.cell.styles.halign = 'right'; if (d.section === 'head' && d.column.index === 0) d.cell.styles.halign = 'center'; }
    });
    y = doc.lastAutoTable.finalY + 5;
    const need = h => { if (y + h > H - 14) { doc.addPage(); y = 15; } };

    const T = calc(rec.items, rec.gst_rate, rec.hide_gst);
    const line = (label, val, bold) => {
      need(7); doc.setFont('times', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 11 : 10);
      doc.text(label, W - M - 42, y, { align: 'right' }); doc.text('Rs. ' + fmt(val), W - M, y, { align: 'right' }); y += 6;
    };
    line('Subtotal:', T.sub);
    if (!rec.hide_gst) line(`GST (${rec.gst_rate}):`, T.gst);
    line('Total:', T.grand, true);
    if (isBill) {
      const paid = r2((payments || []).filter(p => p.invoice_id === rec.id).reduce((s, p) => s + num(p.amount), 0));
      if (paid > 0) { line('Received:', paid); line('Balance due:', Math.max(0, r2(T.grand - paid)), true); }
    }
    need(10); doc.setFont('times', 'italic'); doc.setFontSize(10);
    doc.splitTextToSize(clean(inrWords(T.grand)), 130).forEach(l => { doc.text(l, W - M, y, { align: 'right' }); y += 5; });

    const sched = (rec.schedule || []).filter(r => r.Stage || r.Amount);
    if (sched.length) {
      y += 4; need(24); doc.setFont('times', 'bold'); doc.setFontSize(10); doc.text('PAYMENT SCHEDULE:', M, y); y += 2;
      doc.autoTable({
        startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'grid',
        head: [['Stage', 'Amount', 'Date']], body: sched.map(r => [clean(r.Stage || ''), clean(r.Amount || ''), clean(r.Date ? fmtDate(r.Date) : '')]),
        styles: { font: 'times', fontSize: 9, cellPadding: 1.6, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0 },
        headStyles: { fillColor: GREY, textColor: 0 }, columnStyles: { 0: { cellWidth: 90 }, 1: { cellWidth: 45 } }
      });
      y = doc.lastAutoTable.finalY + 3;
    }

    y += 5; need(20); doc.setFont('times', 'bold'); doc.setFontSize(10); doc.setTextColor(0); doc.text('TERMS & CONDITIONS:', M, y); y += 5;
    doc.setFont('times', 'normal');
    doc.splitTextToSize(clean(rec.terms || ''), W - 2 * M).forEach(l => { need(5); doc.text(l, M, y); y += 4.6; });

    const B = S.bank || {};
    const hasBank = B.bank || B.ac || B.ifsc || B.name;
    y += 6; need(hasBank ? 38 : 26);
    doc.setLineWidth(0.4); doc.line(M, y, W - M, y); y += 6;
    const footY = y;
    if (hasBank) {
      doc.setFont('times', 'bold'); doc.setFontSize(10); doc.text('ACCOUNT DETAILS', M, y); y += 5;
      doc.setFont('times', 'normal'); doc.setFontSize(9);
      [['BANK', B.bank], ['A/C', B.ac], ['IFSC', B.ifsc], ['NAME', B.name]].filter(r => r[1]).forEach(r => { doc.text(clean(`${r[0]}: ${r[1]}`), M, y); y += 5; });
    }
    await signatureBlock(doc, S, W - M, footY + 20);
    pageNumbers(doc, W, H);
    return doc;
  }

  /* ---------- receipt / acknowledgement ---------- */
  async function receipt(pay, inv, S) {
    const doc = newDoc({ unit: 'mm', format: 'a5', orientation: 'landscape' }, `${pay.receiptNo || 'Receipt'} ${pay.client_name}`);
    const W = 210, H = 148, M = 10;
    doc.setDrawColor(0); doc.setLineWidth(0.4); doc.rect(5, 5, W - 10, H - 10);
    let y = await header(doc, S, W, M + 2, true);
    y += 9; doc.setFont('times', 'bold'); doc.setFontSize(14); doc.setTextColor(0);
    doc.text('PAYMENT RECEIPT / ACKNOWLEDGEMENT', W / 2, y, { align: 'center' });
    y += 8; doc.setFontSize(10); doc.setFont('times', 'normal');
    doc.text(clean('Receipt No: ' + (pay.receiptNo || '-')), M + 2, y);
    doc.text('Date: ' + fmtDate(pay.date), W - M - 2, y, { align: 'right' });
    y += 9; doc.setFontSize(12); doc.text('Received with thanks from', M + 2, y);
    doc.setFont('times', 'bold'); doc.setFontSize(14); doc.text(clean(pay.client_name), M + 56, y);
    y += 9; doc.setFont('times', 'normal'); doc.setFontSize(12);
    doc.text('The sum of  Rs. ' + fmt(pay.amount), M + 2, y);
    y += 6; doc.setFont('times', 'italic'); doc.setFontSize(10.5);
    doc.splitTextToSize(clean('(' + inrWords(pay.amount) + ')'), W - 2 * M - 4).forEach(l => { doc.text(l, M + 2, y); y += 5; });
    y += 3; doc.setFont('times', 'normal'); doc.setFontSize(11);
    const rows = [['Payment mode', pay.mode || '-'], ['Towards', `${pay.invoice_id} (dated ${fmtDate(pay.invoice_date || (inv && inv.date))})`]];
    if (pay.note) rows.push(['Reference', pay.note]);
    if (inv) {
      const list = DB.payments.filter(p => p.invoice_id === inv.id).sort((a, b) => (a.date + (a._u || 0)).localeCompare(b.date + (b._u || 0)));
      let run = 0; for (const p of list) { run += num(p.amount); if (p.id === pay.id) break; }
      rows.push(['Bill total', 'Rs. ' + fmt(inv.amount)], ['Balance after this payment', 'Rs. ' + fmt(Math.max(0, r2(num(inv.amount) - run)))]);
    }
    rows.forEach(r => { doc.setFont('times', 'bold'); doc.text(clean(r[0] + ':'), M + 2, y); doc.setFont('times', 'normal'); doc.text(clean(String(r[1])), M + 58, y); y += 6; });
    await signatureBlock(doc, S, W - M - 2, H - 16);
    return doc;
  }

  /* ---------- work progress report ---------- */
  async function progress(inv, S) {
    const doc = newDoc({ unit: 'mm', format: 'a4' }, `Progress ${inv.id}`);
    const W = 210, H = 297, M = 12;
    let y = await header(doc, S, W, M, true);
    y += 9; doc.setFont('times', 'bold'); doc.setFontSize(15); doc.setTextColor(0); doc.text('WORK PROGRESS REPORT', W / 2, y, { align: 'center' });
    y += 8; doc.setFontSize(10); doc.text('Project / Bill:', M, y); doc.setFont('times', 'normal'); doc.text(clean(inv.id), M + 28, y);
    doc.setFont('times', 'bold'); doc.text('Client:', 112, y); doc.setFont('times', 'normal'); doc.text(clean(inv.client_name), 126, y);
    y += 5.5; doc.setFont('times', 'bold'); doc.text('Report date:', M, y); doc.setFont('times', 'normal'); doc.text(fmtDate(todayStr()), M + 28, y);
    doc.setFont('times', 'bold'); doc.text('Overall progress:', 112, y); doc.setFont('times', 'normal'); doc.text(overallProgress(inv) + '%', 144, y);
    y += 6;
    const st = inv.progress || [];
    doc.autoTable({
      startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'grid',
      head: [['#', 'Work stage', 'Status', 'Progress', 'Remarks', 'Updated']],
      body: st.map((s, i) => [i + 1, clean(s.title), clean(s.status), '', clean(s.note || ''), s.updated ? fmtDate(s.updated) : '']),
      styles: { font: 'times', fontSize: 9.5, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0, valign: 'middle', minCellHeight: 9 },
      headStyles: { fillColor: GREY, textColor: 0 },
      columnStyles: { 0: { cellWidth: 8, halign: 'center' }, 1: { cellWidth: 48 }, 2: { cellWidth: 24 }, 3: { cellWidth: 34 }, 4: { cellWidth: 50 }, 5: { cellWidth: 22 } },
      didDrawCell: d => {
        if (d.section === 'body' && d.column.index === 3) {
          const p = Math.max(0, Math.min(100, num(st[d.row.index].percent)));
          const bx = d.cell.x + 2, bw = d.cell.width - 14, by = d.cell.y + d.cell.height / 2 - 1.8;
          doc.setDrawColor(150); doc.setFillColor(235, 235, 235); doc.rect(bx, by, bw, 3.6, 'FD');
          if (p > 0) { doc.setFillColor(46, 125, 50); doc.rect(bx, by, bw * p / 100, 3.6, 'F'); }
          doc.setFont('times', 'normal'); doc.setFontSize(8.5); doc.setTextColor(0); doc.text(p + '%', bx + bw + 2, by + 3);
        }
      }
    });
    y = doc.lastAutoTable.finalY + 14;
    if (y > H - 30) { doc.addPage(); y = 30; }
    await signatureBlock(doc, S, W - M, y);
    pageNumbers(doc, W, H);
    return doc;
  }

  /* ---------- client statement ---------- */
  async function statement(client, S) {
    const doc = newDoc({ unit: 'mm', format: 'a4' }, `Statement ${client}`);
    const W = 210, H = 297, M = 12;
    let y = await header(doc, S, W, M, true);
    y += 9; doc.setFont('times', 'bold'); doc.setFontSize(15); doc.setTextColor(0); doc.text('CLIENT STATEMENT', W / 2, y, { align: 'center' });
    y += 8; doc.setFontSize(11); doc.text('Client:', M, y); doc.setFont('times', 'normal'); doc.text(clean(client), M + 16, y);
    doc.text('As on ' + fmtDate(todayStr()), W - M, y, { align: 'right' });
    const ev = [];
    DB.invoices.filter(i => i.client_name === client).forEach(i => ev.push({ d: i.date, ref: i.id, txt: 'Bill', dr: num(i.amount), cr: 0 }));
    DB.payments.filter(p => p.client_name === client).forEach(p => ev.push({ d: p.date, ref: p.receiptNo || p.id, txt: `Payment (${p.mode}) against ${p.invoice_id}`, dr: 0, cr: num(p.amount) }));
    ev.sort((a, b) => a.d.localeCompare(b.d) || (a.cr - b.cr));
    let bal = 0;
    const body = ev.map(e => { bal = r2(bal + e.dr - e.cr); return [fmtDate(e.d), clean(e.ref), clean(e.txt), e.dr ? fmt(e.dr) : '', e.cr ? fmt(e.cr) : '', fmt(bal)]; });
    const totDr = r2(ev.reduce((s, e) => s + e.dr, 0)), totCr = r2(ev.reduce((s, e) => s + e.cr, 0));
    doc.autoTable({
      startY: y + 5, margin: { left: M, right: M, bottom: 18 }, theme: 'grid',
      head: [['Date', 'Ref', 'Particulars', 'Billed (Rs.)', 'Paid (Rs.)', 'Balance (Rs.)']],
      body, foot: [['', '', 'Total', fmt(totDr), fmt(totCr), fmt(bal)]],
      styles: { font: 'times', fontSize: 9, cellPadding: 1.8, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0 },
      headStyles: { fillColor: GREY, textColor: 0 }, footStyles: { fillColor: GREY, textColor: 0, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 30 }, 2: { cellWidth: 54 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
      didParseCell: d => { if (d.section !== 'body' && d.column.index >= 3) d.cell.styles.halign = 'right'; }
    });
    y = doc.lastAutoTable.finalY + 8;
    doc.setFont('times', 'bold'); doc.setFontSize(11);
    doc.text(bal > 0.5 ? `Balance payable: Rs. ${fmt(bal)}` : 'No balance due.', W - M, y, { align: 'right' });
    pageNumbers(doc, W, H);
    return doc;
  }

  /* ---------- business summary ---------- */
  async function summary(rep, S) {
    const doc = newDoc({ unit: 'mm', format: 'a4' }, 'Business summary');
    const W = 210, H = 297, M = 12;
    let y = await header(doc, S, W, M, true);
    y += 9; doc.setFont('times', 'bold'); doc.setFontSize(15); doc.setTextColor(0); doc.text('BUSINESS SUMMARY', W / 2, y, { align: 'center' });
    y += 6; doc.setFont('times', 'normal'); doc.setFontSize(10); doc.text(clean(rep.label), W / 2, y, { align: 'center' });
    const tbl = (title, head, body, opts = {}) => {
      y += 8; if (y > H - 50) { doc.addPage(); y = 20; }
      doc.setFont('times', 'bold'); doc.setFontSize(11); doc.text(title, M, y);
      doc.autoTable({
        startY: y + 2, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', head: [head], body,
        styles: { font: 'times', fontSize: 9, cellPadding: 1.8, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: 0 },
        headStyles: { fillColor: GREY, textColor: 0 },
        columnStyles: Object.fromEntries(head.map((_, i) => [i, i === 0 ? {} : { halign: 'right' }])),
        didParseCell: d => { if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right'; }
      });
      y = doc.lastAutoTable.finalY;
    };
    tbl('Overview', ['Measure', 'Amount (Rs.)'], [['Billed (incl. GST)', fmt(rep.billed)], ['GST on bills', fmt(rep.gst)], ['Payments received', fmt(rep.received)], ['Outstanding (all bills, to date)', fmt(rep.outstanding)]]);
    tbl('Month-wise', ['Month', 'Billed', 'GST', 'Received'], rep.months.map(m => [m.label, fmt(m.billed), fmt(m.gst), fmt(m.received)]));
    if (rep.pendingClients.length) tbl('Pending by client (to date)', ['Client', 'Pending'], rep.pendingClients.map(c => [clean(c.name), fmt(c.pending)]));
    pageNumbers(doc, W, H);
    return doc;
  }

  return { bill, receipt, progress, statement, summary };
})();

function savePdf(doc, name) {
  const iosStandalone = /iPad|iPhone|iPod/.test(navigator.userAgent) && window.navigator.standalone;
  if (iosStandalone) window.open(doc.output('bloburl'), '_blank');
  else doc.save(name);
}
const fileSafe = s => String(s || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'file';
