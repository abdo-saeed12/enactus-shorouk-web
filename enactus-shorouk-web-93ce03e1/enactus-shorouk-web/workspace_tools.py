"""Starter tools for team workspaces. Outputs are private drafts, never actions."""
from urllib.parse import urlencode

import ai
import pipeline
import research
from localization import loc


UNITS = {
    'branding': ('branding', {
        'ask': ('سؤال للتيم','Ask the team','Answer the operator request in your role. Be specific and practical, mark what still needs confirmation, and never invent facts, numbers, names or commitments.'),
        'campaign': ('أفكار حملات','Campaign ideas','Give three distinct campaign ideas, each with audience, objective, concept, and one testable success metric.'),
        'design': ('ملخص تصميم','Design brief','Make an actionable design brief: format, hierarchy, palette per brand guide, deliverables, and accessibility.'),
        'copy': ('توجيه بصري وكتابة','Visual direction and copy','Give a visual concept and draft copy. State which facts still need confirmation.'),
        'calendar': ('تقويم محتوى','Content calendar','Draft a content calendar with format, idea, owner role, and status. Mark unknown dates as to be confirmed.'),
    }),
    'prfr': ('partners', {
        'ask': ('سؤال للتيم','Ask the team','Answer the operator request in your role. Be specific and practical, mark what still needs confirmation, and never invent facts, numbers, names or commitments.'),
        'press': ('بيان صحفي','Press release','Draft a press release. Use placeholders for missing quotes, spokesperson names, dates, and evidence.'),
        'sponsor': ('إيميل أو عرض للرعاة','Sponsor or partner pitch','Draft a short introduction, value proposition, and a clear optional next step. Do not promise funding, benefits, or an agreement.'),
        'event': ('إعلان حدث','Event announcement','Draft an announcement with facts and missing logistics clearly separated. Do not publish.'),
        'media': ('بحث عن جهات إعلامية','Media outlet research','Locate official public media contact pages; do not guess names or contact information.'),
    }),
    'presentation': ('presentation', {
        'ask': ('سؤال للتيم','Ask the team','Answer the operator request in your role. Be specific and practical, mark what still needs confirmation, and never invent facts, numbers, names or commitments.'),
        'outline': ('أوتلاين للسلايدز','Slide outline','Propose a slide-by-slide outline with one idea per slide, evidence needed, and next action.'),
        'story': ('تسلسل القصة','Story flow','Create a clear narrative from problem and evidence to action. Do not invent project impact.'),
        'notes': ('ملاحظات المتحدث','Speaker notes','Write spoken notes, handoffs, pacing and checkpoints based on the provided presentation brief.'),
        'layout': ('هيكل بصري','Visual structure','Suggest slide visual hierarchy, chart types and ways to make the deck readable. Flag missing data.'),
    }),
    'hr': ('hr', {
        'ask': ('سؤال للتيم','Ask the team','Answer the operator request in your role. Be specific and practical, mark what still needs confirmation, and never invent facts, numbers, names or commitments.'),
        'interview': ('أسئلة انترفيو','Interview questions','Give consistent job-relevant questions, anchors for scoring, and avoid sensitive inferred traits.'),
        'rubric': ('روبريك تقييم','Evaluation rubric','Build criteria and rating anchors grounded in the team rubric. Missing evidence is not a negative score. Human review only.'),
        'roles': ('وصف أدوار','Role descriptions','Draft role purpose, responsibilities, time expectations only when supplied, and selection process placeholders.'),
        'onboarding': ('خطة الانضمام','Onboarding plan','Propose a week-one onboarding plan with owners by role, check-ins, and milestones.'),
        'feedback': ('تحليل فيدباك الفريق','Team feedback analysis','Analyze anonymized comments locally, one per line.'),
    }),
}
RESEARCH = ('بحث ومراجع','Research sources','Search Crossref and Wikipedia for public references.')
for provider_key, prompt in {'partners':'You support Enactus Shorouk PR and fundraising with private draft material. Never contact anyone, submit anything, or invent commitments or public figures.',
                             'presentation':'You support the Enactus Shorouk presentation team with structured private drafts. Never invent outcomes or make up dates or numbers.'}.items():
    ai.TEAM[provider_key] = {**ai.BOSS,'system':prompt}


def catalog():
    return {k:{tool:{'ar':v[0], 'en':v[1]} for tool,v in {**tools, 'research':RESEARCH}.items()}
            for k,(_,tools) in UNITS.items()}


def valid(unit,tool):
    return isinstance(unit,str) and isinstance(tool,str) and unit in UNITS and (tool=='research' or tool in UNITS[unit][1])


def run(data,emit):
    unit,tool,lang,text=(data[k] for k in ('unit','tool','language','text'))
    role,tools=UNITS[unit]
    if tool=='research':
        emit('progress',loc(lang,'بندور على مراجع عامة…','Looking for public references…'))
        return {**research.search(text[:180],lang),'kind':'research'}
    if tool=='feedback':
        return {**pipeline.feedback({'text':text,'use_ai':False,'language':lang},emit),'kind':'feedback'}
    if tool=='media':
        q=(text[:160]+' official newsroom contact media press').strip()
        return {'kind':'media', 'link':'https://www.bing.com/search?'+urlencode({'q':q})}
    emit('progress',loc(lang,'بنجهّز مسودة التيم…','Preparing the team draft…'))
    team=ai.Team(language=lang, context=pipeline.context())
    try:
        prompt=ai.TEAM[role]['system']+'\n'+pipeline.RULES+'\nCurrent tool: '+tools[tool][2]
        answer=team.ask(role,prompt,text).strip()
    except ai.ProviderError as ex:
        raise ValueError(pipeline.error_for(ex,lang)) from None
    if not answer:
        raise ValueError(loc(lang,'المزوّد مرجّعش مسودة. جرّب تاني.','The provider returned no draft. Try again.'))
    return {'kind':'draft','answer':answer[:15000]}
