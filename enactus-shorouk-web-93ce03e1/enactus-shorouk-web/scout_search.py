"""Optional public search backend. Network / paid paths are explicit and fail closed."""
import json
import os
from typing import Protocol
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener


class SearchProvider(Protocol):
    name: str

    def free_budget(self) -> int: ...

    def search(self, query: str, *, domains: tuple, exclude: tuple, language: str) -> dict: ...


def images(raw):
    """Keep the image links a provider returned, in either the string or the object shape."""
    out = []
    if not isinstance(raw, list):
        return out
    for item in raw:
        if isinstance(item, str):
            out.append({'url': item, 'title': '', 'source_url': '', 'credit': 'Tavily'})
        elif isinstance(item, dict) and isinstance(item.get('url'), str):
            out.append({'url': item['url'], 'title': str(item.get('description') or '')[:200],
                        'source_url': '', 'credit': 'Tavily'})
    return out[:10]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, message, headers, newurl):
        return None


class TavilySearch:
    name = 'Tavily'

    def __init__(self, key):
        self._key = key

    def _request(self, path, payload=None):
        if path not in ('/usage','/search'):
            raise ValueError('Unconfigured endpoint')
        req = Request('https://api.tavily.com' + path, method='GET' if payload is None else 'POST',
                      data=None if payload is None else json.dumps(payload).encode('utf-8'),
                      headers={'Authorization':'Bearer '+self._key,'Content-Type':'application/json',
                               'Accept':'application/json','User-Agent':'EnactusScout/1.4'})
        with build_opener(NoRedirect).open(req,timeout=10) as resp:
            content=resp.read(1_000_001)
        if len(content) > 1_000_000:
            raise ValueError('Oversized search result')
        return json.loads(content)

    def free_budget(self, cap=2):
        response = self._request('/usage')
        account = response['account']
        plan = str(account.get('current_plan', '')).strip().casefold()
        limit, consumed, paygo, paygo_used = (account.get(k) for k in ('plan_limit','plan_usage','paygo_limit','paygo_usage'))
        if (plan not in ('researcher','free','free tier') or type(limit) is not int or not 0 < limit <= 1000 or
                type(consumed) is not int or consumed < 0 or type(paygo_used) is not int or paygo_used != 0 or
                'paygo_limit' not in account or (paygo is not None and (type(paygo) is not int or paygo != 0))):
            return 0
        # A null cap is unspecified, not proof that PAYG is off. Keep two
        # included credits in reserve if another key consumes the shared allowance.
        budget = max(limit - consumed - (2 if paygo is None else 0), 0)
        key = response.get('key') or {}
        if type(key.get('limit')) is int and key['limit'] > 0 and type(key.get('usage')) is int:
            budget = min(budget, max(key['limit'] - key['usage'],0))
        return min(budget, cap)

    def search(self, query, *, domains=(), exclude=(), language='en'):
        payload = {'query':query,'search_depth':'basic','auto_parameters':False,'topic':'general',
                   'language':language,'filter_by_language':False,'max_results':12 if domains else 8,
                   'chunks_per_source':1,'include_answer':False,'include_raw_content':False,
                   'include_images':True,'safe_search':True}
        if domains:
            payload.update(include_domains=list(domains),include_domains_mode='restrict')
        if exclude:
            payload['exclude_domains']=list(exclude)
        try:
            output = self._request('/search', payload)
        except HTTPError as error:
            # An older API build may reject the image option; the text results still matter.
            if error.code not in (400, 422):
                raise
            payload.pop('include_images', None)
            output = self._request('/search', payload)
        results = output.get('results')
        if not isinstance(results,list):
            raise ValueError('Missing results list')
        return {'results': results[:12], 'images': images(output.get('images'))}


def configured_provider():
    key=os.environ.get('TAVILY_API_KEY','').strip()
    return TavilySearch(key) if key else None
