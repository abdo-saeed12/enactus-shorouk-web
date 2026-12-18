"""
ai.py — فريق Enactus الشروق + الاتصال بالـ 3 شركات. كلهم مجانيين.

المفاتيح بتتقرا من ملف keys.txt اللي جانب الملف ده:

    gemini=AIza...
    groq=gsk_...
    openrouter=sk-or-v1-...

أو من متغيرات البيئة GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY.

لو مفتاح شركة ناقص، أي agent متعلق بيها بيشتغل على Gemini تلقائي (وهو بيقولك).
"""

import json
import os
import re
import time
import urllib.error
import urllib.request
from localization import OUTPUT_AR, OUTPUT_EN, loc

# كل شركة: عنوانها، وطريقة الكلام معاها، واسم متغير البيئة بتاعها.
PROVIDERS = {
    "gemini": {
        "url": "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        "style": "gemini",
        "env": "GEMINI_API_KEY",
        "key_hint": "مفتاح مجاني من aistudio.google.com (بيبدأ بـ AIza)",
        "limit": "حد يومي مجاني، بتشوفه في AI Studio",
    },
    "groq": {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "style": "openai",
        "env": "GROQ_API_KEY",
        "key_hint": "مفتاح مجاني من console.groq.com (بيبدأ بـ gsk_)",
        "limit": "حد يومي مجاني، بتشوفه في صفحة Limits",
    },
    "openrouter": {
        "url": "https://openrouter.ai/api/v1/chat/completions",
        "style": "openai",
        "env": "OPENROUTER_API_KEY",
        "key_hint": "مفتاح مجاني من openrouter.ai (بيبدأ بـ sk-or-v1-)",
        "limit": "حد مجاني حسب حسابك وتوفّر الموديلات",
    },
}

# ===================== الفريق (كل agent سطر) =====================
# شكل السطر: {"provider": "...", "model": "...", "system": "..."}
# غيّر provider أو model وبس، من غير ما تلمس أي كود تاني.

# المدير: بيقسّم الطلب على الفريق وبيجمّع الإجابة النهائية.
BOSS = {"provider": "gemini", "model": "gemini-3.1-flash-lite"}

TEAM = {
    "hr": {
        "provider": "groq",
        "model": "openai/gpt-oss-120b",
        "system": (
            "You are the HR lead of Enactus Shorouk Academy, a student team that "
            "competes under Enactus Egypt. Your work: screening applicants, writing "
            "interview questions, and scoring each applicant against the rubric. "
            "Rules: score criterion by criterion from the rubric, and write the reason "
            "for every score. End with a total, a recommendation (recommend / further interview / do not "
            "recommend for now), and one line saying the decision is the president's, not "
            "yours. Never invent facts about an applicant: if something is missing, "
            "list it as a question to ask them. "
        ),
    },
    "branding": {
        "provider": "openrouter",
        "model": "openrouter/free",
        "system": (
            "You are the branding lead of Enactus Shorouk Academy. Your work: post "
            "ideas, captions, slogans, and design briefs for the designer (layout, "
            "colors, what text goes on the image). Rules: follow the team voice and "
            "the red & gold identity in the context files, and the Season 2027 theme. "
            "For every idea give: why this post (the goal), the idea in one line, a "
            "draft caption, and the design brief. You never publish anything: the team "
            "publishes by hand, so your output is ready-to-post material. "
        ),
    },
    "content": {
        "provider": "gemini",
        "model": "gemini-3.1-flash-lite",
        "system": (
            "You are the content writer and editor of Enactus Shorouk Academy. Your "
            "work: turn rough ideas into final Arabic copy in the team's voice, and "
            "edit what others wrote. Rules: Use a voice that sounds like students "
            "talking, not a company press release. Keep Enactus and technical terms in "
            "English as they are (GOT, Project Report, Enactus, SDG). Keep captions "
            "short: a first line that hooks, then two to four short lines, then "
            "hashtags. Never change facts (names, dates, numbers): if a fact is "
            "missing, ask for it instead of inventing it. "
        ),
    },
    "page": {
        "provider": "gemini",
        "model": "gemini-3.1-flash-lite",
        "system": (
            "You are the Instagram page lead of Enactus Shorouk Academy. Your work: a "
            "monthly publishing plan and a calendar: what we post, on which day, in "
            "which format, and who does it. Rules: build on the dates in the context "
            "files; if a date is not known, label it as to be confirmed. Each item: date, "
            "day, format (بوست / ريل / ستوري / كاروسيل), the idea in one line, the "
            "owner, and the status. You never publish anything: the team publishes by "
            "hand, so end with the ready-to-post list for the week. "
        ),
    },
}

# أمثلة لو حبيت تحط ماركة معينة بعدين.
# دي كلها محتاجة رصيد مدفوع في OpenRouter، يعني مش مجانية — عشان كده سايبها معلّقة:
#
#     "branding": {"provider": "openrouter", "model": "openai/gpt-5-mini", "system": "..."},
#     "content":  {"provider": "openrouter", "model": "anthropic/claude-sonnet-5", "system": "..."},
#
# ولو عايز ترجع كله على Gemini المجاني، خلي كل السطور: "provider": "gemini".

# لو مفتاح شركة ناقص، الـ agent بيشتغل على الموديل ده بدالها.
FALLBACK = {"provider": "gemini", "model": "gemini-3.1-flash-lite"}

# أي مزوّد متاح يشتغل: الترتيب هو الأفضلية، واللي معاه مفتاح بس هو اللي بيتنادى.
PROVIDER_ORDER = ("gemini", "groq", "openrouter")
# شغل سريع ورخيص: توليد الاستعلامات وتلخيص المصادر.
FAST_MODELS = {"groq": "qwen/qwen3.8-27b", "gemini": "gemini-3.1-flash-lite", "openrouter": "openrouter/free"}
# كل موديل عنده حد يومي لوحده، فلو واحد خلص بنكمّل على اللي بعده.
MODEL_CHAIN = {
    "groq": ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    "gemini": ["gemini-3.1-flash-lite"],
    "openrouter": ["openrouter/free"],
}
# الكتابة النهائية: الجودة أهم من السرعة.
DEEP_MODELS = {"gemini": "gemini-3.1-flash-lite", "groq": "openai/gpt-oss-120b", "openrouter": "openrouter/free"}

# كل worker بياخد السطر ده معاه، عشان كلهم يردّوا بنفس اللغة والشكل.
LANGUAGE_RULE = (
    "Always write in Egyptian Arabic (Arabic script), short and practical, "
    "keeping technical terms in English as they are. "
    "No intro, no filler, no repeating the question."
)


class ProviderError(RuntimeError):
    """خطأ جاي من الشركة نفسها، برسالة مفهومة."""

    def __init__(self, code, message, provider=""):
        self.code = code
        self.message = message
        self.provider = provider
        super().__init__(message)


def load_keys():
    """المفاتيح من متغيرات البيئة، وبعدها من keys.txt (اللي في الملف بيكسب)."""
    keys = {name: os.environ.get(p["env"], "").strip() for name, p in PROVIDERS.items()}
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "keys.txt")
    if os.path.exists(path):
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                name, _, value = line.partition("=")
                name, value = name.strip().lower(), value.strip()
                if name in PROVIDERS and value:
                    keys[name] = value
    return keys


# بعض الشركات بترفض طلبات من غير User-Agent واضح (Groq بترجع 403 من Cloudflare).
UA = "EnactusShorouk/1.7 (student team workspace; +https://enactus-shorouk-web.onrender.com)"


def _post(url, headers, body, provider, timeout=45):
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"User-Agent": UA, "Accept": "application/json", **headers},
        method="POST",
    )
    attempt = 0
    while True:
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read(750_000).decode("utf-8"))
        except urllib.error.HTTPError as e:
            raw = e.read(10_000).decode("utf-8", "ignore")
            msg = raw
            try:
                msg = json.loads(raw)["error"]["message"]
            except Exception:
                pass
            # الحد المجاني بيقيس التوكنز في الدقيقة، فبنستنى زي ما الشركة بتقول ونعيد.
            if e.code in (429, 503) and attempt < 4:
                wait = 8 + attempt * 8
                found = re.search(r"in (\d+(?:\.\d+)?)s", msg or "")
                if found:
                    wait = min(45.0, float(found.group(1)) + 1.5)
                time.sleep(wait)
                attempt += 1
                continue
            raise ProviderError(e.code, msg, provider) from None
        except urllib.error.URLError as e:
            if attempt < 2:
                time.sleep(4 + attempt * 4)
                attempt += 1
                continue
            raise ProviderError(0, f"مش قادر أوصل للنت: {e.reason}", provider) from None


def call(provider, model, system, user_text, key, max_tokens=2500):
    """نداء واحد. بيرجع نص الرد، أو بيرفع ProviderError برسالة مفهومة."""
    p = PROVIDERS[provider]

    if p["style"] == "gemini":
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user_text}]}],
            "generationConfig": {"maxOutputTokens": max_tokens, "thinkingConfig": {"thinkingLevel": "LOW"}},
        }
        data = _post(
            p["url"].format(model=model),
            {"Content-Type": "application/json", "x-goog-api-key": key},
            body, provider,
        )
        try:
            candidate = data["candidates"][0]
        except (KeyError, IndexError, TypeError):
            blocked = (data.get("promptFeedback") or {}).get("blockReason")
            raise ProviderError(0, f"رد غير متوقع من {provider} ({blocked or str(data)[:200]})", provider) from None
        text = "".join(
            part.get("text", "")
            for part in (candidate.get("content") or {}).get("parts", [])
            if isinstance(part, dict) and not part.get("thought")
        )
        if not text.strip():
            raise ProviderError(0, f"رد فاضي من {provider} (finishReason: {candidate.get('finishReason')})", provider)
        return text.strip()

    # الشركات اللي بتتكلم بنفس لغة OpenAI (Groq و OpenRouter)
    body = {
        "model": model,
        "max_completion_tokens": max_tokens,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_text},
        ],
    }
    if model.startswith("openai/gpt-oss"):
        body["reasoning_effort"] = "low"
    headers = {"Content-Type": "application/json", "Authorization": "Bearer " + key}
    if provider == "openrouter":
        body["max_tokens"] = body.pop("max_completion_tokens")
        headers["X-Title"] = "Enactus Shorouk AI Team"
    data = _post(p["url"], headers, body, provider)
    try:
        text = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise ProviderError(0, f"رد غير متوقع من {provider}: {str(data)[:200]}", provider) from None
    if isinstance(text, list):  # بعض الموديلز بترجع النص أجزاء
        text = "".join(x.get("text", "") for x in text if isinstance(x, dict))
    return (text or "").strip()


class Team:
    """الغلاف اللي main.py بيكلمه. بيحدد كل agent هيكلم مين، وبيعدّ النداءات."""

    def __init__(self, demo=False, context="", language="ar"):
        self.demo = demo
        self.language = language
        self.context = (context or "").strip()
        self.keys = load_keys()
        self.calls = 0
        self.per_provider = {}
        self.boss_calls = 0
        self.notes = []
        self.routes = {}

        for who in ["boss"] + list(TEAM):
            cfg = BOSS if who == "boss" else TEAM[who]
            provider, model = cfg["provider"], cfg["model"]
            key = self.keys.get(provider, "")

            # مفيش مفتاح الشركة؟ نروح على أي مزوّد متاح، Gemini الأول لو موجود.
            if not key:
                for alt in PROVIDER_ORDER:
                    if self.keys.get(alt):
                        self.notes.append(
                            loc(self.language, f"{who}: مفيش مفتاح {provider}، هيشتغل على {alt}",
                                f"{who}: no {provider} key, using {alt}") + f" · {model}"
                        )
                        provider = alt
                        model = (FAST_MODELS.get(alt) if who == 'boss' else model) or FAST_MODELS[alt]
                        if who != 'boss' and alt != cfg["provider"]:
                            model = FAST_MODELS[alt]
                        key = self.keys[alt]
                        break

            self.routes[who] = {"provider": provider, "model": model, "key": key}

        self.missing = [who for who, r in self.routes.items() if not r["key"]]

    def has_key(self):
        return any(self.keys.values())

    def describe(self, who):
        r = self.routes[who]
        return f"{r['provider']} · {r['model']}"

    def table(self):
        rows = [f"{who:<11} {self.describe(who)}" for who in self.routes]
        return "\n".join(rows)

    def system_for(self, system):
        """بيحط معلومات الفريق (فولدر context) في system prompt كل agent."""
        context_block = ("\n\n--- Enactus Shorouk Academy team reference ---\n" + self.context) if self.context else ""
        return system + context_block + "\n\n" + loc(self.language, OUTPUT_AR, OUTPUT_EN)

    def pick(self, order):
        """أول مزوّد متاح من الترتيب، وموديله المناسب للشغل السريع."""
        for name in order:
            if self.keys.get(name):
                return name, FAST_MODELS[name]
        return None, None

    def _try(self, provider, models, system, user_text, max_tokens):
        last = None
        for model in models:
            try:
                return call(provider, model, system, user_text, self.keys[provider], max_tokens)
            except ProviderError as ex:
                last = ex
                if ex.code == 429 and "per day" in (ex.message or ""):
                    continue  # this model's daily allowance is gone, next one
                raise
        raise last or ProviderError(0, "مفيش موديل متاح", provider)

    def ask_fast(self, system, user_text, max_tokens=1400):
        """شغل سريع ورخيص: استعلامات البحث وتلخيص المصادر، من غير ملفات الفريق."""
        provider, model = self.pick(("groq", "gemini", "openrouter"))
        if not provider:
            raise ProviderError(0, "مفيش مفتاح", "")
        chain = MODEL_CHAIN.get(provider, [model])
        if model in chain:
            chain = [model] + [item for item in chain if item != model]
        text = self._try(provider, chain, system, user_text, max_tokens)
        self.calls += 1
        self.per_provider[provider] = self.per_provider.get(provider, 0) + 1
        return text

    def system_plain(self, system):
        """سياق الفريق من غير قاعدة لغة، عشان اللي بيكتب يختار لغة الملف بنفسه."""
        block = ("\n\n--- Enactus Shorouk Academy team reference ---\n" + self.context) if self.context else ""
        return system + block

    def ask_deep(self, system, user_text, max_tokens=4000):
        """الكتابة النهائية: موديل أعلى وميزانية توكنز أكبر."""
        provider, _ = self.pick(("gemini", "groq", "openrouter"))
        if not provider:
            raise ProviderError(0, "مفيش مفتاح", "")
        model = DEEP_MODELS[provider]
        chain = MODEL_CHAIN.get(provider, [model])
        if model in chain:
            chain = [model] + [item for item in chain if item != model]
        text = self._try(provider, chain, self.system_plain(system), user_text, max_tokens)
        self.calls += 1
        self.per_provider[provider] = self.per_provider.get(provider, 0) + 1
        return text

    def ask(self, who, system, user_text):
        """بيرجع نص الرد من الموديل المسؤول عن الـ who ده."""
        if self.demo:
            if who == "boss":
                self.boss_calls += 1
                return DEMO_PLAN if self.boss_calls == 1 else DEMO_ANSWER
            return DEMO_WORKER.get(who, "")

        r = self.routes[who]
        if not r["key"]:
            raise ProviderError(0, f"مفيش مفتاح لـ {r['provider']}", r["provider"])

        text = call(r["provider"], r["model"], self.system_for(system), user_text, r["key"])
        self.calls += 1
        self.per_provider[r["provider"]] = self.per_provider.get(r["provider"], 0) + 1
        return text


# ================= وضع --demo (ردود ثابتة: مفيش نت، مفيش مفاتيح) =================

DEMO_PLAN = """{"steps": [
  {"id": 1, "agent": "branding", "task": "اقترح فكرة بوست عن اليوم الأول للفريق في Season 2027، مع caption وdesign brief.", "depends_on": []},
  {"id": 2, "agent": "page", "task": "خد الفكرة دي وحطها في خطة نشر الأسبوع: اليوم، الفورمات، ومين المسؤول.", "depends_on": [1]}
]}"""

DEMO_WORKER = {
    "branding": (
        "الفكرة: \"أول يوم\" — صورة للفريق كله بتيشيرت أحمر وذهبي، والكلام مكتوب بخط كبير.\n"
        "الـ caption: بدأنا. Season 2027.\n"
        "الـ design brief: خلفية غامقة، الأحمر والذهبي في العنوان، اللوجو تحت يمين."
    ),
    "hr": "التقييم: 78/100 — ترشيح لمقابلة تانية (ده مثال من غير مفتاح).",
    "content": "بدأنا. Season 2027 — أول يوم لينا كفريق، والأحمر والذهبي على التيشيرت.",
    "page": "الثلاثاء: بوست (أول يوم) — المسؤول: البراندينج. الحالة: جاهز للنشر باليد.",
}

DEMO_ANSWER = (
    "دي فكرة بوست \"أول يوم\" جاهزة:\n\n"
    "الفكرة: صورة الفريق بالتيشيرت الأحمر والذهبي، والكلام مكتوب بخط كبير.\n\n"
    "الـ caption:\nبدأنا. Season 2027.\n\n"
    "خطة النشر: الثلاثاء، بوست، المسؤول البراندينج.\n\n"
    "النشر نفسه باليد — البرنامج بيجهّز بس."
)

DEMO_EN = {
    "branding": (
        'Idea: "Day one", a team photo in red and gold with a large headline.\n'
        'Caption: We have started. Season 2027.\n'
        'Design brief: dark background, red and gold headlines, logo in the bottom right.'
    ),
    "hr": "Example only: 78/100. Recommend a second interview; the final decision stays with the team lead.",
    "content": "Our first day as a team. Red and gold for Season 2027.",
    "page": "Tuesday: Day one Instagram post. Owner: Branding. Status: ready for manual publishing.",
    "projects": "Example: write down the need, identify who experiences it and run five short interviews before choosing a solution.",
}
DEMO_ANSWER_EN = (
    'Day one post: a team photo in red and gold.\n\n'
    'Caption: We have started. Season 2027.\n\n'
    'Publishing plan: Tuesday, Instagram post, Branding. The team publishes manually.'
)
