'use strict';
const $ = (id) => document.getElementById(id);
const jobModes = ['team', 'research', 'scout', 'feedback', 'unit'];
const unitAreas=['branding','prfr','presentation','hr'];
const modes=['team','scout',...unitAreas,'history','research','feedback'];
const chatModes=['team','scout'];
const chatThreads={team:[],scout:[]};
const chatPrompts={};
const unitResults={};
let primaryArea='team';
let currentUnit=null;
let selectedTool=null;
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
    syncProjectTool();
    for (const mode of chatModes) chatDraw(mode);
    if (currentUnit) setupUnit();
    for (const mode of jobModes.filter(m=>m !== 'unit')) {
      if (latest[mode]) render($(mode + 'Output'), mode, latest[mode]);
      const state = latest[mode]?.status;
      status(mode + 'State', state === 'done' ? readyText(mode) :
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
  for (const mode of jobModes) {
    delete latest[mode];
    $(mode + 'Form').reset();
    const out = $(mode + 'Output');
    out.replaceChildren();
    out.hidden = true;
    status(mode + 'State', '');
  }
  for (const mode of chatModes) { chatThreads[mode] = []; delete chatPrompts[mode]; chatDraw(mode); }
  for (const key of unitAreas) delete unitResults[key];
  currentUnit = selectedTool = null;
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
  Object.entries(tr(session.agents, session.english_agents || session.agents)).forEach(([id, [label]]) => {
    const option = widget('option', '', label);
    option.value = id;
    $('agent').append(option);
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
  syncProjectTool();
  const previous = sessionStorage.getItem('enactusJob');
  if (previous) {
    try {
      const job = JSON.parse(previous);
      if (jobModes.includes(job.mode) && /^[A-Za-z0-9_-]{20}$/.test(job.id)) {
        if (job.mode === 'unit' && !unitAreas.includes(job.unit)) return;
        show(job.mode === 'unit' ? job.unit : job.mode, false);
        watch(job.id, job.mode, job.unit);
      }
    } catch { sessionStorage.removeItem('enactusJob'); }
  }
}

function show(mode, scroll = true) {
  if (!modes.includes(mode)) return;
  if (mode !== 'research' && mode !== 'feedback') primaryArea = mode;
  for (const value of modes) $(value + 'Panel').hidden = mode !== value;
  $('nav').querySelectorAll('button').forEach(b => {
    if (b.dataset.panel === primaryArea) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $('unitDesk').hidden = !unitAreas.includes(mode);
  if (unitAreas.includes(mode)) {
    if (currentUnit !== mode) {
      currentUnit = mode;
      $('unitForm').reset();
      selectedTool = Object.keys(current.units[mode])[0];
    }
    $(mode + 'Slot').append($('unitDesk'));
    setupUnit();
  }
  if (scroll) window.scrollTo(0, 0);
  if (mode === 'history') history();
}

document.querySelectorAll('[data-open-panel]').forEach(button => button.addEventListener('click', () => {
  const to = button.dataset.openPanel;
  show(to);
  $(to + 'Text')?.focus({preventScroll:true});
}));
document.querySelectorAll('[data-back-panel]').forEach(button => button.addEventListener('click', () => show(primaryArea)));

function syncProjectTool() {
  const tool = $('projectTool').value;
  const descriptions = {
    scout: tr('براءات وأخبار وبوستات عامة ومسوّدة تقييم.', 'Patents, reporting, public post leads and a preliminary assessment.'),
    research: tr('مراجع من Crossref وWikipedia، من غير مفاتيح أو كريدت.', 'Crossref and Wikipedia references, no keys or credits required.'),
    validation: tr('قارن مؤشرات المشكلة والمصادر وخطوات التحقق على الأرض.', 'Compare evidence signals, corroboration and field checks.'),
    assessment: tr('حدّد مين ممكن يتأثر وإيه اللي لسه محتاج قياس.', 'Identify who may be affected and what still needs to be measured.'),
  };
  $('projectToolHint').textContent = descriptions[tool];
  $('projectResearchNotice').hidden = tool !== 'research';
  $('projectAILabel').hidden = tool === 'research';
  $('scoutAI').disabled = tool === 'research';
  $('scoutForm').querySelector('.scout-manual').hidden = tool === 'research';
  $('scoutForm').querySelector('.privacy-note').hidden = tool === 'research';
  const consent = $('scoutConsent').parentElement.querySelector('[data-en]');
  if (tool === 'research') consent.textContent = tr('شلت البيانات الخاصة وموافق أبعت كلمات البحث للمصادر العامة.', 'I removed private details and agree to send the search terms to the public indexes.');
  else consent.textContent = tr('شلت البيانات الخاصة وموافق أبعت الموضوع لمزوّدي البحث، ولـ Gemini لو اخترته، وأستخدم لحد ٢ كريدت مجاني من Tavily لو متاح.', 'I removed private details and agree to send the topic to search providers and Gemini if selected, and use up to 2 included Tavily credits when available.');
}

function chatDraw(mode) {
  $(mode + 'Thread').replaceChildren();
  for (const old of chatThreads[mode]) {
    const previous = widget('article','chat-prior');
    const prompt = widget('div','chat-prompt',old.prompt);
    prompt.dir='auto';
    const out = widget('div','results chat-output');
    render(out,mode,old.job);
    previous.append(prompt,out);
    $(mode + 'Thread').append(previous);
  }
  const currentPrompt=$(mode+'Prompt');
  currentPrompt.textContent=chatPrompts[mode] || '';
  currentPrompt.hidden=!chatPrompts[mode];
  const visible=Boolean(chatPrompts[mode] || chatThreads[mode].length || latest[mode]);
  $(mode+'Conversation').hidden=!visible;
  $(mode+'Panel').classList.toggle('chat-started',visible);
  document.querySelector(`[data-new-chat=${mode}]`).hidden=!visible;
}

function setupUnit() {
  if (!currentUnit || !current?.units?.[currentUnit]) return;
  const controls = $('unitChips');
  controls.replaceChildren();
  for (const [id, labels] of Object.entries(current.units[currentUnit])) {
    const button=widget('button','tool-chip',labels[language]); button.type='button';
    button.setAttribute('aria-pressed',String(id===selectedTool));
    button.addEventListener('click',()=>{
      if (selectedTool!==id) $('unitConsent').checked=false;
      selectedTool=id;
      setupUnit();
      $('unitText').focus({preventScroll:true});
    });
    controls.append(button);
  }
  const hints={
    feedback:tr('كل تعليق من غير بيانات شخصية في سطر. التحليل الأساسي مش بيبعت النص للـ AI.','One anonymized comment per line. Basic analysis does not send comments to AI.'),
    research:tr('كلمات بحث عامة للمراجع، من غير مفاتيح.','Public search terms for keyless research.'),
    media:tr('اكتب اسم جهة أو منطقة. هتفتح بحث عن الصفحة الرسمية، مش لستة إيميلات متخمنة.','Enter an outlet or location. You’ll get an official-contact search, not guessed email addresses.'),
  };
  $('unitHint').textContent=hints[selectedTool] || tr('المزوّد بيرجّع مسودة للمراجعة. متحطّش بيانات شخصية ولا معلومات سرية.','The provider drafts for your review. Do not enter personal or confidential information.');
  const external=selectedTool!=='feedback' && selectedTool!=='media';
  $('unitConsent').required=external;
  $('unitConsentLabel').hidden=!external;
  const stored=unitResults[currentUnit];
  if (stored) render($('unitOutput'),'unit',stored);
  else { $('unitOutput').hidden=true; $('unitOutput').replaceChildren(); }
  status('unitState',stored?.status==='running' ? tr('شغال…','Working…') : stored?.error || '',Boolean(stored?.error));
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

function scoutURL(raw, lane) {
  try {
    const u = new URL(raw);
    const host = u.hostname;
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (lane === 'patents' && host === 'patents.google.com' && u.pathname.startsWith('/patent/')) return u;
    if (lane === 'news' && host === 'news.google.com' && u.pathname.startsWith('/rss/articles/')) return u;
    if (lane === 'search' && host === 'www.bing.com' && u.pathname === '/search') return u;
    if (lane === 'web' && /^(?:[a-z0-9-]+\.)+[a-z]{2,24}$/i.test(host) && !/\.(?:local|internal|localhost|test|invalid|example|onion)$/i.test(host)) return u;
    if (lane === 'lookup' && ((host === 'patents.google.com' && u.pathname === '/') || (host === 'news.google.com' && u.pathname === '/search'))) return u;
    if (lane === 'social' && /^(?:(?:www|m|old|mbasic)\.)?(?:reddit\.com|facebook\.com|instagram\.com)$/.test(host)) return u;
  } catch {}
  return null;
}

function scoutLink(url, label) {
  const a = widget('a', '', label);
  a.href = url.href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dir = 'auto';
  return a;
}

function scoutResult(container, data) {
  if (!data?.groups) return;
  const categories = [
    ['patents', tr('براءات وحلول سابقة', 'Patents and prior art'), tr('مفيش منشورات براءات رجعت للكلمات دي. جرّب وصف تقني أقصر بالإنجليزي.', 'No patent publications matched. Try a shorter English description of the technology.')],
    ['news', tr('أخبار وتقارير', 'News and reporting'), tr('مفيش تقارير مطابقة رجعت. جرّب كلمات أبسط أو اسم المنطقة بشكل تاني.', 'No matching reports were returned. Try simpler terms or another spelling of the place.')],
    ['web', tr('شكاوى وتقارير من الويب العام', 'Public web reports and complaints'), tr('مفيش نتايج من البحث العام. المصادر اللي رجعت في الأقسام التانية لسه متاحة.', 'No general web results. Other returned sources are still shown.')],
    ['social', tr('لينكات بوستات عامة', 'Public post leads'), tr('مفيش بوستات مباشرة مطابقة رجعت من البحث. ده مش معناه إن مفيش شكاوى.', 'The search returned no matching direct posts. That does not mean there are no complaints.')],
  ];
  const refs = new Map();
  const evidence = card(tr('الأدلة الأولية', 'Source leads'));
  const stats = widget('div', 'scout-coverage');
  (data.coverage || []).forEach(s => {
    const names={Manual:tr('لينكات مضافة يدويًا','Manually added'), 'Public web':tr('Tavily: الويب العام','Tavily: public web'), 'Public social':tr('Tavily: السوشيال العام','Tavily: public social')};
    const name=names[s.source] || s.source;
    const outcomes={empty:tr('مفيش نتائج مطابقة','No matching results'), not_configured:tr('مفيش مفتاح، البحث الأساسي شغال','No key, basic search still available'), free_limit:tr('الحد المجاني مش متاح','Free allowance not available'), unavailable:tr('المصدر مش متاح','Source unavailable')};
    const value=s.status==='ok' ? String(s.count) : outcomes[s.status] || outcomes.unavailable;
    stats.append(widget('span', '', `${name}: ${value}`));
  });
  evidence.append(stats);
  for (const [key, heading, empty] of categories) {
    const lane = widget('section', 'search-lane');
    lane.append(widget('h3', '', heading));
    const results = widget('div', 'source-list');
    (data.groups[key] || []).forEach(s => {
      const url = scoutURL(s.url,key);
      if (!url) return;
      const item = widget('article', 'source');
      const label = s.title || `${s.source} · ${tr('لينك بوست ضفته بنفسك','Post link you added')}`;
      refs.set(s.id, {url,label});
      item.append(widget('p','source-kicker',`${s.id} / ${s.source}`), scoutLink(url,label));
      const detail = [s.detail,s.date].filter(Boolean).join(' · ');
      if (detail) {
        const sub = widget('p', '', detail);
        sub.dir = 'auto'; item.append(sub);
      }
      if (s.excerpt) {
        if (s.index) item.append(widget('p','hint',tr('مقتطف من فهرس', 'Excerpt indexed by') + ' ' + s.index));
        const excerpt = widget('p', '', s.excerpt);
        excerpt.dir='auto'; item.append(excerpt);
      }
      if (typeof s.place_mentioned === 'boolean') item.append(widget('p','hint',s.place_mentioned ? tr('المكان مذكور في نتيجة البحث؛ اتأكد من المصدر.', 'Place mentioned in search metadata; verify in the original.') : tr('المكان المطلوب مش مؤكد من نتيجة البحث.', 'Requested location is not confirmed by the search result.')));
      if (key==='web') item.append(widget('p','hint',tr('نتيجة بحث مبدئية. اتأكد من هوية المصدر والمحتوى قبل الاستشهاد.', 'Search lead. Check the publisher and original content before citing it.')));
      if (key==='social') item.append(widget('p','hint',s.provided ? tr('لينك ضفته بنفسك. التطبيق مقراش البوست.', 'You provided this link. The app did not read the post.') : tr('مفهرس من بحث عام. افتح البوست واتأكد منه بنفسك.', 'Indexed by public search. Open the post and check it yourself.')));
      results.append(item);
    });
    if (results.childElementCount) lane.append(results);
    else {
      note(lane, empty);
      const url = scoutURL(data.manual_search?.[key], 'lookup');
      if (url) {
        const check = widget('div','scout-links');
        check.append(scoutLink(url, key === 'patents' ? tr('افتح البحث على Google Patents', 'Search Google Patents directly') : tr('افتح البحث على Google News', 'Search Google News directly')));
        lane.append(check);
      }
    }
    if (key==='social') {
      const check = widget('div','scout-links');
      (data.searches || []).forEach(s => {
        const url = scoutURL(s.url,'search');
        if (url) check.append(scoutLink(url, `${tr('ابحث بنفسك:', 'Search manually:')} ${s.source}`));
      });
      lane.append(check);
    }
    evidence.append(lane);
  }
  if (data.assessment?.length) {
    const assessment=card(tr('تقييم الاحتياج المبدئي','Preliminary needs assessment'));
    assessment.append(widget('p','scout-method', data.method === 'ai' ? tr('مسودة AI للمراجعة','AI draft for review') : tr('تقييم أساسي من غير AI','Basic assessment without AI')));
    Object.entries(data.notes || []).forEach(([, n])=>note(assessment,n));
    const labels={signal: tr('مؤشرات على المشكلة','Signals of need'),prior_art:tr('حلول سابقة للمراجعة','Prior art to review'),gap:tr('إيه اللي لسه مش مؤكد؟','What is not established?'),next_check:tr('خطوة التحقق الميداني','Next field check')};
    for (const f of data.assessment) {
      const row=widget('section','scout-finding');
      row.append(widget('h3','',labels[f.kind] || labels.gap));
      plain(row,f.text);
      if (f.refs?.length) {
        const citations=widget('div','scout-citations');
        for (const id of f.refs) {
          const ref=refs.get(id);
          if (ref) {
            const a=scoutLink(ref.url,id);
            a.title=ref.label; citations.append(a);
          }
        }
        row.append(citations);
      }
      assessment.append(row);
    }
    container.append(assessment);
  }
  container.append(evidence);
}

function render(container, mode, job) {
  const result = job.result || {};
  container.hidden = false;
  container.replaceChildren();
  if (job.corrections?.length) {
    const corrections = widget('div','result-note');
    corrections.append(widget('strong','',tr('فهمنا المصطلحات دي بالشكل ده:', 'Interpreted these terms as:')));
    const list=widget('ul','term-list');
    job.corrections.forEach(pair=>{
      const line=widget('li');
      line.append(widget('bdi','',pair.from),document.createTextNode(tr(' ← ',' → ')),widget('bdi','',pair.to));
      list.append(line);
    });
    corrections.append(list);
    container.append(corrections);
  }
  if (job.language && job.language !== language && mode !== 'research' && (result.answer || result.assessment?.length || job.outputs?.length)) {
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
  } else if (result.results && (mode === 'research' || result.kind === 'research')) {
    sourceList(container, result.results, result.unavailable, false, true);
  } else if (mode === 'scout') {
    scoutResult(container, result.groups ? result : job.scoutEvidence);
  } else if (mode === 'unit' && result.kind === 'draft') {
    const box=card(tr('مسودة للمراجعة','Draft for review'));
    plain(box,result.answer);
    container.append(box);
  } else if (mode === 'unit' && result.kind === 'media') {
    const box=card(tr('بحث عن جهة اتصال إعلامية','Find a media contact'));
    const url=scoutURL(result.link,'search');
    note(box,tr('افتح البحث واتأكد إن صفحة التواصل تخص المؤسسة فعلًا. التطبيق مش بيأكد العنوان ومش بيبعت رسائل.', 'Open the search and verify that a contact page belongs to the outlet. The app does not verify addresses or send messages.'));
    if(url) box.append(scoutLink(url,tr('دور على الصفحة الرسمية','Search for the official page')));
    container.append(box);
  } else if ((mode === 'feedback' || result.kind === 'feedback') && result.terms) {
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

function readyText(mode) {
  return chatModes.includes(mode) ? tr('الرد جاهز فوق.', 'The reply is ready above.') : tr('النتيجة جاهزة تحت.', 'Results are ready below.');
}

function setBusy(flag) {
  jobModes.forEach(mode => { $(mode + 'Form').querySelector('button[type=submit]').disabled = flag; });
}

async function watch(id, mode, unit = null) {
  const marker = {id, mode, unit};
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
          job.status === 'done' ? readyText(mode) :
          mismatch ? tr('الطلب لسه شغال…', 'The request is still running…') : progress;
        if (mode !== 'unit' || unit === currentUnit) status(mode + 'State', message, Boolean(job.error));
      }
      const state = JSON.stringify(job);
      if (state !== snapshot) {
        if (mode === 'unit') unitResults[unit] = job;
        else latest[mode] = job;
        if (chatModes.includes(mode) && $(mode+'Conversation').hidden) chatDraw(mode);
        if (mode !== 'unit' || unit === currentUnit) render($(mode + 'Output'), mode, job);
        snapshot = state;
      }
      if (job.status !== 'running') {
        if (job.status === 'done' && chatModes.includes(mode) && !$(mode+'Panel').hidden) {
          const thread=$(mode+'Conversation');
          thread.scrollTop += $(mode+'Output').getBoundingClientRect().top - thread.getBoundingClientRect().top - 4;
        }
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 900));
    }
  } catch (ex) {
    if (active === marker && (mode !== 'unit' || unit === currentUnit)) status(mode + 'State', ex.message, true);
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
    if (chatModes.includes(mode)) {
      if (chatPrompts[mode] && latest[mode]?.result) {
        chatThreads[mode].push({prompt:chatPrompts[mode],job:latest[mode]});
        chatThreads[mode]=chatThreads[mode].slice(-5);
      }
      chatPrompts[mode]=data.text;
      $(mode + 'Text').value='';
      $(`${mode}Panel`).classList.add('chat-started');
      chatDraw(mode);
    }
    delete latest[mode];
    if (mode !== 'unit' || data.unit === currentUnit) {
      $(mode + 'Output').replaceChildren();
      $(mode + 'Output').hidden = true;
    }
    if (mode === 'feedback') $('feedbackText').value = '';
    if (mode === 'scout') $('scoutConsent').checked=false;
    if (mode === 'unit' && data.tool === 'feedback' && data.unit === currentUnit) $('unitText').value='';
    await watch(id, mode, data.unit || null);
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
      render(rendered, entry.mode, {result: entry.result, language: entry.language || 'ar', corrections:entry.corrections});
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
$('projectTool').addEventListener('change', () => { $('scoutConsent').checked=false; syncProjectTool(); });
document.querySelectorAll('[data-new-chat]').forEach(button=>button.addEventListener('click',()=>{
  const mode=button.dataset.newChat;
  if(active?.mode===mode) return;
  chatThreads[mode]=[];
  delete chatPrompts[mode]; delete latest[mode];
  $(mode+'Output').replaceChildren(); $(mode+'Output').hidden=true;
  $(mode+'Text').value=''; status(mode+'State',''); chatDraw(mode);
  $(mode+'Text').focus({preventScroll:true});
}));
$('unitForm').addEventListener('submit',ev=>{
  ev.preventDefault();
  if(!currentUnit || !selectedTool) return;
  submit('unit',{text:$('unitText').value,unit:currentUnit,tool:selectedTool,consent:$('unitConsent').checked});
});
$('scoutForm').addEventListener('submit', ev => {
  ev.preventDefault();
  submit('scout', {text: $('scoutText').value, place: $('scoutPlace').value,
    links: $('projectTool').value === 'research' ? [] : $('scoutLinks').value.split(/\r?\n/u).map(v=>v.trim()).filter(Boolean),
    focus: $('projectTool').value, use_ai: !$('scoutAI').disabled && $('scoutAI').checked, consent: $('scoutConsent').checked});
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
