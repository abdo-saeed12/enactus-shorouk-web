"""Start with: python app.py. A single-owner preview, not a public team server."""
import argparse
from collections import deque
from getpass import getpass
from hashlib import pbkdf2_hmac
from hmac import compare_digest
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
from secrets import token_hex, token_urlsafe
from threading import Lock, Thread, Timer
from time import monotonic, time
from urllib.parse import urlsplit
import webbrowser

import ai
import chat
import language_detect
import pipeline
import places
import research
import scout
import settings
import spelling
import workspace_tools
from localization import langcode, loc

ROOT = Path(__file__).resolve().parent
STATE = ROOT / '.enactus'
ASSETS = {'/': ('index.html', 'text/html'), '/app.css': ('app.css', 'text/css'),
          '/app.js': ('app.js', 'text/javascript'), '/pdf.js': ('pdf.js', 'text/javascript'),
          '/places.json': ('places.json', 'application/json'),
          '/vendor/jspdf.umd.min.js': ('vendor/jspdf.umd.min.js', 'text/javascript'),
          '/mark.svg': ('mark.svg', 'image/svg+xml'),
          '/favicon.svg': ('favicon.svg', 'image/svg+xml')}
for asset in ('playfair-display', 'ibm-plex-sans', 'ibm-plex-sans-arabic-400',
              'ibm-plex-sans-arabic-600', 'ibm-plex-sans-arabic-700'):
    rel = f'fonts/{asset}.woff2'
    ASSETS['/' + rel] = (rel, 'font/woff2')
COOKIE = 'enactus_session'
ITERATIONS = 400_000
SESSION_SECONDS = 8 * 3600
JOB_SECONDS = 3600
MAX_BODY = 75_000


def derive(password, salt):
    return pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), ITERATIONS).hex()


def credentials(hosted):
    password = os.environ.get('ENACTUS_PASSWORD', '')
    if hosted or password:
        if len(password) < 16:
            raise ValueError('Set ENACTUS_PASSWORD to at least 16 characters before starting the hosted preview.')
        salt = token_hex(16)
        return salt, derive(password, salt)
    STATE.mkdir(mode=0o700, exist_ok=True)
    target = STATE / 'password.json'
    if target.exists():
        item = json.loads(target.read_text(encoding='utf-8'))
        if not (re.fullmatch(r'[a-f0-9]{32}', item['salt']) and re.fullmatch(r'[a-f0-9]{64}', item['hash'])):
            raise ValueError('Password file is invalid. See README.md for password reset.')
        return item['salt'], item['hash']
    print('First run: choose a password of at least 12 characters. The terminal will not display it.')
    try:
        password = getpass('New password: ')
        confirm = getpass('Repeat password: ')
    except (EOFError, KeyboardInterrupt):
        raise ValueError('Password setup stopped. Run python app.py from an interactive terminal.') from None
    if password != confirm or not 12 <= len(password) <= 512:
        raise ValueError('Passwords must match and be 12 to 512 characters. Restart to try again.')
    salt = token_hex(16)
    hashed = derive(password, salt)
    with os.fdopen(os.open(target, os.O_WRONLY | os.O_EXCL | os.O_CREAT, 0o600), 'w', encoding='utf-8') as f:
        json.dump({'salt': salt, 'hash': hashed}, f)
    return salt, hashed


class App(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 24

    def __init__(self, address, origins, salt, hashed, hosted):
        super().__init__(address, Handler)
        self.origins = origins
        self.hosts = {urlsplit(origin).netloc for origin in origins}
        self.salt, self.hashed, self.hosted = salt, hashed, hosted
        self.lock = Lock()
        self.login_lock = Lock()
        self.logins = deque()
        self.sessions = {}
        self.jobs = {}
        self.history = []
        self.history_path = STATE / 'history.json'
        if not hosted:
            STATE.mkdir(mode=0o700, exist_ok=True)
            if self.history_path.exists():
                try:
                    self.history = json.loads(self.history_path.read_text(encoding='utf-8'))[-25:]
                except (OSError, ValueError, TypeError):
                    print('History file could not be read. History starts empty.')

    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(12)
        return conn, addr

    def clean(self):
        now = monotonic()
        self.sessions = {k: v for k, v in self.sessions.items() if v['expires'] > now}
        self.jobs = {k: v for k, v in self.jobs.items()
                     if v['status'] == 'running' or v['expires'] > now}

    def store_history(self, records):
        if not self.hosted:
            temp = self.history_path.with_suffix('.tmp')
            try:
                with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600),
                               'w', encoding='utf-8') as f:
                    json.dump(records, f, ensure_ascii=False)
                temp.replace(self.history_path)
            finally:
                temp.unlink(missing_ok=True)
        self.history = records

    def spawn(self, sid, mode, data):
        ident = token_urlsafe(15)
        lang = data['language']
        with self.lock:
            self.clean()
            if any(j['status'] == 'running' for j in self.jobs.values()):
                raise ValueError(loc(lang, 'فيه طلب شغال حاليًا. استنى لما يخلص وجرب تاني.', 'A request is already running. Let it finish before starting another.'))
            if len(self.jobs) >= 20:
                for old, _ in sorted(self.jobs.items(), key=lambda kv: kv[1]['expires'])[:-19]:
                    self.jobs.pop(old, None)
            self.jobs[ident] = {'sid': sid, 'mode': mode, 'language': lang, 'status': 'running', 'progress': loc(lang, 'الطلب بدأ…', 'Request started…'),
                                'corrections': data.get('corrections', []), 'original_text': data.get('original_text', data['text']),
                                'expires': monotonic() + JOB_SECONDS}
        Thread(target=self.run, args=(ident, mode, data), daemon=True).start()
        return ident

    def run(self, ident, mode, data):
        lang = data['language']
        def emit(key, value):
            with self.lock:
                self.jobs[ident][key] = value
        error = ''
        try:
            if mode == 'team':
                result = pipeline.team_run(data, emit)
            elif mode == 'research':
                emit('progress', loc(lang, 'بندور على مراجع…', 'Looking for references…'))
                result = research.search(data['text'], lang)
            elif mode == 'scout':
                result = scout.run(data, emit)
            elif mode == 'unit':
                result = workspace_tools.run(data, emit)
            elif mode == 'chat':
                result = chat.run(data, emit)
            else:
                emit('progress', loc(lang, 'بنحسب الكلمات المشتركة من غير ما نفتح أي جروب…', 'Counting repeated words locally, without opening any group…'))
                result = pipeline.feedback(data, emit)
        except ValueError as ex:
            result, error = None, str(ex)
        except Exception:
            result, error = None, loc(lang, 'محصلش اتصال سليم أو حصل خطأ غير متوقع. جرّب تاني.', 'The connection failed or an unexpected error occurred. Try again.')
        with self.lock:
            job = self.jobs[ident]
            job.update(status=('error' if error else 'done'), result=result, error=error,
                       expires=monotonic() + JOB_SECONDS, progress=(loc(lang, 'وقف', 'Stopped') if error else loc(lang, 'خلص', 'Done')))
            if not error and mode in ('team','research') and data.get('save'):
                entry = {'id': ident, 'mode': mode, 'language': lang, 'at': int(time()), 'text': data.get('original_text',data['text']), 'corrections': data.get('corrections',[]), 'result': result}
                try:
                    self.store_history((self.history + [entry])[-25:])
                except OSError:
                    job['warning'] = loc(lang, 'النتيجة جاهزة بس مقدرناش نحفظها في السجل.', 'The result is ready, but could not be saved to history.')


class Handler(BaseHTTPRequestHandler):
    server_version = 'EnactusPreview'
    sys_version = ''

    def log_message(self, fmt, *args):
        pass  # Request URLs, user inputs and secrets are not logged.

    def reply(self, status, body=b'', mime='application/json', cookie=None, extra=None):
        self.send_response(status)
        self.send_header('Content-Type', mime if mime == 'font/woff2' else mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        for name, value in (extra or {}).items():
            self.send_header(name, value)
        if not extra:
            self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https:; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        if cookie is not None:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        if self.command != 'HEAD':
            try:
                self.wfile.write(body)
            except (OSError, TimeoutError):
                pass

    def proxy_image(self):
        """Photos for the deck are fetched here so the browser can draw them on the
        slides without tripping over another site's cross-origin rules."""
        from urllib.error import HTTPError, URLError
        from urllib.parse import parse_qs, urlencode, urlsplit as split
        from urllib.request import Request, urlopen
        target = parse_qs(urlsplit(self.path).query).get('u', [''])[0]
        try:
            parts = split(target)
        except ValueError:
            return self.json(400, {'error': self.tr('اللينك مش سليم.', 'That link is not valid.')})
        host = (parts.hostname or '').lower()
        if (parts.scheme != 'https' or not host or parts.username or parts.password or parts.port
                or len(target) > 1200 or not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,24}', host)
                or host.endswith(('.local', '.internal', '.localhost', '.test', '.invalid', '.example', '.onion'))):
            return self.json(400, {'error': self.tr('اللينك مش مسموح.', 'That link is not allowed.')})
        try:
            request = Request(target, headers={'User-Agent': 'EnactusShoroukWeb/1.0', 'Accept': 'image/*'})
            with urlopen(request, timeout=12) as response:
                mime = (response.headers.get('Content-Type') or '').split(';')[0].strip().lower()
                if not mime.startswith('image/'):
                    raise ValueError('not an image')
                body = response.read(6_000_000)
        except (HTTPError, URLError, OSError, ValueError, TimeoutError):
            return self.json(502, {'error': self.tr('الصورة مجابتش.', 'The photo did not load.')})
        return self.reply(200, body, mime, extra={'Cache-Control': 'private, max-age=86400'})

    def json(self, status, item, cookie=None):
        self.reply(status, json.dumps(item, ensure_ascii=False).encode('utf-8'), cookie=cookie)

    def cookie(self, value='', age=0):
        return (f'{COOKIE}={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}' +
                ('; Secure' if self.server.hosted else ''))

    def tr(self, ar, en):
        return loc(langcode(self.headers.get('X-Enactus-Language')), ar, en)

    def check_host(self):
        if self.headers.get('Host', '').lower() in self.server.hosts:
            return True
        self.json(400, {'error': self.tr('العنوان ده مش مسموح.', 'This address is not allowed.')})
        return False

    def sid(self):
        try:
            cookie = SimpleCookie(self.headers.get('Cookie', ''))
            sid = cookie[COOKIE].value
        except (KeyError, ValueError, CookieError):
            return None
        with self.server.lock:
            self.server.clean()
            return sid if sid in self.server.sessions else None

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/healthz':
            return self.json(200, {'ok': True})
        if not self.check_host():
            return
        if path in ASSETS:
            name, mime = ASSETS[path]
            return self.reply(200, (ROOT / 'web' / name).read_bytes(), mime)
        sid = self.sid()
        if not sid:
            return self.json(401, {'error': self.tr('سجّل الدخول الأول.', 'Sign in first.')})
        if path == '/api/session':
            return self.session(sid)
        if path == '/api/img':
            return self.proxy_image()
        if path == '/api/settings':
            return self.json(200, self.settings_view())
        if path == '/api/history':
            with self.server.lock:
                result = list(reversed(self.server.history))
            return self.json(200, {'history': result})
        match = re.fullmatch(r'/api/jobs/([A-Za-z0-9_-]{20})', path)
        if match:
            with self.server.lock:
                job = self.server.jobs.get(match[1], {})
                result = {k: v for k, v in job.items() if k not in ('sid', 'expires')} if job.get('sid') == sid else None
            if result is not None:
                return self.json(200, result)
        self.json(404, {'error': self.tr('الطلب مش موجود أو انتهت مدته.', 'The request was not found or has expired.')})

    def session(self, sid, cookie=None):
        with self.server.lock:
            token = self.server.sessions.get(sid, {}).get('csrf')
        if not token:
            return self.json(401, {'error': self.tr('سجّل الدخول الأول.', 'Sign in first.')})
        try:
            keys = {key: bool(value) for key, value in ai.load_keys().items()}
        except (OSError, UnicodeError):
            keys = {}
        self.json(200, {'csrf': token, 'agents': pipeline.AGENTS, 'english_agents': pipeline.ENGLISH_AGENTS, 'keys': keys,
                        'hosted': self.server.hosted, 'areas': chat.catalog(settings.disabled()),
                        'places': places.list_all()}, cookie)

    def payload(self):
        if self.headers.get_content_type() != 'application/json' or self.headers.get('Transfer-Encoding'):
            raise ValueError(self.tr('الطلب لازم يكون JSON.', 'The request must be JSON.'))
        length = int(self.headers.get('Content-Length', '0'))
        if not 0 < length <= MAX_BODY:
            raise ValueError(self.tr('حجم الطلب غير مسموح.', 'Request too large.'))
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise ValueError(self.tr('الطلب مش بالشكل المتوقع.', 'Invalid request format.'))
        return data

    def login(self, data):
        p = data.get('password')
        if not isinstance(p, str) or not 1 <= len(p) <= 512:
            return self.json(400, {'error': self.tr('اكتب الباسورد.', 'Enter your password.')})
        if not self.server.login_lock.acquire(blocking=False):
            return self.json(429, {'error': self.tr('فيه محاولة دخول شغالة. جرّب بعد لحظة.', 'A sign-in attempt is already running. Try again in a moment.')})
        try:
            now = monotonic()
            attempts = self.server.logins
            while attempts and attempts[0] < now - 60:
                attempts.popleft()
            if len(attempts) >= 8:
                return self.json(429, {'error': self.tr('محاولات دخول كتير. استنى دقيقة وجرب تاني.', 'Too many sign-in attempts. Wait a minute and try again.')})
            prior_sid = self.sid()
            if not compare_digest(derive(p, self.server.salt), self.server.hashed):
                attempts.append(now)
                return self.json(401, {'error': self.tr('الباسورد مش صح.', 'That password is incorrect.')})
            with self.server.lock:
                self.server.clean()
                self.server.sessions.pop(prior_sid, None)
                if len(self.server.sessions) >= 16:
                    self.server.sessions.pop(next(iter(self.server.sessions)))
                sid = token_urlsafe(32)
                self.server.sessions[sid] = {'expires': now + SESSION_SECONDS, 'csrf': token_urlsafe(32)}
            return self.session(sid, self.cookie(sid, SESSION_SECONDS))
        finally:
            self.server.login_lock.release()

    def settings_view(self):
        try:
            keys = ai.load_keys()
        except (OSError, UnicodeError):
            keys = {}
        services = {'assistant': any(keys.values()),
                    'search': bool(os.environ.get('TAVILY_API_KEY', '').strip())}
        off = settings.disabled()
        areas = []
        for area, spec in chat.AREAS.items():
            label_ar, label_en = chat.AREA_LABELS[area][0], chat.AREA_LABELS[area][1]
            areas.append({'id': area, 'ar': label_ar, 'en': label_en,
                          'tools': [{'id': tool, 'ar': chat.TOOL_LABELS[tool][0],
                                     'en': chat.TOOL_LABELS[tool][1],
                                     'enabled': tool not in set(off.get(area, []))}
                                    for tool in spec['tools']]})
        return {'areas': areas, 'services': services}

    def save_history_entry(self, sid, data):
        """Save one finished chat turn, only when the operator asks for it."""
        ident = data.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]{20}', ident):
            return self.json(400, {'error': self.tr('الطلب مش معروف.', 'Unknown request.')})
        with self.server.lock:
            job = self.server.jobs.get(ident)
            if not job or job.get('sid') != sid:
                return self.json(404, {'error': self.tr('الطلب مش موجود أو انتهت مدته.', 'The request was not found or has expired.')})
            if job.get('status') != 'done' or not job.get('result'):
                return self.json(409, {'error': self.tr('مفيش نتيجة تتحفظ.', 'There is no result to save.')})
            if any(entry.get('id') == ident for entry in self.server.history):
                return self.json(200, {'ok': True})
            entry = {'id': ident, 'mode': job.get('mode'), 'language': job.get('language'),
                     'at': int(time()), 'text': job.get('original_text', ''),
                     'corrections': job.get('corrections', []), 'result': job['result']}
            try:
                self.server.store_history((self.server.history + [entry])[-25:])
            except OSError:
                return self.json(500, {'error': self.tr('مقدرناش نحفظ في السجل.', 'Could not save to history.')})
        return self.json(200, {'ok': True})

    def do_POST(self):
        if not self.check_host():
            return
        if self.headers.get('Origin') not in self.server.origins:
            return self.json(403, {'error': self.tr('افتح الصفحة من عنوان التطبيق نفسه.', 'Open the page from the app address.')})
        path = urlsplit(self.path).path
        try:
            data = self.payload()
        except (ValueError, OSError):
            return self.json(400, {'error': self.tr('الطلب مش بالشكل المتوقع أو حجمه كبير.', 'Invalid request format or size.')})
        if path == '/api/login':
            return self.login(data)
        sid = self.sid()
        if not sid:
            return self.json(401, {'error': self.tr('سجّل الدخول الأول.', 'Sign in first.')})
        with self.server.lock:
            token = self.server.sessions.get(sid, {}).get('csrf', '')
        if not token or self.headers.get('X-CSRF-Token') != token:
            return self.json(403, {'error': self.tr('حدّث الصفحة وجرب تاني.', 'Refresh the page and try again.')})
        if path == '/api/logout':
            with self.server.lock:
                self.server.sessions.pop(sid, None)
            return self.json(200, {'ok': True}, self.cookie())
        if path == '/api/history/clear':
            with self.server.lock:
                if any(j['status'] == 'running' for j in self.server.jobs.values()):
                    return self.json(409, {'error': self.tr('استنى الطلب الحالي يخلص قبل ما تمسح السجل.', 'Wait for the current request to finish before clearing history.')})
                try:
                    self.server.store_history([])
                except OSError:
                    return self.json(500, {'error': self.tr('مقدرناش نمسح السجل.', 'Could not clear history.')})
            return self.json(200, {'ok': True})
        if path == '/api/history/add':
            return self.save_history_entry(sid, data)
        if path == '/api/settings':
            area, tool, enabled = data.get('area'), data.get('tool'), data.get('enabled')
            if not isinstance(area, str) or not isinstance(tool, str) or not isinstance(enabled, bool):
                return self.json(400, {'error': self.tr('الإعداد مش مكتمل.', 'Incomplete setting.')})
            try:
                settings.set_enabled(area, tool, enabled)
            except ValueError:
                return self.json(400, {'error': self.tr('الأداة مش معروفة.', 'Unknown tool.')})
            return self.json(200, self.settings_view())
        if path != '/api/jobs':
            return self.json(404, {'error': self.tr('العنوان مش موجود.', 'Address not found.')})
        try:
            mode, params = validate(data, langcode(self.headers.get('X-Enactus-Language')))
            ident = self.server.spawn(sid, mode, params)
        except ValueError as ex:
            return self.json(400, {'error': str(ex)})
        return self.json(202, {'id': ident})


def validate(data, lang='ar'):
    mode = data.get('mode')
    bounds = {'team': 4200, 'feedback': 10000, 'research': 180, 'scout': 260, 'unit': 4200, 'chat': 4200}
    if not isinstance(mode, str) or mode not in bounds:
        raise ValueError(loc(lang, 'اختار نوع الطلب.', 'Choose a request type.'))
    text = data.get('text')
    if not isinstance(text, str) or not 2 <= len(text.strip()) <= bounds[mode]:
        raise ValueError(loc(lang, f'اكتب من حرفين لحد {bounds[mode]} حرف.', f'Use 2 to {bounds[mode]} characters.'))
    text.encode('utf-8')
    params = {'text': text.strip(), 'language': lang, 'save': data.get('save') is True}
    if mode == 'chat':
        area = data.get('area')
        if not isinstance(area, str) or area not in chat.AREAS:
            raise ValueError(loc(lang, 'اختار تيم من القايمة.', 'Choose one of the team areas.'))
        tools = chat.AREAS[area]['tools']
        demo = data.get('demo') is True
        tool = 'ask' if demo else (data.get('tool') or tools[0])
        if not demo and (not isinstance(tool, str) or tool not in tools):
            raise ValueError(loc(lang, 'اختار أداة من القايمة.', 'Choose one of the tools.'))
        raw_place = data.get('place')
        place = places.normalize(raw_place)
        if raw_place not in (None, '', {}) and place is None:
            raise ValueError(loc(lang, 'اختار محافظة ومدينة من الليستة، أو سيب المكان فاضي.',
                                 'Pick a governorate and city from the list, or leave the place empty.'))
        demo = data.get('demo') is True
        if tool != 'media' and not demo and data.get('consent') is not True:
            raise ValueError(loc(lang, 'أكّد إن الطلب من غير بيانات شخصية وإنك موافق يتبعت لمزوّدي البحث والذكاء الاصطناعي.',
                                 'Confirm the request has no personal details and you agree to send it to the search and AI providers.'))
        if tool in ('scout', 'validation', 'assessment') and re.search(
                r'https?://|@|(?:\d[ .+()-]*){7,}', text + ' ' + (place['ar'] if place else ''), re.I):
            raise ValueError(loc(lang, 'اكتب موضوع عام من غير لينكات أو حسابات أو أرقام شخصية في البحث.',
                                 'Enter a general topic without links, handles or personal numbers in your search terms.'))
        if tool in settings.disabled(area):
            raise ValueError(loc(lang, 'الأداة دي مقفولة من إعدادات المساحة.', 'That tool is switched off in the workspace settings.'))
        params.update(area=area, tool=tool, place=place, demo=demo, save=False,
                      want_images=data.get('want_images') is True,
                      disabled=settings.disabled(area))
    if mode == 'team':
        agent, query = data.get('agent', 'auto'), data.get('query', '')
        if not isinstance(agent, str) or (agent != 'auto' and agent not in pipeline.AGENTS):
            raise ValueError(loc(lang, 'اختار تخصص من الليستة.', 'Choose a team role from the list.'))
        if not isinstance(query, str) or len(query) > 180:
            raise ValueError(loc(lang, 'خلّي كلمات البحث أقل من 181 حرف.', 'Use no more than 180 characters for the search.'))
        query.encode('utf-8')
        demo = data.get('demo') is True
        if not demo and data.get('consent') is not True:
            raise ValueError(loc(lang, 'أكّد إن الطلب مفيهوش بيانات شخصية وإنك موافق يتبعت لمزوّدي الذكاء الاصطناعي.', 'Confirm that personal information was removed and you agree to send the request to the AI providers.'))
        params.update(agent=agent, query=query.strip(), demo=demo)
    if mode == 'feedback':
        params['use_ai'] = data.get('use_ai') is True
        if params['use_ai'] and data.get('consent') is not True:
            raise ValueError(loc(lang, 'أكّد إنك شلت البيانات الشخصية وإنك موافق يتبعت النص لـ Gemini.', 'Confirm that personal information was removed and you agree to send the text to Gemini.'))
    if mode == 'unit':
        unit,tool=data.get('unit'),data.get('tool')
        if not workspace_tools.valid(unit,tool):
            raise ValueError(loc(lang,'اختار أداة من التيم.','Choose one of the team tools.'))
        if tool not in ('feedback','media') and data.get('consent') is not True:
            raise ValueError(loc(lang,'أكّد إن الطلب من غير بيانات شخصية وإنك موافق يتبعت للمزوّد.','Confirm the request has no personal data and can be sent to the provider.'))
        params.update(unit=unit,tool=tool,save=False)
    if mode == 'scout':
        focus=data.get('focus','scout')
        if focus not in ('scout','research','validation','assessment'):
            raise ValueError(loc(lang,'اختار أداة مشاريع من الليستة.','Choose a project tool from the list.'))
        place, links = data.get('place', ''), data.get('links', [])
        if not isinstance(place,str) or len(place)>80 or not isinstance(links,list) or len(links)>5:
            raise ValueError(loc(lang, 'اكتب مدينة أو بلد، وبالكتير ٥ لينكات.', 'Use a city or country and up to five links.'))
        for entry in links:
            if not isinstance(entry,str) or len(entry)>1600 or not any(scout.post_url(entry,p) for p in scout.PLATFORMS):
                raise ValueError(loc(lang, 'استخدم لينك بوست مباشر من Facebook أو Instagram أو Reddit.',
                                     'Use direct post links from Facebook, Instagram or Reddit.'))
        place.encode('utf-8')
        if re.search(r'https?://|@|(?:\d[ .+()-]*){7,}', text+' '+place, re.I):
            raise ValueError(loc(lang, 'اكتب موضوع عام من غير لينكات أو حسابات أو أرقام شخصية في البحث.',
                                 'Enter a general topic without links, handles or personal numbers in your search terms.'))
        if data.get('consent') is not True:
            raise ValueError(loc(lang, 'أكّد إن الموضوع من غير بيانات شخصية أو سرية قبل البحث.',
                                 'Confirm the topic contains no personal or confidential information before searching.'))
        params.update(place=place.strip(),links=links,use_ai=data.get('use_ai') is True,focus=focus,save=False)
    # Keep group comments and the material pasted into the HR feedback tool unchanged.
    if mode != 'feedback' and not (mode == 'unit' and params.get('tool') == 'feedback') and not (
            mode == 'chat' and params.get('tool') == 'feedback'):
        params['original_text'] = params['text']
        params['text'], corrections = spelling.correct(params['text'])
        if mode == 'team' and params.get('query'):
            params['query'], query_hints = spelling.correct(params['query'])
            corrections = (corrections + [item for item in query_hints if item not in corrections])[:10]
        params['corrections'] = corrections
    # The reply follows the language the operator actually wrote in; Arabic stays the default.
    if mode == 'chat' and params.get('tool') != 'feedback':
        params['language'] = language_detect.detect(params['text'], lang)
    return mode, params


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser', action='store_true')
    parser.add_argument('--port', type=int, default=8000)
    args = parser.parse_args()
    hosted = bool(os.environ.get('RENDER_EXTERNAL_URL'))
    try:
        salt, hashed = credentials(hosted)
        if hosted:
            origin = os.environ['RENDER_EXTERNAL_URL'].rstrip('/')
            if not re.fullmatch(r'https://[a-z0-9][a-z0-9.-]*\.onrender\.com', origin):
                raise ValueError('Unexpected Render URL. Use the default onrender.com HTTPS address.')
            address = ('0.0.0.0', int(os.environ.get('PORT', '10000')))
            origins = {origin}
        else:
            address = ('127.0.0.1', args.port)
            origin = f'http://127.0.0.1:{args.port}'
            origins = {origin, f'http://localhost:{args.port}'}
        settings.load()
        with App(address, origins, salt, hashed, hosted) as server:
            print(f'Enactus Shorouk • {origin}', flush=True)
            if not hosted and not args.no_browser:
                timer = Timer(0.25, webbrowser.open, (origin,))
                timer.daemon = True
                timer.start()
            server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')
    except (ValueError, OSError, KeyError) as ex:
        print(f'Could not start: {ex}')
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
