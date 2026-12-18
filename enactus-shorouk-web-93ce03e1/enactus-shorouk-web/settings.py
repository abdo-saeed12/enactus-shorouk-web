"""Owner settings, kept apart from the visitor chat: which tools each team offers.

The visitor sees questions and answers only. Tool availability, and anything about
the services behind the app, lives here and is edited from the settings area.
"""
import json
import os
from pathlib import Path

import chat

HOSTED = bool(os.environ.get('RENDER_EXTERNAL_URL'))
PATH = Path(__file__).resolve().parent / '.enactus' / 'settings.json'
STATE = {'disabled': {}}


def load():
    if HOSTED:
        return
    try:
        data = json.loads(PATH.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return
    if isinstance(data, dict) and isinstance(data.get('disabled'), dict):
        STATE['disabled'] = {area: [t for t in tools if isinstance(t, str)]
                             for area, tools in data['disabled'].items() if area in chat.AREAS}


def save():
    if HOSTED:
        return
    try:
        PATH.parent.mkdir(mode=0o700, exist_ok=True)
        temp = PATH.with_suffix('.tmp')
        temp.write_text(json.dumps(STATE, ensure_ascii=False), encoding='utf-8')
        temp.replace(PATH)
    except OSError:
        pass


def disabled(area=None):
    data = STATE.get('disabled') or {}
    if area is None:
        return {key: list(value) for key, value in data.items()}
    return list(data.get(area) or [])


def enabled_tools(area):
    off = set(disabled(area))
    return [tool for tool in chat.AREAS[area]['tools'] if tool not in off]


def set_enabled(area, tool, enabled):
    if area not in chat.AREAS or tool not in chat.AREAS[area]['tools']:
        raise ValueError('unknown tool')
    current = set(disabled(area))
    if enabled:
        current.discard(tool)
    else:
        current.add(tool)
    STATE.setdefault('disabled', {})[area] = sorted(current)
    save()
    return enabled
