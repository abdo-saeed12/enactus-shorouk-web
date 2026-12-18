/* Session PDF: templates, visuals and citations.
   The browser shapes Arabic on canvas; jsPDF wraps the pages into one file. */
(function () {
  'use strict';
  const PAGE_W = 1240, PAGE_H = 1754, MARGIN = 108;
  const C = {ink: '#211712', wine: '#7A0F0E', red: '#C31715', gold: '#FFC222',
    brass: '#A9812F', stone: '#6B5B57', paper: '#FFFDF8', soft: '#FBF3E0', line: '#E4D6B8'};
  const ACCENT = {brief: '#7A0F0E', assessment: '#1F4E5F', campaign: '#B4562A', deck: '#2E3A59'};
  const AR = /[\u0600-\u06ff]/;
  const T = {
    en: {contents: 'Contents', citations: 'Citations', sources: 'Sources', sections: 'Sections',
      steps: 'Next actions', findings: 'Findings', chart: 'Findings by type', slides: 'Slides', work: 'Work by tool',
      signal: 'Signals', prior: 'Prior art', gap: 'Gaps', check: 'Field checks',
      subtitle: 'Draft for review — not an official document',
      lede: 'A summary of the session: the questions asked, the replies, and the sources behind them.',
      templates: {brief: 'Session brief', assessment: 'Needs assessment brief',
        campaign: 'Campaign brief', deck: 'Presentation brief'},
      empty: 'No visual summary was built for this session.'},
    ar: {contents: 'الفهرس', citations: 'الاستشهادات', sources: 'المصادر', sections: 'أقسام',
      steps: 'خطوات جاية', findings: 'النتائج', chart: 'النتائج حسب النوع', slides: 'سلايدات', work: 'الشغل بالأداة',
      signal: 'مؤشرات', prior: 'حلول سابقة', gap: 'مش مؤكد', check: 'خطوات تحقق',
      subtitle: 'مسودة للمراجعة — مش مستند رسمي',
      lede: 'ملخص السيشن: الأسئلة اللي اتسألت، الردود، والمصادر اللي اتبنى عليها الشغل.',
      templates: {brief: 'ملف جلسة', assessment: 'ملف تقييم احتياج',
        campaign: 'ملف حملة', deck: 'ملف عرض'},
      empty: 'مفيش ملخص بصري اتبنى للجلسة دي.'},
  };
  let pages = [], ctx = null, y = 0, docRef = null, accent = C.wine, t = T.en;
  let summarySet = null, summaryPage = 0;

  function layoutRtl() {
    return AR.test(docRef.title);
  }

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

  function measure(text, size, weight, leading, width) {
    const font = `${weight || 400} ${size}px ${family(false)}`;
    return wrap(text, font, width || PAGE_W - MARGIN * 2).length * size * (leading || 1.85);
  }

  function putLine(line, font, color, rtl, step, x, align) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = align || (rtl ? 'right' : 'left');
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
    for (const line of lines) putLine(line, font, level === 1 ? accent : C.wine, rtl, size * 1.35);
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

  /* ---------- cover ---------- */
  function cover() {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, PAGE_W, 18);
    ctx.fillStyle = C.gold;
    ctx.fillRect(0, 18, PAGE_W, 5);
    y = 250;
    paragraph(docRef.org, {size: 23, weight: 600, color: accent, gap: 26, leading: 1.6});
    const badge = t.templates[docRef.template] || t.templates.brief;
    const badgeFont = `600 20px ${family(false)}`;
    ctx.font = badgeFont;
    const badgeWidth = ctx.measureText(badge).width + 34;
    const rtl = AR.test(badge);
    const bx = rtl ? PAGE_W - MARGIN - badgeWidth : MARGIN;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(bx, y - 4, badgeWidth, 42, 21);
    ctx.fill();
    ctx.fillStyle = '#FFF6EA';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText(badge, bx + badgeWidth / 2, y + 24);
    y += 76;
    paragraph(docRef.title, {size: 74, weight: 700, color: accent, gap: 26, leading: 1.2, title: true});
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    paragraph(stamp, {size: 27, color: C.stone, gap: 8, leading: 1.6});
    paragraph(docRef.subtitle, {size: 24, color: C.stone, gap: 30, leading: 1.6});
    rule(C.brass, 3, 260);
    paragraph(docRef.lede, {size: 25, color: C.ink, gap: 26, leading: 1.85});
    ctx.fillStyle = accent;
    ctx.fillRect(0, PAGE_H - 18, PAGE_W, 18);
  }

  /* ---------- visuals ---------- */
  function kpiBand(items) {
    ensure(150);
    const gap = 18;
    const width = (PAGE_W - MARGIN * 2 - gap * (items.length - 1)) / items.length;
    const top = y;
    items.forEach((item, i) => {
      const rtl = AR.test(docRef.title);
      const order = rtl ? items.length - 1 - i : i;
      const x = MARGIN + order * (width + gap);
      ctx.fillStyle = '#FFF8EC';
      ctx.fillRect(x, top, width, 116);
      ctx.fillStyle = accent;
      ctx.fillRect(x, top, 4, 116);
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.font = `700 46px ${family(true)}`;
      ctx.fillStyle = accent;
      ctx.fillText(String(item.value), x + 22, top + 62);
      ctx.font = `500 19px ${family(false)}`;
      ctx.fillStyle = C.stone;
      ctx.direction = AR.test(item.label) ? 'rtl' : 'ltr';
      ctx.textAlign = AR.test(item.label) ? 'right' : 'left';
      ctx.fillText(item.label, AR.test(item.label) ? x + width - 18 : x + 22, top + 94);
    });
    y = top + 150;
  }

  function barChart(title, rows) {
    if (!rows.length) return;
    const rtl = layoutRtl();
    ensure(70 + rows.length * 52);
    ctx.font = `600 24px ${family(false)}`;
    ctx.fillStyle = C.wine;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? PAGE_W - MARGIN : MARGIN, y + 8);
    y += 44;
    const labelWidth = 250;
    const trackWidth = PAGE_W - MARGIN * 2 - labelWidth - 70;
    const max = Math.max(...rows.map(row => row.value), 1);
    for (const row of rows) {
      ctx.font = `500 21px ${family(false)}`;
      ctx.fillStyle = C.ink;
      ctx.direction = AR.test(row.label) ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      const labelX = rtl ? PAGE_W - MARGIN : MARGIN;
      ctx.fillText(row.label, labelX, y + 20);
      const barWidth = Math.max(6, (row.value / max) * trackWidth);
      const trackX = rtl ? MARGIN + 40 : MARGIN + labelWidth;
      ctx.fillStyle = '#F0E6D2';
      ctx.fillRect(trackX, y + 4, trackWidth, 20);
      ctx.fillStyle = accent;
      if (rtl) ctx.fillRect(trackX + trackWidth - barWidth, y + 4, barWidth, 20);
      else ctx.fillRect(trackX, y + 4, barWidth, 20);
      ctx.font = `600 19px ${family(false)}`;
      ctx.fillStyle = C.stone;
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      const valueX = rtl ? trackX - 46 : trackX + trackWidth + 12;
      ctx.fillText(String(row.value), valueX, y + 21);
      y += 52;
    }
    y += 22;
  }

  function timeline(title, steps) {
    if (!steps.length) return;
    const rtl = layoutRtl();
    ensure(80 + steps.length * 96);
    ctx.font = `600 24px ${family(false)}`;
    ctx.fillStyle = C.wine;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? PAGE_W - MARGIN : MARGIN, y + 8);
    y += 52;
    const lineX = rtl ? PAGE_W - MARGIN - 18 : MARGIN + 18;
    const textWidth = PAGE_W - MARGIN * 2 - 70;
    steps.forEach((step, i) => {
      const height = measure(step, 23, 400, 1.6, textWidth);
      ctx.fillStyle = C.line;
      ctx.fillRect(lineX - 1, y + 6, 2, height + 26);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(lineX, y + 18, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF6EA';
      ctx.font = `700 15px ${family(false)}`;
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), lineX, y + 23);
      ctx.font = `400 23px ${family(false)}`;
      ctx.fillStyle = C.ink;
      ctx.direction = AR.test(step) ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      const x = rtl ? lineX - 30 : lineX + 30;
      let lineY = y + 26;
      for (const line of wrap(step, `400 23px ${family(false)}`, textWidth)) {
        ctx.fillText(line, x, lineY);
        lineY += 37;
      }
      y = lineY + 24;
    });
    y += 14;
  }

  function findingsTable(title, findings) {
    if (!findings.length) return;
    const rtl = layoutRtl();
    ensure(80 + findings.length * 70);
    ctx.font = `600 24px ${family(false)}`;
    ctx.fillStyle = C.wine;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? PAGE_W - MARGIN : MARGIN, y + 8);
    y += 44;
    const labelWidth = 210;
    findings.forEach((finding, i) => {
      const textWidth = PAGE_W - MARGIN * 2 - labelWidth - 24;
      const height = Math.max(measure(finding.text, 21, 400, 1.6, textWidth) + 26, 62);
      ensure(height + 8);
      ctx.fillStyle = i % 2 ? '#FFFDF8' : '#FBF6EA';
      ctx.fillRect(MARGIN, y, PAGE_W - MARGIN * 2, height);
      ctx.fillStyle = accent;
      ctx.fillRect(rtl ? PAGE_W - MARGIN - 4 : MARGIN, y, 4, height);
      ctx.font = `600 20px ${family(false)}`;
      ctx.fillStyle = accent;
      ctx.direction = AR.test(finding.label) ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      ctx.fillText(finding.label, rtl ? PAGE_W - MARGIN - 18 : MARGIN + 18, y + 32);
      ctx.font = `400 21px ${family(false)}`;
      ctx.fillStyle = C.ink;
      ctx.direction = AR.test(finding.text) ? 'rtl' : 'ltr';
      ctx.textAlign = rtl ? 'right' : 'left';
      const bodyX = rtl ? PAGE_W - MARGIN - labelWidth - 8 : MARGIN + labelWidth + 12;
      let lineY = y + 32;
      for (const line of wrap(finding.text, `400 21px ${family(false)}`, textWidth)) {
        ctx.fillText(line, bodyX, lineY);
        lineY += 34;
      }
      y += height + 8;
    });
    y += 24;
  }

  function slideGrid(title, cards) {
    if (!cards.length) return;
    const rtl = AR.test(title);
    ensure(80 + Math.ceil(cards.length / 2) * 150);
    ctx.font = `600 24px ${family(false)}`;
    ctx.fillStyle = C.wine;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(title, rtl ? PAGE_W - MARGIN : MARGIN, y + 8);
    y += 44;
    const gap = 18;
    const width = (PAGE_W - MARGIN * 2 - gap) / 2;
    cards.forEach((card, i) => {
      const column = i % 2;
      if (column === 0 && i) y += 132;
      const order = rtl ? 1 - column : column;
      const x = MARGIN + order * (width + gap);
      ctx.fillStyle = '#FFF8EC';
      ctx.fillRect(x, y, width, 118);
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, width, 4);
      ctx.font = `700 26px ${family(false)}`;
      ctx.fillStyle = accent;
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillText(String(i + 1).padStart(2, '0'), x + 16, y + 40);
      const cardRtl = AR.test(card);
      ctx.font = `600 21px ${family(false)}`;
      ctx.fillStyle = C.ink;
      ctx.direction = cardRtl ? 'rtl' : 'ltr';
      ctx.textAlign = cardRtl ? 'right' : 'left';
      const textX = cardRtl ? x + width - 16 : x + 16;
      let lineY = y + 72;
      for (const line of wrap(card, `600 21px ${family(false)}`, width - 32).slice(0, 2)) {
        ctx.fillText(line, textX, lineY);
        lineY += 30;
      }
    });
    y += 150;
  }

  /* ---------- data from the session ---------- */
  function allSteps(turns) {
    const out = [];
    for (const turn of turns) {
      for (const raw of String(turn.answer || '').split(/\n+/)) {
        const line = raw.trim();
        if (/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/.test(line) && line.length > 10) {
          out.push(line.replace(/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/, '').slice(0, 150));
        }
        if (out.length >= 6) return out;
      }
    }
    return out;
  }

  function allFindings(turns) {
    const out = [];
    for (const turn of turns) for (const finding of turn.findings || []) out.push(finding);
    return out.slice(0, 8);
  }

  function allHeadings(turns) {
    const out = [];
    for (const turn of turns) {
      for (const raw of String(turn.answer || '').split(/\n+/)) {
        const line = raw.trim();
        if (line && line.length < 80 && /[:：]$/.test(line)) out.push(line.replace(/[:：]$/, ''));
        if (out.length >= 8) return out;
      }
    }
    return out;
  }

  /* ---------- sections ---------- */
  function contents(entries) {
    const canvas = pages[1];
    const saved = ctx;
    ctx = canvas.getContext('2d');
    y = 230;
    const rtl = AR.test(docRef.title);
    ctx.font = `700 44px ${family(true)}`;
    ctx.fillStyle = accent;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(t.contents, rtl ? PAGE_W - MARGIN : MARGIN, y);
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
      ctx.fillStyle = accent;
      ctx.font = `600 22px ${family(false)}`;
      ctx.direction = 'ltr';
      ctx.textAlign = rtl ? 'left' : 'right';
      const number = String(entry.page);
      ctx.fillText(number, rtl ? MARGIN : PAGE_W - MARGIN, y);
      const numberWidth = ctx.measureText(number).width;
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
    const rtl = layoutRtl();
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
    let height = 44;
    for (const item of list) {
      height += measure(`[${item.number}] ${item.title || item.url}`, 20, 400, 1.55) + 4;
      height += measure(item.url, 16, 400, 1.4) + 8;
    }
    ensure(height + 12);
    y += 6;
    const label = t.citations;
    const rtl = AR.test(label);
    ctx.font = `600 21px ${family(false)}`;
    ctx.fillStyle = C.brass;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(label, rtl ? PAGE_W - MARGIN : MARGIN, y + 18);
    y += 40;
    for (const item of list) {
      paragraph(`[${item.number}] ${item.title || item.url}`, {size: 20, color: C.ink, gap: 4, leading: 1.55});
      paragraph(item.url, {size: 16, color: C.stone, gap: 8, leading: 1.4});
    }
  }

  function summaryKey(text) {
    return String(text || '').replace(/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/, '')
      .replace(/\s+/g, ' ').trim();
  }

  function isSummarized(line) {
    if (!summarySet || !summarySet.size) return false;
    const key = summaryKey(line);
    if (!key) return false;
    if (summarySet.has(key)) return true;
    for (const item of summarySet) {
      if (item.length > 24 && (key.includes(item) || item.includes(key))) return true;
    }
    return false;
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
    const headingText = turn.tool || (docRef.lang === 'en' ? 'Section' : 'قسم');
    const needed = estimate(turn);
    if (y + needed > PAGE_H - 190 && needed < PAGE_H - 190 - 220) newPage();
    ensure(180);
    const badgeSize = 44;
    const rtl = layoutRtl();
    const bx = rtl ? PAGE_W - MARGIN - badgeSize : MARGIN;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(bx, y + 2, badgeSize, badgeSize, 12);
    ctx.fill();
    ctx.fillStyle = '#FFF6EA';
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
    let pointerDone = false;
    for (const block of String(turn.answer || '').split(/\n+/)) {
      const line = block.trim();
      if (!line) continue;
      if (isSummarized(line)) {
        if (!pointerDone) {
          const bodyRtl = AR.test(`${turn.prompt || ''} ${turn.answer || ''}`);
          const onSummaryPage = pages.length === summaryPage;
          const text = bodyRtl
            ? (onSummaryPage ? 'القائمة الكاملة في الملخص فوق.'
              : `القائمة الكاملة في صفحة ${summaryPage}.`)
            : (onSummaryPage ? 'The full list is in the summary above.'
              : `The full list is on page ${summaryPage}.`);
          paragraph(text, {size: 20, color: C.brass, leading: 1.6, gap: 14});
          pointerDone = true;
        }
        continue;
      }
      const looksHeading = line.length < 70 && (/[:：]$/.test(line) || /^#{1,4}\s/.test(line) || /^\*\*.+\*\*$/.test(line));
      if (looksHeading) heading(line.replace(/^#{1,4}\s*/, '').replace(/\*\*/g, ''), 2);
      else paragraph(line.replace(/^\*\*(.+)\*\*$/, '$1'), {size: 26, color: C.ink, leading: 1.9, gap: 16});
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
    heading(t.sources, 1);
    rule(C.brass, 2, 180);
    for (const source of sources) {
      paragraph(`[${source.number}] ${source.title || source.url}`, {size: 22, color: C.ink, gap: 3, leading: 1.6});
      paragraph(source.url, {size: 17, color: C.stone, gap: 12, leading: 1.45});
    }
  }

  function footer() {
    const rtl = AR.test(docRef.title);
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    pages.forEach((canvas, i) => {
      const c = canvas.getContext('2d');
      c.fillStyle = accent;
      c.fillRect(0, PAGE_H - 14, PAGE_W, 14);
      c.font = `500 18px ${family(false)}`;
      c.fillStyle = C.stone;
      c.direction = rtl ? 'rtl' : 'ltr';
      c.textAlign = rtl ? 'right' : 'left';
      c.fillText(`${t.subtitle} · ${stamp}`, rtl ? PAGE_W - MARGIN : MARGIN, PAGE_H - 60);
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
    return `enactus-${doc.template || 'brief'}-${area}-${day}.pdf`.replace(/[\\/:*?"<>|]+/g, '-');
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
    t = T[doc.lang] || T.en;
    accent = ACCENT[doc.template] || ACCENT.brief;
    pages = [];
    const sources = numberSources(doc.turns);
    const steps = allSteps(doc.turns);
    const findings = allFindings(doc.turns);
    newPage(true);
    cover();
    newPage(true);           // reserved for the contents page
    newPage();               // the visual page
    summaryPage = pages.length;
    summarySet = new Set(
      (doc.template === 'assessment' ? findings.map(f => f.text) : steps).map(summaryKey));
    kpiBand([
      {label: t.sections, value: doc.turns.length},
      {label: t.sources, value: sources.length},
      {label: t.steps, value: steps.length},
    ]);
    if (doc.template === 'assessment') {
      const kinds = [['signal', t.signal], ['prior_art', t.prior], ['gap', t.gap], ['next_check', t.check]];
      const rows = kinds.map(([kind, label]) => ({label, value: findings.filter(f => f.kind === kind).length}))
        .filter(row => row.value > 0);
      barChart(t.chart, rows);
      findingsTable(t.findings, findings);
    } else if (doc.template === 'campaign') {
      timeline(t.steps, steps);
    } else if (doc.template === 'deck') {
      slideGrid(t.slides, allHeadings(doc.turns));
    } else {
      const byTool = new Map();
      doc.turns.forEach(turn => byTool.set(turn.tool || t.sections, (byTool.get(turn.tool || t.sections) || 0) + 1));
      barChart(t.work, [...byTool].map(([label, value]) => ({label, value})));
      timeline(t.steps, steps);
    }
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
        label.textContent = T[doc.lang].citations;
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
