/* Session PDF: the browser shapes Arabic, canvas keeps the layout, jsPDF wraps the pages. */
(function () {
  'use strict';
  const PAGE_W = 1240, PAGE_H = 1754, MARGIN = 100;
  const C = {ink: '#241611', wine: '#7A0F0E', red: '#C31715', gold: '#FFC222',
    brass: '#A9812F', stone: '#6B5B57', paper: '#FFFDF8', soft: '#FBF3E0'};
  const AR = /[\u0600-\u06ff]/;
  let pages = [], ctx = null, y = 0, docRef = null;

  function family(title) {
    return title ? '"Playfair Display", "IBM Plex Sans Arabic", Georgia, serif'
      : '"IBM Plex Sans Arabic", "IBM Plex Sans", Arial, sans-serif';
  }

  function newPage() {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const context = canvas.getContext('2d');
    context.fillStyle = C.paper;
    context.fillRect(0, 0, PAGE_W, PAGE_H);
    context.textBaseline = 'alphabetic';
    pages.push(canvas);
    ctx = context;
    if (pages.length > 1) runningHeader();
    y = pages.length > 1 ? 205 : MARGIN;
  }

  function ensure(height) {
    if (y + height > PAGE_H - 170) newPage();
  }

  function wrap(text, font, maxWidth) {
    ctx.font = font;
    const words = String(text).replace(/\r/g, '').split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
      if (line) { lines.push(line); line = ''; }
      let chunk = '';
      for (const char of word) {
        if (chunk && ctx.measureText(chunk + char).width > maxWidth) { lines.push(chunk); chunk = char; }
        else chunk += char;
      }
      line = chunk;
    }
    if (line) lines.push(line);
    return lines;
  }

  function putLine(line, font, color, rtl, size) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(line, rtl ? PAGE_W - MARGIN : MARGIN, y);
    y += size;
  }

  function paragraph(text, opts) {
    const size = opts.size || 27;
    const weight = opts.weight || 400;
    const color = opts.color || C.ink;
    const leading = opts.leading || 1.8;
    const gap = opts.gap == null ? 18 : opts.gap;
    const font = `${weight} ${size}px ${family(Boolean(opts.title))}`;
    const rtl = AR.test(text);
    const lines = wrap(text, font, PAGE_W - MARGIN * 2);
    const lineHeight = size * leading;
    for (const line of lines) {
      ensure(lineHeight + 10);
      putLine(line, font, color, rtl, lineHeight);
    }
    y += gap;
  }

  function rule(color, thickness, width) {
    ensure(20);
    ctx.fillStyle = color;
    const w = width || PAGE_W - MARGIN * 2;
    const rtl = AR.test(docRef.title);
    ctx.fillRect(rtl ? PAGE_W - MARGIN - w : MARGIN, y, w, thickness || 2);
    y += (thickness || 2) + 26;
  }

  function runningHeader() {
    ctx.font = `600 21px ${family(false)}`;
    ctx.fillStyle = C.stone;
    ctx.direction = AR.test(docRef.title) ? 'rtl' : 'ltr';
    ctx.textAlign = ctx.direction === 'rtl' ? 'right' : 'left';
    ctx.fillText(docRef.title, ctx.direction === 'rtl' ? PAGE_W - MARGIN : MARGIN, 105);
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.brass;
    ctx.fillText(docRef.org, PAGE_W - MARGIN - ctx.measureText(docRef.org).width, 105);
    ctx.fillStyle = C.brass;
    ctx.fillRect(MARGIN, 130, PAGE_W - MARGIN * 2, 1);
  }

  function quoteBlock(text) {
    const size = 30, leading = 1.6;
    const font = `600 ${size}px ${family(false)}`;
    const lines = wrap(text, font, PAGE_W - MARGIN * 2 - 56);
    const lineHeight = size * leading;
    const height = lines.length * lineHeight + 46;
    ensure(height + 40);
    const top = y - 26;
    const rtl = AR.test(text);
    ctx.fillStyle = C.soft;
    ctx.fillRect(MARGIN - 22, top, PAGE_W - MARGIN * 2 + 44, height);
    ctx.fillStyle = C.gold;
    ctx.fillRect(rtl ? PAGE_W - MARGIN + 17 : MARGIN - 22, top, 5, height);
    y = top + 34 + size;
    for (const line of lines) putLine(line, font, C.ink, rtl, lineHeight);
    y = top + height + 26;
  }

  function turn(turn, index) {
    const labels = docRef.lang === 'en'
      ? {question: `Question ${index + 1}`, sources: 'Sources'}
      : {question: `السؤال ${index + 1}`, sources: 'المصادر'};
    paragraph(labels.question, {size: 20, weight: 600, color: C.brass, gap: 8, leading: 1.5});
    quoteBlock(turn.prompt);
    if (turn.tool || turn.place) {
      const meta = [turn.tool, turn.place].filter(Boolean).join(' · ');
      paragraph(meta, {size: 20, color: C.stone, gap: 14, leading: 1.5});
    }
    for (const block of String(turn.answer || '').split(/\n+/)) {
      if (!block.trim()) continue;
      paragraph(block.trim(), {size: 26, color: C.ink, leading: 1.85, gap: 16});
    }
    if (turn.sources && turn.sources.length) {
      y += 8;
      paragraph(labels.sources, {size: 22, weight: 600, color: C.wine, gap: 8, leading: 1.5});
      turn.sources.forEach((source, i) => {
        paragraph(`${i + 1}. ${source.title || source.url}`, {size: 21, color: C.ink, gap: 2, leading: 1.5});
        paragraph(source.url, {size: 17, color: C.stone, gap: 10, leading: 1.4});
      });
    }
    y += 26;
    if (index < docRef.turns.length - 1) {
      ensure(30);
      ctx.fillStyle = '#E4D6B8';
      ctx.fillRect(MARGIN, y, PAGE_W - MARGIN * 2, 1);
      y += 34;
    }
  }

  function footer() {
    const rtl = AR.test(docRef.title);
    const note = docRef.subtitle;
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    pages.forEach((canvas, i) => {
      const c = canvas.getContext('2d');
      c.fillStyle = C.red;
      c.fillRect(0, PAGE_H - 12, PAGE_W, 12);
      c.font = `500 19px ${family(false)}`;
      c.fillStyle = C.stone;
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = rtl ? 'right' : 'left';
      c.fillText(`${note} · ${stamp}`, rtl ? PAGE_W - MARGIN : MARGIN, PAGE_H - 58);
      c.direction = 'ltr';
      c.textAlign = 'left';
      c.fillStyle = C.brass;
      const label = `${i + 1} / ${pages.length}`;
      c.fillText(label, PAGE_W - MARGIN - c.measureText(label).width, PAGE_H - 58);
    });
  }

  function filename(doc) {
    const area = (doc.title || 'session').replace(/[^\w\u0621-\u064a-]+/g, '-').slice(0, 40);
    const day = new Date().toISOString().slice(0, 10);
    return `enactus-${area}-${day}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
  }

  async function render(doc) {
    docRef = doc;
    pages = [];
    newPage();
    // Cover
    ctx.fillStyle = C.red;
    ctx.fillRect(0, 0, PAGE_W, 16);
    y = MARGIN + 46;
    paragraph(doc.org, {size: 22, weight: 600, color: C.red, gap: 30, leading: 1.6});
    paragraph(doc.title, {size: 66, weight: 700, color: C.wine, gap: 22, leading: 1.25, title: true});
    const stamp = new Date().toLocaleDateString(doc.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    paragraph(stamp, {size: 26, color: C.stone, gap: 10, leading: 1.6});
    paragraph(doc.subtitle, {size: 24, color: C.stone, gap: 22, leading: 1.6});
    rule(C.brass, 3, 240);
    for (let i = 0; i < doc.turns.length; i += 1) turn(doc.turns[i], i);
    footer();
    return pages;
  }

  async function ready() {
    try {
      await document.fonts.load('600 26px "IBM Plex Sans Arabic"');
      await document.fonts.load('700 66px "Playfair Display"');
      await document.fonts.ready;
    } catch {}
  }

  async function exportPdf(doc) {
    await ready();
    const canvases = await render(doc);
    const jsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDF) throw new Error('jsPDF is unavailable');
    const pdf = new jsPDF({unit: 'pt', format: 'a4', orientation: 'portrait'});
    canvases.forEach((canvas, i) => {
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 595.28, 841.89);
    });
    pdf.save(filename(doc));
  }

  function print(doc) {
    const host = document.getElementById('printDoc');
    const article = document.createElement('article');
    article.className = 'print-doc';
    const head = document.createElement('header');
    const org = document.createElement('p');
    org.className = 'print-org';
    org.textContent = doc.org;
    const title = document.createElement('h1');
    title.textContent = doc.title;
    const meta = document.createElement('p');
    meta.className = 'print-meta';
    const stamp = new Date().toLocaleDateString(doc.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    meta.textContent = `${doc.subtitle} · ${stamp}`;
    head.append(org, title, meta);
    article.append(head);
    doc.turns.forEach((turn, i) => {
      const section = document.createElement('section');
      section.className = 'print-turn';
      const question = document.createElement('p');
      question.className = 'print-q';
      question.dir = 'auto';
      question.textContent = turn.prompt;
      section.append(question);
      for (const block of String(turn.answer || '').split(/\n+/)) {
        if (!block.trim()) continue;
        const line = document.createElement('p');
        line.dir = 'auto';
        line.textContent = block;
        section.append(line);
      }
      if (turn.sources && turn.sources.length) {
        const list = document.createElement('ul');
        turn.sources.forEach(source => {
          const item = document.createElement('li');
          const link = document.createElement('a');
          link.href = source.url;
          link.rel = 'noopener noreferrer';
          link.textContent = source.title || source.url;
          item.append(link);
          list.append(item);
        });
        section.append(list);
      }
      article.append(section);
      if (i < doc.turns.length - 1) {
        const divider = document.createElement('hr');
        article.append(divider);
      }
    });
    host.replaceChildren(article);
    window.print();
    window.addEventListener('afterprint', () => host.replaceChildren(), {once: true});
  }

  window.EnactusPDF = {export: exportPdf, print, preview: render};
})();
