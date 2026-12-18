/* Session PDF: cover, contents, numbered sections and citations.
   The browser shapes Arabic on canvas, jsPDF wraps the pages into one file. */
(function () {
  'use strict';
  const PAGE_W = 1240, PAGE_H = 1754, MARGIN = 108;
  const C = {ink: '#211712', wine: '#7A0F0E', red: '#C31715', gold: '#FFC222',
    brass: '#A9812F', stone: '#6B5B57', paper: '#FFFDF8', soft: '#FBF3E0', line: '#E4D6B8'};
  const AR = /[\u0600-\u06ff]/;
  let pages = [], ctx = null, y = 0, docRef = null;

  function family(title) {
    return title ? '"Playfair Display", "IBM Plex Sans Arabic", Georgia, serif'
      : '"IBM Plex Sans Arabic", "IBM Plex Sans", Arial, sans-serif';
  }

  function newPage(blank) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const context = canvas.getContext('2d');
    context.fillStyle = C.paper;
    context.fillRect(0, 0, PAGE_W, PAGE_H);
    context.textBaseline = 'alphabetic';
    pages.push(canvas);
    ctx = context;
    if (!blank && pages.length > 2) runningHeader();
    y = pages.length > 2 ? 210 : MARGIN;
    return canvas;
  }

  function ensure(height) {
    if (y + height > PAGE_H - 190) newPage();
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

  function measure(text, size, weight, leading) {
    const font = `${weight || 400} ${size}px ${family(false)}`;
    return wrap(text, font, PAGE_W - MARGIN * 2).length * size * (leading || 1.85);
  }

  function putLine(line, font, color, rtl, step, x) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(line, x == null ? (rtl ? PAGE_W - MARGIN : MARGIN) : x, y + step * 0.78);
    y += step;
  }

  function paragraph(text, opts) {
    const size = opts.size || 27;
    const weight = opts.weight || 400;
    const color = opts.color || C.ink;
    const leading = opts.leading || 1.85;
    const gap = opts.gap == null ? 18 : opts.gap;
    const font = `${weight} ${size}px ${family(Boolean(opts.title))}`;
    const rtl = AR.test(text);
    const lines = wrap(text, font, PAGE_W - MARGIN * 2);
    const lineHeight = size * leading;
    for (const line of lines) {
      ensure(lineHeight + 12);
      putLine(line, font, color, rtl, lineHeight);
    }
    y += gap;
  }

  function heading(text, level) {
    const size = level === 1 ? 40 : 29;
    const font = `${level === 1 ? 700 : 600} ${size}px ${family(level === 1)}`;
    const rtl = AR.test(text);
    const lines = wrap(text, font, PAGE_W - MARGIN * 2);
    ensure(size * 2.4);
    y += level === 1 ? 14 : 12;
    for (const line of lines) putLine(line, font, C.wine, rtl, size * 1.35);
    y += 10;
  }

  function rule(color, thickness, width) {
    ensure(18);
    ctx.fillStyle = color || C.brass;
    const w = width || PAGE_W - MARGIN * 2;
    const rtl = AR.test(docRef.title);
    ctx.fillRect(rtl ? PAGE_W - MARGIN - w : MARGIN, y, w, thickness || 2);
    y += (thickness || 2) + 24;
  }

  function runningHeader() {
    ctx.font = `600 20px ${family(false)}`;
    ctx.fillStyle = C.stone;
    const rtl = AR.test(docRef.title);
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(docRef.title, rtl ? PAGE_W - MARGIN : MARGIN, 110);
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.brass;
    ctx.font = `600 17px ${family(false)}`;
    const orgWidth = ctx.measureText(docRef.org).width;
    ctx.fillText(docRef.org, rtl ? MARGIN : PAGE_W - MARGIN - orgWidth, 110);
    ctx.fillStyle = C.line;
    ctx.fillRect(MARGIN, 138, PAGE_W - MARGIN * 2, 1);
  }

  function cover() {
    const rtl = AR.test(docRef.title);
    ctx.fillStyle = C.red;
    ctx.fillRect(0, 0, PAGE_W, 18);
    y = 260;
    paragraph(docRef.org, {size: 23, weight: 600, color: C.red, gap: 40, leading: 1.6});
    paragraph(docRef.title, {size: 74, weight: 700, color: C.wine, gap: 26, leading: 1.2, title: true});
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    paragraph(stamp, {size: 27, color: C.stone, gap: 8, leading: 1.6});
    paragraph(docRef.subtitle, {size: 24, color: C.stone, gap: 26, leading: 1.6});
    rule(C.brass, 3, 260);
    y += 10;
    paragraph(docRef.lede, {size: 25, color: C.ink, gap: 20, leading: 1.85});
    y += 20;
    const meta = [];
    if (docRef.turns.length) meta.push(docRef.lang === 'en'
      ? `${docRef.turns.length} sections` : `${docRef.turns.length} أقسام`);
    if (docRef.sourceCount) meta.push(docRef.lang === 'en'
      ? `${docRef.sourceCount} sources` : `${docRef.sourceCount} مصدر`);
    if (meta.length) paragraph(meta.join(' · '), {size: 22, color: C.brass, gap: 0, leading: 1.6});
    ctx.fillStyle = C.red;
    ctx.fillRect(0, PAGE_H - 18, PAGE_W, 18);
  }

  function contents(entries) {
    const canvas = pages[1];
    const c = canvas.getContext('2d');
    const saved = ctx;
    ctx = c;
    y = 230;
    const rtl = AR.test(docRef.title);
    const title = docRef.lang === 'en' ? 'Contents' : 'الفهرس';
    ctx.font = `700 44px ${family(true)}`;
    ctx.fillStyle = C.wine;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? PAGE_W - MARGIN : MARGIN, y);
    y += 34;
    ctx.fillStyle = C.brass;
    ctx.fillRect(MARGIN, y, PAGE_W - MARGIN * 2, 2);
    y += 52;
    for (const entry of entries) {
      const label = `${entry.index} · ${entry.title}`;
      const font = `500 24px ${family(false)}`;
      ctx.font = font;
      const width = ctx.measureText(label).width;
      ctx.fillStyle = C.ink;
      ctx.direction = rtl ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.fillText(label, rtl ? PAGE_W - MARGIN : MARGIN, y);
      ctx.fillStyle = C.brass;
      ctx.font = `600 22px ${family(false)}`;
      ctx.direction = 'ltr';
      ctx.textAlign = rtl ? 'left' : 'right';
      const number = String(entry.page);
      ctx.fillText(number, rtl ? MARGIN : PAGE_W - MARGIN, y);
      const numberWidth = ctx.measureText(number).width;
      // dotted leader between the title and the page number
      const titleEdge = rtl ? PAGE_W - MARGIN - width - 16 : MARGIN + width + 16;
      const numberEdge = rtl ? MARGIN + numberWidth + 16 : PAGE_W - MARGIN - numberWidth - 16;
      const left = Math.min(titleEdge, numberEdge), right = Math.max(titleEdge, numberEdge);
      if (right - left > 20) {
        ctx.fillStyle = '#DCCBA8';
        for (let x = left; x < right; x += 12) ctx.fillRect(x, y - 5, 3, 2);
      }
      y += 46;
      if (y > PAGE_H - 200) break;
    }
    ctx = saved;
  }

  function questionBlock(text) {
    const size = 27, leading = 1.65;
    const font = `600 ${size}px ${family(false)}`;
    const lines = wrap(text, font, PAGE_W - MARGIN * 2 - 60);
    const lineHeight = size * leading;
    const height = lines.length * lineHeight + 40;
    ensure(height + 40);
    const top = y - 24;
    const rtl = AR.test(text);
    ctx.fillStyle = C.soft;
    ctx.fillRect(MARGIN - 24, top, PAGE_W - MARGIN * 2 + 48, height);
    ctx.fillStyle = C.gold;
    ctx.fillRect(rtl ? PAGE_W - MARGIN + 18 : MARGIN - 24, top, 5, height);
    y = top + 20;
    for (const line of lines) putLine(line, font, C.ink, rtl, lineHeight);
    y = top + height + 24;
  }

  function citations(list) {
    if (!list || !list.length) return;
    const label = docRef.lang === 'en' ? 'Citations' : 'الاستشهادات';
    let height = 44;
    for (const item of list) {
      height += measure(`[${item.number}] ${item.title || item.url}`, 20, 400, 1.55) + 4;
      height += measure(item.url, 16, 400, 1.4) + 8;
    }
    ensure(height + 12);
    y += 6;
    ctx.font = `600 21px ${family(false)}`;
    ctx.fillStyle = C.brass;
    const rtl = AR.test(label);
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(label, rtl ? PAGE_W - MARGIN : MARGIN, y + 18);
    y += 40;
    for (const item of list) {
      const text = `[${item.number}] ${item.title || item.url}`;
      paragraph(text, {size: 20, color: C.ink, gap: 4, leading: 1.55});
      paragraph(item.url, {size: 16, color: C.stone, gap: 8, leading: 1.4});
    }
  }

  function estimate(turn) {
    let height = 84;
    height += measure(turn.prompt, 27, 600, 1.65) + 44;
    for (const block of String(turn.answer || '').split(/\n+/)) {
      const line = block.trim();
      if (!line) continue;
      height += line.length < 70 && /[:：]$/.test(line) ? 52 : measure(line, 26, 400, 1.9) + 16;
    }
    for (const item of turn.citations || []) {
      height += measure(`[${item.number}] ${item.title || item.url}`, 20, 400, 1.55) + 4;
      height += measure(item.url, 16, 400, 1.4) + 8;
    }
    if (turn.citations && turn.citations.length) height += 50;
    return height + 40;
  }

  function section(turn, index) {
    const startPage = pages.length;
    const headingText = turn.tool || (docRef.lang === 'en' ? 'Conversation' : 'المحادثة');
    const needed = estimate(turn);
    if (y + needed > PAGE_H - 190 && needed < PAGE_H - 190 - 220) newPage();
    ensure(180);
    // number badge
    const badgeSize = 44;
    const rtl = AR.test(headingText);
    const bx = rtl ? PAGE_W - MARGIN - badgeSize : MARGIN;
    ctx.fillStyle = C.wine;
    ctx.beginPath();
    ctx.roundRect(bx, y + 2, badgeSize, badgeSize, 12);
    ctx.fill();
    ctx.fillStyle = '#FFF3E7';
    ctx.font = `700 22px ${family(false)}`;
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText(String(index + 1), bx + badgeSize / 2, y + 33);
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.fillStyle = C.wine;
    ctx.font = `600 30px ${family(false)}`;
    const titleX = rtl ? PAGE_W - MARGIN - badgeSize - 18 : MARGIN + badgeSize + 18;
    ctx.fillText(headingText, titleX, y + 34);
    y += 64;
    rule(C.line, 1);
    questionBlock(turn.prompt);
    for (const block of String(turn.answer || '').split(/\n+/)) {
      const line = block.trim();
      if (!line) continue;
      const looksHeading = line.length < 70 && (/[:：]$/.test(line) || /^#{1,4}\s/.test(line) || /^\*\*.+\*\*$/.test(line));
      if (looksHeading) {
        heading(line.replace(/^#{1,4}\s*/, '').replace(/\*\*/g, ''), 2);
      } else {
        paragraph(line.replace(/^\*\*(.+)\*\*$/, '$1'), {size: 26, color: C.ink, leading: 1.9, gap: 16});
      }
    }
    citations(turn.citations);
    y += 20;
    if (index < docRef.turns.length - 1) {
      ensure(30);
      ctx.fillStyle = C.line;
      ctx.fillRect(MARGIN, y, PAGE_W - MARGIN * 2, 1);
      y += 40;
    }
    return startPage;
  }

  function appendix(sources) {
    if (!sources.length) return;
    newPage();
    heading(docRef.lang === 'en' ? 'Sources' : 'المصادر', 1);
    rule(C.brass, 2, 180);
    for (const source of sources) {
      const text = `[${source.number}] ${source.title || source.url}`;
      paragraph(text, {size: 22, color: C.ink, gap: 3, leading: 1.6});
      paragraph(source.url, {size: 17, color: C.stone, gap: 12, leading: 1.45});
    }
  }

  function footer() {
    const rtl = AR.test(docRef.title);
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    pages.forEach((canvas, i) => {
      const c = canvas.getContext('2d');
      c.fillStyle = C.red;
      c.fillRect(0, PAGE_H - 14, PAGE_W, 14);
      c.font = `500 18px ${family(false)}`;
      c.fillStyle = C.stone;
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = rtl ? 'right' : 'left';
      c.fillText(`${docRef.subtitle} · ${stamp}`, rtl ? PAGE_W - MARGIN : MARGIN, PAGE_H - 60);
      c.direction = 'ltr';
      c.textAlign = 'left';
      c.fillStyle = C.brass;
      const label = `${i + 1} / ${pages.length}`;
      const labelWidth = c.measureText(label).width;
      c.fillText(label, rtl ? MARGIN : PAGE_W - MARGIN - labelWidth, PAGE_H - 60);
    });
  }

  function filename(doc) {
    const area = (doc.title || 'session').replace(/[^\w\u0621-\u064a-]+/g, '-').slice(0, 40);
    const day = new Date().toISOString().slice(0, 10);
    return `enactus-${area}-${day}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
  }

  function numberSources(turns) {
    const index = new Map();
    const list = [];
    for (const turn of turns) {
      turn.citations = [];
      for (const source of turn.sources || []) {
        const key = (source.url || '') + '|' + (source.title || '');
        if (!index.has(key)) {
          const entry = {number: list.length + 1, title: source.title, url: source.url};
          index.set(key, entry);
          list.push(entry);
        }
        const entry = index.get(key);
        if (!turn.citations.some(item => item.number === entry.number)) turn.citations.push(entry);
      }
    }
    return list;
  }

  async function render(doc) {
    docRef = doc;
    pages = [];
    const sources = numberSources(doc.turns);
    doc.sourceCount = sources.length;
    newPage(true);
    cover();
    newPage(true);           // reserved for the contents page
    newPage();               // first section starts on its own page
    const entries = [];
    doc.turns.forEach((turn, i) => {
      const page = section(turn, i);
      entries.push({index: i + 1, title: turn.tool || (doc.lang === 'en' ? 'Section' : 'قسم'), page});
    });
    appendix(sources);
    contents(entries);
    footer();
    return pages;
  }

  async function ready() {
    try {
      await document.fonts.load('600 26px "IBM Plex Sans Arabic"');
      await document.fonts.load('700 74px "Playfair Display"');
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
      const sectionEl = document.createElement('section');
      sectionEl.className = 'print-turn';
      const sectionTitle = document.createElement('h2');
      sectionTitle.textContent = `${i + 1} · ${turn.tool || ''}`;
      sectionEl.append(sectionTitle);
      const question = document.createElement('p');
      question.className = 'print-q';
      question.dir = 'auto';
      question.textContent = turn.prompt;
      sectionEl.append(question);
      for (const block of String(turn.answer || '').split(/\n+/)) {
        if (!block.trim()) continue;
        const line = document.createElement('p');
        line.dir = 'auto';
        line.textContent = block;
        sectionEl.append(line);
      }
      if (turn.citations && turn.citations.length) {
        const label = document.createElement('p');
        label.className = 'print-cite-label';
        label.textContent = doc.lang === 'en' ? 'Citations' : 'الاستشهادات';
        sectionEl.append(label);
        const list = document.createElement('ul');
        turn.citations.forEach(item => {
          const li = document.createElement('li');
          const link = document.createElement('a');
          link.href = item.url;
          link.rel = 'noopener noreferrer';
          link.textContent = `[${item.number}] ${item.title || item.url}`;
          li.append(link);
          list.append(li);
        });
        sectionEl.append(list);
      }
      article.append(sectionEl);
    });
    host.replaceChildren(article);
    window.print();
    window.addEventListener('afterprint', () => host.replaceChildren(), {once: true});
  }

  window.EnactusPDF = {export: exportPdf, print, preview: render};
})();
