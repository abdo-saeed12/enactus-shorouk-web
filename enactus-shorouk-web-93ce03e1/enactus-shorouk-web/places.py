"""Egypt governorates and cities used by the place option inside search."""
import json
from functools import lru_cache
from pathlib import Path

PATH = Path(__file__).resolve().parent / 'web' / 'places.json'


@lru_cache(maxsize=1)
def list_all():
    with PATH.open(encoding='utf-8') as handle:
        return json.load(handle)['governorates']


def normalize(raw):
    """Accept {'governorate': id, 'city': name}; return a stored pair or None."""
    if not isinstance(raw, dict):
        return None
    gov, city = raw.get('governorate'), raw.get('city')
    if not isinstance(gov, str) or not isinstance(city, str) or len(gov) > 40 or len(city) > 60:
        return None
    for item in list_all():
        if item['id'] != gov:
            continue
        for entry in item['cities']:
            if city in (entry['ar'], entry['en']):
                return {'governorate': gov, 'city': city,
                        'ar': f"{item['ar']} / {entry['ar']}", 'en': f"{entry['en']}, {item['en']}"}
        return None
    return None


def label(raw, lang='ar'):
    """Search-ready place text, or an empty string when no place was chosen."""
    item = normalize(raw)
    if not item:
        return ''
    return item['ar'] if lang == 'ar' else item['en']
