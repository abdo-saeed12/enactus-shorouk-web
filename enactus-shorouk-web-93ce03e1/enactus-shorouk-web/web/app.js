'use strict';
const $ = (id) => document.getElementById(id);
const modes = ['team', 'research', 'feedback', 'history'];
const allowedHosts = new Set(['doi.org', 'en.wikipedia.org', 'ar.wikipedia.org']);
let current = null;
let active = null;
let progress = '';
let language = 'ar';
try { if (localStorage.getItem('enactusLanguage') === 'en') language = 'en'; } catch {}
const tr = (ar, en) => language === 'en' ? en : ar;
const demoSeed = {
  ar: 'مثال: حضّر بوست لأول يوم للفريق في Season 2027.',
  en: 'Example: Plan an Instagram post for the first day of Season 2027.',
};
const latest = {};
const templates = [...document.querySelectorAll('[data-en]')].map(n => [n, null, n.textContent, n.dataset.en]);
for (const attr of ['placeholder', 'aria-label']) {
  document.querySelectorAll(`[data-en-${attr}]`).forEach(n => {
    templates.push([n, attr, n.getAttribute(attr), n.getAttribute(`data-en-${attr}`)]);
  });
}

function positionToggle() {
  const target = current ? $('appLanguageSlot') : $('loginLanguageSlot');
  if ($('languageToggle').parentNode !== target) target.append($('languageToggle'));
}

function applyLanguage() {
  document.documentElement.lang = tr('ar-EG', 'en');
  document.documentElement.dir = tr('rtl', 'ltr');
  for (const [n, attr, ar, en] of templates) {
    const value = tr(ar, en);
    if (attr) n.setAttribute(attr, value);
    else n.textContent = value;
  }
  $('languageToggle').setAttribute('aria-label', tr('Switch to English', 'التبديل للعربي'));
  $('languageToggle').querySelectorAll('[data-code]').forEach(n => {
    if (n.dataset.code === language) n.setAttribute('aria-current', 'true');
    else n.removeAttribute('aria-current');
  });
  if (current) {
    fillShell(current);
    for (const mode of modes.slice(0, 3)) {
      if (latest[mode]) render($(mode + 'Output'), mode, latest[mode]);
      const state = latest[mode]?.status;
      status(mode + 'State', state === 'done' ? tr('النتيجة جاهزة تحت.', 'Results are ready below.') :
        state === 'running' ? tr('الطلب لسه شغال…', 'The request is still running…') : '');
    }
    if (!$('historyPanel').hidden) history();
  }
  status('loginMessage', '');
  positionToggle();
}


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
  const args = {credentials: 'same-origin', cache: 'no-store', headers: {'X-Enactus-Language': language}};
  if (body !== undefined) {
    args.method = 'POST';
    args.headers['Content-Type'] = 'application/json';
    if (current) args.headers['X-CSRF-Token'] = current.csrf;
    args.body = JSON.stringify(body);
  }
  let response;
  try { response = await fetch(path, args); }
  catch { throw new Error(tr('الاتصال بالتطبيق وقف. اتأكد إنه لسه شغال.', 'The connection stopped. Check that the app is still running.')); }
  let value;
  try { value = await response.json(); }
  catch { throw new Error(tr('التطبيق مرجّعش رد مفهوم. جرّب تاني.', 'The app returned an invalid response. Try again.')); }
  if (!response.ok) {
    if (response.status === 401 && current && path !== '/api/login') lock(tr('الدخول انتهى. سجّل تاني.', 'Your session ended. Sign in again.'));
    throw new Error(value.error || tr('حصل خطأ. جرّب تاني.', 'Something went wrong. Try again.'));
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
    delete latest[mode];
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
  positionToggle();
}

function fillShell(session) {
  $('hostLabel').textContent = session.hosted ? tr('نسخة عرض على Render', 'Render preview') : tr('على جهازك', 'On your device');
  $('historyMode').textContent = session.hosted ? tr('السجل المؤقت هيختفي لو الاستضافة عملت إعادة تشغيل.', 'Temporary history is lost when the service restarts.') : tr('بيتحفظ على جهازك لما تعلّم على حفظ الطلب.', 'Requests are stored on your device only if you choose to save them.');
  const count = Object.values(session.keys).filter(Boolean).length;
  $('keySummary').textContent = count ? tr(`مفاتيح مضافة: ${count}`, `API keys added: ${count}`) : tr('من غير مفاتيح', 'No API keys');
  $('keySummary').classList.toggle('ready', Boolean(count));
  const selection = $('agent').value;
  const auto = widget('option', '', tr('المدير يوزّع الشغل', 'Let the coordinator assign it'));
  auto.value = 'auto';
  $('agent').replaceChildren(auto);
  $('roster').replaceChildren();
  Object.entries(tr(session.agents, session.english_agents || session.agents)).forEach(([id, [label, text]], index) => {
    const option = widget('option', '', label);
    option.value = id;
    $('agent').append(option);
    const row = widget('li');
    const body = widget('div');
    body.append(widget('strong', '', label), widget('p', '', text));
    row.append(widget('span', 'role-code', String(index + 1).padStart(2, '0')), body);
    $('roster').append(row);
  });
  if ([...$('agent').options].some(o => o.value === selection)) $('agent').value = selection;
}

function enter(session) {
  current = session;
  $('loginForm').reset();
  $('loginView').hidden = true;
  $('appView').hidden = false;
  fillShell(session);
  positionToggle();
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

function sourceList(container, entries, unavailable = [], waiting = false, addSummary = false) {
  if (addSummary) {
    const summary = card(tr('ملخص البحث', 'Research summary'));
    const scholarly = entries.filter(r => r.source === 'Crossref').length;
    const background = entries.filter(r => r.source === 'Wikipedia').length;
    plain(summary, tr(
      `البحث رجّع ${scholarly} نتيجة من Crossref و${background} من Wikipedia. الأولى بيانات أوراق علمية، والتانية خلفية عامة. اقرأ المصدر الأصل قبل الاستشهاد. العناوين والمقتطفات ممكن تفضل بلغتها الأصلية.`,
      `The search found ${scholarly} Crossref and ${background} Wikipedia results. Crossref returns scholarly records; Wikipedia is for background. Read the original source before citing it. Titles and excerpts may stay in their original language.`
    ));
    container.append(summary);
  }
  const box = card(tr('روابط المصادر', 'Source links'));
  if (unavailable.length) note(box, tr('مقدرناش نوصل لـ ', 'Could not reach ') + unavailable.join(tr('، ', ', ')) + tr('. النتايج ممكن تكون ناقصة.', '. Results may be incomplete.'));
  if (!entries.length) note(box, waiting ? tr('البحث لسه شغال.', 'Search is still running.') : tr('مفيش روابط رجعت. جرّب كلمات أوضح أو كلمات بالإنجليزي.', 'No links found. Try more specific search terms.'));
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
    if (r.detail) { const detail = widget('p', '', r.source === 'Wikipedia' ? tr('خلفية عامة، مش مصدر أكاديمي', 'General background, not an academic source') : r.detail); detail.dir = 'auto'; item.append(detail); }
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
  if (job.language && job.language !== language && mode !== 'research' && (result.answer || job.outputs?.length)) {
    container.append(widget('p', 'history-language', tr('النص المعروض بلغته وقت التشغيل. الطلب الجديد هيستخدم اللغة الحالية.', 'This content keeps the language it was run in. New requests use the current language.')));
  }
  if (mode === 'team') {
    if (result.answer) {
      const box = card(tr('النتيجة', 'Result'));
      if (result.demo) note(box, tr('ده مثال ثابت لتجربة الواجهة، مش رد على نص طلبك.', 'This is a fixed example to try the interface, not a response to your request.'));
      plain(box, result.answer);
      (result.notes || []).forEach(n => note(box, n));
      container.append(box);
    }
    if (job.plan && job.plan.length) {
      const box = card(tr('خطة الشغل', 'Work plan'));
      const ol = widget('ol', 'step-list');
      job.plan.forEach(p => {
        const stage = widget('li');
        stage.value = p.id;
        stage.append(widget('bdi', '', current.agents[p.agent]?.[0] || p.agent),
          document.createTextNode(' · '), widget('bdi', '', p.model));
        if (p.depends_on.length) stage.append(document.createTextNode(tr(` (بعد خطوة ${p.depends_on.join('، ')})`, ` (after step ${p.depends_on.join(', ')})`)));
        ol.append(stage);
      });
      box.append(ol);
      container.append(box);
    }
    if ((job.outputs || result.outputs || []).length) {
      const box = card(tr('شغل كل تخصص', 'Results by role'));
      (job.outputs || result.outputs).forEach(o => {
        box.append(details(`${tr('خطوة', 'Step')} ${o.id} · ${current.agents[o.agent]?.[0] || o.agent}${o.ok ? '' : tr(' · متكملتش', ' · Did not finish')}`, o.text, !o.ok));
      });
      container.append(box);
    }
    const sources = result.sources || job.sources;
    if (sources?.length) sourceList(container, sources);
  } else if (mode === 'research' && result.results) {
    sourceList(container, result.results, result.unavailable, false, true);
  } else if (mode === 'feedback' && result.terms) {
    const box = card(tr('ملخص العينة', 'Sample summary'));
    box.append(widget('p', 'hint', tr(`عدد السطور المختلفة بعد تعديل بسيط للكلمات: ${result.count}. التكرار معناه إن الكلمة ظهرت في أكتر من سطر، مش عدد أشخاص أو شكاوى مؤكدة.`, `Distinct lines after basic text normalization: ${result.count}. Repeated words appeared in multiple lines. They do not count people or verified complaints.`)));
    if (!result.terms.length) note(box, tr('ملقيناش كلمات مشتركة في سطرين مختلفين. ده مش معناه إن مفيش احتياجات مشتركة.', 'No words were shared by two different lines. That does not rule out shared needs.'));
    else {
      const list = widget('ul', 'term-list');
      result.terms.forEach(t => {
        const row = widget('li');
        row.append(widget('bdi', '', t.term), document.createTextNode(tr(`: ${t.mentions} سطر`, `: ${t.mentions} lines`)));
        list.append(row);
      });
      box.append(list);
    }
    (result.notes || []).forEach(n => note(box, n));
    container.append(box);
    if (result.answer) {
      const summary = card(tr('الاحتياجات وأسئلة للميدان', 'Needs and field interview questions'));
      note(summary, tr('تلخيص آلي للتعليقات، مش تحقق من اللي اتقال. راجعه قبل ما تعتمد عليه.', 'An automated summary of the comments, not verification. Review it before relying on it.'));
      plain(summary, result.answer);
      container.append(summary);
    }
  }
  if (job.warning) {
    const box = card(tr('تنبيه', 'Note'));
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
        const mismatch = job.language && job.language !== language;
        const message = job.error ? (mismatch ? tr('الطلب وقف. جرّب تاني باللغة الحالية.', 'The request stopped. Try again in the current language.') : job.error) :
          job.status === 'done' ? tr('النتيجة جاهزة تحت.', 'Results are ready below.') :
          mismatch ? tr('الطلب لسه شغال…', 'The request is still running…') : progress;
        status(mode + 'State', message, Boolean(job.error));
      }
      const state = JSON.stringify(job);
      if (state !== snapshot) { latest[mode] = job; render($(mode + 'Output'), mode, job); snapshot = state; }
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
  status(mode + 'State', tr('الطلب بدأ…', 'Request started…'));
  try {
    const {id} = await api('/api/jobs', {mode, ...data});
    delete latest[mode];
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
  status('historyState', tr('جاري قراءة السجل…', 'Loading history…'));
  try {
    const {history: entries} = await api('/api/history');
    const list = $('historyList');
    list.replaceChildren();
    $('clearHistory').disabled = !entries.length;
    for (const entry of entries) {
      const detail = widget('details', 'detail');
      const summary = widget('summary', '', `${entry.mode === 'team' ? tr('طلب فريق', 'Team request') : tr('بحث', 'Search')} · ${entry.text.replace(/\s+/g, ' ').slice(0, 140)}`);
      const date = new Date(entry.at * 1000).toLocaleString(tr('ar-EG', 'en-GB'));
      const rendered = widget('div', 'results');
      detail.append(summary, widget('p', 'hint', date));
      plain(detail, entry.text);
      render(rendered, entry.mode, {result: entry.result, language: entry.language || 'ar'});
      detail.append(rendered);
      list.append(detail);
    }
    status('historyState', entries.length ? '' : tr('السجل فاضي. علّم على حفظ الطلب لو عايز ترجع له بعدين.', 'History is empty. Choose to save a request if you want to find it later.'));
  } catch (ex) { if (current) status('historyState', ex.message, true); }
}

$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const b = ev.target.querySelector('button');
  b.disabled = true;
  status('loginMessage', tr('بنتأكد من الباسورد…', 'Checking your password…'));
  try { enter(await api('/api/login', {password: $('password').value})); }
  catch (ex) { status('loginMessage', ex.message, true); }
  finally { b.disabled = false; }
});
$('logout').addEventListener('click', async () => {
  try { await api('/api/logout', {}); lock(tr('خرجت من المساحة.', 'Signed out.')); }
  catch (ex) { if (current) window.alert(ex.message); }
});
$('nav').addEventListener('click', ev => {
  const button = ev.target.closest('button[data-panel]');
  if (button) show(button.dataset.panel);
});
$('demo').addEventListener('change', () => {
  if ($('demo').checked && !$('teamText').value.trim()) $('teamText').value = demoSeed[language];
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
  if (!window.confirm(tr('تمسح كل الطلبات والبحوث المحفوظة؟ مش هتقدر ترجعهم.', 'Clear all saved requests and searches? This cannot be undone.'))) return;
  try { await api('/api/history/clear', {}); await history(); }
  catch (ex) { status('historyState', ex.message, true); }
});
$('languageToggle').addEventListener('click', () => {
  const previous = language;
  language = previous === 'ar' ? 'en' : 'ar';
  try { localStorage.setItem('enactusLanguage', language); } catch {}
  if ($('teamText').value === demoSeed[previous]) $('teamText').value = demoSeed[language];
  applyLanguage();
});
syncChecks();
applyLanguage();
api('/api/session').then(enter).catch(() => {});
