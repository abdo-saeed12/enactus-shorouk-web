"""Reply language detection: Arabic by default, English when the message is English, Franco counts as Arabic."""
import re

ARABIC = re.compile('[\u0600-\u06ff]')
TOKEN = re.compile(r"[0-9A-Za-z'\u0600-\u06ff]+")

FRANCO = set("""ana enta enti enty howa howwa heya heia ehna e7na e7na 3ayez 3ayza 3awez 3awza
3ayzin 3ayzen 3ayz 3ayza ezay ezzay leh leeh lih msh mish mesh keda kda kdah 3la 3ala 3al
3shan 3ashan 3ashaan la2 laa ah aah ya3ni yani ya3ny fe fel fi el al w wa aw awl awel ba2a ba3d
ba2d abl abel hat hatly hatli 3amel 3amla a3mel e3mel 3amal shof shoof shouf 3ayz eh aih eih
ely elli elle law lw lo kan kont knt haga 7aga 7etta 5alas khalas tayeb taieb ma3lesh ya dayman
awyy awy gdn gamed gedan zy zay 3and 3andak 3andy 3nd men mn b2a 2wy 5ales sa3at sa3a neh
elmasry masry balad 3alashan 3alashaan eh elly hwa hya howa homa homma eih da dah dy di
enti enti howa hya momken momkn lazm lazem 3ayz 3ayza tany tani kman kamn bardu bardak""".split())

ENGLISH = set("""a an the and or but for with from to of in on at by is are was were be been being
do does did can could should would will shall may might must need needs want wants make makes
create creates write writes give gives find finds search searches plan plans idea ideas campaign
campaigns post posts content design designs brief interview interviews question questions applicant
applicants rubric score scores event events press release sponsor sponsors partner partners
presentation presentations slide slides outline story notes note layout project projects problem
problems validate validation assessment needs research source sources report reports summary
help please how what why when where which who whom whose tell explain describe best good better
new old our my we you your they their it its this that these those about into over under more
less list steps step next first then also not no yes up down out off all any some each every per
than so if because while during before after between through draft email emails message messages
audience metrics metric calendar visual copy slogan students student team teams build building
create prepare compare improve reduce cut increase measure measuring measure field survey
university universities company companies fund fundraising grant budget timeline deadline
risk risks stakeholder stakeholders community communities local national global region city area
people person members member president leader volunteer volunteers training session workshop
social media instagram facebook linkedin tiktok page account accounts caption hashtag
english arabic egypt egyptian cairo university academy shorouk enactus""".split())


def detect(text, default='ar'):
    """Return 'ar' or 'en' for the reply. Franco (Arabizi) is Egyptian Arabic, so it returns 'ar'."""
    text = (text or '').strip()
    if not text:
        return default
    if ARABIC.search(text):
        return 'ar'
    tokens = [t for t in TOKEN.findall(text) if t]
    if not tokens:
        return default
    franco = english = 0
    for token in tokens:
        low = token.lower()
        if re.search(r'[23579]', low) or low in FRANCO:
            franco += 1
        elif low in ENGLISH:
            english += 1
    if franco and franco >= english:
        return 'ar'
    if franco:
        return 'ar'
    if english and english * 2 >= len(tokens):
        return 'en'
    return default
