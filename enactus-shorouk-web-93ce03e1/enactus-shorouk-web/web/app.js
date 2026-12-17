'use strict';
const $ = (id) => document.getElementById(id);
const modes = ['team', 'research', 'feedback', 'history'];
const allowedHosts = new Set(['doi.org', 'en.wikipedia.org', 'ar.wikipedia.org']);
let current = null;
let active = null;
let progress = '';

function widget(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function status(id, text, problem = false) {
  const node = $(id);
  node.textContent = text;
  node.classList.toggle('error', problem);
}

async function api(path, body) {
  const args = {credentials: 'same-origin', cache: 'no-store'};
  if (body !== undefined) {
    args.method = 'POST';
    args.headers = {'Content-Type': 'application/json'};
    if (current) args.headers['X-CSRF-Token'] = current.csrf;
    args.body = JSON.stringify(body);
  }
  let response;
  try { response = await fetch(path, args); }
  catch { throw new Error('الاتصال بالتطبيق وقف. اتأكد إنه لسه شغال.'); }
  let value;
  try { value = await response.json(); }
  catch { throw new Error('التطبيق مرجّعش رد مفهوم. جرّب تاني.'); }
  if (!response.ok) {
    if (response.status === 401 && current && path !== '/api/login') lock('الدخول انتهى. سجّل تاني.');
    throw new Error(value.error || 'حصل خطأ. جرّب تاني.');
  }
  return value;
}

function lock(message = '') {
  current = active = null;
  progress = '';
  sessionStorage.removeItem('enactusJob');
  $('appView').hidden = true;
  $('loginView').hidden = false;
  for (const mode of modes.slice(0, 3)) {
    $(mode + 'Form').reset();
    const out = $(mode + 'Output');
    out.replaceChildren();
    out.hidden = true;
    status(mode + 'State', '');
  }
  $('historyList').replaceChildren();
  syncChecks();
  setBusy(false);
  status('loginMessage', message);
}

function enter(session) {
  current = session;
  $('loginForm').reset();
  $('loginView').hidden = true;
  $('appView').hidden = false;
  $('hostLabel').textContent = session.hosted ? 'نسخة عرض على Render' : 'على جهازك';
  $('historyMode').textContent = session.hosted ? 'السجل المؤقت هيختفي لو الاستضافة عملت إعادة تشغيل.' : 'بيتحفظ على جهازك لما تعلّم على حفظ الطلب.';
  const count = Object.values(session.keys).filter(Boolean).length;
  $('keySummary').textContent = count ? `مفاتيح مضافة: ${count}` : 'من غير مفاتيح';
  $('keySummary').classList.toggle('ready', Boolean(count));
  const auto = widget('option', '', 'المدير يوزّع الشغل');
  auto.value = 'auto';
  $('agent').replaceChildren(auto);
  $('roster').replaceChildren();
  Object.entries(session.agents).forEach(([id, [label, text]], index) => {
    const option = widget('option', '', label);
    option.value = id;
    $('agent').append(option);
    const row = widget('li');
    const body = widget('div');
    body.append(widget('strong', '', label), widget('p', '', text));
    row.append(widget('span', 'role-code', String(index + 1).padStart(2, '0')), body);
    $('roster').append(row);
  });
  show('team', false);
  const previous = sessionStorage.getItem('enactusJob');
  if (previous) {
    try {
      const job = JSON.parse(previous);
      if (modes.slice(0, 3).includes(job.mode) && /^[A-Za-z0-9_-]{20}$/.test(job.id)) {
        show(job.mode, false);
        watch(job.id, job.mode);
      }
    } catch { sessionStorage.removeItem('enactusJob'); }
  }
}

function show(mode, scroll = true) {
  for (const value of modes) $(value + 'Panel').hidden = mode !== value;
  $('nav').querySelectorAll('button').forEach(b => {
    if (b.dataset.panel === mode) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (scroll) window.scrollTo(0, 0);
  if (mode === 'history') history();
}

function syncChecks() {
  const demo = $('demo').checked;
  $('teamConsentLabel').hidden = demo;
  $('teamConsent').required = !demo;
  $('teamQuery').disabled = demo;
  const wantsAI = $('feedbackAI').checked;
  $('feedbackConsentLabel').hidden = !wantsAI;
  $('feedbackConsent').required = wantsAI;
}

function card(title) {
  const box = widget('section', 'card');
  box.append(widget('h2', '', title));
  return box;
}

function note(box, text) { box.append(widget('p', 'result-note', text)); }
function plain(box, text) {
  const value = widget('div', 'output-text', text);
  value.dir = 'auto';
  box.append(value);
}

function sourceList(container, entries, unavailable = [], waiting = false) {
  const box = card('روابط المصادر');
  if (unavailable.length) note(box, 'مقدرناش نوصل لـ ' + unavailable.join('، ') + '. النتايج ممكن تكون ناقصة.');
  if (!entries.length) note(box, waiting ? 'البحث لسه شغال.' : 'مفيش روابط رجعت. جرّب كلمات أوضح أو كلمات بالإنجليزي.');
  const list = widget('div', 'source-list');
  entries.forEach((r, i) => {
    let url;
    try { url = new URL(r.url); } catch { return; }
    if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname) || url.username || url.password) return;
    const item = widget('article', 'source');
    const kicker = widget('div', 'source-kicker', `S${i + 1} / ${r.source}`);
    kicker.dir = 'ltr';
    const link = widget('a', '', r.title);
    link.dir = 'auto';
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    item.append(kicker, link);
    if (r.detail) { const detail = widget('p', '', r.detail); detail.dir = 'auto'; item.append(detail); }
    if (r.excerpt) { const excerpt = widget('p', '', r.excerpt); excerpt.dir = 'auto'; item.append(excerpt); }
    list.append(item);
  });
  if (entries.length) box.append(list);
  container.append(box);
}

function details(title, text, open = false) {
  const row = widget('details', 'detail');
  const label = widget('summary', '', title);
  label.dir = 'auto';
  row.open = open;
  row.append(label);
  plain(row, text);
  return row;
}

function render(container, mode, job) {
  const result = job.result || {};
  container.hidden = false;
  container.replaceChildren();
  if (mode === 'team') {
    if (result.answer) {
      const box = card('النتيجة');
      if (result.demo) note(box, 'ده مثال ثابت لتجربة الواجهة، مش رد على نص طلبك.');
      plain(box, result.answer);
      (result.notes || []).forEach(n => note(box, n));
      container.append(box);
    }
    if (job.plan && job.plan.length) {
      const box = card('خطة الشغل');
      const ol = widget('ol', 'step-list');
      job.plan.forEach(p => {
        const stage = widget('li');
        stage.value = p.id;
        stage.append(widget('bdi', '', current.agents[p.agent]?.[0] || p.agent),
          document.createTextNode(' · '), widget('bdi', '', p.model));
        if (p.depends_on.length) stage.append(document.createTextNode(` (بعد خطوة ${p.depends_on.join('، ')})`));
        ol.append(stage);
      });
      box.append(ol);
      container.append(box);
    }
    if ((job.outputs || result.outputs || []).length) {
      const box = card('شغل كل تخصص');
      (job.outputs || result.outputs).forEach(o => {
        box.append(details(`خطوة ${o.id} · ${current.agents[o.agent]?.[0] || o.agent}${o.ok ? '' : ' · متكملتش'}`, o.text, !o.ok));
      });
      container.append(box);
    }
    const sources = result.sources || job.sources;
    if (sources?.length) sourceList(container, sources);
  } else if (mode === 'research' && result.results) {
    sourceList(container, result.results, result.unavailable);
  } else if (mode === 'feedback' && result.terms) {
    const box = card('ملخص العينة');
    box.append(widget('p', 'hint', `عدد السطور المختلفة بعد تعديل بسيط للكلمات: ${result.count}. تكرار الكلمة هنا معناه إنها ظهرت في أكتر من سطر، مش عدد أشخاص أو شكاوى مؤكدة.`));
    if (!result.terms.length) note(box, 'ملقيناش كلمات مشتركة في سطرين مختلفين. ده مش معناه إن مفيش احتياجات مشتركة.');
    else {
      const list = widget('ul', 'term-list');
      result.terms.forEach(t => {
        const row = widget('li');
        row.append(widget('bdi', '', t.term), document.createTextNode(`: ${t.mentions} سطر`));
        list.append(row);
      });
      box.append(list);
    }
    (result.notes || []).forEach(n => note(box, n));
    container.append(box);
    if (result.answer) {
      const summary = card('الاحتياجات وأسئلة للميدان');
      note(summary, 'تلخيص آلي للتعليقات، مش تحقق من اللي اتقال. راجعه قبل ما تعتمد عليه.');
      plain(summary, result.answer);
      container.append(summary);
    }
  }
  if (job.warning) {
    const box = card('تنبيه');
    note(box, job.warning);
    container.append(box);
  }
  if (!container.firstChild) container.hidden = true;
}

function setBusy(flag) {
  modes.slice(0, 3).forEach(mode => { $(mode + 'Form').querySelector('button[type=submit]').disabled = flag; });
}

async function watch(id, mode) {
  const marker = {id, mode};
  active = marker;
  progress = '';
  setBusy(true);
  sessionStorage.setItem('enactusJob', JSON.stringify(marker));
  try {
    let snapshot = '';
    while (active === marker) {
      const job = await api('/api/jobs/' + id);
      if (active !== marker) return;
      if (job.progress !== progress || job.error) {
        progress = job.progress;
        status(mode + 'State', job.error || (job.status === 'done' ? 'النتيجة جاهزة تحت.' : progress), Boolean(job.error));
      }
      const state = JSON.stringify(job);
      if (state !== snapshot) { render($(mode + 'Output'), mode, job); snapshot = state; }
      if (job.status !== 'running') break;
      await new Promise(resolve => setTimeout(resolve, 900));
    }
  } catch (ex) {
    if (active === marker) status(mode + 'State', ex.message, true);
  } finally {
    if (active === marker) {
      active = null;
      sessionStorage.removeItem('enactusJob');
      setBusy(false);
    }
  }
}

async function submit(mode, data) {
  if (active) return;
  setBusy(true);
  status(mode + 'State', 'الطلب بدأ…');
  try {
    const {id} = await api('/api/jobs', {mode, ...data});
    $(mode + 'Output').replaceChildren();
    $(mode + 'Output').hidden = true;
    if (mode === 'feedback') $('feedbackText').value = '';
    await watch(id, mode);
  } catch (ex) {
    if (current) status(mode + 'State', ex.message, true);
    setBusy(false);
  }
}

async function history() {
  status('historyState', 'جاري قراءة السجل…');
  try {
    const {history: entries} = await api('/api/history');
    const list = $('historyList');
    list.replaceChildren();
    $('clearHistory').disabled = !entries.length;
    for (const entry of entries) {
      const detail = widget('details', 'detail');
      const summary = widget('summary', '', `${entry.mode === 'team' ? 'طلب فريق' : 'بحث'} · ${entry.text.replace(/\s+/g, ' ').slice(0, 140)}`);
      const date = new Date(entry.at * 1000).toLocaleString('ar-EG');
      const rendered = widget('div', 'results');
      detail.append(summary, widget('p', 'hint', date));
      plain(detail, entry.text);
      render(rendered, entry.mode, {result: entry.result});
      detail.append(rendered);
      list.append(detail);
    }
    status('historyState', entries.length ? '' : 'السجل فاضي. علّم على حفظ الطلب لو عايز ترجع له بعدين.');
  } catch (ex) { if (current) status('historyState', ex.message, true); }
}

$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const b = ev.target.querySelector('button');
  b.disabled = true;
  status('loginMessage', 'بنتأكد من الباسورد…');
  try { enter(await api('/api/login', {password: $('password').value})); }
  catch (ex) { status('loginMessage', ex.message, true); }
  finally { b.disabled = false; }
});
$('logout').addEventListener('click', async () => {
  try { await api('/api/logout', {}); lock('خرجت من المساحة.'); }
  catch (ex) { if (current) window.alert(ex.message); }
});
$('nav').addEventListener('click', ev => {
  const button = ev.target.closest('button[data-panel]');
  if (button) show(button.dataset.panel);
});
$('demo').addEventListener('change', () => {
  if ($('demo').checked && !$('teamText').value.trim()) $('teamText').value = 'مثال: حضّر بوست لأول يوم للفريق في Season 2027.';
  syncChecks();
});
$('feedbackAI').addEventListener('change', syncChecks);
$('teamForm').addEventListener('submit', ev => {
  ev.preventDefault();
  submit('team', {text: $('teamText').value, agent: $('agent').value, query: $('teamQuery').value,
    demo: $('demo').checked, save: $('saveTeam').checked, consent: $('teamConsent').checked});
});
$('researchForm').addEventListener('submit', ev => {
  ev.preventDefault();
  submit('research', {text: $('researchText').value, save: $('saveResearch').checked});
});
$('feedbackForm').addEventListener('submit', ev => {
  ev.preventDefault();
  submit('feedback', {text: $('feedbackText').value, use_ai: $('feedbackAI').checked, consent: $('feedbackConsent').checked});
});
$('clearHistory').addEventListener('click', async () => {
  if (!window.confirm('تمسح كل الطلبات والبحوث المحفوظة؟ مش هتقدر ترجعهم.')) return;
  try { await api('/api/history/clear', {}); await history(); }
  catch (ex) { status('historyState', ex.message, true); }
});
syncChecks();
api('/api/session').then(enter).catch(() => {});
