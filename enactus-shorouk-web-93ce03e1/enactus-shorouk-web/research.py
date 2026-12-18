"""Keyless, source-restricted public research. No fetching user-provided URLs."""
from concurrent.futures import ThreadPoolExecutor
from html import unescape
import json
import re
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from localization import loc


def get(url, params):
    request = Request(url + '?' + urlencode(params), headers={
        'User-Agent': 'EnactusShoroukResearch/1.0 (student research, interactive requests)',
        'Accept': 'application/json',
    })
    with urlopen(request, timeout=9) as r:
        return json.loads(r.read(1_500_000))


def clean(text, limit=300):
    return ' '.join(re.sub(r'<[^>]+>', ' ', unescape(text or '')).split())[:limit]


def valid_url(url, hosts):
    p = urlparse(url or '')
    return p.scheme == 'https' and p.hostname in hosts and not p.username


def crossref(q, language):
    data = get('https://api.crossref.org/works', {
        'query.bibliographic': q, 'rows': 5, 'filter': 'type:journal-article',
        'select': 'title,URL,published,container-title,author,abstract',
    })
    out = []
    for item in data['message']['items']:
        url = item.get('URL', '')
        if not valid_url(url, {'doi.org'}) or not item.get('title'):
            continue
        dates = item.get('published', {}).get('date-parts') or [[]]
        year = str(dates[0][0]) if dates[0] else ''
        out.append({'title': clean(item['title'][0]), 'url': url,
                    'source': 'Crossref', 'detail': ' · '.join(filter(None, [
                        clean((item.get('container-title') or [''])[0]), year])),
                    'excerpt': clean(item.get('abstract'), 420)})
    return out


def wiki(q, language):
    lang = 'ar' if language == 'ar' and re.search('[\u0600-\u06ff]', q) else 'en'
    host = lang + '.wikipedia.org'
    data = get('https://' + host + '/w/api.php', {
        'action': 'query', 'generator': 'search', 'gsrsearch': q,
        'gsrnamespace': 0, 'gsrlimit': 4, 'prop': 'info|extracts|pageimages', 'inprop': 'url',
        'exintro': 1, 'explaintext': 1, 'exlimit': 4, 'exchars': 260,
        'piprop': 'thumbnail', 'pithumbsize': 480, 'pilimit': 4,
        'format': 'json', 'formatversion': 2,
    })
    rows = []
    for p in sorted(data.get('query', {}).get('pages', []), key=lambda p: p.get('index', 0)):
        if not valid_url(p.get('fullurl'), {host}):
            continue
        thumb = (p.get('thumbnail') or {}).get('source', '')
        rows.append({'title': clean(p['title']), 'url': p['fullurl'], 'source': 'Wikipedia',
                     'detail': loc(language, 'خلفية عامة، مش مصدر أكاديمي', 'General background, not an academic source'),
                     'excerpt': clean(p.get('extract')),
                     'image': thumb if valid_url(thumb, {'upload.wikimedia.org'}) else ''})
    return rows


ADAPTERS = {'Crossref': crossref, 'Wikipedia': wiki}


def commons(q, language='ar', limit=6):
    """Illustrative images that a public source actually holds, with the page that owns them."""
    request = Request('https://commons.wikimedia.org/w/api.php?' + urlencode({
        'action': 'query', 'generator': 'search', 'gsrsearch': q,
        'gsrnamespace': 6, 'gsrlimit': limit, 'prop': 'imageinfo',
        'iiprop': 'url|extmetadata|mime', 'iiurlwidth': 520, 'format': 'json', 'formatversion': 2,
    }), headers={'User-Agent': 'EnactusShoroukResearch/1.0 (student research, interactive requests)',
                 'Accept': 'application/json'})
    try:
        with urlopen(request, timeout=9) as response:
            data = json.loads(response.read(1_000_000))
    except Exception:
        return []
    rows = []
    for page in data.get('query', {}).get('pages', [])[:limit]:
        info = (page.get('imageinfo') or [{}])[0]
        thumb, page_url = info.get('thumburl', ''), info.get('descriptionurl', '')
        if info.get('mime', '') not in ('image/jpeg', 'image/png', 'image/webp'):
            continue
        if not valid_url(thumb, {'upload.wikimedia.org', 'thumb.wikimedia.org'}) or not valid_url(page_url, {'commons.wikimedia.org'}):
            continue
        name = str(page.get('title', '')).split(':', 1)[-1]
        rows.append({'url': thumb, 'title': name.replace('_', ' ')[:120],
                     'source_url': page_url, 'credit': 'Wikimedia Commons'})
    return rows


def search(q, language='ar'):
    results, errors = [], []
    with ThreadPoolExecutor(max_workers=len(ADAPTERS)) as pool:
        tasks = [(name, pool.submit(fn, q, language)) for name, fn in ADAPTERS.items()]
        for name, task in tasks:
            try:
                results.extend(task.result())
            except Exception:
                errors.append(name)
    counts = {name: sum(r['source'] == name for r in results) for name in ADAPTERS}
    return {'results': results, 'unavailable': errors, 'counts': counts}
