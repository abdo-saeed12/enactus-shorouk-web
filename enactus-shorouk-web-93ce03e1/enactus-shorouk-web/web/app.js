'use strict';
const $ = (id) => document.getElementById(id);
const AREAS = ['home', 'projects', 'branding', 'prfr', 'presentation', 'hr'];
const MODES = [...AREAS, 'history', 'settings'];
let baseAreas = null;
const chat = {};
let current = null;
let places = [];
let language = 'ar';
try { if (localStorage.getItem('enactusLanguage') === 'en') language = 'en'; } catch {}
const tr = (ar, en) => language === 'en' ? en : ar;
const demoSeed = {
  ar: 'مثال: حضّر بوست لأول يوم للفريق في Season 2027.',
  en: 'Example: Plan an Instagram post for the first day of Season 2027.',
};
const templates = [...document.querySelectorAll('[data-en]')].map(n => [n, null, n.textContent, n.dataset.en]);
for (const attr of ['placeholder', 'aria-label']) {
  document.querySelectorAll(`[data-en-${attr}]`).forEach(n => {
    templates.push([n, attr, n.getAttribute(attr), n.getAttribute(`data-en-${attr}`)]);
  });
}

/* ---------- language ---------- */
const FRANCO = new Set(('ana enta enti enty howa heya ehna e7na 3ayez 3ayza 3awez 3awza 3ayzin 3ayzen ' +
  '3ayz ezay ezzay leh leeh msh mish mesh keda kda 3la 3ala 3shan 3ashan la2 ah ya3ni yani fe fel fi el ' +
  'al w wa aw ba2a ba3d abl hat hatly 3amel 3amla a3mel e3mel shof shoof eh aih ely elli law lo kan kont ' +
  'haga 7aga 5alas tayeb ma3lesh ya awy gdn gamed zy zay 3and 3andak 3andy men mn da dah dy di momken ' +
  'lazm tany tani kman bardu balad masry').split(' '));
const ENGLISH = new Set(('a an the and or but for with from to of in on at by is are was were be do does ' +
  'did can could should would will need want make create write give find search plan idea ideas campaign ' +
  'post content design brief interview question questions applicant applicants rubric score scores event ' +
  'events press release sponsor partner partners presentation slide slides outline story notes layout ' +
  'project projects problem problems validate validation assessment needs research source sources report ' +
  'reports summary help please how what why when where which who tell explain describe best good new our ' +
  'my we you your they it this that these those about into more less list steps step next first then also ' +
  'not no yes all any some each every per than so if because while during before after between through ' +
  'draft email message audience metric calendar visual copy slogan students student team teams build ' +
  'prepare compare improve reduce cut increase measure field survey university company fund budget ' +
  'timeline risk stakeholder community local people members president volunteer training session ' +
  'workshop social media instagram facebook linkedin page account caption hashtag english arabic egypt ' +
  'cairo academy shorouk').split(' '));

function detectLanguage(text) {
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  const tokens = text.match(/[0-9A-Za-z']+/g) || [];
  if (!tokens.length) return language;
  let franco = 0, english = 0;
  for (const token of tokens) {
    const low = token.toLowerCase();
    if (/[23579]/.test(low) || FRANCO.has(low)) franco += 1;
    else if (ENGLISH.has(low)) english += 1;
  }
  if (franco) return 'ar';
  if (english && english * 2 >= tokens.length) return 'en';
  return language;
}

function applyLanguage() {
  document.documentElement.lang = tr('ar-EG', 'en');
  document.documentElement.dir = tr('rtl', 'ltr');
  for (const [n, attr, ar, en] of templates) {
    const value = tr(ar, en);
    if (attr) n.setAttribute(attr, value); else n.textContent = value;
  }
  $('languageToggle').setAttribute('aria-label', tr('Switch to English', 'التبديل للعربي'));
  $('languageToggle').querySelectorAll('[data-code]').forEach(n => {
    if (n.dataset.code === language) n.setAttribute('aria-current', 'true');
    else n.removeAttribute('aria-current');
  });
  positionToggle();
  status('loginMessage', '');
  if (current) {
    refreshShell();
    for (const area of AREAS) { drawChat(area); renderSuggestions(area); }
    if (!$('historyPanel').hidden) history();
  }
}

function positionToggle() {
  const target = current ? $('appLanguageSlot') : $('loginLanguageSlot');
  if ($('languageToggle').parentNode !== target) target.append($('languageToggle'));
}

/* ---------- small helpers ---------- */
function widget(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function status(id, text, problem = false) {
  const node = $(id);
  if (!node) return;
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
  current = null;
  $('appView').hidden = true;
  $('loginView').hidden = false;
  for (const area of AREAS) {
    if (!$(area + 'Form')) continue;
    $(area + 'Form').reset();
    chat[area] = {tool: null, place: null, turns: [], job: null, busy: false};
    drawChat(area);
    renderSuggestions(area);
    status(area + 'State', '');
    setBusy(area, false);
  }
  $('historyList').replaceChildren();
  status('loginMessage', message);
  positionToggle();
}

/* ---------- chat shell ---------- */
function areaInfo(area) { return current.areas[area]; }
function label(node, ar, en) { node.textContent = tr(ar, en); }

function panelFor(area) {
  const panel = widget('section', 'panel chat-panel');
  panel.id = area + 'Panel';
  panel.dataset.area = area;
  panel.hidden = true;
  const atmosphere = widget('div', 'chat-atmosphere');
  atmosphere.setAttribute('aria-hidden', 'true');
  atmosphere.append(widget('i'), widget('i'), widget('i'));
  const stage = widget('div', 'chat-stage');
  const intro = widget('header', 'chat-intro');
  const kicker = widget('p', 'chat-kicker');
  kicker.append(widget('span', 'chat-star', '✳'), widget('span', '', 'TEAM WORKSPACE'));
  intro.append(kicker, widget('h1', '', ''), widget('p', '', ''));
  const conversation = widget('div', 'chat-content');
  conversation.id = area + 'Conversation';
  conversation.hidden = true;
  const thread = widget('div', 'chat-thread');
  thread.id = area + 'Thread';
  const prompt = widget('div', 'chat-prompt');
  prompt.id = area + 'Prompt';
  prompt.hidden = true;
  prompt.dir = 'auto';
  const output = widget('div', 'results chat-output');
  output.id = area + 'Output';
  output.hidden = true;
  const suggestions = widget('div', 'chat-suggestions');
  suggestions.id = area + 'Suggestions';
  suggestions.hidden = true;
  conversation.append(thread, prompt, output, suggestions);
  stage.append(intro, conversation);

  const form = widget('form', 'chat-composer');
  form.id = area + 'Form';
  const title = widget('div', 'compose-title');
  const textLabel = widget('label', '', '');
  textLabel.htmlFor = area + 'Text';
  const badge = widget('span', 'badge');
  badge.id = area + 'Badge';
  title.append(textLabel, badge);
  const textarea = widget('textarea');
  textarea.id = area + 'Text';
  textarea.rows = 3;
  textarea.maxLength = 4200;
  textarea.minLength = 2;
  textarea.required = true;
  textarea.dir = 'auto';
  const hint = widget('p', 'chat-hint');
  hint.id = area + 'Hint';
  const placeRow = widget('div', 'place-row');
  const placeToggle = widget('button', 'tool-chip place-toggle');
  placeToggle.id = area + 'PlaceToggle';
  placeToggle.type = 'button';
  const picker = widget('div', 'place-picker');
  picker.id = area + 'Place';
  picker.hidden = true;
  const govLabel = widget('label', '', '');
  const gov = widget('select');
  gov.id = area + 'Gov';
  govLabel.append(widget('span', '', ''), gov);
  const cityLabel = widget('label', '', '');
  const city = widget('select');
  city.id = area + 'City';
  cityLabel.append(widget('span', '', ''), city);
  const placeClear = widget('button', 'secondary', '');
  placeClear.id = area + 'PlaceClear';
  placeClear.type = 'button';
  picker.append(govLabel, cityLabel, placeClear);
  placeRow.append(placeToggle, picker);
  const sendRow = widget('div', 'chat-send-row');
  const photoLabel = widget('label', 'check photo-check');
  photoLabel.id = area + 'PhotoLabel';
  photoLabel.hidden = true;
  const photo = widget('input');
  photo.type = 'checkbox';
  photo.id = area + 'Photos';
  const photoText = widget('span', '', '');
  photoText.id = area + 'PhotoText';
  photoLabel.append(photo, photoText);
  const consentLabel = widget('label', 'check');
  consentLabel.id = area + 'ConsentLabel';
  const consent = widget('input');
  consent.type = 'checkbox';
  consent.id = area + 'Consent';
  const consentText = widget('span', '', '');
  consentText.id = area + 'ConsentText';
  consentLabel.append(consent, consentText);
  const send = widget('button', 'primary chat-send');
  send.type = 'submit';
  send.append(widget('span', '', tr('إرسال', 'Send')), widget('span', 'action-arrow', '←'));
  sendRow.append(photoLabel, consentLabel, send);
  const state = widget('p', 'status');
  state.id = area + 'State';
  state.setAttribute('role', 'status');
  form.append(title, textarea, hint, placeRow, sendRow, state);
  const tools = widget('div', 'chat-tools');
  tools.id = area + 'Tools';

  panel.append(atmosphere, stage, form, tools);

  form.addEventListener('submit', ev => { ev.preventDefault(); send(area); });
  textarea.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(area); }
  });
  placeToggle.addEventListener('click', () => {
    picker.hidden = !picker.hidden;
    if (!picker.hidden) gov.focus();
  });
  gov.addEventListener('change', () => { fillCities(area); setPlaceFromPicker(area); });
  city.addEventListener('change', () => setPlaceFromPicker(area));
  placeClear.addEventListener('click', () => { clearPlace(area); picker.hidden = true; });
  return panel;
}

function buildChatShell(session) {
  places = Array.isArray(session.places) ? session.places : [];
  const host = $('chatHost');
  if (host.dataset.built !== 'yes') {
    for (const area of AREAS) {
      chat[area] = {tool: null, place: null, turns: [], job: null, busy: false};
      host.append(panelFor(area));
    }
    host.dataset.built = 'yes';
  }
  for (const area of AREAS) {
    const info = current.areas[area];
    if (info && !chat[area].tool) chat[area].tool = info.tools[0].id;
    const gov = $(area + 'Gov');
    gov.replaceChildren();
    const all = widget('option', '', tr('كل المحافظات', 'All governorates'));
    all.value = '';
    gov.append(all);
    for (const item of places) {
      const option = widget('option', '', tr(item.ar, item.en));
      option.value = item.id;
      gov.append(option);
    }
    fillCities(area);
    rememberPhotos(area);
  }
  refreshShell();
}

function fillCities(area) {
  const govId = $(area + 'Gov').value;
  const city = $(area + 'City');
  city.replaceChildren();
  const gov = places.find(item => item.id === govId);
  if (!gov) {
    const all = widget('option', '', tr('كل المدن', 'All cities'));
    all.value = '';
    city.append(all);
    city.disabled = true;
    return;
  }
  city.disabled = false;
  for (const entry of gov.cities) {
    const option = widget('option', '', tr(entry.ar, entry.en));
    option.value = entry.ar;
    city.append(option);
  }
}

function setPlaceFromPicker(area) {
  const govId = $(area + 'Gov').value;
  const cityName = $(area + 'City').value;
  if (!govId || !cityName) { chat[area].place = null; refreshPlace(area); return; }
  chat[area].place = {governorate: govId, city: cityName};
  $(area + 'Place').hidden = true;
  refreshPlace(area);
}

function clearPlace(area) {
  chat[area].place = null;
  $(area + 'Gov').value = '';
  fillCities(area);
  refreshPlace(area);
}

function refreshPlace(area) {
  const toggle = $(area + 'PlaceToggle');
  const place = chat[area].place;
  const gov = place ? places.find(item => item.id === place.governorate) : null;
  const cityEntry = gov ? gov.cities.find(entry => entry.ar === place.city) : null;
  toggle.textContent = place
    ? tr(`📍 ${gov ? gov.ar : ''} / ${cityEntry ? cityEntry.ar : ''}`, `📍 ${cityEntry ? cityEntry.en : ''}, ${gov ? gov.en : ''}`)
    : tr('📍 المكان: كل مصر', '📍 Place: all of Egypt');
  toggle.setAttribute('aria-expanded', String(!$(area + 'Place').hidden));
  $(area + 'PlaceClear').textContent = tr('مسح المكان', 'Clear place');
}

function refreshShell() {
  if (!current || !$('homePanel')) return;
  $('hostLabel').textContent = current.hosted ? tr('نسخة عرض على Render', 'Render preview') : tr('على جهازك', 'On your device');
  $('historyMode').textContent = current.hosted
    ? tr('السجل المؤقت هيختفي لو الاستضافة عملت إعادة تشغيل.', 'Temporary history is lost when the service restarts.')
    : tr('بيتحفظ على جهازك بس لما تطلب حفظ الرد.', 'Stored on your device only when you ask to save a reply.');
  for (const area of AREAS) {
    const info = areaInfo(area);
    if (!info) continue;
    const panel = $(area + 'Panel');
    const intro = panel.querySelector('.chat-intro');
    intro.querySelector('h1').textContent = tr(info.ar, info.en);
    intro.querySelector('p:last-child').textContent = tr(info.intro.ar, info.intro.en);
    const title = panel.querySelector('.compose-title label');
    title.textContent = tr('ابعت رسالة للتيم', 'Message the team');
    $(area + 'Text').placeholder = tr('اكتب طلبك عادي. مثال: محتاج خطة حملة لتقليل هدر الأكل في الكلية.',
      'Write your request. Example: I need a campaign plan to cut food waste at the university.');
    $(area + 'ConsentText').textContent = tr('شلت البيانات الخاصة، وموافق أكمل.',
      'No private details. I agree to continue.');
    $(area + 'PhotoText').textContent = tr('عايز صور', 'Add photos');
    $(area + 'PlaceClear').textContent = tr('مسح المكان', 'Clear place');
    const picker = $(area + 'Place');
    const labels = picker.querySelectorAll('label > span');
    if (labels[0]) labels[0].textContent = tr('المحافظة', 'Governorate');
    if (labels[1]) labels[1].textContent = tr('المدينة أو المنطقة', 'City or area');
    const send = panel.querySelector('.chat-send span');
    if (send) send.textContent = tr('إرسال', 'Send');
    $(area + 'Badge').textContent = toolLabel(area);
    refreshPhotoCheck(area);
    const gov = $(area + 'Gov');
    if (gov.options.length && gov.options[0].value === '') gov.options[0].textContent = tr('كل المحافظات', 'All governorates');
    fillCities(area);
    refreshTools(area);
    refreshPlace(area);
    refreshHint(area);
    renderSuggestions(area);
  }
}

function refreshTools(area) {
  const info = areaInfo(area);
  const box = $(area + 'Tools');
  box.replaceChildren();
  if (!info) return;
  for (const tool of info.tools) {
    const button = widget('button', 'tool-chip', tr(tool.ar, tool.en));
    button.type = 'button';
    button.dataset.tool = tool.id;
    button.setAttribute('aria-pressed', String(tool.id === chat[area].tool));
    button.addEventListener('click', () => {
      if (tool.id === 'pdf') { exportPdf(area); return; }
      setTool(area, tool.id);
      $(area + 'Text').focus({preventScroll: true});
    });
    box.append(button);
  }
  const noKeys = current && !Object.values(current.keys || {}).some(Boolean);
  if (noKeys && !chat[area].turns.length) {
    const demo = widget('button', 'tool-chip demo-chip', tr('جرّب مثال جاهز', 'Try a ready example'));
    demo.type = 'button';
    demo.addEventListener('click', () => send(area, {demo: true, tool: 'ask', text: tr(demoSeed.ar, demoSeed.en)}));
    box.append(demo);
  }
}

function toolLabel(area) {
  const info = areaInfo(area);
  const tool = info && info.tools.find(item => item.id === chat[area].tool);
  return tool ? tr(tool.ar, tool.en) : tr('شات', 'Chat');
}

function setTool(area, tool) {
  const s = chat[area];
  if (s.tool === tool) return;
  s.tool = tool;
  $(area + 'Badge').textContent = toolLabel(area);
  refreshTools(area);
  refreshHint(area);
  refreshPhotoCheck(area);
}

function rememberPhotos(area) {
  const box = $(area + 'Photos');
  if (!box) return;
  try {
    box.checked = localStorage.getItem('enactusPhotos') === '1';
  } catch {}
  box.addEventListener('change', () => {
    try { localStorage.setItem('enactusPhotos', box.checked ? '1' : '0'); } catch {}
  });
}

function refreshPhotoCheck(area) {
  const label = $(area + 'PhotoLabel');
  if (!label) return;
  label.hidden = chat[area].tool !== 'session';
}

function refreshHint(area) {
  const info = areaInfo(area);
  if (!info) return;
  const tool = info.tools.find(item => item.id === chat[area].tool);
  const hint = tool && tool.hint ? tr(tool.hint.ar, tool.hint.en) : '';
  $(area + 'Hint').textContent = hint || tr('اكتب طلبك، أو اختار أداة من تحت.', 'Write your request, or pick a tool below.');
}

function setBusy(area, flag) {
  const s = chat[area];
  if (!s) return;
  s.busy = flag;
  const form = $(area + 'Form');
  if (!form) return;
  drawChat(area);
  form.querySelector('button[type=submit]').disabled = flag;
  $(area + 'Text').disabled = flag;
}

/* ---------- conversation ---------- */
function drawChat(area) {
  const s = chat[area];
  const thread = $(area + 'Thread');
  if (!thread) return;
  thread.replaceChildren();
  for (const turn of s.turns) {
    const wrap = widget('article', 'chat-prior');
    const prompt = widget('div', 'chat-prompt', turn.prompt);
    prompt.dir = 'auto';
    wrap.append(prompt);
    const out = widget('div', 'results chat-output');
    if (turn.job) {
      wrap.append(widget('p', 'chat-role', tr('الفريق', 'The team')));
      renderChat(out, turn.job);
    } else {
      out.hidden = true;
    }
    wrap.append(out);
    thread.append(wrap);
  }
  if (s.busy) {
    const typing = widget('div', 'chat-typing-wrap');
    const dots = widget('div', 'chat-typing');
    dots.append(widget('span'), widget('span'), widget('span'));
    typing.append(dots, widget('span', 'chat-typing-label', tr('بيكتب…', 'Writing…')));
    thread.append(typing);
  }
  const visible = s.turns.length > 0;
  $(area + 'Conversation').hidden = !visible;
  $(area + 'Panel').classList.toggle('chat-started', visible);
}

function renderSuggestions(area) {
  const box = $(area + 'Suggestions');
  if (!box) return;
  const s = chat[area];
  const job = s.job;
  box.replaceChildren();
  const chips = [];
  const result = job && job.result ? job.result : null;
  if (result) {
    for (const item of result.suggestions || []) {
      chips.push({
        text: tr(item.ar, item.en),
        run: () => {
          setTool(area, item.tool);
          if (item.text) send(area, {text: item.text, tool: item.tool});
          else { $(area + 'Text').focus({preventScroll: true}); status(area + 'State', tr('الصق الكلام اللي عايز تحلله، كل تعليق في سطر.', 'Paste what you want analysed, one comment per line.')); }
        },
      });
    }
  }
  if (!s.turns.length) { box.hidden = true; return; }
  chips.push({text: tr('PDF للسيشن', 'Session PDF'), run: () => exportPdf(area)});
  chips.push({text: tr('نسخة للطباعة', 'Print version'), run: () => printVersion(area)});
  if (job && job.status === 'done') chips.push({text: tr('احفظ في السجل', 'Save to history'), run: () => saveTurn(area)});
  chips.push({text: tr('مسار جديد', 'New chat'), run: () => newChat(area)});
  box.hidden = false;
  const title = widget('p', 'suggest-title', tr('تحب نكمّل بإيه؟', 'What next?'));
  const row = widget('div', 'suggest-row');
  for (const chip of chips) {
    const button = widget('button', 'suggestion', chip.text);
    button.type = 'button';
    button.addEventListener('click', chip.run);
    row.append(button);
  }
  box.append(title, row);
}

function newChat(area) {
  const s = chat[area];
  if (s.busy) return;
  s.turns = [];
  s.job = null;
  drawChat(area);
  renderSuggestions(area);
  status(area + 'State', '');
  $(area + 'Text').value = '';
  $(area + 'Text').focus({preventScroll: true});
}

async function send(area, opts = {}) {
  const s = chat[area];
  if (!current || s.busy) return;
  const box = $(area + 'Text');
  const text = String(opts.text != null ? opts.text : box.value).trim();
  if (text.length < 2) {
    status(area + 'State', tr('اكتب حاجتين على الأقل.', 'Write at least two characters.'), true);
    return;
  }
  const consent = $(area + 'Consent').checked;
  if (!opts.demo && !consent) {
    status(area + 'State', tr('علّم على الإقرار تحت الأول: مفيش بيانات خاصة، وموافق تكمل.', 'Tick the box first: no private details, and you agree to continue.'), true);
    $(area + 'Consent').focus();
    return;
  }
  const guess = detectLanguage(text);
  if (guess !== language) {
    language = guess;
    try { localStorage.setItem('enactusLanguage', language); } catch {}
    applyLanguage();
  }
  const tool = opts.tool || s.tool || (areaInfo(area) ? areaInfo(area).tools[0].id : 'ask');
  s.turns.push({prompt: text, job: null});
  s.job = null;
  drawChat(area);
  renderSuggestions(area);
  box.value = '';
  setBusy(area, true);
  status(area + 'State', tr('الطلب بدأ…', 'Request started…'));
  try {
    const {id} = await api('/api/jobs', {
      mode: 'chat', area, tool, text, place: s.place, consent,
      want_images: tool === 'session' && Boolean($(area + 'Photos') && $(area + 'Photos').checked),
      demo: Boolean(opts.demo),
    });
    await watch(area, id);
  } catch (ex) {
    if (current) status(area + 'State', ex.message, true);
    s.turns.pop();
    drawChat(area);
    setBusy(area, false);
  }
}

async function watch(area, id) {
  const s = chat[area];
  let snapshot = '';
  try {
    for (;;) {
      const job = await api('/api/jobs/' + id);
      job.id = id;
      const state = JSON.stringify(job);
      if (state !== snapshot) {
        s.job = job;
        s.turns[s.turns.length - 1].job = job;
        drawChat(area);
        snapshot = state;
      }
      if (job.error) { status(area + 'State', job.error, true); }
      else if (job.status === 'done') { status(area + 'State', tr('الرد جاهز فوق.', 'The reply is ready above.')); }
      else if (job.progress) { status(area + 'State', job.progress); }
      if (job.status !== 'running') break;
      await new Promise(resolve => setTimeout(resolve, 900));
    }
  } catch (ex) {
    if (current) status(area + 'State', ex.message, true);
  } finally {
    setBusy(area, false);
    renderSuggestions(area);
    if (s.job && s.job.status === 'done' && !$(area + 'Panel').hidden) {
      const conversation = $(area + 'Conversation');
      conversation.scrollIntoView({block: 'nearest', behavior: 'smooth'});
    }
  }
}

/* ---------- result rendering ---------- */
function card(title) {
  const box = widget('section', 'card');
  if (title) box.append(widget('h2', '', title));
  return box;
}
function note(box, text) { box.append(widget('p', 'result-note', text)); }
function plain(box, text) {
  const value = widget('div', 'output-text', text);
  value.dir = 'auto';
  box.append(value);
}
function details(title, text, open = false) {
  const row = widget('details', 'detail');
  const summary = widget('summary', '', title);
  summary.dir = 'auto';
  row.open = open;
  row.append(summary);
  plain(row, text);
  return row;
}

function allowedSource(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      new Set(['doi.org', 'en.wikipedia.org', 'ar.wikipedia.org']).has(parsed.hostname);
  } catch { return false; }
}

function sourceList(container, entries, unavailable = [], waiting = false, addSummary = false) {
  if (addSummary) {
    const summary = card(tr('ملخص البحث', 'Research summary'));
    plain(summary, tr(
      `البحث رجّع ${entries.length} مصدر. اقرأ المصدر الأصلي قبل ما تستشهد بيه.`,
      `The search returned ${entries.length} sources. Read the original before citing it.`
    ));
    container.append(summary);
  }
  const box = card(tr('روابط المصادر', 'Source links'));
  if (unavailable.length) note(box, tr('مقدرناش نوصل لـ ', 'Could not reach ') + unavailable.join(tr('، ', ', ')) + tr('. النتايج ممكن تكون ناقصة.', '. Results may be incomplete.'));
  if (!entries.length) note(box, waiting ? tr('البحث لسه شغال.', 'Search is still running.') : tr('مفيش روابط رجعت. جرّب كلمات أوضح.', 'No links found. Try clearer search terms.'));
  const list = widget('div', 'source-list');
  entries.forEach((r, i) => {
    if (!allowedSource(r.url)) return;
    const item = widget('article', 'source');
    const kicker = widget('div', 'source-kicker', `S${i + 1}`);
    kicker.dir = 'ltr';
    const link = widget('a', '', r.title);
    link.dir = 'auto';
    link.href = r.url;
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

function scoutURL(raw, lane) {
  try {
    const u = new URL(raw);
    const host = u.hostname;
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (lane === 'patents' && host === 'patents.google.com' && u.pathname.startsWith('/patent/')) return u;
    if (lane === 'news' && host === 'news.google.com' && u.pathname.startsWith('/rss/articles/')) return u;
    if (lane === 'search' && host === 'www.bing.com' && u.pathname === '/search') return u;
    if (lane === 'web' && /^(?:[a-z0-9-]+\.)+[a-z]{2,24}$/i.test(host) && !/\.(?:local|internal|localhost|test|invalid|example|onion)$/i.test(host)) return u;
    if (lane === 'lookup' && ((host === 'patents.google.com' && u.pathname === '/') || (host === 'news.google.com' && u.pathname === '/'))) return u;
    if (lane === 'social' && /^(?:(?:www|m|old|mbasic)\.)?(?:reddit\.com|facebook\.com|instagram\.com)$/.test(host)) return u;
  } catch {}
  return null;
}

function scoutLink(url, text) {
  const a = widget('a', '', text);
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
  for (const [key, heading, empty] of categories) {
    const lane = widget('section', 'search-lane');
    lane.append(widget('h3', '', heading));
    const results = widget('div', 'source-list');
    (data.groups[key] || []).forEach(s => {
      const url = scoutURL(s.url, key);
      if (!url) return;
      const item = widget('article', 'source');
      const text = s.title || `${s.source} · ${tr('لينك بوست ضفته بنفسك', 'Post link you added')}`;
      refs.set(s.id, {url, label: text});
      item.append(widget('p', 'source-kicker', `${s.id} / ${s.source}`), scoutLink(url, text));
      const detail = [s.detail, s.date].filter(Boolean).join(' · ');
      if (detail) { const sub = widget('p', '', detail); sub.dir = 'auto'; item.append(sub); }
      if (s.excerpt) {
        if (s.index) item.append(widget('p', 'hint', tr('مقتطف من الصفحة', 'Excerpt from the page')));
        const excerpt = widget('p', '', s.excerpt);
        excerpt.dir = 'auto';
        item.append(excerpt);
      }
      if (typeof s.place_mentioned === 'boolean') item.append(widget('p', 'hint', s.place_mentioned ? tr('المكان مذكور في نتيجة البحث؛ اتأكد من المصدر.', 'Place mentioned in search metadata; verify in the original.') : tr('المكان المطلوب مش مؤكد من نتيجة البحث.', 'Requested location is not confirmed by the search result.')));
      if (key === 'web') item.append(widget('p', 'hint', tr('نتيجة أولية. اتأكد من هوية المصدر والمحتوى قبل الاستشهاد.', 'Preliminary result. Check the publisher and original content before citing it.')));
      if (key === 'social') item.append(widget('p', 'hint', s.provided ? tr('لينك ضفته بنفسك. التطبيق مقراش البوست.', 'You provided this link. The app did not read the post.') : tr('مفهرس من بحث عام. افتح البوست واتأكد منه بنفسك.', 'Indexed by public search. Open the post and check it yourself.')));
      results.append(item);
    });
    if (results.childElementCount) lane.append(results);
    else {
      note(lane, empty);
    }
    evidence.append(lane);
  }
  if (data.assessment?.length) {
    const assessment = card(tr('تقييم الاحتياج المبدئي', 'Preliminary needs assessment'));
    assessment.append(widget('p', 'scout-method', tr('مسودة أولية للمراجعة', 'Preliminary draft for review')));
    Object.entries(data.notes || {}).forEach(([, n]) => note(assessment, n));
    const labels = {signal: tr('مؤشرات على المشكلة', 'Signals of need'), prior_art: tr('حلول سابقة للمراجعة', 'Prior art to review'), gap: tr('إيه اللي لسه مش مؤكد؟', 'What is not established?'), next_check: tr('خطوة التحقق الميداني', 'Next field check')};
    for (const finding of data.assessment) {
      const row = widget('section', 'scout-finding');
      row.append(widget('h3', '', labels[finding.kind] || labels.gap));
      plain(row, finding.text);
      if (finding.refs?.length) {
        const citations = widget('div', 'scout-citations');
        for (const id of finding.refs) {
          const ref = refs.get(id);
          if (ref) { const a = scoutLink(ref.url, id); a.title = ref.label; citations.append(a); }
        }
        if (citations.childElementCount) row.append(citations);
      }
      assessment.append(row);
    }
    container.append(assessment);
  }
  container.append(evidence);
}

function imageSection(container, images) {
  if (!images || !images.length) return;
  const box = card(tr('صور من المصادر', 'Images from the sources'));
  note(box, tr('الصور دي جاية من نتايج البحث نفسها. الصورة بتوضّح الموضوع، بس مش دليل على إن المشكلة موجودة في المكان اللي بتدور عليه.',
    'These images come from the search results themselves. An image illustrates the topic; it is not evidence that the problem exists in the place you searched.'));
  const grid = widget('div', 'image-grid');
  for (const item of images) {
    const figure = widget('figure', 'image-card');
    const img = widget('img');
    img.src = item.url;
    img.alt = item.title || tr('صورة من نتيجة بحث', 'Image from a search result');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => figure.remove());
    figure.append(img);
    const caption = widget('figcaption');
    const label = widget('span', '', item.title || item.credit || '');
    label.dir = 'auto';
    caption.append(label);
    const source = scoutURL(item.source_url, 'web');
    if (source) caption.append(scoutLink(source, tr('المصدر', 'Source')));
    else caption.append(widget('span', 'hint', tr('صورة من المصدر', 'Image from the source')));
    figure.append(caption);
    grid.append(figure);
  }
  box.append(grid);
  container.append(box);
}

function channelSection(container, channels) {
  if (!channels || !channels.length) return;
  const box = card(tr('طرق الوصول للناس', 'Ways to reach people'));
  note(box, tr('طرق مقترحة للوصول، مش بيانات تواصل. التطبيق مش بيدخل جروبات ولا بيجيب أرقام.',
    'Suggested routes only, not contact details. The app does not join groups or collect phone numbers.'));
  const list = widget('div', 'channel-list');
  for (const item of channels) {
    const row = widget('div', 'channel');
    const label = widget('span', '', tr(item.ar, item.en));
    label.dir = 'auto';
    row.append(label);
    const url = scoutURL(item.url, 'search');
    if (url) row.append(scoutLink(url, tr('ابحث', 'Search')));
    list.append(row);
  }
  box.append(list);
  container.append(box);
}

function renderChat(container, job) {
  const result = job.result || {};
  container.hidden = false;
  container.replaceChildren();
  if (job.corrections?.length) {
    const corrections = widget('div', 'result-note');
    corrections.append(widget('strong', '', tr('فهمنا المصطلحات دي بالشكل ده:', 'Interpreted these terms as:')));
    const list = widget('ul', 'term-list');
    job.corrections.forEach(pair => {
      const line = widget('li');
      line.append(widget('bdi', '', pair.from), document.createTextNode(tr(' ← ', ' → ')), widget('bdi', '', pair.to));
      list.append(line);
    });
    corrections.append(list);
    container.append(corrections);
  }
  const kind = result.kind || (result.groups ? 'scout' : result.terms ? 'feedback' : result.results ? 'research' : 'team');
  if (kind === 'scout') {
    scoutResult(container, result.groups ? result : job.scoutEvidence);
    imageSection(container, result.images);
    channelSection(container, result.channels);
  } else if (kind === 'research') {
    sourceList(container, result.results || [], result.unavailable || [], false, true);
    imageSection(container, result.images);
    channelSection(container, result.channels);
  } else if (kind === 'feedback') {
    feedbackResult(container, result);
  } else if (kind === 'draft') {
    const box = card(tr('مسودة للمراجعة', 'Draft for review'));
    plain(box, result.answer || '');
    (result.notes || []).forEach(n => note(box, n));
    container.append(box);
    channelSection(container, result.channels);
  } else if (kind === 'media') {
    const box = card(tr('بحث عن جهة اتصال إعلامية', 'Find a media contact'));
    note(box, tr('افتح البحث واتأكد إن صفحة التواصل تخص المؤسسة فعلًا. التطبيق مش بيأكد العنوان ومش بيبعت رسائل.', 'Open the search and verify that a contact page belongs to the outlet. The app does not verify addresses or send messages.'));
    const url = scoutURL(result.link, 'search');
    if (url) box.append(scoutLink(url, tr('دور على الصفحة الرسمية', 'Search for the official page')));
    container.append(box);
  } else {
    teamResult(container, result, job);
    channelSection(container, result.channels);
  }
  if (job.warning) {
    const box = card(tr('تنبيه', 'Note'));
    note(box, job.warning);
    container.append(box);
  }
  if (!container.firstChild) container.hidden = true;
}

function teamResult(container, result, job) {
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
      stage.append(widget('bdi', '', (current.agents && current.agents[p.agent]?.[0]) || p.agent),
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
      box.append(details(`${tr('خطوة', 'Step')} ${o.id} · ${(current.agents && current.agents[o.agent]?.[0]) || o.agent}${o.ok ? '' : tr(' · متكملتش', ' · Did not finish')}`, o.text, !o.ok));
    });
    container.append(box);
  }
  const sources = result.sources || job.sources;
  if (sources?.length) sourceList(container, sources);
}

function feedbackResult(container, result) {
  const box = card(tr('ملخص العينة', 'Sample summary'));
  box.append(widget('p', 'hint', tr(`عدد السطور المختلفة بعد تعديل بسيط للكلمات: ${result.count}. التكرار معناه إن الكلمة ظهرت في أكتر من سطر، مش عدد أشخاص أو شكاوى مؤكدة.`, `Distinct lines after basic text normalization: ${result.count}. Repeated words appeared in multiple lines. They do not count people or verified complaints.`)));
  if (!result.terms?.length) note(box, tr('ملقيناش كلمات مشتركة في سطرين مختلفين. ده مش معناه إن مفيش احتياجات مشتركة.', 'No words were shared by two different lines. That does not rule out shared needs.'));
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

/* ---------- PDF and print ---------- */
function documentFor(area, lang = 'en') {
  const s = chat[area];
  const info = areaInfo(area);
  const used = [];
  const turns = s.turns.filter(turn => turn.job && turn.job.result).map(turn => {
    const result = turn.job.result;
    const tool = info.tools.find(item => item.id === result.tool);
    const sources = [];
    (result.results || []).forEach(r => sources.push({title: r.title, url: r.url}));
    Object.values(result.groups || {}).forEach(list => list.forEach(r => sources.push({title: r.title || r.url, url: r.url})));
    (result.sources || []).forEach(r => sources.push({title: r.title, url: r.url}));
    const labels = lang === 'ar'
      ? {signal: 'مؤشرات على المشكلة', prior_art: 'حلول سابقة', gap: 'مش مؤكد', next_check: 'خطوة تحقق'}
      : {signal: 'Signals of need', prior_art: 'Prior art', gap: 'Not established', next_check: 'Next check'};
    const findings = (result.assessment || []).map(f => ({label: labels[f.kind] || '', text: f.text, kind: f.kind}));
    const findingsText = findings.map(f => `${f.label}: ${f.text}`).join('\n\n');
    const related = (result.results || []).length;
    const found = related
      ? tr(`البحث رجّع ${related} مصدر مرتبط بالموضوع. التفاصيل واللينكات مرقّمة تحت في الاستشهادات.`,
           `${related} sources relate to this topic. Titles and links are numbered under Citations.`)
      : '';
    if (result.tool) used.push(result.tool);
    return {
      prompt: turn.prompt,
      tool: tool ? tr(tool.ar, tool.en) : '',
      toolId: result.tool || '',
      kind: result.kind || '',
      findings,
      answer: result.answer || findingsText || found || '',
      place: result.place ? tr(places.find(g => g.id === result.place.governorate)?.ar || '', places.find(g => g.id === result.place.governorate)?.en || '') : '',
      sources: sources.slice(0, 12),
      deck: result.deck || null,
    };
  });
  let deck = null;
  for (const turn of turns) {
    if (turn.deck && turn.deck[lang]) deck = turn.deck;
  }
  const template = deck ? 'deck' : pdfTemplate(used);
  const deckText = deck ? deck[lang] : null;
  const subject = (deckText && deckText.subject)
    ? String(deckText.subject).trim()
    : (s.turns[0] && s.turns[0].prompt ? String(s.turns[0].prompt).trim() : '');
  return {
    lang,
    template,
    deck,
    subject: subject.length > 110 ? subject.slice(0, 109).replace(/[\s,،.;]+$/, '') + '…' : subject,
    title: lang === 'en' ? info.en : info.ar,
    subtitle: lang === 'en' ? 'Draft for review — not an official document' : 'مسودة للمراجعة — مش مستند رسمي',
    lede: lang === 'en'
      ? 'A summary of the session: the questions asked, the replies, and the sources behind them.'
      : 'ملخص السيشن: الأسئلة اللي اتسألت، الردود، والمصادر اللي اتبنى عليها الشغل.',
    org: 'ENACTUS SHOROUK',
    turns,
  };
}

function pdfTemplate(used) {
  const has = list => used.some(id => list.includes(id));
  if (has(['scout', 'validation', 'assessment', 'evidence'])) return 'assessment';
  if (has(['campaign', 'design', 'copy', 'calendar', 'review'])) return 'campaign';
  if (has(['outline', 'story', 'notes', 'layout', 'judges'])) return 'deck';
  return 'brief';
}

function exportPdf(area) {
  if (!documentFor(area, 'en').turns.length) {
    status(area + 'State', tr('مفيش رد تحوّله PDF لسه.', 'There is no reply to export yet.'), true);
    return;
  }
  const box = $(area + 'Suggestions');
  box.hidden = false;
  const title = widget('p', 'suggest-title', tr('الـ PDF بأي لغة؟', 'Which language for the PDF?'));
  const row = widget('div', 'suggest-row');
  for (const [code, label] of [['en', 'English'], ['ar', 'عربي']]) {
    const button = widget('button', 'suggestion', label);
    button.type = 'button';
    button.addEventListener('click', () => exportPdfIn(area, code));
    row.append(button);
  }
  const cancel = widget('button', 'suggestion', tr('إلغاء', 'Cancel'));
  cancel.type = 'button';
  cancel.addEventListener('click', () => renderSuggestions(area));
  row.append(cancel);
  box.replaceChildren(title, row);
}

async function exportPdfIn(area, lang) {
  const doc = documentFor(area, lang);
  status(area + 'State', tr('بنجهّز الـ PDF…', 'Preparing the PDF…'));
  try {
    await window.EnactusPDF.export(doc);
    status(area + 'State', tr('الـ PDF اتحمّل.', 'The PDF was downloaded.'));
  } catch (ex) {
    status(area + 'State', tr('مقدرناش نطلع الـ PDF. جرّب "نسخة للطباعة" بدالها.', 'Could not build the PDF. Try "Print version" instead.'), true);
  }
  renderSuggestions(area);
}

function printVersion(area) {
  const doc = documentFor(area);
  if (!doc.turns.length) return;
  window.EnactusPDF.print(doc);
}

/* ---------- owner settings, apart from the visitor chat ---------- */
async function loadSettings() {
  status('settingsState', tr('بنجيب الإعدادات…', 'Loading settings…'));
  try {
    renderSettings(await api('/api/settings'));
    status('settingsState', '');
  } catch (ex) { status('settingsState', ex.message, true); }
}

function applyToolSwitches(data) {
  for (const area of data.areas) {
    const target = current.areas[area.id];
    if (!target) continue;
    const on = new Set(area.tools.filter(tool => tool.enabled).map(tool => tool.id));
    target.tools = (baseAreas[area.id] ? baseAreas[area.id].tools : [])
      .filter(tool => on.has(tool.id) || tool.id === 'pdf');
    if (!target.tools.some(tool => tool.id === chat[area.id].tool) && target.tools.length) {
      chat[area.id].tool = target.tools[0].id;
    }
    refreshTools(area.id);
    refreshHint(area.id);
  }
}

function renderSettings(data) {
  const host = $('settingsAreas');
  host.replaceChildren();
  for (const area of data.areas) {
    const box = widget('section', 'settings-team');
    box.append(widget('h3', '', tr(area.ar, area.en)));
    const row = widget('div', 'settings-tools');
    for (const tool of area.tools) {
      const label = widget('label', 'check');
      const input = widget('input');
      input.type = 'checkbox';
      input.checked = tool.enabled;
      input.addEventListener('change', async () => {
        input.disabled = true;
        try {
          const next = await api('/api/settings', {area: area.id, tool: tool.id, enabled: input.checked});
          renderSettings(next);
          applyToolSwitches(next);
          status('settingsState', input.checked ? tr('الأداة اتفتحت.', 'Tool switched on.') : tr('الأداة اتقفلت.', 'Tool switched off.'));
        } catch (ex) {
          input.checked = !input.checked;
          status('settingsState', ex.message, true);
        } finally { input.disabled = false; }
      });
      label.append(input, widget('span', '', tr(tool.ar, tool.en)));
      row.append(label);
    }
    box.append(row);
    host.append(box);
  }
  const services = $('settingsServices');
  services.replaceChildren();
  const rows = [[tr('المساعد الذكي', 'The assistant'), data.services.assistant],
    [tr('البحث في الويب العام', 'Public web search'), data.services.search]];
  for (const [name, ready] of rows) {
    const line = widget('p', 'service-line');
    line.append(widget('span', '', name),
      widget('b', ready ? 'ready' : 'off', ready ? tr('متصل', 'connected') : tr('مش متصل', 'not connected')));
    services.append(line);
  }
}

/* ---------- history ---------- */
async function saveTurn(area) {
  const s = chat[area];
  if (!s.job || s.job.status !== 'done') return;
  try {
    await api('/api/history/add', {id: s.job.id});
    status(area + 'State', tr('اتحفظ في السجل.', 'Saved to history.'));
  } catch (ex) { status(area + 'State', ex.message, true); }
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
      const summary = widget('summary', '', `${entry.mode === 'chat' ? tr('شات', 'Chat') : tr('طلب', 'Request')} · ${String(entry.text || '').replace(/\s+/g, ' ').slice(0, 140)}`);
      const date = new Date(entry.at * 1000).toLocaleString(tr('ar-EG', 'en-GB'));
      const rendered = widget('div', 'results');
      detail.append(summary, widget('p', 'hint', date));
      plain(detail, entry.text || '');
      renderChat(rendered, {result: entry.result, language: entry.language || 'ar', corrections: entry.corrections, id: entry.id, status: 'done'});
      detail.append(rendered);
      list.append(detail);
    }
    status('historyState', entries.length ? '' : tr('السجل فاضي. اضغط "احفظ في السجل" بعد أي رد لو عايز ترجع له.', 'History is empty. Choose "Save to history" after a reply to find it later.'));
  } catch (ex) { if (current) status('historyState', ex.message, true); }
}

/* ---------- shell wiring ---------- */
function show(mode, scroll = true) {
  if (!MODES.includes(mode)) return;
  for (const value of MODES) {
    const panel = $(value + 'Panel');
    if (panel) panel.hidden = mode !== value;
  }
  const primary = mode === 'history' ? 'history' : mode;
  $('nav').querySelectorAll('button').forEach(b => {
    if (b.dataset.panel === primary) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (scroll) window.scrollTo(0, 0);
  if (mode === 'history') history();
  else if (mode === 'settings') loadSettings();
  else {
    const box = $(mode + 'Text');
    if (box && !chat[mode].busy) box.focus({preventScroll: true});
  }
}

function enter(session) {
  current = session;
  baseAreas = JSON.parse(JSON.stringify(session.areas || {}));
  $('loginForm').reset();
  $('loginView').hidden = true;
  $('appView').hidden = false;
  buildChatShell(session);
  positionToggle();
  show('home', false);
}

$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const button = ev.target.querySelector('button');
  button.disabled = true;
  status('loginMessage', tr('بنتأكد من الباسورد…', 'Checking your password…'));
  try { enter(await api('/api/login', {password: $('password').value})); }
  catch (ex) { status('loginMessage', ex.message, true); }
  finally { button.disabled = false; }
});
$('logout').addEventListener('click', async () => {
  try { await api('/api/logout', {}); lock(tr('خرجت من المساحة.', 'Signed out.')); }
  catch (ex) { if (current) window.alert(ex.message); }
});
$('nav').addEventListener('click', ev => {
  const button = ev.target.closest('button[data-panel]');
  if (button) show(button.dataset.panel);
});
$('settingsButton').addEventListener('click', () => show('settings'));
$('clearHistory').addEventListener('click', async () => {
  if (!window.confirm(tr('تمسح كل الطلبات المحفوظة؟ مش هتقدر ترجعهم.', 'Clear all saved requests? This cannot be undone.'))) return;
  try { await api('/api/history/clear', {}); await history(); }
  catch (ex) { status('historyState', ex.message, true); }
});
$('languageToggle').addEventListener('click', () => {
  language = language === 'ar' ? 'en' : 'ar';
  try { localStorage.setItem('enactusLanguage', language); } catch {}
  applyLanguage();
});

applyLanguage();
api('/api/session').then(enter).catch(() => {});
