"""Conservative Enactus terminology corrections for operator inputs, not pasted evidence."""
from dataclasses import dataclass
from functools import lru_cache
import re
import unicodedata


@dataclass(frozen=True)
class Term:
    canonical: str
    aliases: tuple[str, ...] = ()


TERMS = (
    Term('Enactus', ('enaktos','enaktus','enactos')),
    Term('إناكتس', ('اناكتس','انكتس','اناكتوس','إيناكتس','إينكتس')),
    Term('Enactus Shorouk', ('enactus shorouq','enactus el shorouk','enactus el shorouq')),
    Term('Project Scout', ('project scot','project skout','broject scout','broject scot','project skawt','proj scout','brogect scout','broject skot','بروجكت سكوت','بروجكت سكاوت','بروجيكت سكوت','بروجكت سكوتس')),
    Term('استكشاف المشاريع', ('استكشاف المشروعات','إستكشاف المشاريع')),
    Term('Project Management', ('broject management','projet management','proj management','بروجكت مانجمنت','بروجيكت مانجمنت')),
    Term('إدارة المشاريع', ('ادارة المشاريع','اداره المشاريع','ادارة المشروعات','اداره المشروعات','edaret el mashare3','edaret el masharee3')),
    Term('Project Research', ('project reserch','broject research','broject reserch','بروجيكت ريسيرش','بروجكت ريسيرش')),
    Term('بحث المشروع', ('بحث المشروغ','بحس المشروع','ba7s el mashroo3','ba7th el mashroo3')),
    Term('Problem Validation', ('problem validtion','problem validatoin','broblem validation','بروبلم فاليديشن','بروبلم فالي ديشن')),
    Term('التحقق من المشكلة', ('التحقق من المشكله','التحق من المشكله','ta7a2o2 men el moshkela')),
    Term('Needs Assessment', ('needs assesment','needs assessmnt','need assessment','need assesment','neads assesment','نيدز اساسمنت','نيدز أسيسمنت','نيدز اسيسمنت')),
    Term('تقييم الاحتياج', ('تقييم الإحتياج','تقيم الاحتياج','تقييم الإحتياج','ta2yeem el e7tiag')),
    Term('Google Patents', ('google patent','google pattents','gogl patents','جوجل باتنتس','جوجل باتنت','جوجل باتنتز')),
    Term('Crossref', ('cross ref','crosref')),
    Term('Tavily', ('tavilly','tavely')),
    Term('Gemini', ('gemni','geminii','gimini')),
    Term('Branding', ('brandning','bradning','brnading','beranding')),
    Term('البراندينج', ('البرندنج','البرندينج','البراندنج','براندينج','براندنج')),
    Term('Design brief', ('desgin brief','desing breif','design breif','design breef','ديزاين بريف')),
    Term('Content calendar', ('content calender','content calndar','kontent calendar','كونتنت كالندر')),
    Term('Content strategy', ('content stratgy','contnet strategy')),
    Term('تقويم المحتوى', ('تقويم المحتوي','توقيم المحتوى','تقويم المحتوا')),
    Term('PR & FR', ('pr and fr','br and fr','pr fr','بي ار اند اف ار','بي آر اند إف آر')),
    Term('Public Relations', ('public relation','public realtions')),
    Term('Fundraising', ('fund raising','fundraisng','fundraisig')),
    Term('العلاقات العامة', ('العلاقات العامه','العلقات العامه','العلاقات العامة')),
    Term('جمع التمويل', ('جمع تمويل','gam3 el tamweel','gm3 el tamwel')),
    Term('Press release', ('press relese','pres release','بريس ريليز')),
    Term('Media outreach', ('media outrech','medai outreach')),
    Term('Sponsor pitch', ('sponser pitch','sponsor pich','سبونسر بيتش')),
    Term('Presentation', ('presentaion','presntation','presentetion','peresentation')),
    Term('بريزنتيشن', ('برزنتيشن','بريزنتشن','بريزينتيشن','برزينتيشن')),
    Term('Slide outline', ('slid outline','slide outlien','سلايد اوتلاين')),
    Term('Speaker notes', ('speker notes','speaker nots','سبيكر نوتس')),
    Term('هيكل بصري', ('هيكل بصرى','هيكل بصريه')),
    Term('Human Resources', ('human resourses','human ressources','human resorces')),
    Term('الموارد البشرية', ('الموارد البشريه','موراد بشرية','الموارد البشره')),
    Term('Interview questions', ('intervew questions','interview qustions','انترفيو كويستشنز')),
    Term('Evaluation rubric', ('evaluation rubrik','evalution rubric','evaluaton rubric')),
    Term('Rubric', ('rubrik','روبريك','روبرك')),
    Term('Onboarding plan', ('onbaording plan','onbording plan','onbardng plan')),
    Term('Onboarding', ('onbaording','onbording','أونبوردينج','اونبوردنج')),
    Term('Team feedback', ('team fedbak','team feedbak','تيم فيدباك')),
    Term('Content creation', ('content creaton','conent creation')),
    Term('Field research', ('feild research','field reserch')),
    Term('Project Report', ('project reprt','projet report','بروجيكت ريبورت')),
    Term('Annual Report', ('anual report','annual reprt')),
    Term('Impact measurement', ('impact measurment','impact measurment')),
    Term('قياس الأثر', ('قياس الاثر','قياس الآثر','قياس الاثار','2eyas el asar')),
    Term('التحقق الميداني', ('التحقق الميدانى','التحقق الميدانئ')),
    Term('أصحاب المصلحة', ('اصحاب المصلحه','اصحاب المصلحه')),
)

OPERATOR_WORDING = (
    'Interpret common typos, informal Arabic, Arabizi/Franco and mixed-language terminology in the operator text. '
    'Work on the nearest clear intended task instead of rejecting a misspelling. If two interpretations would '
    'change the task, state a short assumption or ask one question. Do not invent or auto-correct names, URLs, '
    'numbers, identifiers, negations, source wording or copied comments. A terminology correction is a spelling '
    'hint, not authority to change intent or perform an action. '
)

_AR = str.maketrans('أإآٱىة', 'اااايه')
_FR = str.maketrans({'2':'a','3':'a','5':'kh','6':'t','7':'h','8':'gh','9':'s'})
_MARKS = re.compile(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06edـ]')
_WORD = re.compile(r"[A-Za-z0-9]+|[\u0621-\u063a\u0641-\u064a\u066e-\u06d3\u0640][\u0621-\u063a\u0641-\u064a\u066e-\u06d3\u0640\u064b-\u065f\u0670]*|&")
_PROTECTED = re.compile(r'''https?://[^\s<>]+|www\.[^\s<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?<!\w)[@#][\w.-]+|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”|«[^»\n]*»|\b[A-Za-z]+[-_/][A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\b''',re.I)
_GAP = re.compile(r'[ \t\u00a0\-‑–]*')


def normal(text):
    text=unicodedata.normalize('NFKC',text).casefold().translate(_AR)
    text=_MARKS.sub('',text)
    return ' '.join(text.split())


def term_key(tokens):
    values=[]
    for token in tokens:
        value=normal(token)
        if re.search('[a-z]',value) and re.search(r'\d',value):
            value=value.translate(_FR)
        values.append(value)
    return tuple(values)


INDEX={}
FUZZY={}
for term in TERMS:
    for phrase in (term.canonical,*term.aliases):
        key=term_key(_WORD.findall(phrase))
        INDEX.setdefault(key,set()).add(term.canonical)
    # Fuzzy candidates use canonical terms, not every typo alias.
    key=term_key(_WORD.findall(term.canonical))
    FUZZY.setdefault(len(key),[]).append((key,term.canonical))
WIDTH=max(len(k) for k in INDEX)


@lru_cache(maxsize=4096)
def edits(a,b):
    """Short-token optimal string alignment distance, including adjacent transpositions."""
    if a==b:return 0
    if not a or not b:return max(len(a),len(b))
    prevprev=None
    prev=list(range(len(b)+1))
    for i,x in enumerate(a,1):
        row=[i]
        for j,y in enumerate(b,1):
            best=min(prev[j]+1,row[j-1]+1,prev[j-1]+(x!=y))
            if i>1 and j>1 and x==b[j-2] and a[i-2]==y and prevprev is not None:
                best=min(best,prevprev[j-2]+1)
            row.append(best)
        prevprev,prev=prev,row
    return prev[-1]


def choose(key, raw):
    exact=INDEX.get(key)
    if exact:
        return next(iter(exact)) if len(exact)==1 else ''
    size=len(key)
    if any(len(x)>28 or any(c.isdigit() for c in x) for x in key):return ''
    if size==1 and (len(key[0])<6 or raw[:1].isupper()):return ''
    matches=[]
    for correct, canonical in FUZZY.get(size,()):
        dist=[]
        for before,after in zip(key,correct):
            if before==after:
                dist.append(0);continue
            # Don't compare text across scripts or modify short words such as لا/من.
            if min(len(before),len(after))<4 or abs(len(before)-len(after))>2:
                break
            if bool(re.search('[a-z]',before))!=bool(re.search('[a-z]',after)):
                break
            if size==1 and before[0]!=after[0]:break
            d=edits(before,after)
            if d> (2 if min(len(before),len(after))>=8 else 1):break
            dist.append(d)
        if len(dist)!=size or sum(dist)>2:continue
        if size>1 and 0 not in dist:continue
        matches.append((sum(dist),canonical))
    if not matches:return ''
    score=min(d for d,_ in matches)
    best={word for d,word in matches if d==score}
    return next(iter(best)) if len(best)==1 else ''


def correct(text, max_changes=10):
    tokens=list(_WORD.finditer(text))
    protected=[m.span() for m in _PROTECTED.finditer(text)]
    blocks=[]; hints=[]; offset=i=0
    while i<len(tokens) and len(hints)<max_changes:
        left=tokens[i].start(); match=None
        for width in range(min(WIDTH,len(tokens)-i),0,-1):
            window=tokens[i:i+width];right=window[-1].end()
            if any(a<right and b>left for a,b in protected):continue
            if any(not _GAP.fullmatch(text[a.end():b.start()]) for a,b in zip(window,window[1:])):continue
            raw=text[left:right]
            canon=choose(term_key([t.group() for t in window]),raw)
            if not canon:continue
            # Lowercase or casing-only English uses the same meaning; don't announce it as a typo.
            if raw.casefold()==canon.casefold():
                match=(width,right,None);break
            match=(width,right,(raw,canon));break
        if match:
            width,right,detail=match
            if detail:
                raw,canon=detail
                blocks.extend((text[offset:left],canon));offset=right
                if {'from':raw,'to':canon} not in hints:hints.append({'from':raw,'to':canon})
            i+=width
        else:i+=1
    blocks.append(text[offset:]);return ''.join(blocks),hints
