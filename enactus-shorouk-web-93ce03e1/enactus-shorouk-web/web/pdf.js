/* Session deck: 16:9 slides, big type, generated infographics and citations.
   The browser shapes Arabic on canvas; jsPDF wraps the slides into one PDF. */
(function () {
  'use strict';
  const W = 1600, H = 900, M = 96, BODY_BOTTOM = 770;
  const INK = '#151A21', MUTED = '#5C6672', LINE = '#E3E7EC', PAPER = '#FFFFFF';
  const PALETTES = {
    brief: {accent: '#7A0F0E', soft: '#FBEFE6', tint: '#F7E8DC', gold: '#FFC222'},
    assessment: {accent: '#1F4E5F', soft: '#E7F1F4', tint: '#DCEBEF', gold: '#FFC222'},
    campaign: {accent: '#B4562A', soft: '#FBEDE4', tint: '#F6E0D2', gold: '#FFC222'},
    deck: {accent: '#16233F', soft: '#EDF1F7', tint: '#E2E8F2', gold: '#FFC222'},
  };
  const AR = /[\u0600-\u06ff]/;
  const T = {
    en: {contents: 'In this deck', sections: 'Sections', sources: 'Sources', steps: 'Next actions',
      findings: 'Findings', chart: 'Findings by type', citations: 'Citations', section: 'Section',
      templates: {brief: 'Session brief', assessment: 'Needs assessment', campaign: 'Campaign brief', deck: 'Presentation brief'},
      subtitle: 'Draft for review — not an official document', atAGlance: 'At a glance',
      signal: 'Signals', prior: 'Prior art', gap: 'Gaps', check: 'Field checks',
      cont: 'continued', keyNumbers: 'The key numbers', framework: 'The framework',
      example: 'A worked example', mistakes: 'Common mistakes', execution: 'How to run it',
      checklist: 'Checklist', discuss: 'For discussion', limits: 'What the data cannot tell us', ladderTitle: 'How it builds up',
      anatomyTitle: 'The anatomy of the plan', compareTitle: 'Budget against actual',
      causeTitle: 'Why the number moved', strategy: 'Strategy', photo: 'Photo: '},
    ar: {contents: 'في الملف', sections: 'أقسام', sources: 'المصادر', steps: 'خطوات جاية',
      findings: 'النتائج', chart: 'النتائج حسب النوع', citations: 'الاستشهادات', section: 'قسم',
      templates: {brief: 'ملف جلسة', assessment: 'تقييم احتياج', campaign: 'ملف حملة', deck: 'ملف عرض'},
      subtitle: 'مسودة للمراجعة — مش مستند رسمي', atAGlance: 'نظرة سريعة',
      signal: 'مؤشرات', prior: 'حلول سابقة', gap: 'مش مؤكد', check: 'خطوات تحقق',
      cont: 'تكملة', keyNumbers: 'الأرقام الأساسية', framework: 'إطار العمل',
      example: 'مثال محسوب', mistakes: 'أخطاء شائعة', execution: 'خطوات التنفيذ',
      checklist: 'قائمة تحقق', discuss: 'للنقاش', limits: 'حدود البيانات', ladderTitle: 'إزاي الفكرة بتكبر',
      anatomyTitle: 'تشريح الخطة', compareTitle: 'الميزانية مقابل الفعلي',
      causeTitle: 'ليه الرقم اتحرك', strategy: 'استراتيجية', photo: 'صورة: '},
  };

  let slides = [], ctx = null, docRef = null, t = T.en, pal = PALETTES.brief, rtl = false;
  let boxes = [], slideBoxes = [], layoutIssues = [];
  let summaryKeys = new Set(), summarySlide = 0;

  /* ---------- primitives ---------- */
  /* A content slide with fewer than three items reads as an empty slide. */
  function noteThin(kind, count, page) {
    if (count < 3) layoutIssues.push({page, kind, items: count});
  }

  function auditBoxes(list, page) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i], b = list[j];
        const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const overlapY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        if (overlapX > 6 && overlapY > 4) {
          layoutIssues.push({page, a: a.text, b: b.text,
            overlap: [Math.round(overlapX), Math.round(overlapY)]});
        }
      }
    }
  }

  function newSlide(background) {
    if (slides.length) slideBoxes.push(boxes);
    boxes = [];
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const context = canvas.getContext('2d');
    context.fillStyle = background || PAPER;
    context.fillRect(0, 0, W, H);
    context.textBaseline = 'alphabetic';
    slides.push(canvas);
    ctx = context;
    return canvas;
  }

  function family() { return '"IBM Plex Sans Arabic", "IBM Plex Sans", Arial, sans-serif'; }
  function font(size, weight) { return `${weight || 400} ${size}px ${family()}`; }
  function dir() { return rtl ? 'rtl' : 'ltr'; }
  function anchor() { return rtl ? W - M : M; }

  function wrap(text, size, weight, maxWidth) {
    ctx.font = font(size, weight);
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

  function text(value, x, y, opts) {
    const size = opts.size || 28;
    const weight = opts.weight || 400;
    ctx.font = font(size, weight);
    ctx.fillStyle = opts.color || INK;
    ctx.direction = opts.ltr ? 'ltr' : dir();
    const align = opts.align || (rtl ? 'right' : 'left');
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
    const width = ctx.measureText(value).width;
    if (!opts.untracked) {
      const x0 = align === 'right' ? x - width : (align === 'center' ? x - width / 2 : x);
      boxes.push({x0, x1: x0 + width, y0: y - size * 0.8, y1: y + size * 0.26,
        text: String(value).slice(0, 40)});
    }
    return width;
  }

  function paragraph(value, x, y, maxWidth, opts) {
    const size = opts.size || 26;
    const leading = opts.leading || 1.55;
    const lines = wrap(value, size, opts.weight, maxWidth);
    const align = opts.align || (rtl ? 'right' : 'left');
    lines.forEach((line, i) => text(line, x, y + i * size * leading, {...opts, align}));
    return lines.length * size * leading;
  }

  function roundRect(x, y, w, h, radius, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }

  function kicker(value, y) {
    ctx.font = font(22, 600);
    const width = ctx.measureText(value).width;
    roundRect(rtl ? W - M - width - 40 : M, y - 26, width + 40, 44, 22, pal.soft);
    text(value, rtl ? W - M - 20 : M + 20, y + 3, {size: 22, weight: 600, color: pal.accent});
    return y + 60;
  }

  function bigTitle(value, y, opts) {
    const size = opts.size || 76;
    const maxWidth = opts.width || W - M * 2 - 120;
    const lines = wrap(value, size, 700, maxWidth);
    const height = lines.length * size * 1.16;
    lines.forEach((line, i) => {
      text(line, anchor(), y + i * size * 1.16, {size, weight: 700, color: opts.color || INK});
    });
    return y + height;
  }

  function slideFooter(index) {
    ctx.fillStyle = LINE;
    ctx.fillRect(M, H - 74, W - M * 2, 2);
    text(docRef.org, M, H - 40, {size: 18, weight: 600, color: pal.accent, align: 'left'});
    const label = `${index} / ${slides.length}`;
    ctx.font = font(18, 600);
    const width = ctx.measureText(label).width;
    text(label, W - M - width, H - 40, {size: 18, weight: 600, color: MUTED, align: 'left', ltr: true});
  }

  /* ---------- icons drawn here, no borrowed artwork ---------- */
  function icon(kind, x, y, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(3, size * 0.06);
    ctx.lineCap = 'round';
    if (kind === 'target') {
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(x, y, size * (0.46 - i * 0.15), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, size * 0.06, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'steps') {
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(x - size / 2 + i * size * 0.24, y + size * 0.4 - i * size * 0.24, size * 0.2, size * 0.24);
      }
    } else if (kind === 'doc') {
      roundRect(x - size * 0.34, y - size * 0.44, size * 0.68, size * 0.88, 8, null, color);
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x - size * 0.2, y - size * 0.2 + i * size * 0.2);
        ctx.lineTo(x + size * 0.2, y - size * 0.2 + i * size * 0.2);
        ctx.stroke();
      }
    } else if (kind === 'bulb') {
      ctx.beginPath();
      ctx.arc(x, y - size * 0.08, size * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - size * 0.12, y + size * 0.28);
      ctx.lineTo(x + size * 0.12, y + size * 0.28);
      ctx.stroke();
      for (let i = 0; i < 3; i += 1) {
        const angle = -Math.PI / 2 + (i - 1) * 0.7;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * size * 0.42, y - size * 0.08 + Math.sin(angle) * size * 0.42);
        ctx.lineTo(x + Math.cos(angle) * size * 0.52, y - size * 0.08 + Math.sin(angle) * size * 0.52);
        ctx.stroke();
      }
    } else if (kind === 'chart') {
      ctx.fillRect(x - size * 0.4, y + size * 0.1, size * 0.18, size * 0.3);
      ctx.fillRect(x - size * 0.09, y - size * 0.1, size * 0.18, size * 0.5);
      ctx.fillRect(x + size * 0.22, y - size * 0.34, size * 0.18, size * 0.74);
    } else if (kind === 'check') {
      ctx.beginPath();
      ctx.moveTo(x - size * 0.34, y);
      ctx.lineTo(x - size * 0.06, y + size * 0.28);
      ctx.lineTo(x + size * 0.36, y - size * 0.3);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- slide types ---------- */
  function accentBar() {
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, 0, 14, H);
  }

  function slideHead(label, title, opts) {
    accentBar();
    const o = opts || {};
    text(label, anchor(), 132, {size: 24, weight: 600, color: pal.accent});
    ctx.fillStyle = pal.gold;
    ctx.fillRect(rtl ? W - M - 160 : M, 156, 160, 6);
    let y = 240;
    if (title) {
      y = bigTitle(title, y, {size: o.size || 54, width: W - M * 2 - 200});
      y += 16;
    }
    return y;
  }

  function blockTop(top, height) {
    const avail = BODY_BOTTOM - top;
    if (height >= avail) return top;
    return top + (avail - height) / 2;
  }

  function clip(value, chars) {
    const textValue = String(value || '');
    if (textValue.length <= chars) return textValue;
    return textValue.slice(0, chars - 1).replace(/[\s,،.;؛]+$/, '') + '…';
  }

  function fitText(value, maxWidth, size, weight) {
    let out = String(value || '');
    ctx.font = font(size, weight || 400);
    if (ctx.measureText(out).width <= maxWidth) return out;
    while (out.length > 8 && ctx.measureText(out + '…').width > maxWidth) out = out.slice(0, -1);
    return out + '…';
  }

  function measure(value, size, weight, maxWidth, leading) {
    return wrap(value, size, weight, maxWidth).length * size * leading;
  }

  /* ---------- slide types ---------- */
  function coverSlide() {
    newSlide();
    accentBar();
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = pal.gold;
    ctx.fillRect(0, 16, W * 0.42, 8);
    const cx = rtl ? M + 150 : W - M - 150;
    const radius = 250;
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(cx, H * 0.5, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    icon('target', cx, H * 0.5, radius * 1.6, pal.accent);

    const subject = docRef.subject || docRef.title;
    const stamp = new Date().toLocaleDateString(docRef.lang === 'en' ? 'en-GB' : 'ar-EG',
      {year: 'numeric', month: 'long', day: 'numeric'});
    const dateY = H - 158;
    text(stamp, anchor(), dateY, {size: 24, weight: 600, color: pal.accent});
    text(docRef.subtitle, anchor(), H - 114, {size: 22, color: MUTED});
    const ledeWidth = W * 0.52;
    const titleWidth = W * 0.56;
    const ledeLimit = dateY - 56;
    let ledeSize = 26;
    let ledeLines = wrap(docRef.lede, ledeSize, 400, ledeWidth);
    while (ledeLines.length > 4 && ledeSize > 20) {
      ledeSize -= 2;
      ledeLines = wrap(docRef.lede, ledeSize, 400, ledeWidth);
    }
    let ledeHeight = ledeLines.length * ledeSize * 1.6;
    let ledeTop = ledeLimit - ledeHeight;
    let y = 214;
    y = kicker(t.templates[docRef.template] || t.templates.brief, y);
    y += 40;
    // The title grows with the subject, so measure the wrapped lines before drawing:
    // a long subject used to run into the lede under it.
    let titleSize = subject.length > 54 ? 68 : 84;
    const titleBottom = size => y + wrap(subject, size, 700, titleWidth).length * size * 1.16;
    while (titleSize > 48 && titleBottom(titleSize) + 36 > ledeTop) titleSize -= 4;
    while (ledeSize > 18 && titleBottom(titleSize) + 36 > ledeTop) {
      ledeSize -= 2;
      ledeLines = wrap(docRef.lede, ledeSize, 400, ledeWidth);
      ledeHeight = ledeLines.length * ledeSize * 1.6;
      ledeTop = ledeLimit - ledeHeight;
    }
    bigTitle(subject, y, {size: titleSize, width: titleWidth});
    paragraph(docRef.lede, anchor(), ledeTop + ledeSize, ledeWidth,
      {size: ledeSize, color: MUTED, leading: 1.6});
  }

  function agendaSlide(entries) {
    newSlide();
    accentBar();
    text(t.contents, anchor(), 132, {size: 24, weight: 600, color: pal.accent});
    ctx.fillStyle = pal.gold;
    ctx.fillRect(rtl ? W - M - 160 : M, 156, 160, 6);
    const list = entries.slice(0, 6);
    const top = 260;
    const avail = BODY_BOTTOM - top;
    const rowH = Math.min(126, avail / Math.max(list.length, 1));
    const size = list.length <= 3 ? 40 : 34;
    let y = top + Math.max(0, (avail - rowH * list.length) / 2) + rowH * 0.62;
    list.forEach((entry, i) => {
      text(String(i + 1).padStart(2, '0'), rtl ? W - M : M, y, {size: 54, weight: 700, color: pal.gold});
      text(clip(entry.title, 46), rtl ? W - M - 150 : M + 150, y, {size, weight: 600, color: INK});
      const page = String(entry.page);
      ctx.font = font(24, 600);
      const width = ctx.measureText(page).width;
      text(page, rtl ? M + width : W - M - width, y, {size: 24, weight: 600, color: MUTED, align: 'left'});
      if (i < list.length - 1) {
        ctx.fillStyle = LINE;
        ctx.fillRect(M, y + rowH * 0.34, W - M * 2, 2);
      }
      y += rowH;
    });
  }

  function kpiSlide(items, label) {
    newSlide();
    const top = slideHead(label || t.atAGlance);
    const avail = BODY_BOTTOM - top;
    const height = Math.min(400, avail);
    const y = blockTop(top, height);
    const gap = 36;
    const width = (W - M * 2 - gap * (items.length - 1)) / items.length;
    items.forEach((item, i) => {
      const order = rtl ? items.length - 1 - i : i;
      const x = M + order * (width + gap);
      roundRect(x, y, width, height, 28, pal.soft);
      roundRect(x, y, width, 22, [28, 28, 0, 0], pal.gold);
      const pad = 44;
      if (item.icon) icon(item.icon, rtl ? x + 80 : x + width - 80, y + 108, 78, pal.accent);
      const figure = fitNumber(item.value, width - pad * 2, 132);
      text(String(item.value), rtl ? x + width - pad : x + pad, y + height * 0.6,
        {size: figure, weight: 700, color: pal.accent, align: rtl ? 'right' : 'left'});
      const labelLines = wrap(item.label, 30, 600, width - pad * 2);
      const lineHeight = 30 * 1.34;
      const lastBaseline = y + height - 34;
      labelLines.forEach((line, li) => text(line, rtl ? x + width - pad : x + pad,
        lastBaseline - (labelLines.length - 1 - li) * lineHeight,
        {size: 30, weight: 600, color: INK, align: rtl ? 'right' : 'left'}));
    });
  }

  function barSlide(title, rows) {
    newSlide();
    const top = slideHead(t.chart);
    const avail = BODY_BOTTOM - top;
    const rowH = Math.min(128, avail / Math.max(rows.length, 1));
    let y = top + Math.max(0, (avail - rowH * rows.length) / 2);
    const labelWidth = 340;
    const trackX = rtl ? M + 120 : M + labelWidth;
    const trackWidth = W - M * 2 - labelWidth - 120;
    const max = Math.max(...rows.map(row => row.value), 1);
    rows.forEach(row => {
      const barH = Math.min(58, rowH * 0.48);
      const barY = y + (rowH - barH) / 2;
      text(row.label, rtl ? W - M : M, barY + barH * 0.74, {size: 30, weight: 600, color: INK});
      ctx.fillStyle = '#EFF2F5';
      ctx.fillRect(trackX, barY, trackWidth, barH);
      const width = Math.max(12, (row.value / max) * trackWidth);
      ctx.fillStyle = pal.accent;
      ctx.fillRect(rtl ? trackX + trackWidth - width : trackX, barY, width, barH);
      const value = String(row.value);
      ctx.font = font(32, 700);
      const valueWidth = ctx.measureText(value).width;
      text(value, rtl ? trackX - 28 - valueWidth : trackX + trackWidth + 28, barY + barH * 0.74,
        {size: 32, weight: 700, color: pal.accent, align: 'left'});
      y += rowH;
    });
  }

  function ladderSlide(title, steps) {
    newSlide();
    const top = slideHead(t.steps);
    const count = Math.min(steps.length, 4);
    const gap = 26;
    const stepWidth = (W - M * 2 - gap * (count - 1)) / count;
    const avail = BODY_BOTTOM - top;
    const minHeight = avail * 0.56;
    const maxHeight = avail * 0.96;
    for (let i = 0; i < count; i += 1) {
      const order = rtl ? count - 1 - i : i;
      const x = M + order * (stepWidth + gap);
      const ratio = count === 1 ? 0.7 : i / (count - 1);
      const height = minHeight + (maxHeight - minHeight) * ratio;
      const y = BODY_BOTTOM - height;
      const last = i === count - 1;
      roundRect(x, y, stepWidth, height, 24, last ? pal.accent : pal.soft);
      text(String(i + 1).padStart(2, '0'), x + 34, y + 82,
        {size: 54, weight: 700, color: last ? pal.gold : pal.accent, align: 'left'});
      paragraph(clip(steps[i], 74), x + 34, y + 136, stepWidth - 68,
        {size: 23, weight: 500, color: last ? '#FFF8EE' : INK, leading: 1.42});
    }
  }

  function tableSlide(title, findings) {
    newSlide();
    const top = slideHead(t.findings);
    const rows = findings.slice(0, 4);
    const avail = BODY_BOTTOM - top;
    const rowH = avail / Math.max(rows.length, 1);
    const tagWidth = 236;
    const colors = {signal: '#2F6B4F', prior_art: '#6B5B57', gap: '#B4562A', next_check: '#1F4E5F'};
    rows.forEach((finding, i) => {
      const y = top + i * rowH;
      const tagColor = colors[finding.kind] || pal.accent;
      if (i % 2 === 0) {
        ctx.fillStyle = '#F8FAFB';
        ctx.fillRect(M - 24, y + 6, W - M * 2 + 48, rowH - 12);
      }
      const tagX = rtl ? W - M - tagWidth : M;
      const tagY = y + rowH / 2 - 26;
      roundRect(tagX, tagY, tagWidth, 52, 26, tagColor);
      text(fitText(finding.label, tagWidth - 56, 22, 600), rtl ? W - M - 28 : M + 28, tagY + 34,
        {size: 22, weight: 600, color: '#FFFFFF', align: rtl ? 'right' : 'left'});
      // connector: tag pill to the description, with a node dot
      const from = rtl ? tagX - 8 : tagX + tagWidth + 8;
      const to = rtl ? tagX - 64 : tagX + tagWidth + 64;
      ctx.strokeStyle = '#D7DEE5';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(from, y + rowH / 2);
      ctx.lineTo(to, y + rowH / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(to, y + rowH / 2, 6, 0, Math.PI * 2);
      ctx.fillStyle = tagColor;
      ctx.fill();
      const bodyWidth = W - M * 2 - tagWidth - 150;
      const bodySize = rowH < 150 ? 24 : 26;
      const lines = wrap(finding.text, bodySize, 400, bodyWidth);
      const lineHeight = bodySize * 1.42;
      const startY = y + rowH / 2 - ((lines.length - 1) * lineHeight) / 2 + bodySize * 0.34;
      lines.forEach((line, li) => text(line, rtl ? tagX - 90 : tagX + tagWidth + 90, startY + li * lineHeight,
        {size: bodySize, color: INK}));
    });
  }

  function sectionSlides(turn, index) {
    const bullets = [];
    for (const raw of String(turn.answer || '').split(/\n+/)) {
      const line = raw.trim();
      if (!line) continue;
      if (isSummarized(line)) continue;
      if (line.length < 70 && /[:：]$/.test(line)) bullets.push({head: line.replace(/[:：]$/, ''), body: ''});
      else if (bullets.length && !bullets[bullets.length - 1].body) bullets[bullets.length - 1].body = line;
      else bullets.push({head: '', body: line});
    }
    if (!bullets.length) return false;
    const fromPrompt = !turn.tool;
    const title = turn.tool || clip(turn.prompt, 52) || `${t.section} ${index + 1}`;
    const bodyWidth = W * 0.66;
    const leading = 1.5;
    // type ladder: the biggest size that still fits is the one drawn, so no slide stays half empty
    const LADDER = [[24, 20], [26, 22], [30, 26], [34, 30], [38, 34], [42, 38], [46, 42], [50, 46], [54, 50]];
    const heightsAt = (blocks, headSize, bodySize) => blocks.map(item => (item.head ? headSize * 1.7 : 0)
      + (item.body ? measure(item.body, bodySize, 400, bodyWidth, leading) + 26 : 0));

    const showPrompt = Boolean(turn.prompt) && !fromPrompt;
    const promptH = showPrompt ? measure(turn.prompt, 24, 400, W * 0.62, 1.45) + 26 : 0;
    const titleH = wrap(title, 58, 700, W * 0.72).length * 58 * 1.16;
    const firstTop = 240 + titleH + 16 + promptH;
    const contTop = 240 + 40 * 1.16 + 24;
    const chipsH = turn.citations && turn.citations.length ? 118 : 0;
    const baseHeights = heightsAt(bullets, LADDER[0][0], LADDER[0][1]);

    // pack by measured height instead of a fixed count, so a short section stays on one slide
    const groups = [];
    let current = [];
    let used = 0;
    bullets.forEach((bullet, i) => {
      const capacity = groups.length ? BODY_BOTTOM - contTop : BODY_BOTTOM - firstTop - chipsH;
      if (current.length && used + baseHeights[i] > capacity) {
        groups.push(current);
        current = [];
        used = 0;
      }
      current.push(bullet);
      used += baseHeights[i];
    });
    if (current.length) groups.push(current);

    groups.forEach((group, gi) => {
      newSlide();
      accentBar();
      text(`${t.section} ${index + 1}${gi ? ' \u00b7 ' + t.cont : ''}`, anchor(), 132,
        {size: 22, weight: 600, color: pal.accent});
      ctx.fillStyle = pal.gold;
      ctx.fillRect(rtl ? W - M - 120 : M, 156, 120, 6);
      let column = 240;
      if (!gi) {
        column = bigTitle(title, column, {size: 58, width: W * 0.72});
        column += 16;
        if (showPrompt) {
          column += paragraph(turn.prompt, anchor(), column + 26, W * 0.62, {size: 24, color: MUTED, leading: 1.45}) + 26;
        }
      } else {
        column = bigTitle(title, 240, {size: 40, width: W * 0.72, color: INK});
        column += 24;
      }
      const hasChips = Boolean(!gi && chipsH);
      const room = BODY_BOTTOM - column - (hasChips ? chipsH : 0);
      let pick = LADDER[0];
      let heights = baseHeights;
      for (const size of LADDER) {
        const trial = heightsAt(group, size[0], size[1]);
        if (trial.reduce((sum, value) => sum + value, 0) <= room) {
          pick = size;
          heights = trial;
        }
      }
      const total = heights.reduce((sum, value) => sum + value, 0);
      if (total < room * 0.5) {
        // a short idea still fills the slide: it sits inside a panel instead of floating in white
        const panelH = Math.min(room, Math.max(room * 0.5, total + 140));
        const panelY = column + Math.max(0, (room - panelH) / 2);
        roundRect(M - 36, panelY, W - (M - 36) * 2, panelH, 30, pal.soft);
        column = panelY + Math.max(74, (panelH - total) / 2);
      } else {
        column += Math.max(0, (room - total) / 2);
      }
      group.forEach(item => {
        if (item.head) {
          text(clip(item.head, 64), anchor(), column + pick[0] * 1.2, {size: pick[0], weight: 700, color: pal.accent});
          column += pick[0] * 1.7;
        }
        if (item.body) {
          column += paragraph(item.body, anchor(), column + pick[1] * 1.1, bodyWidth,
            {size: pick[1], color: INK, leading}) + 22;
        }
      });
      if (hasChips) {
        const labelY = Math.min(column + 54, BODY_BOTTOM - 92);
        const chipY = labelY + 14;
        let chipX = rtl ? W - M : M;
        text(t.citations, anchor(), labelY, {size: 20, weight: 600, color: MUTED});
        turn.citations.slice(0, 5).forEach(item => {
          const label = `[${item.number}]`;
          ctx.font = font(22, 600);
          const width = ctx.measureText(label).width + 32;
          const x = rtl ? chipX - width : chipX;
          roundRect(x, chipY, width, 46, 23, pal.soft);
          text(label, rtl ? chipX - 16 : chipX + 16, chipY + 31,
            {size: 22, weight: 600, color: pal.accent, align: rtl ? 'right' : 'left'});
          chipX = rtl ? chipX - width - 12 : chipX + width + 12;
        });
      }
    });
    return true;
  }

  /* Encoded search links are unreadable on a slide: show the domain and a short path. */
  function readableUrl(value) {
    let url = String(value || '');
    try { url = decodeURIComponent(url); } catch { /* keep the raw link */ }
    url = url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '');
    const parts = url.split('/').filter(Boolean);
    const host = parts.shift() || url;
    const tail = parts.filter(part => part.length < 40).slice(0, 1).join('/');
    const short = tail ? host + '/' + tail : host;
    return short.length > 52 ? short.slice(0, 51) + '…' : short;
  }

  function sourcesSlide(list) {
    newSlide();
    const top = slideHead(t.sources);
    const items = list.slice(0, 8);
    const avail = BODY_BOTTOM - top;
    const columns = items.length > 4 ? 2 : 1;
    const columnWidth = (W - M * 2 - (columns - 1) * 70) / columns;
    const perColumn = Math.ceil(items.length / columns);
    const rowH = Math.min(150, avail / Math.max(perColumn, 1));
    items.forEach((source, i) => {
      const column = i < perColumn ? 0 : 1;
      if (columns === 1 && column) return;
      const row = i % perColumn;
      const order = rtl ? 1 - column : column;
      const x = M + order * (columnWidth + 70);
      const anchorX = rtl ? x + columnWidth : x;
      const y = top + row * rowH + Math.max(0, (avail - rowH * perColumn) / 2);
      text(`[${source.number}]`, anchorX, y + 22, {size: 22, weight: 700, color: pal.gold});
      const titleLines = wrap(source.title || source.url || '', 22, 600, columnWidth).slice(0, 2);
      titleLines.forEach((line, li) => text(line, anchorX, y + 58 + li * 30,
        {size: 22, weight: 600, color: INK}));
      text(fitText(readableUrl(source.url || ''), columnWidth, 16, 400), anchorX,
        y + 58 + titleLines.length * 30 + 8, {size: 16, color: MUTED});
    });
  }

  /* ---------- session deck: slides built from researched findings ---------- */
  function drawChips(refs, x, y, alignRight, size) {
    if (!refs || !refs.length) return 0;
    const chipSize = size || 18;
    const height = chipSize + 16;
    let cursor = x;
    let used = 0;
    refs.slice(0, 4).forEach(number => {
      const label = `[${number}]`;
      ctx.font = font(chipSize, 600);
      const width = ctx.measureText(label).width + 24;
      const boxX = alignRight ? cursor - width : cursor;
      roundRect(boxX, y - height + 6, width, height, height / 2, pal.tint);
      text(label, alignRight ? cursor - 12 : cursor + 12, y,
        {size: chipSize, weight: 600, color: pal.accent, align: alignRight ? 'right' : 'left'});
      cursor = alignRight ? cursor - width - 8 : cursor + width + 8;
      used += width + 8;
    });
    return used;
  }

  function fitNumber(value, maxWidth, start) {
    let size = start || 74;
    ctx.font = font(size, 700);
    while (size > 22 && ctx.measureText(String(value)).width > maxWidth) {
      size -= 4;
      ctx.font = font(size, 700);
    }
    return size;
  }

  function chipsWidthOf(refs, size) {
    let total = 0;
    ctx.font = font(size, 600);
    refs.slice(0, 4).forEach(number => {
      total += ctx.measureText(`[${number}]`).width + 24 + 8;
    });
    return total;
  }

  /* the source chips ride the end of the sentence instead of sitting on their own line */
  function paragraphWithChips(value, x, y, maxWidth, opts, refs) {
    const size = opts.size || 26;
    const leading = opts.leading || 1.45;
    const align = opts.align || (rtl ? 'right' : 'left');
    const lines = wrap(value, size, opts.weight, maxWidth);
    lines.forEach((line, i) => text(line, x, y + i * size * leading, {...opts, align}));
    const height = lines.length * size * leading;
    if (!refs || !refs.length) return height;
    const last = lines[lines.length - 1] || '';
    ctx.font = font(size, opts.weight);
    const lastWidth = ctx.measureText(last).width;
    const chips = chipsWidthOf(refs, 17);
    const baseline = y + (lines.length - 1) * size * leading;
    if (lastWidth + chips + 14 <= maxWidth) {
      const startX = align === 'right' ? x - lastWidth - 12 : x + lastWidth + 12;
      drawChips(refs, startX, baseline - 6, align === 'right', 17);
      return height;
    }
    drawChips(refs, x, baseline + size * 1.05, align === 'right', 17);
    return height + size * 0.95;
  }

  function numbersSlide(label, rows) {
    newSlide();
    const top = slideHead(label);
    const list = rows.slice(0, 6);
    const cols = Math.min(3, list.length);
    const lines = Math.ceil(list.length / cols);
    const gapX = 32, gapY = 26;
    const width = (W - M * 2 - gapX * (cols - 1)) / cols;
    const avail = BODY_BOTTOM - top;
    const height = Math.min(300, (avail - gapY * (lines - 1)) / lines);
    const startY = blockTop(top, height * lines + gapY * (lines - 1));
    list.forEach((row, i) => {
      const line = Math.floor(i / cols), col = i % cols;
      const order = rtl ? cols - 1 - col : col;
      const x = M + order * (width + gapX);
      const y = startY + line * (height + gapY);
      roundRect(x, y, width, height, 26, pal.soft);
      const edge = rtl ? x + width - 36 : x + 36;
      const align = rtl ? 'right' : 'left';
      const figure = fitNumber(row.value, width - 72, 74);
      text(String(row.value), edge, y + 116, {size: figure, weight: 700, color: pal.accent, align});
      paragraph(row.label, edge, y + 168, width - 72, {size: 24, color: INK, leading: 1.35, align});
      drawChips(row.refs, edge, y + height - 22, rtl, 18);
    });
  }

  function numberedSteps(label, title, steps, opts) {
    newSlide();
    const top = slideHead(label, title, {size: 44});
    const list = steps.slice(0, 6);
    const avail = BODY_BOTTOM - top;
    const rowH = Math.min(150, avail / Math.max(list.length, 1));
    const size = rowH < 110 ? 24 : 27;
    const x0 = rtl ? W - M - 34 : M + 34;
    const textX = rtl ? W - M - 100 : M + 100;
    const textWidth = W - M * 2 - 130;
    let y = top + Math.max(0, (avail - rowH * list.length) / 2);
    const first = y + rowH * 0.5;
    if (list.length > 1) {
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0, first);
      ctx.lineTo(x0, y + rowH * (list.length - 1) + rowH * 0.5);
      ctx.stroke();
    }
    list.forEach((step, i) => {
      const height = measure(step.text, size, 500, textWidth, 1.45);
      const blockHeight = height + (step.refs && step.refs.length ? 34 : 0);
      const centre = y + Math.max(rowH * 0.5, blockHeight * 0.5 + 20);
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(x0, centre, 30, 0, Math.PI * 2);
      ctx.fill();
      text(String(i + 1), x0, centre + 11, {size: 28, weight: 700, color: '#FFFFFF', align: 'center'});
      const align = rtl ? 'right' : 'left';
      const bodyY = centre - blockHeight / 2 + size * 0.9;
      paragraphWithChips(step.text, textX, bodyY, textWidth,
        {size, weight: 500, color: INK, leading: 1.45, align}, step.refs);
      y += rowH;
    });
  }

  function exampleSlide(label, example) {
    newSlide();
    const top = slideHead(label, example.title, {size: 46});
    const lines = example.lines.slice(0, 4);
    const avail = BODY_BOTTOM - top - 10;
    const width = W - M * 2 - 40;
    const textX = rtl ? W - M - 10 : M + 10;
    const sizes = [30, 27, 25, 23];
    const heights = lines.map((line, i) => {
      const size = sizes[Math.min(i, sizes.length - 1)];
      return size + measure(line.text, size, 400, width, 1.4) + (line.refs && line.refs.length ? 34 : 0);
    });
    const total = heights.reduce((sum, value) => sum + value, 0) + 26 * Math.max(lines.length - 1, 0) + 64;
    const boxHeight = Math.min(avail, Math.max(total, avail * 0.62));
    const y = blockTop(top, boxHeight);
    roundRect(M - 30, y, W - (M - 30) * 2, boxHeight, 30, pal.soft);
    let cursor = y + Math.max(34, (boxHeight - total) / 2);
    lines.forEach((line, i) => {
      const size = sizes[Math.min(i, sizes.length - 1)];
      const height = paragraphWithChips(line.text, textX, cursor + size, width,
        {size, color: INK, leading: 1.4, align: rtl ? 'right' : 'left'}, line.refs);
      cursor += size + height + 30;
    });
  }

  function markedList(label, title, items, mark) {
    newSlide();
    const top = slideHead(label, title, {size: 44});
    const list = items.slice(0, 6);
    const avail = BODY_BOTTOM - top;
    const textX = rtl ? W - M - 76 : M + 76;
    const width = W - M * 2 - 110;
    let size = list.length <= 3 ? 30 : 26;
    const heights = () => list.map(item => size + measure(item.text, size, 500, width, 1.42)
      + (item.refs && item.refs.length ? 34 : 0));
    let total = heights().reduce((sum, value) => sum + value, 0) + 30 * Math.max(list.length - 1, 0);
    while (total > avail && size > 20) {
      size -= 2;
      total = heights().reduce((sum, value) => sum + value, 0) + 30 * Math.max(list.length - 1, 0);
    }
    let cursor = top + Math.max(0, (avail - total) / 2);
    const x0 = rtl ? W - M - 24 : M + 24;
    list.forEach(item => {
      const height = measure(item.text, size, 500, width, 1.42);
      if (mark === 'check') {
        roundRect(x0 - 20, cursor + 6, 40, 40, 8, null, pal.accent);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0 - 10, cursor + 26);
        ctx.lineTo(x0 - 2, cursor + 35);
        ctx.lineTo(x0 + 12, cursor + 16);
        ctx.stroke();
      } else {
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(x0, cursor + 26, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0 - 8, cursor + 18);
        ctx.lineTo(x0 + 8, cursor + 34);
        ctx.moveTo(x0 + 8, cursor + 18);
        ctx.lineTo(x0 - 8, cursor + 34);
        ctx.stroke();
      }
      const drawn = paragraphWithChips(item.text, textX, cursor + size * 0.92, width,
        {size, weight: 500, color: INK, leading: 1.42, align: rtl ? 'right' : 'left'}, item.refs);
      cursor += size + Math.max(height, drawn) + 30;
    });
  }

  function questionsSlide(label, items) {
    newSlide();
    const top = slideHead(label, null);
    const list = items.slice(0, 4);
    const avail = BODY_BOTTOM - top;
    const rowH = Math.min(150, avail / Math.max(list.length, 1));
    const size = list.length <= 2 ? 40 : 32;
    let y = top + Math.max(0, (avail - rowH * list.length) / 2);
    list.forEach((item, i) => {
      const centre = y + rowH * 0.5;
      text(String(i + 1).padStart(2, '0'), rtl ? W - M : M, centre + 10,
        {size: 40, weight: 700, color: pal.gold, align: rtl ? 'right' : 'left'});
      const textX = rtl ? W - M - 90 : M + 90;
      const width = W - M * 2 - 110;
      const height = measure(item.text, size, 500, width, 1.4);
      paragraph(item.text, textX, centre - height / 2 + size * 0.85, width,
        {size, weight: 500, color: INK, leading: 1.4, align: rtl ? 'right' : 'left'});
      y += rowH;
    });
  }

  /* a researched section: measured pagination, biggest type that fits, chips per point */
  function deckSectionSlides(section, index) {
    const points = section.points || [];
    if (!points.length) return 0;
    const bodyWidth = W * 0.68;
    const leading = 1.45;
    const LADDER = [[24, 20], [26, 22], [30, 26], [34, 30], [38, 34], [42, 38], [46, 42]];
    const chipSpace = point => (point.refs && point.refs.length ? 34 : 0);
    const heightsAt = (list, size) => list.map(point => measure(point.text, size, 500, bodyWidth, leading) + 24 + chipSpace(point));
    const capacity = BODY_BOTTOM - 300;
    const base = heightsAt(points, 24);

    const groups = [];
    let current = [], used = 0;
    points.forEach((point, i) => {
      if (current.length && used + base[i] > capacity) {
        groups.push(current);
        current = [];
        used = 0;
      }
      current.push(point);
      used += base[i];
    });
    if (current.length) groups.push(current);
    // a page holding one leftover point reads as an empty slide: share the load instead
    if (groups.length > 1 && groups[groups.length - 1].length === 1 && groups[groups.length - 2].length > 2) {
      groups[groups.length - 1].unshift(groups[groups.length - 2].pop());
    }

    groups.forEach((group, gi) => {
      newSlide();
      accentBar();
      text(`${t.section} ${index + 1}${gi ? ' \u00b7 ' + t.cont : ''}`, anchor(), 132,
        {size: 22, weight: 600, color: pal.accent});
      ctx.fillStyle = pal.gold;
      ctx.fillRect(rtl ? W - M - 120 : M, 156, 120, 6);
      let column = 240;
      if (!gi) {
        column = bigTitle(section.heading, column, {size: 56, width: W * 0.74});
        column += 26;
      } else {
        column = bigTitle(section.heading, 240, {size: 40, width: W * 0.74, color: INK});
        column += 26;
      }
      const room = BODY_BOTTOM - column;
      let pick = LADDER[0];
      let heights = base;
      for (const size of LADDER) {
        const trial = heightsAt(group, size[1]);
        if (trial.reduce((sum, value) => sum + value, 0) <= room) {
          pick = size;
          heights = trial;
        }
      }
      const total = heights.reduce((sum, value) => sum + value, 0);
      column += Math.max(0, (room - total) / 2);
      group.forEach(point => {
        const size = pick[1];
        const bulletX = rtl ? W - M - 6 : M + 6;
        ctx.fillStyle = pal.gold;
        ctx.beginPath();
        ctx.arc(bulletX, column + 12, 7, 0, Math.PI * 2);
        ctx.fill();
        const textX = rtl ? W - M - 30 : M + 30;
        const height = paragraphWithChips(point.text, textX, column + size * 0.9, bodyWidth,
          {size, weight: 500, color: INK, leading, align: rtl ? 'right' : 'left'}, point.refs);
        column += height + 26;
      });
    });
    return groups.length;
  }

  /* A strategy slide never carries fewer than three points: the steps are split into
     balanced groups of three or more, and a single leftover point is merged back. */
  function planSteps(count) {
    if (count <= 5) return [count];
    const pages = Math.ceil(count / 4);
    const base = Math.floor(count / pages);
    let extra = count % pages;
    const plan = [];
    for (let i = 0; i < pages; i += 1) {
      plan.push(base + (extra > 0 ? 1 : 0));
      if (extra > 0) extra -= 1;
    }
    while (plan.length > 1 && plan[plan.length - 1] < 3) {
      const last = plan.pop();
      plan[plan.length - 1] += last;
    }
    return plan;
  }

  function strategySlides(strategy, index) {
    const made = [];
    const steps = strategy.steps || [];
    const bodyWidth = W * 0.72;
    const leading = 1.45;
    const LADDER = [[26, 22], [30, 26], [34, 30], [38, 34], [42, 38], [24, 20], [22, 18], [20, 17]];
    const heightsAt = (list, size) => list.map(step => size * 1.1 + measure(step.text, size, 500, bodyWidth, leading) + 26);
    const plan = planSteps(steps.length);
    let cursor = 0;
    let page = 0;
    for (const count of plan) {
      newSlide();
      accentBar();
      text(`${t.strategy} ${index + 1}${page ? ' \u00b7 ' + t.cont : ''}`, anchor(), 132,
        {size: 22, weight: 600, color: pal.accent});
      ctx.fillStyle = pal.gold;
      ctx.fillRect(rtl ? W - M - 120 : M, 156, 120, 6);
      let column = 236;
      if (!page) {
        column = bigTitle(strategy.name, column, {size: 52, width: W * 0.8});
        if (strategy.what) {
          column += paragraph(strategy.what, anchor(), column + 24, W * 0.74,
            {size: 26, color: MUTED, leading: 1.5}) + 22;
        }
      } else {
        column = bigTitle(strategy.name, 236, {size: 38, width: W * 0.8, color: INK});
        column += 22;
      }
      const whenH = strategy.when && !page ? 92 : 0;
      const room = BODY_BOTTOM - column - whenH;
      const chunk = steps.slice(cursor, cursor + count);
      let pick = LADDER[LADDER.length - 1];
      let heights = heightsAt(chunk, pick[1]);
      for (const size of LADDER) {
        const trial = heightsAt(chunk, size[1]);
        const sum = trial.reduce((acc, value) => acc + value, 0);
        if (sum <= room) {
          pick = size;
          heights = trial;
          break;
        }
      }
      const placed = count;
      const total = heights.reduce((sum, value) => sum + value, 0);
      column += Math.max(0, (room - total) / 2);
      const x0 = rtl ? W - M - 26 : M + 26;
      const textX = rtl ? W - M - 74 : M + 74;
      steps.slice(cursor, cursor + placed).forEach((step, i) => {
        const size = pick[1];
        const centre = column + size * 0.6;
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.arc(x0, centre, 22, 0, Math.PI * 2);
        ctx.fill();
        text(String(cursor + i + 1), x0, centre + 8, {size: 22, weight: 700, color: '#FFFFFF', align: 'center'});
        const drawn = paragraphWithChips(step.text, textX, centre + size * 0.36, bodyWidth,
          {size, weight: 500, color: INK, leading, align: rtl ? 'right' : 'left'}, step.refs);
        column += size * 1.1 + drawn + 26;
      });
      if (whenH) {
        const boxY = BODY_BOTTOM - 74;
        roundRect(M - 20, boxY, W - (M - 20) * 2, 74, 18, pal.soft);
        text(t.when || (rtl ? 'امتى تستخدمها' : 'When to use it'), rtl ? W - M - 6 : M + 6, boxY + 30,
          {size: 18, weight: 700, color: pal.accent});
        paragraph(strategy.when, rtl ? W - M - 150 : M + 150, boxY + 32, W - M * 2 - 200,
          {size: 20, color: INK, leading: 1.35, align: rtl ? 'right' : 'left'});
      }
      made.push(1);
      cursor += placed;
      page += 1;
    }
    return made.length;
  }

  function ladderDiagram(title, steps) {
    newSlide();
    const top = slideHead(t.ladderTitle, title || null, {size: 44});
    const list = steps.slice(0, 5);
    const gap = 22;
    const width = (W - M * 2 - gap * (list.length - 1)) / list.length;
    const avail = BODY_BOTTOM - top;
    const heights = ['58%', '70%', '82%', '92%', '100%'];
    list.forEach((step, i) => {
      const order = rtl ? list.length - 1 - i : i;
      const x = M + order * (width + gap);
      const height = avail * (parseFloat(heights[i]) / 100);
      const y = BODY_BOTTOM - height;
      const last = i === list.length - 1;
      roundRect(x, y, width, height, 22, last ? pal.accent : pal.soft);
      const edge = rtl ? x + width - 26 : x + 26;
      text(String(i + 1).padStart(2, '0'), edge, y + 52,
        {size: 30, weight: 700, color: last ? pal.gold : pal.accent, align: rtl ? 'right' : 'left'});
      const inner = width - 52;
      const labelSize = fitNumber(step.label, inner, 22);
      const labelLines = wrap(step.label, Math.min(labelSize, 22), 700, inner).slice(0, 2);
      labelLines.forEach((line, li) => text(line, edge, y + 92 + li * 26,
        {size: Math.min(labelSize, 22), weight: 700, color: last ? '#FFFFFF' : pal.accent,
         align: rtl ? 'right' : 'left'}));
      let bodySize = height > 300 ? 19 : 17;
      let bodyTop = y + 100 + labelLines.length * 26;
      const room = BODY_BOTTOM - 30 - bodyTop;
      while (bodySize > 12 && measure(step.text, bodySize, 400, inner, 1.4) > room) bodySize -= 1;
      paragraph(step.text, edge, bodyTop, inner,
        {size: bodySize, color: last ? '#FFF8EE' : INK, leading: 1.4, align: rtl ? 'right' : 'left'});
      if (step.refs && step.refs.length) drawChips(step.refs, edge, y + height - 22, rtl, 15);
    });
  }

  function anatomySlide(title, center, labels) {
    newSlide();
    const top = slideHead(t.anatomyTitle, title || null, {size: 44});
    const list = labels.slice(0, 6);
    const half = Math.ceil(list.length / 2);
    const centreW = 340, centreH = 150;
    const cx = W / 2, cy = top + (BODY_BOTTOM - top) / 2;
    const boxX = cx - centreW / 2, boxY = cy - centreH / 2;
    const colW = 330;
    const rowH = Math.min(110, (BODY_BOTTOM - top - 40) / Math.max(half, 1));
    const startY = cy - (rowH * half) / 2 + rowH / 2;
    list.forEach((label, i) => {
      const rightSide = i < half;
      const row = rightSide ? i : i - half;
      const y = startY + row * rowH;
      const boxXPos = rightSide ? boxX - colW - 40 : boxX + centreW + 40;
      const anchorX = rightSide ? boxXPos + colW : boxXPos;
      roundRect(boxXPos, y - 34, colW, 68, 16, pal.soft);
      const labelX = rightSide ? anchorX - 16 : anchorX + 16;
      let labelSize = 19;
      let labelLines = wrap(label.text, labelSize, 600, colW - 32);
      while (labelLines.length > 2 && labelSize > 13) {
        labelSize -= 1;
        labelLines = wrap(label.text, labelSize, 600, colW - 32);
      }
      const firstY = y - ((labelLines.length - 1) * labelSize * 1.25) / 2 + 5;
      labelLines.slice(0, 2).forEach((line, li) => text(line, labelX, firstY + li * labelSize * 1.25,
        {size: labelSize, weight: 600, color: INK, align: rightSide ? 'right' : 'left'}));
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const fromX = rightSide ? boxXPos + colW : boxXPos;
      const toX = rightSide ? boxX : boxX + centreW;
      const midX = (fromX + toX) / 2;
      ctx.moveTo(fromX, y);
      ctx.lineTo(midX, y);
      ctx.lineTo(midX, cy);
      ctx.lineTo(toX, cy);
      ctx.stroke();
    });
    roundRect(boxX, boxY, centreW, centreH, 24, pal.accent);
    paragraph(center, cx, cy - 6, centreW - 44,
      {size: 26, weight: 700, color: '#FFFFFF', leading: 1.3, align: 'center'});
  }

  function compareSlide(title, columns, rows, note) {
    newSlide();
    const top = slideHead(t.compareTitle, title || null, {size: 44});
    const list = rows.slice(0, 4);
    const head = columns.length ? columns : ['Budget', 'Actual', 'Difference'];
    const rowH = Math.min(96, (BODY_BOTTOM - top - 120) / Math.max(list.length + 1, 1));
    ctx.font = font(21, 600);
    const widest = Math.max(0, ...list.map(row => ctx.measureText(String(row.label || '')).width));
    const labelW = Math.min(Math.max(300, widest + 76), W * 0.34);
    const valueW = (W - M * 2 - labelW) / 3;
    /* The label column sits on the outer edge; the three value columns fill the rest.
       Each column is placed from its own edge, so the label can never land on a figure. */
    const labelX = rtl ? W - M - 24 : M + 24;
    const labelAlign = rtl ? 'right' : 'left';
    const valueX = (i) => (rtl ? W - M - labelW - i * valueW - 24 : M + labelW + i * valueW + 24);
    const valueAlign = rtl ? 'right' : 'left';
    let y = top + 40;
    ctx.fillStyle = pal.soft;
    ctx.fillRect(M, y - 34, W - M * 2, 52);
    text(rtl ? 'البيان' : 'Line', labelX, y, {size: 20, weight: 700, color: pal.accent, align: labelAlign});
    head.slice(0, 3).forEach((value, i) => {
      text(value, valueX(i), y, {size: 20, weight: 700, color: pal.accent, align: valueAlign});
    });
    y += rowH * 0.9;
    list.forEach((row, index) => {
      if (index % 2 === 0) {
        ctx.fillStyle = '#F8FAFB';
        ctx.fillRect(M - 16, y - 34, W - (M - 16) * 2, rowH - 8);
      }
      const label = String(row.label || '');
      let labelSize = 21;
      ctx.font = font(labelSize, 600);
      while (labelSize > 16 && ctx.measureText(label).width > labelW - 56) {
        labelSize -= 1;
        ctx.font = font(labelSize, 600);
      }
      text(clip(label, 46), labelX, y, {size: labelSize, weight: 600, color: INK, align: labelAlign});
      [row.a, row.b, row.c].forEach((value, i) => {
        if (!value) return;
        if (i < 2) {
          text(String(value), valueX(i), y, {size: 22, weight: 500, color: INK, align: valueAlign});
          return;
        }
        const number = parseFloat(String(value).replace(/[^0-9.+-]/g, ''));
        const over = !Number.isNaN(number) && number > 0;
        const under = !Number.isNaN(number) && number < 0;
        const colour = over ? '#B42318' : (under ? '#1E7A46' : MUTED);
        const verdict = over ? (rtl ? 'زيادة' : 'over') : (under ? (rtl ? 'وفر' : 'under') : (rtl ? 'مطابق' : 'on plan'));
        const width = text(String(value), valueX(2), y, {size: 23, weight: 700, color: colour, align: valueAlign});
        const verdictX = rtl ? valueX(2) - width - 12 : valueX(2) + width + 12;
        text(verdict, verdictX, y, {size: 15, weight: 600, color: colour, align: valueAlign});
      });
      y += rowH;
    });
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, y - rowH * 0.55);
    ctx.lineTo(W - M, y - rowH * 0.55);
    ctx.stroke();
    if (note) {
      paragraph(note, anchor(), y + 26, W * 0.8,
        {size: 21, color: MUTED, leading: 1.4});
    }
  }

  function causeSlide(title, cause, effect, concept) {
    newSlide();
    const top = slideHead(t.causeTitle, title || null, {size: 44});
    const avail = BODY_BOTTOM - top;
    const boxH = Math.min(190, avail * 0.4);
    const boxW = (W - M * 2 - 150) / 2;
    const y = top + Math.max(10, (avail - boxH - 150) / 2);
    const leftX = rtl ? W - M - boxW : M;
    const rightX = rtl ? M : M + boxW + 150;
    roundRect(leftX, y, boxW, boxH, 22, pal.soft);
    paragraph(cause, leftX + boxW / 2, y + boxH / 2 - 8, boxW - 48,
      {size: 24, weight: 500, color: INK, leading: 1.4, align: 'center'});
    roundRect(rightX, y, boxW, boxH, 22, pal.accent);
    paragraph(effect, rightX + boxW / 2, y + boxH / 2 - 8, boxW - 48,
      {size: 24, weight: 500, color: '#FFFFFF', leading: 1.4, align: 'center'});
    // the arrow between them
    const arrowY = y + boxH / 2;
    const fromX = rtl ? rightX + boxW + 20 : leftX + boxW + 20;
    const toX = rtl ? leftX - 20 : rightX - 20;
    ctx.strokeStyle = pal.gold;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fromX, arrowY);
    ctx.lineTo(toX, arrowY);
    ctx.stroke();
    ctx.fillStyle = pal.gold;
    ctx.beginPath();
    ctx.moveTo(toX, arrowY);
    ctx.lineTo(toX + (rtl ? 26 : -26), arrowY - 16);
    ctx.lineTo(toX + (rtl ? 26 : -26), arrowY + 16);
    ctx.closePath();
    ctx.fill();
    if (concept && concept.name) {
      const cardY = y + boxH + 40;
      roundRect(M, cardY, W - M * 2, 108, 20, pal.soft);
      text(concept.name, anchor(), cardY + 40, {size: 24, weight: 700, color: pal.accent});
      paragraph(concept.text, anchor(), cardY + 76, W - M * 2 - 60,
        {size: 21, color: INK, leading: 1.35});
    }
  }

  async function renderSessionDeck(deck, doc) {
    const entries = [];
    docRef.subject = deck.subject || docRef.subject;
    docRef.lede = deck.lede || docRef.lede;
    coverSlide();
    const cover = await withPhoto(deck, 'cover');
    if (cover) placePhoto(slides[0], cover);
    const shot = async (key, index, from) => {
      const photo = await withPhoto(deck, key, index);
      if (!photo) return;
      for (const canvas of slides.slice(from)) {
        if (placePhoto(canvas, photo)) return;
      }
    };
    const icons = ['doc', 'chart', 'steps'];
    const note = (title, before) => entries.push({title, slide: slides[before]});
    if (deck.ladder && deck.ladder.steps && deck.ladder.steps.length >= 3) {
      let before = slides.length;
      ladderDiagram(deck.ladder.title, deck.ladder.steps);
      note(deck.ladder.title || t.ladderTitle, before);
      await shot('ladder', null, before);
    }
    if (deck.anatomy && deck.anatomy.labels && deck.anatomy.labels.length >= 3) {
      let before = slides.length;
      anatomySlide(deck.anatomy.title, deck.anatomy.center, deck.anatomy.labels);
      note(deck.anatomy.title || t.anatomyTitle, before);
    }
    for (const [i, strategy] of (deck.strategies || []).entries()) {
      const before = slides.length;
      if (strategySlides(strategy, i)) {
        note(strategy.name, before);
        noteThin('strategy', (strategy.steps || []).length, before + 1);
      }
      await shot('strategies', i, before);
    }
    if (deck.compare && deck.compare.rows && deck.compare.rows.length >= 2) {
      let before = slides.length;
      compareSlide(deck.compare.title, deck.compare.columns, deck.compare.rows, deck.compare.note);
      note(deck.compare.title || t.compareTitle, before);
      await shot('compare', null, before);
    }
    if (deck.cause && deck.cause.cause && deck.cause.effect) {
      let before = slides.length;
      causeSlide(deck.cause.title, deck.cause.cause, deck.cause.effect, deck.cause.concept);
      note(deck.cause.title || t.causeTitle, before);
      await shot('cause', null, before);
    }
    if (deck.checklist && deck.checklist.length) {
      const before = slides.length;
      markedList(t.checklist, null, deck.checklist, 'check');
      noteThin('checklist', deck.checklist.length, before + 1);
      await shot('checklist', null, before);
    }
    if (deck.questions && deck.questions.length) {
      const before = slides.length;
      questionsSlide(t.discuss, deck.questions);
      noteThin('questions', deck.questions.length, before + 1);
      await shot('questions', null, before);
    }
    if (deck.limits && deck.limits.length) {
      const before = slides.length;
      markedList(t.limits, null, deck.limits, 'cross');
      noteThin('limits', deck.limits.length, before + 1);
      await shot('limits', null, before);
    }
    return entries;
  }


  /* ---------- photos: only where a slide has room for one ---------- */
  function loadPhoto(url) {
    return new Promise(resolve => {
      if (!url) return resolve(null);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = '/api/img?u=' + encodeURIComponent(url);
    });
  }

  function bandFree(canvas, x, y, w, h) {
    const g = canvas.getContext('2d');
    let data;
    try { data = g.getImageData(x, y, w, h).data; } catch { return false; }
    const base = [data[0], data[1], data[2]];
    for (let row = 0; row < h; row += 6) {
      for (let col = 0; col < w; col += 6) {
        const i = (row * w + col) * 4;
        if (Math.abs(data[i] - base[0]) > 9 || Math.abs(data[i + 1] - base[1]) > 9
            || Math.abs(data[i + 2] - base[2]) > 9) return false;
      }
    }
    return true;
  }

  const PHOTO_BANDS = [
    {w: 620, h: 250, y: 462},
    {w: 540, h: 210, y: 496},
    {w: 560, h: 260, y: 300},
    {w: 470, h: 165, y: 580},
  ];

  /* Where the drawn content actually ends, so a photo can take the space under it
     instead of only the few fixed bands above. */
  function contentBottom(canvas) {
    const g = canvas.getContext('2d');
    const width = canvas.width, height = canvas.height;
    let data;
    try { data = g.getImageData(0, 0, width, height).data; } catch { return height; }
    for (let row = height - 96; row > 120; row -= 1) {
      /* Skip the edge strips: the accent bar runs the full height on one side. */
      for (let col = 64; col < width - 64; col += 8) {
        const i = (row * width + col) * 4;
        if (Math.abs(data[i] - 255) > 9 || Math.abs(data[i + 1] - 255) > 9
            || Math.abs(data[i + 2] - 255) > 9) return row;
      }
    }
    return 120;
  }

  function placePhoto(canvas, photo) {
    if (!photo || !photo.image) return false;
    const img = photo.image;
    const below = contentBottom(canvas) + 26;
    const room = H - 120 - below;
    const computed = room >= 120
      ? {w: Math.min(620, Math.max(340, Math.round(room * 2.2))), h: Math.min(250, room), y: below}
      : null;
    const bands = computed ? [computed].concat(PHOTO_BANDS) : PHOTO_BANDS;
    for (const band of bands) {
      if (band.y + band.h + 24 > H - 96) continue;
      const x = rtl ? M : W - M - band.w;
      if (!bandFree(canvas, x, band.y, band.w, band.h)) continue;
      const g = canvas.getContext('2d');
      g.save();
      g.beginPath();
      g.roundRect(x, band.y, band.w, band.h, 16);
      g.clip();
      const scale = Math.max(band.w / img.width, band.h / img.height);
      const dw = img.width * scale, dh = img.height * scale;
      g.drawImage(img, x + (band.w - dw) / 2, band.y + (band.h - dh) / 2, dw, dh);
      g.restore();
      g.strokeStyle = pal.gold;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(x, band.y, band.w, band.h, 16);
      g.stroke();
      if (photo.credit) {
        const line = (t.photo || 'Photo: ') + photo.credit;
        const size = 14;
        g.font = font(size, 500);
        g.fillStyle = MUTED;
        g.textAlign = rtl ? 'right' : 'left';
        g.fillText(clip(line, 74), rtl ? x + band.w : x, band.y + band.h + 22);
        g.textAlign = 'left';
      }
      return true;
    }
    return false;
  }

  function photosOf(deck) {
    const list = (deck && deck.images) || {};
    const wanted = [list.cover, list.ladder, list.compare, list.cause, list.checklist, list.questions,
      list.limits].concat(list.strategies || []);
    return wanted.filter(item => item && item.url);
  }

  async function withPhoto(deck, key, index) {
    const list = (deck && deck.images) || {};
    const item = index == null ? list[key] : (list.strategies || [])[index];
    if (!item || !item.url) return null;
    const image = await loadPhoto(item.url);
    return image ? {image, credit: item.credit || ''} : null;
  }

  /* ---------- data ---------- */
  function summaryKey(value) {
    return String(value || '').replace(/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/, '').replace(/\s+/g, ' ').trim();
  }
  function isSummarized(line) {
    if (!summaryKeys.size) return false;
    const key = summaryKey(line);
    if (!key) return false;
    if (summaryKeys.has(key)) return true;
    for (const item of summaryKeys) if (item.length > 24 && (key.includes(item) || item.includes(key))) return true;
    return false;
  }
  function allSteps(turns) {
    const out = [];
    for (const turn of turns) {
      for (const raw of String(turn.answer || '').split(/\n+/)) {
        const line = raw.trim();
        if (/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/.test(line) && line.length > 10) {
          out.push(line.replace(/^([0-9\u0660-\u0669]{1,2}[.)\-]|[-•*])\s+/, '').slice(0, 90));
        }
        if (out.length >= 4) return out;
      }
    }
    return out;
  }
  function allFindings(turns) {
    const out = [];
    for (const turn of turns) for (const finding of turn.findings || []) out.push(finding);
    return out;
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

  /* ---------- build ---------- */
  async function render(doc) {
    layoutIssues = [];
    boxes = [];
    slideBoxes = [];
    docRef = doc;
    t = T[doc.lang] || T.en;
    pal = PALETTES[doc.template] || PALETTES.brief;
    rtl = doc.lang === 'ar';
    slides = [];
    const sessionDeck = doc.deck && doc.deck[doc.lang];
    if (sessionDeck) {
      const entries = await renderSessionDeck(sessionDeck, doc);
      const list = numberSources(doc.turns);
      const local = sessionDeck.sources || [];
      if (local.length) {
        const titles = new Map(local.map(item => [item.n, item.title]));
        for (const entry of list) {
          const title = titles.get(entry.number);
          if (title) entry.title = title;
        }
      }
      if (list.length) sourcesSlide(list);
      agendaSlide([]);
      slides.splice(1, 0, slides.pop());
      const rows = entries.map(entry => ({title: entry.title,
        page: slides.indexOf(entry.slide) + 1}));
      agendaSlide(rows.length ? rows : [{title: docRef.subject || docRef.title, page: 3}]);
      slides[1] = slides.pop();
      slideBoxes.push(boxes);
      slides.forEach((canvas, i) => {
        ctx = canvas.getContext('2d');
        boxes = slideBoxes[i] || [];
        slideFooter(i + 1);
        auditBoxes(boxes, i + 1);
      });
      return slides;
    }
    const sources = numberSources(doc.turns);
    const steps = allSteps(doc.turns);
    const findings = allFindings(doc.turns);
    const kpis = [
      {label: t.sections, value: doc.turns.length, icon: 'doc'},
      {label: t.sources, value: sources.length, icon: 'chart'},
      {label: t.steps, value: steps.length, icon: 'steps'},
    ];
    coverSlide();
    kpiSlide(kpis);
    summarySlide = slides.length + 1;
    summaryKeys = new Set((doc.template === 'assessment' ? findings.map(f => f.text) : steps).map(summaryKey));
    if (doc.template === 'assessment' && findings.length) {
      const kinds = [['signal', t.signal], ['prior_art', t.prior], ['gap', t.gap], ['next_check', t.check]];
      barSlide(t.chart, kinds.map(([kind, label]) => ({label, value: findings.filter(f => f.kind === kind).length}))
        .filter(row => row.value > 0));
      tableSlide(t.findings, findings);
    } else if (steps.length) {
      ladderSlide(t.steps, steps);
    }
    const agenda = [];
    let shown = 0;
    doc.turns.forEach(turn => {
      const startIndex = slides.length;
      if (sectionSlides(turn, shown)) {
        agenda.push({title: turn.tool || clip(turn.prompt, 46) || `${t.section} ${shown + 1}`, page: startIndex + 2});
        shown += 1;
      }
    });
    if (sources.length) sourcesSlide(sources);
    agendaSlide(agenda.length ? agenda : [{title: docRef.subject || docRef.title, page: 3}]);
    slides.splice(1, 0, slides.pop());
    slideBoxes.push(boxes);
    slides.forEach((canvas, i) => {
      ctx = canvas.getContext('2d');
      boxes = slideBoxes[i] || [];
      slideFooter(i + 1);
      auditBoxes(boxes, i + 1);
    });
    return slides;
  }

  function issues() {
    return layoutIssues;
  }

  async function ready() {
    try {
      await document.fonts.load('700 60px "IBM Plex Sans Arabic"');
      await document.fonts.ready;
    } catch {}
  }

  async function exportPdf(doc) {
    await ready();
    const canvases = await render(doc);
    const jsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDF) throw new Error('jsPDF is unavailable');
    const pdf = new jsPDF({unit: 'px', format: [W, H], orientation: 'landscape'});
    canvases.forEach((canvas, i) => {
      if (i) pdf.addPage([W, H], 'landscape');
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, W, H);
    });
    const name = `enactus-${doc.template || 'brief'}-${new Date().toISOString().slice(0, 10)}.pdf`;
    pdf.save(name);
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
    head.append(org, title);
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
      article.append(sectionEl);
    });
    host.replaceChildren(article);
    window.print();
    window.addEventListener('afterprint', () => host.replaceChildren(), {once: true});
  }

  window.EnactusPDF = {export: exportPdf, print, preview: render, issues, audit: auditBoxes};
})();
