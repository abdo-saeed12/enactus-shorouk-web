"""
main.py — المدير (orchestrator) بتاع فريق Enactus الشروق.

شغله حاجتين بس:
  1) ياخد طلبك ويطلّع خطة بصيغة JSON: مين هيعمل إيه، وبالترتيب إيه.
  2) ينفّذ الخطوات على الفريق، يجمع النتايج، ويكتب الإجابة النهائية.

وكمان بيقرا فولدر context/ (brand.md و rubric.md و teams.md) وبيحطهم في
system prompt كل agent، عشان الردود تبقى خاصة بفريق Enactus الشروق مش كلام عام.

مش عارف حاجة عن الشركات ولا المفاتيح — كل ده في ai.py.

التشغيل:
  python main.py "طلبك"
  python main.py                  (وضع تفاعلي: اكتب طلبك و Enter)
  python main.py --demo "أي حاجة"  (تجربة من غير مفاتيح ولا نت)
  python main.py --team            (بيقولك كل agent شغال على إيه)
  python main.py --context         (بيقولك قريت أنهي ملفات فريق)
"""

import json
import os
import re
import sys
import time

import ai

try:  # عشان العربي يطبع صح على Windows
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
CONTEXT_DIR = os.path.join(HERE, "context")

# ===================== الإعدادات (غيّر من هنا بس) =====================

MAX_STEPS = 3  # أقصى عدد خطوات في الخطة — حماية من اللف في دايرة

# لو الطلب فيه الكلام ده، البرنامج بيطبع تنبيه مرة واحدة قبل ما يبدأ:
# "البرنامج مش بينفّذ — هنجهّز النص وانت تنفّذ". مفيش تنفيذ حقيقي هنا خالص.
ACTION_WORDS = [
    "publish", "send", "email", "pay", "buy", "book", "delete", "submit",
    "انشر", "ابعت", "امسح", "ادفع", "احجز",
]

PLANNER_PROMPT = """You are the orchestrator of the Enactus Shorouk Academy content & HR team. You never answer the request yourself; you only write the plan.

The team:
- hr       : screening applicants, interview questions, scoring applicants on the rubric (scores + reasons only; the president decides).
- branding : post ideas, captions, slogans, design briefs for the designer.
- content  : writing and editing final Arabic copy in the team's voice.
- page     : monthly publishing plan and calendar for the Instagram page.

Rules:
1. Between 1 and 3 steps. One step is correct when one worker is enough.
2. Each step is {"id": 1, "agent": "branding", "task": "...", "depends_on": []}
3. "depends_on" lists the ids whose output this step needs as input.
4. "task" is a complete standalone instruction for that worker, in the user's language.
5. If the request is about people (applicants, members, interviews), use hr first.
6. If the request is about posting, use branding or content first, and page when a date or a plan is needed.
7. Return ONLY valid JSON with this exact shape: {"steps": [...]}
   No markdown, no code fences, no explanation.
"""

WRITER_PROMPT = """You are the final voice of the Enactus Shorouk team.

You get the president's request and what each worker produced. Write the answer he actually reads.

Rules:
- Egyptian Arabic, simple and practical, short sentences.
- Keep technical and Enactus terms in English as they are (GOT, Project Report, SDG, Enactus).
- No intro, no "بالتأكيد", no repeating the question, no filler.
- Keep every score, date and number exactly as the workers wrote them. Never invent one.
- If the work is about people, end with one line: القرار النهائي بيدك انت.
- If the work is a post, end with one line: النشر باليد — البرنامج بيجهّز بس.
- If something is missing or unsure, say it plainly in one line.
"""


# ===================== فولدر context =====================

def load_context(folder=CONTEXT_DIR):
    """بيقرا context/*.md. بيرجع (النص, [أسماء الملفات])."""
    parts, names = [], []
    if not os.path.isdir(folder):
        return "", []

    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if not os.path.isfile(path):
            continue
        low = name.lower()

        if low.endswith(".md"):
            with open(path, encoding="utf-8") as f:
                text = f.read().strip()
            if text:
                parts.append(f"### {name}\n{text}")
                names.append(name)

    return "\n\n".join(parts), names


# ===================== الخطة =====================

def extract_json(text):
    """بيطلّع أول JSON object من نص، حتى لو الموديل حطّه بين ``` أو كتب كلام حواليه."""
    t = (text or "").strip()
    if "```" in t:  # شيل سور الماركداون
        parts = t.split("```")
        if len(parts) >= 2:
            t = parts[1]
            if t.lstrip().lower().startswith("json"):
                t = t.lstrip()[4:]
    start, end = t.find("{"), t.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(t[start:end + 1])
    except json.JSONDecodeError:
        return None


def fallback_plan(request):
    """لو المدير فشل، worker واحد يجاوب بدل ما البرنامج يقف."""
    return [{"id": "1", "agent": "content", "task": request, "depends_on": []}]


def make_plan(team, request):
    raw = team.ask("boss", PLANNER_PROMPT, request)
    plan = extract_json(raw)

    if plan is None:  # محاولة تانية: نطلب JSON لوحده
        raw = team.ask("boss", PLANNER_PROMPT,
                       request + "\n\nReturn ONLY the JSON object, nothing else.")
        plan = extract_json(raw)

    if plan is None:
        print("  (المدير مرجّعش JSON صالح — هستخدم worker واحد)")
        return fallback_plan(request)

    steps = []
    for s in (plan.get("steps") or [])[:MAX_STEPS]:
        if not isinstance(s, dict):
            continue
        agent = str(s.get("agent", "content")).strip().lower()
        if agent not in ai.TEAM:
            agent = "content"
        task = str(s.get("task", "")).strip()
        if not task:
            continue
        deps = [str(d) for d in (s.get("depends_on") or []) if isinstance(d, (str, int))]
        steps.append({"id": str(s.get("id", len(steps) + 1)), "agent": agent,
                      "task": task, "depends_on": deps})

    return steps or fallback_plan(request)


# ===================== التنفيذ =====================

def approval_needed(task):
    """بيرجع كلمات التنفيذ اللي لقاها في الطلب، ولو مفيش بيرجع []."""
    low = task.lower()
    hits = []
    for w in ACTION_WORDS:
        if w.isascii():
            if re.search(r"\b" + re.escape(w) + r"\b", low):
                hits.append(w)
        elif w in low:
            hits.append(w)
    return hits


def indent(text, prefix="   "):
    return "\n".join(prefix + line for line in (text or "").splitlines())


def run_steps(team, steps):
    """بينفّذ الخطوات حسب الـ depends_on. بيرجع id -> نتيجة."""
    done = {}
    pending = list(steps)

    for _ in range(10):  # حماية من دايرة في الـ depends_on
        if not pending:
            break
        moved = False
        for step in list(pending):
            if not all(d in done for d in step["depends_on"]):
                continue

            sid, agent = step["id"], step["agent"]

            context = "".join(
                f"\n\n--- نتيجة الخطوة {d} ---\n{done[d]}" for d in step["depends_on"]
            )
            print(f"\n[{sid}] {agent} ({team.describe(agent)}) بيشتغل...")
            out = team.ask(agent, ai.TEAM[agent]["system"] + ai.LANGUAGE_RULE,
                           step["task"] + context)
            print(indent(out))
            done[sid] = out
            pending.remove(step)
            moved = True

        if not moved:  # مفيش خطوة اتقدمت: فيه depends_on مش موجود
            break

    for step in pending:
        print(f"  (الخطوة {step['id']} اتخطّت — depends_on مش موجود)")
    return done


def final_answer(team, request, done):
    parts = [f"طلب الرئيس:\n{request}"]
    for sid, out in done.items():
        parts.append(f"\n--- شغل worker (خطوة {sid}) ---\n{out}")
    return team.ask("boss", WRITER_PROMPT + ai.LANGUAGE_RULE, "\n".join(parts))


def save_run(request, steps, done, answer, team, ctx_names):
    """كل طلب بيتحفظ في runs/ عشان تقدر ترجع له بعدين."""
    folder = os.path.join(HERE, "runs")
    os.makedirs(folder, exist_ok=True)
    name = time.strftime("%Y-%m-%d_%H%M%S") + ".json"
    with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
        json.dump(
            {
                "request": request,
                "plan": steps,
                "routes": {k: f"{v['provider']} · {v['model']}" for k, v in team.routes.items()},
                "context_files": ctx_names,
                "steps_output": done,
                "answer": answer,
                "calls": team.calls,
                "per_provider": team.per_provider,
                "at": time.strftime("%Y-%m-%d %H:%M:%S"),
            },
            f, ensure_ascii=False, indent=2,
        )
    print(f"اللوج: runs/{name}")


def friendly_error(e):
    """بيحوّل خطأ الشركة لكلام مفهوم."""
    msg = (e.message or "").strip()
    low = msg.lower()
    if "api key not valid" in low or "invalid api key" in low or e.code in (401, 403):
        return (f"المفتاح بتاع {e.provider} غلط أو مش متسجل. "
                f"شوف سطر {e.provider}= في keys.txt.")
    if e.code == 429:
        limit = ai.PROVIDERS.get(e.provider, {}).get("limit", "")
        return (f"وصلت الحد المجاني بتاع {e.provider}. {limit}. "
                f"استنى شوية، أو غيّر الـ provider بتاع الـ agent ده في ai.py.")
    if "model" in low and ("not found" in low or "does not exist" in low or "decommissioned" in low):
        return f"اسم الموديل مش موجود عند {e.provider}: {msg}\nغيّره من ai.py."
    if e.code == 0:
        return msg
    return f"{e.provider}: {msg}"


def run_one(team, request, ctx_names):
    try:
        handle(team, request, ctx_names)
    except ai.ProviderError as e:
        print("خطأ: " + friendly_error(e))
    except RuntimeError as e:
        print(f"خطأ: {e}")


def handle(team, request, ctx_names):
    print(f"\n=== الطلب: {request}")
    hits = approval_needed(request)
    if hits:
        print(f"ملاحظة: الطلب فيه ({', '.join(hits)}) — البرنامج بيكتب وبيجهّز بس، "
              "مفيش نشر ولا بعت ولا دفع. النص الجاهز هيتطبع وانت بتنفّذ.")
    steps = make_plan(team, request)
    print("الخطة: " + " | ".join(f"{s['id']}:{s['agent']}" for s in steps))

    done = run_steps(team, steps)
    answer = final_answer(team, request, done)

    print("\n" + "=" * 55)
    print(answer)
    print("=" * 55)
    used = ", ".join(f"{k}: {v}" for k, v in team.per_provider.items()) or "0"
    print(f"نداءات: {team.calls} ({used})")
    save_run(request, steps, done, answer, team, ctx_names)


# ===================== التشغيل =====================

def show_missing_keys():
    print("مفيش مفاتيح لسه. محتاج مفتاح واحد على الأقل، وده أسهلهم:")
    print("  1. افتح aistudio.google.com")
    print("  2. سجّل دخول بحساب جوجل")
    print("  3. Get API key → Create API key → انسخ المفتاح")
    print("  4. افتح ملف keys.txt وحطه في السطر اللي بيبدأ بـ gemini=")
    print()
    print("مش عايز تعمل حاجة دلوقتي؟ جرّب الشكل بس:")
    print('  python main.py --demo "أي حاجة"')


def main():
    args = sys.argv[1:]
    demo = "--demo" in args
    args = [a for a in args if a != "--demo"]

    context, ctx_names = load_context()

    if "--context" in args or "-c" in args:
        if not ctx_names:
            print("مفيش ملفات في فولدر context/ — الفريق هيشتغل بكلام عام.")
        else:
            print("الملفات اللي اتقرت من context/:")
            for n in ctx_names:
                print(f"  - {n}")
            if (os.path.exists(os.path.join(CONTEXT_DIR, "members.csv"))
                    and "members.csv" not in ctx_names):
                print("  - members.csv (قالب بس، البرنامج مش بيبعته)")
            print(f"\nإجمالي {len(context)} حرف، بيتحطوا في system prompt كل agent.")
        return

    team = ai.Team(demo=demo, context=context)

    if "--team" in args or "-t" in args:
        print(team.table())
        print()
        print("ملفات الفريق: " + (", ".join(ctx_names) if ctx_names else "(مفيش)"))
        if team.notes:
            print()
            print("\n".join(team.notes))
        return

    if not demo and not team.has_key():
        show_missing_keys()
        return

    if team.notes:
        print("\n".join(team.notes))

    if args:
        run_one(team, " ".join(args), ctx_names)
        return

    print("اكتب طلبك و Enter. اكتب exit عشان تخرج.")
    while True:
        try:
            q = input("\n> ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not q:
            continue
        if q.lower() in ("exit", "quit", "خروج"):
            break
        run_one(team, q, ctx_names)


if __name__ == "__main__":
    main()
