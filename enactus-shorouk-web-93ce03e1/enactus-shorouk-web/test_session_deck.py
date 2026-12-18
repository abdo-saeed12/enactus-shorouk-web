"""Checks for the session deck that need no keys and no network: python3 -m unittest test_session_deck"""
import json
import unittest

import session_deck as sd

FINDINGS = [{'id': 1, 'text': 'A reserve fund covers the months when income stops.', 'refs': [1]},
            {'id': 2, 'text': 'A variance review compares the plan with what was spent.', 'refs': [1]}]
SOURCES = [{'number': 1, 'title': 'Reserve funds', 'url': 'https://example.org/a', 'content': 'x' * 200}]


class FakeTeam:
    """Stands in for the model: returns the payload it was given, and counts the calls."""

    def __init__(self, payload):
        self.payload = payload
        self.calls = 0

    def ask_deep(self, *args, **kwargs):
        self.calls += 1
        return json.dumps(self.payload, ensure_ascii=False)

    def ask_fast(self, *args, **kwargs):
        self.calls += 1
        return json.dumps(self.payload, ensure_ascii=False)


def section(text, refs=(1,)):
    return {'text': text, 'refs': list(refs)}


FULL = {'checklist': [section('Write down every source of income for the month'),
                      section('List the fixed costs the project cannot avoid'),
                      section('Set the reserve target at three months of costs'),
                      section('Review the three shares at the end of every month')],
        'questions': [{'text': 'What did the last month teach us about timing?'},
                      {'text': 'Which cost can we cut first if income drops?'},
                      {'text': 'Who owns the monthly review?'}],
        'limits': [{'text': 'The sources do not give a figure for our own team'},
                   {'text': 'Nothing here covers currency changes'},
                   {'text': 'The methods assume a stable monthly income'}]}


class RetryTest(unittest.TestCase):
    def test_two_items_are_retried_up_to_a_full_section(self):
        deck = {'checklist': [], 'questions': [], 'limits': []}
        team = FakeTeam({'checklist': FULL['checklist']})
        out = sd.fill_thin_sections(team, deck, ['checklist'], FINDINGS, SOURCES, 'en', 'prompt')
        self.assertEqual(team.calls, 1)
        self.assertEqual(len(out['checklist']), 4)

    def test_one_item_is_dropped_when_the_retry_stays_short(self):
        deck = {'checklist': [], 'questions': [], 'limits': []}
        team = FakeTeam({'checklist': [section('Only one line came back')]})
        out = sd.fill_thin_sections(team, deck, ['checklist'], FINDINGS, SOURCES, 'en', 'prompt')
        self.assertEqual(out['checklist'], [])

    def test_a_broken_model_reply_leaves_the_deck_alone(self):
        deck = {'checklist': [], 'questions': [], 'limits': []}
        team = FakeTeam({'unrelated': 'text'})
        out = sd.fill_thin_sections(team, deck, ['checklist'], FINDINGS, SOURCES, 'en', 'prompt')
        self.assertEqual(out['checklist'], [])


class SanitiseTest(unittest.TestCase):
    def test_a_thin_section_is_reported_and_cleared(self):
        thin = []
        deck = sd.sanitise_deck({'checklist': [section('One check only')],
                                 'questions': FULL['questions'], 'limits': FULL['limits']},
                                FINDINGS, SOURCES, lang='en', thin=thin)
        self.assertEqual(thin, ['checklist'])
        self.assertEqual(deck['checklist'], [])
        self.assertEqual(len(deck['questions']), 3)

    def test_three_items_survive(self):
        thin = []
        deck = sd.sanitise_deck(FULL, FINDINGS, SOURCES, lang='en', thin=thin)
        self.assertEqual(thin, [])
        self.assertEqual((len(deck['checklist']), len(deck['questions']), len(deck['limits'])), (4, 3, 3))


class SourceFilterTest(unittest.TestCase):
    def test_url_shaped_titles(self):
        for value in ('https://offers.example/offer.php?id=123', 'www.example.com/a/b',
                      'annual-report.pdf', 'example.org/a/b'):
            self.assertTrue(sd.looks_like_url(value), value)
        for value in ('Budget vs Actual / Variance', 'How to build an emergency fund',
                      'مقارنة الميزانية بالفعل'):
            self.assertFalse(sd.looks_like_url(value), value)

    def test_english_deck_drops_regional_domains_and_url_titles(self):
        rows = [{'url': 'https://www.hrsd.gov.sa/guide', 'title': 'Budget guide', 'content': 'x' * 200},
                {'url': 'https://example.com/report.pdf', 'title': 'https://example.com/report.pdf',
                 'content': 'x' * 200},
                {'url': 'https://manisavings.com/blog', 'title': 'How to build an emergency fund',
                 'content': 'x' * 200}]
        picked = sd.pick_sources(rows, 'en')
        self.assertEqual([item['title'] for item in picked], ['How to build an emergency fund'])
        # The Arabic deck keeps the regional domain, but a title that is only a link is
        # still a link, whatever the deck language.
        self.assertEqual(len(sd.pick_sources(rows, 'ar')), 2)


class QueryLanguageTest(unittest.TestCase):
    def test_english_deck_keeps_only_english_queries(self):
        team = FakeTeam({'queries': ['budget variance method', 'خطوات إعداد الميزانية',
                                     'emergency fund steps', 'طريقة صندوق الطوارئ']})
        queries = sd.plan_queries(team, 'financial plan', 'en')
        self.assertTrue(queries)
        self.assertFalse([q for q in queries if any('\u0600' <= ch <= '\u06ff' for ch in q)])

    def test_arabic_deck_keeps_arabic_queries(self):
        team = FakeTeam({'queries': ['budget variance method', 'خطوات إعداد الميزانية',
                                     'emergency fund steps', 'طريقة صندوق الطوارئ']})
        queries = sd.plan_queries(team, 'خطة مالية', 'ar')
        self.assertTrue(queries)
        self.assertTrue(all(any('\u0600' <= ch <= '\u06ff' for ch in q) for q in queries))


if __name__ == '__main__':
    unittest.main()
