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
      cont: 'continued'},
    ar: {contents: 'في الملف', sections: 'أقسام', sources: 'المصادر', steps: 'خطوات جاية',
      findings: 'النتائج', chart: 'النتائج حسب النوع', citations: 'الاستشهادات', section: 'قسم',
      templates: {brief: 'ملف جلسة', assessment: 'تقييم احتياج', campaign: 'ملف حملة', deck: 'ملف عرض'},
      subtitle: 'مسودة للمراجعة — مش مستند رسمي', atAGlance: 'نظرة سريعة',
      signal: 'مؤشرات', prior: 'حلول سابقة', gap: 'مش مؤكد', check: 'خطوات تحقق',
      cont: 'تكملة'},
  };

  let slides = [], ctx = null, docRef = null, t = T.en, pal = PALETTES.brief, rtl = false;
  let summaryKeys = new Set(), summarySlide = 0;

  /* ---------- primitives ---------- */
  function newSlide(background) {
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
    ctx.textAlign = opts.align || (rtl ? 'right' : 'left');
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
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
    text(stamp, anchor(), H - 158, {size: 24, weight: 600, color: pal.accent});
    text(docRef.subtitle, anchor(), H - 114, {size: 22, color: MUTED});
    paragraph(docRef.lede, anchor(), H - 252, W * 0.52, {size: 26, color: MUTED, leading: 1.6});
    let y = 214;
    y = kicker(t.templates[docRef.template] || t.templates.brief, y);
    y += 40;
    bigTitle(subject, y, {size: subject.length > 54 ? 68 : 84, width: W * 0.56});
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

  function kpiSlide(items) {
    newSlide();
    const top = slideHead(t.atAGlance);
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
      text(String(item.value), rtl ? x + width - pad : x + pad, y + height * 0.6,
        {size: 132, weight: 700, color: pal.accent, align: rtl ? 'right' : 'left'});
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
      const y = top + row * rowH + Math.max(0, (avail - rowH * perColumn) / 2);
      text(`[${source.number}]`, x, y + 22, {size: 22, weight: 700, color: pal.gold});
      const titleLines = wrap(source.title || source.url || '', 22, 600, columnWidth).slice(0, 2);
      titleLines.forEach((line, li) => text(line, x, y + 58 + li * 30, {size: 22, weight: 600, color: INK}));
      text(fitText(source.url || '', columnWidth, 16, 400), x, y + 58 + titleLines.length * 30 + 8,
        {size: 16, color: MUTED});
    });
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
    docRef = doc;
    t = T[doc.lang] || T.en;
    pal = PALETTES[doc.template] || PALETTES.brief;
    rtl = doc.lang === 'ar';
    slides = [];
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
    slides.forEach((canvas, i) => {
      ctx = canvas.getContext('2d');
      slideFooter(i + 1);
    });
    return slides;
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

  window.EnactusPDF = {export: exportPdf, print, preview: render};
})();
