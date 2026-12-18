"""Photos for session decks.

Openverse runs without a key and covers openly licensed pictures from museums,
archives and photo sites; Pixabay is used first when its key is set in the
environment. Every picture comes back with its creator, its licence and the page
it was found on, so the deck can credit it. Nothing is generated or guessed, and
the same photo is never used twice in one deck.
"""
import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

UA = 'EnactusShoroukWeb/1.0 (student team presentation tool)'
TIMEOUT = 9

LICENCES = {
    'cc0': 'CC0', 'pdm': 'Public domain', 'cc-by': 'CC BY', 'cc-by-sa': 'CC BY-SA',
    'cc-by-nd': 'CC BY-ND', 'cc-by-nc': 'CC BY-NC', 'cc-by-nc-sa': 'CC BY-NC-SA',
    'cc-by-nc-nd': 'CC BY-NC-ND',
}

STOPWORDS = set('''
a an the and or of for to in on with by from your you our their how what why when
steps step build building plan planning rule rules guide into using use this that
it its is are be as at up out about than then them they we us part sample example
'''.split())

# Words that pull in stock photos of the wrong kind for a student-team deck.
BLOCKED = set('''money cash banknote banknotes currency gambling casino alcohol beer wine
weapon gun knife cigarette smoking lingerie swimwear'''.split())


def _get(url):
    request = Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urlopen(request, timeout=TIMEOUT) as response:
        return json.loads(response.read(3_000_000).decode('utf-8', 'replace'))


def clean_term(term, limit=6):
    words = [w for w in re.findall(r'[^\W\d_][\w-]{2,}', str(term or ''))]
    kept = [w.lower() for w in words if w.lower() not in STOPWORDS and w.lower() not in BLOCKED]
    return ' '.join(kept[:limit])


def _usable(url, width, height):
    try:
        parts = urlsplit(url)
    except (TypeError, ValueError):
        return False
    if parts.scheme != 'https' or not parts.hostname or parts.username or parts.password:
        return False
    if not width or not height:
        return True
    if width < 1000 or height < 560:
        return False
    ratio = width / float(height)
    return 1.15 <= ratio <= 2.4


def openverse(term, count=6):
    query = urlencode({'q': term, 'page_size': max(4, count), 'license_type': 'commercial,modification',
                       'mature': 'false', 'size': 'large', 'aspect_ratio': 'wide',
                       'extension': 'jpg,png'})
    rows = []
    for row in _get('https://api.openverse.org/v1/images/?' + query).get('results') or []:
        if not isinstance(row, dict) or row.get('mature'):
            continue
        url = row.get('url') or row.get('thumbnail')
        if not _usable(url, row.get('width'), row.get('height')):
            continue
        licence = LICENCES.get(str(row.get('license') or '').lower(), '')
        if not licence:
            continue
        version = str(row.get('license_version') or '').strip()
        if version and version[0].isdigit() and licence.startswith('CC'):
            licence = f'{licence} {version}'
        rows.append({'url': url,
                     'page_url': row.get('foreign_landing_url') or row.get('detail_url') or '',
                     'author': (row.get('creator') or '').strip()[:80],
                     'license': licence,
                     'title': (row.get('title') or '').strip()[:120],
                     'provider': 'openverse'})
    return rows


def pixabay(term, key, count=6):
    query = urlencode({'key': key, 'q': term, 'image_type': 'photo', 'orientation': 'horizontal',
                       'safesearch': 'true', 'per_page': max(3, min(count, 20)), 'order': 'popular'})
    rows = []
    for row in _get('https://pixabay.com/api/?' + query).get('hits') or []:
        if not isinstance(row, dict):
            continue
        url = row.get('largeImageURL') or row.get('webformatURL')
        if not _usable(url, row.get('imageWidth'), row.get('imageHeight')):
            continue
        rows.append({'url': url, 'page_url': row.get('pageURL') or '',
                     'author': (row.get('user') or '').strip()[:80],
                     'license': 'Pixabay Content Licence',
                     'title': (row.get('tags') or '').strip()[:120],
                     'provider': 'pixabay'})
    return rows


def commons(term, count=6):
    """Wikimedia Commons: openly licensed pictures, no key needed."""
    query = urlencode({'action': 'query', 'format': 'json', 'generator': 'search',
                       'gsrsearch': f'filetype:bitmap {term}', 'gsrnamespace': '6',
                       'gsrlimit': max(4, count), 'prop': 'imageinfo',
                       'iiprop': 'url|size|extmetadata', 'iiurlwidth': '1600'})
    payload = _get('https://commons.wikimedia.org/w/api.php?' + query)
    rows = []
    for page in ((payload.get('query') or {}).get('pages') or {}).values():
        info = (page.get('imageinfo') or [{}])[0]
        url = info.get('thumburl') or info.get('url')
        if not _usable(url, info.get('thumbwidth') or info.get('width'), info.get('thumbheight') or info.get('height')):
            continue
        meta = info.get('extmetadata') or {}
        licence = re.sub(r'<[^>]+>', '', str((meta.get('LicenseShortName') or {}).get('value') or '')).strip()
        author = re.sub(r'<[^>]+>', '', str((meta.get('Artist') or {}).get('value') or '')).strip()
        rows.append({'url': url, 'page_url': info.get('descriptionurl') or '',
                     'author': author[:80], 'license': licence[:40],
                     'title': (page.get('title') or '').replace('File:', '')[:120],
                     'provider': 'commons'})
    return rows


def search(term, count=6, exclude=()):
    """One photo for a slide, from the first provider that answers with something usable."""
    word = clean_term(term)
    if not word:
        return []
    key = os.environ.get('PIXABAY_API_KEY', '').strip()
    providers = ([lambda: pixabay(word, key, count)] if key else []) + [
        lambda: commons(word, count), lambda: openverse(word, count)]
    for provider in providers:
        try:
            rows = provider()
        except (HTTPError, URLError, ValueError, OSError, TimeoutError):
            continue
        rows = [row for row in rows if row['url'] not in exclude]
        if rows:
            return rows
    return []


def credit(item):
    """The line printed under a photo. Creator and licence, never the service's name."""
    author = (item.get('author') or '').strip()
    licence = (item.get('license') or '').strip()
    if item.get('provider') == 'pixabay':
        return author or licence
    if author and licence:
        return f'{author} / {licence}'
    return author or licence or ''
