"""One chat surface for every team: tools, next-step suggestions, places and source images.

The browser sends one request per chat message. This module decides which existing
pipeline answers it, then adds the things that make it feel like one conversation:
the place that was picked, images that sources actually returned, ways to reach
people, and the next steps offered as chat choices.
"""
import re
from urllib.parse import urlencode, urlsplit

import ai
import pipeline
import places
import images
import research
import scout
import session_deck
import workspace_tools
from localization import loc

AREAS = {
    'home': {'role': 'general', 'tools': ('ask', 'session', 'scout', 'research', 'feedback', 'translate')},
    'projects': {'role': 'projects',
                 'tools': ('session', 'scout', 'validation', 'assessment', 'compare', 'evidence',
                           'research', 'feedback', 'translate')},
    'branding': {'role': 'branding',
                 'tools': ('ask', 'session', 'campaign', 'design', 'copy', 'review', 'calendar',
                           'scout', 'research', 'feedback', 'translate')},
    'prfr': {'role': 'partners',
             'tools': ('ask', 'session', 'press', 'sponsor', 'outreach', 'budget', 'event', 'media',
                       'scout', 'research', 'feedback', 'translate')},
    'presentation': {'role': 'presentation',
                     'tools': ('ask', 'session', 'outline', 'story', 'judges', 'notes', 'layout',
                               'scout', 'research', 'feedback', 'translate')},
    'hr': {'role': 'hr',
           'tools': ('ask', 'session', 'interview', 'rubric', 'roles', 'onboarding',
                     'scout', 'research', 'feedback', 'translate')},
}

AREA_LABELS = {
    'home': ('الرئيسية', 'Home',
             'اسأل الفريق أي حاجة، أو اختار أداة من تحت.',
             'Ask the team anything, or pick a tool below.'),
    'projects': ('إدارة المشاريع', 'Project Management',
                 'ابحث عن مشكلة، قيّم الاحتياج، أو خطّط خطوات التحقق.',
                 'Find a problem, assess the need, or plan field checks.'),
    'branding': ('البراندينج', 'Branding',
                 'حملات، تصميم، كابشن، وتقويم محتوى، كله في الشات.',
                 'Campaigns, design briefs, captions and calendars, all in chat.'),
    'prfr': ('العلاقات العامة والتمويل', 'PR & FR',
             'بيانات صحفية، عروض رعاة، وإعلانات، في الشات.',
             'Press releases, sponsor pitches and announcements in chat.'),
    'presentation': ('العروض', 'Presentation',
                     'أوتلاين، قصة، ملاحظات متحدث، وهيكل بصري.',
                     'Outline, story, speaker notes and visual structure.'),
    'hr': ('الموارد البشرية', 'HR',
           'أسئلة مقابلات، روبريك، وأدوار، والقرار النهائي بشري.',
           'Interview questions, rubrics and roles, with human decisions.'),
}

TOOL_LABELS = {
    'ask': ('اسأل الفريق', 'Ask the team'),
    'session': ('ملف سيشن كامل', 'Full session deck'),
    'scout': ('استكشاف المشاريع', 'Project Scout'),
    'validation': ('التحقق من المشكلة', 'Problem validation'),
    'assessment': ('تقييم الاحتياج', 'Needs assessment'),
    'research': ('بحث ومراجع', 'Research'),
    'feedback': ('تحليل كلام الناس', 'Comment analysis'),
    'campaign': ('أفكار حملات', 'Campaign ideas'),
    'design': ('ملخص تصميم', 'Design brief'),
    'copy': ('توجيه بصري وكتابة', 'Visual direction and copy'),
    'review': ('مراجعة محتوى', 'Content review'),
    'calendar': ('تقويم محتوى', 'Content calendar'),
    'press': ('بيان صحفي', 'Press release'),
    'sponsor': ('عرض للرعاة', 'Sponsor pitch'),
    'event': ('إعلان حدث', 'Event announcement'),
    'outreach': ('رسالة تواصل', 'Outreach message'),
    'budget': ('مسودة ميزانية', 'Budget draft'),
    'media': ('بحث عن جهات إعلامية', 'Media outlet research'),
    'outline': ('أوتلاين للسلايدز', 'Slide outline'),
    'story': ('تسلسل القصة', 'Story flow'),
    'notes': ('ملاحظات المتحدث', 'Speaker notes'),
    'judges': ('أسئلة التحكيم', 'Judge questions'),
    'layout': ('هيكل بصري', 'Visual structure'),
    'compare': ('مقارنة حلول', 'Compare options'),
    'evidence': ('سجل أدلة', 'Evidence log'),
    'translate': ('ترجمة', 'Translate'),
    'interview': ('أسئلة انترفيو', 'Interview questions'),
    'rubric': ('روبريك تقييم', 'Evaluation rubric'),
    'roles': ('وصف أدوار', 'Role descriptions'),
    'onboarding': ('خطة الانضمام', 'Onboarding plan'),
    'pdf': ('PDF للسيشن', 'Session PDF'),
    'place': ('اختار مكان', 'Pick a place'),
    'new': ('مسار جديد', 'New chat'),
}

TOOL_HINTS = {
    'ask': ('اكتب طلبك عادي، الفريق هيرتّب الشغل بنفسه.', 'Type your request, the team will organise the work.'),
    'session': ('اكتب موضوع السيشن. هنعمل بحث حقيقي، نجيب ١٠–١٥ مصدر، نستخرج الأرقام والأمثلة، ونكتب ملف ١٢–١٦ سلايد.',
                 'Type the session topic. We search for real, keep 10 to 15 sources, pull the numbers and examples, and write a 12 to 16 slide deck.'),
    'scout': ('وصف المشكلة والمدينة، وهنرجّعلك أدلة ومصادر وصور توثّق الموضوع.', 'Describe the problem and the city. You get evidence, sources and images that document it.'),
    'validation': ('نفس البحث، بس بيركّز على إزاي تتأكد إن المشكلة حقيقية.', 'Same search, focused on how to check whether the problem is real.'),
    'assessment': ('نفس البحث، بس بيركّز على مين بيتأثر وقد إيه.', 'Same search, focused on who is affected and how much.'),
    'research': ('مراجع وخلفية عامة تفتحها وتقراها بنفسك.', 'References and background you can open and read yourself.'),
    'feedback': ('الصق تعليقات الناس، كل تعليق في سطر، من غير أسامي.', 'Paste comments, one per line, without names.'),
    'campaign': ('فكرة حملة، الجمهور، والهدف، ومقياس نجاح.', 'Campaign idea, audience, objective and a success measure.'),
    'design': ('بريف للمصمم: مقاس، ترتيب، ألوان، ومخرجات.', 'A designer brief: format, hierarchy, palette and deliverables.'),
    'copy': ('توجيه بصري وكابشن مسودة.', 'Visual direction and a draft caption.'),
    'review': ('الصق البوست أو الكابشن، وهنرجّعلك نقده ونسخة أحسن.', 'Paste the post or caption, get a critique and a better version.'),
    'calendar': ('تقويم نشر بالتاريخ والشكل والمسؤول.', 'A posting calendar with date, format and owner.'),
    'press': ('بيان صحفي بمساحات فاضية للحاجات اللي لسه مش معروفة.', 'A press release with placeholders for what is still unknown.'),
    'sponsor': ('عرض قصير للراعي، من غير وعود مالية.', 'A short sponsor pitch, with no promises.'),
    'event': ('إعلان حدث، واللوجستيات الناقصة متحددة بوضوح.', 'Event announcement with missing logistics marked.'),
    'outreach': ('رسالة قصيرة لشريك أو محل، بطلب واحد وخطوة واضحة.', 'A short message to a partner or shop, one ask and one next step.'),
    'budget': ('جدول بنود وتكاليف، والأسعار اللي لسه محتاجة عرض سعر.', 'A budget table, with the prices that still need a real quote.'),
    'media': ('بحث عن صفحات التواصل الرسمية، من غير إيميلات متخمنة.', 'Find official contact pages, never guessed emails.'),
    'outline': ('سلايد بسلايد، فكرة واحدة لكل سلايد.', 'Slide by slide, one idea each.'),
    'story': ('تسلسل من المشكلة للدليل للحل.', 'A flow from problem to evidence to action.'),
    'notes': ('كلام المتحدث والتوقيت.', 'What the speaker says and the pacing.'),
    'judges': ('أسئلة لجنة التحكيم المتوقعة وإجابة قصيرة لكل واحدة.', 'The questions judges will ask, with a short answer for each.'),
    'layout': ('ترتيب بصري وأنواع الرسوم.', 'Visual hierarchy and chart types.'),
    'compare': ('قارن حلول على الاحتياج والتكلفة والوقت والمخاطر.', 'Compare options on need, cost, time and risk.'),
    'evidence': ('حوّل اللي عندك لجدول أدلة: الادعاء، الدليل، المصدر، واللي ناقص.', 'Turn what you have into an evidence table: claim, evidence, source, gaps.'),
    'translate': ('الصق النص، وهنترجمه عربي ↔ إنجليزي مع الحفاظ على الأرقام والأسامي.', 'Paste text to translate between Arabic and English, keeping numbers and names.'),
    'interview': ('أسئلة متساوية لكل المتقدمين، بمعايير تقييم.', 'The same questions for every applicant, with scoring anchors.'),
    'rubric': ('معايير وتقييم، والدليل الناقص مش درجة سالبة.', 'Criteria and anchors; missing evidence is not a negative score.'),
    'roles': ('مهام الدور والوقت المتوقع، لو متوفر.', 'Role purpose and time expectations when supplied.'),
    'onboarding': ('أول أسبوع، بمسؤول لكل خطوة.', 'Week one, with an owner for each step.'),
}

# The next step offered after each tool, so one answer opens a new branch.
NEXT = {
    'home': {'ask': 'scout'},
    'projects': {'scout': 'assessment', 'assessment': 'validation', 'validation': 'scout'},
    'branding': {'campaign': 'design', 'design': 'copy', 'copy': 'calendar', 'calendar': 'campaign'},
    'prfr': {'press': 'sponsor', 'sponsor': 'event', 'event': 'media', 'media': 'press'},
    'presentation': {'outline': 'story', 'story': 'notes', 'notes': 'layout', 'layout': 'outline'},
    'hr': {'interview': 'rubric', 'rubric': 'roles', 'roles': 'onboarding', 'onboarding': 'interview'},
}

CHANNELS = (
    ('جروبات ومجتمعات محلية على فيسبوك', 'Local Facebook groups and communities', 'فيسبوك جروب'),
    ('الجامعات والكليات ومراكز الشباب القريبة', 'Nearby universities, colleges and youth centres', 'جامعة مركز شباب'),
    ('الجمعيات الأهلية ومبادرات الحي', 'Local associations and neighbourhood initiatives', 'جمعية أهلية مبادرة'),
    ('أصحاب المحلات والمشروعات الصغيرة', 'Shops and small business owners', 'محل مشروع صغير'),
)


def has_key():
    try:
        return any(ai.load_keys().values())
    except (OSError, UnicodeError):
        return False


def catalog(disabled=None):
    """What the browser needs to draw the chat shell, in both languages."""
    areas = {}
    for area, spec in AREAS.items():
        ar, en, intro_ar, intro_en = AREA_LABELS[area]
        tools = []
        off = set((disabled or {}).get(area, []))
        for tid in (*spec['tools'], 'pdf'):
            if tid in off:
                continue
            label_ar, label_en = TOOL_LABELS[tid]
            hint_ar, hint_en = TOOL_HINTS.get(tid, ('', ''))
            tools.append({'id': tid, 'ar': label_ar, 'en': label_en,
                          'hint': {'ar': hint_ar, 'en': hint_en}})
        areas[area] = {'ar': ar, 'en': en, 'intro': {'ar': intro_ar, 'en': intro_en}, 'tools': tools}
    return areas


def public_image(url):
    try:
        parts = urlsplit(url)
        host = parts.hostname or ''
        if parts.scheme != 'https' or parts.username or parts.password or parts.port or len(url) > 1200:
            return ''
        if not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,24}', host, re.I):
            return ''
        if host.endswith(('.local', '.internal', '.localhost', '.test', '.invalid', '.example', '.onion')):
            return ''
        return url
    except (TypeError, ValueError):
        return ''


def images_for(result):
    """Only images the sources actually returned. Nothing is generated or guessed."""
    items = []
    for row in result.get('results') or []:
        if isinstance(row, dict) and row.get('image'):
            items.append({'url': row['image'], 'title': row.get('title', ''),
                          'source_url': row.get('url', ''), 'credit': row.get('source', '')})
    for row in result.get('images') or []:
        if isinstance(row, dict) and row.get('url'):
            items.append({'url': row['url'], 'title': row.get('title', ''),
                          'source_url': row.get('source_url', ''), 'credit': row.get('credit', '')})
    out, seen = [], set()
    for item in items:
        url = public_image(item['url'])
        if not url or url in seen:
            continue
        seen.add(url)
        out.append({**item, 'url': url})
        if len(out) >= 6:
            break
    return out


def channels(text, place, lang):
    """Ways to reach people in the chosen place. Leads, never contact details."""
    if not place:
        return []
    rows = []
    for ar, en, hint in CHANNELS:
        query = ' '.join(part for part in (text[:60], place, hint) if part)
        rows.append({'ar': ar, 'en': en,
                     'note': loc(lang, 'طريقة للوصول، مش بيانات تواصل.',
                                 'A way to reach people, not contact details.'),
                     'url': 'https://www.bing.com/search?' + urlencode({'q': query})})
    return rows


def suggestions(area, tool, text, lang):
    """The next steps, as chat choices. Each one opens a new branch of the conversation."""
    picks = []

    def add(tid, prompt=None, kind='send'):
        if tid == tool or any(item['tool'] == tid for item in picks):
            return
        ar, en = TOOL_LABELS[tid]
        picks.append({'tool': tid, 'kind': kind, 'ar': ar, 'en': en,
                      'text': text if prompt is None else prompt})

    next_tool = NEXT.get(area, {}).get(tool)
    if next_tool:
        add(next_tool)
    if tool in ('scout', 'validation'):
        add('assessment')
    elif tool == 'assessment':
        add('validation')
    else:
        add('scout')
    add('research')
    add('feedback', prompt='')
    if 'ask' in AREAS[area]['tools']:
        add('ask')
    return picks[:4]


def translate(text, lang, emit):
    emit('progress', loc(lang, 'بنترجم النص…', 'Translating…'))
    team = ai.Team(language=lang)
    if not team.has_key():
        raise ValueError(loc(lang, 'الترجمة محتاجة إعداد من صاحب المساحة.', 'Translation needs the workspace owner to finish setup.'))
    answer = team.ask('general',
        'You are a careful translator for an Enactus student team. Translate the operator text. '
        'Arabic becomes natural English, English becomes clear Egyptian Arabic. Keep every number, name, '
        'link, term and line break exactly as given. Do not add, explain, summarise or comment. '
        'If a term has an established English form (Enactus, SDG, Project Report), keep it. Output the '
        'translation only.', text)
    if not answer.strip():
        raise ValueError(loc(lang, 'مفيش ترجمة رجعت. جرّب تاني.', 'No translation came back. Try again.'))
    return {'kind': 'draft', 'answer': answer[:15000]}


def run(data, emit):
    lang = data['language']
    area, tool, text = data['area'], data['tool'], data['text']
    place = places.label(data.get('place'), lang)

    if data.get('demo'):
        result = pipeline.team_run({'text': text, 'language': lang, 'query': '',
                                    'demo': True, 'agent': 'auto'}, emit)
        result['kind'] = 'team'
    elif tool in ('scout', 'validation', 'assessment', 'research'):
        focus = tool if tool in ('validation', 'assessment', 'research') else 'scout'
        result = scout.run({'language': lang, 'text': text, 'place': place, 'focus': focus,
                            'links': [], 'use_ai': has_key()}, emit)
        result.setdefault('kind', 'scout')
    elif tool == 'session':
        result = session_deck.build({'language': lang, 'text': text,
                                     'want_images': data.get('want_images') is True}, emit)
    elif tool == 'feedback':
        result = pipeline.feedback({'text': text, 'use_ai': has_key(), 'language': lang}, emit)
        result['kind'] = 'feedback'
    elif area in ('home', 'projects'):
        result = pipeline.team_run({'text': text, 'language': lang, 'query': '',
                                    'demo': data.get('demo') is True,
                                    'agent': 'auto' if area == 'home' else AREAS[area]['role']}, emit)
        result['kind'] = 'team'
    else:
        result = workspace_tools.run({'unit': area, 'tool': tool, 'language': lang, 'text': text}, emit)
        result['kind'] = result.get('kind', 'draft')

    result['area'] = area
    result['tool'] = tool
    result['place'] = data.get('place') or None
    result['images'] = images_for(result)
    if len(result['images']) < 3 and tool != 'feedback':
        # Illustrative images that a public source actually holds; never generated.
        for item in research.commons(' '.join(part for part in (' '.join(text.split()[:8]), place) if part), lang):
            if len(result['images']) >= 6:
                break
            if item['url'] not in {existing['url'] for existing in result['images']}:
                result['images'].append(item)
        if len(result['images']) < 3:
            # One freely licensed photo that matches the request, credited where it is shown.
            for item in images.search(' '.join(text.split()[:6]), 4):
                if len(result['images']) >= 6:
                    break
                if item['url'] not in {existing['url'] for existing in result['images']}:
                    result['images'].append({'url': item['url'], 'title': item['title'],
                                             'source_url': item['page_url'],
                                             'credit': images.credit(item)})
    result['channels'] = channels(text, place, lang)
    off = set(data.get('disabled') or [])
    result['suggestions'] = [item for item in suggestions(area, tool, text, lang)
                             if item['tool'] not in off]
    return result
