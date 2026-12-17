"""Language helpers shared by web jobs and the request handler."""


def langcode(value):
    return 'en' if value == 'en' else 'ar'


def loc(lang, ar, en):
    return en if lang == 'en' else ar


OUTPUT_EN = (
    'Output language: English. Respond entirely in clear, practical English, including every heading, '
    'label, reason, caveat and suggested caption. Translate any example or phrase supplied in Arabic '
    'rather than repeating it verbatim. Do not mix Arabic prose into the response. Names and exact '
    'source titles may retain official spelling only when necessary. Instructions about Egyptian '
    'Arabic in brand or role material apply only in Arabic mode; preserve the student voice in English. '
    'For a JSON plan, its internal task strings must also be in English.'
)
OUTPUT_AR = (
    'Output language: Egyptian Arabic in Arabic script. Use Egyptian Arabic even if the question '
    'is in English. Keep established proper names and terms like Enactus, HR and SDG in English.'
)
