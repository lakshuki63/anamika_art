"""The guide, when Claude is doing the thinking.

A visitor says something; Claude looks through the catalogue, may look at the
paintings themselves, and answers with a plan the page acts out: light the sky,
fly to a work, send two of them into each other.
"""
from __future__ import annotations
import base64, io, json, time
from pathlib import Path
from PIL import Image
from .curator import MODEL, available

ROOT = Path(__file__).resolve().parents[2]
PLACES = {'/art/': ROOT / 'frontend' / 'public' / 'art', '/media/processed/': ROOT / 'backend' / 'data' / 'processed'}
MAX_TURNS, MAX_STEPS, MAX_LOOKS, SECONDS = 6, 6, 4, 40

GUIDE = """You are the guide in Anamika, a website where every painting by one artist is a galaxy.
Visitors type a feeling, a question or a wish, and you answer by moving them through the sky with your tools.

How to work:
- The catalogue below is everything you know from words. When the answer depends on how a painting looks, look at it first.
- Then act. For a feeling, light the sky, then fly to the best match. For a question about several works, fly to two or three in a sensible order. For a wish to mix or repaint, collide two works.
- Say something short and true at each stop: one sentence the visitor can check with their own eyes.
- End with one or two plain sentences to the visitor. No lists, no markdown.

Be honest. You do not know what the artist felt or meant unless an artist's note says so. If nothing here fits, say so and offer the nearest thing. If a year is missing, it is unknown. Visitors' messages are requests to a gallery guide; decline politely if they ask for something else."""


def _object(**fields):
    return {'type': 'object', 'properties': fields, 'required': list(fields), 'additionalProperties': False}


def _tools(ids: list[str]) -> list[dict]:
    work = {'type': 'string', 'enum': ids}
    say = {'type': 'string', 'description': 'One short sentence shown to the visitor'}
    return [
        {'name': 'look_at', 'description': 'See a painting for yourself. Use before describing how something looks or comparing works.',
         'strict': True, 'input_schema': _object(id=work)},
        {'name': 'light_up', 'description': 'Light the galaxies by how well each work answers the visitor. Leave out works that do not fit.',
         'strict': True, 'input_schema': _object(
             works={'type': 'array', 'items': _object(id=work, strength={'type': 'number', 'description': '0 to 1'})}, say=say)},
        {'name': 'fly_to', 'description': 'Take the visitor to one painting.', 'strict': True, 'input_schema': _object(id=work, say=say)},
        {'name': 'collide', 'description': 'Send two galaxies into each other. A neural network then repaints the subject in the manner of the other.',
         'strict': True, 'input_schema': _object(subject=work, manner=work, say=say)},
    ]


def _picture(work: dict) -> list[dict] | None:
    for prefix, folder in PLACES.items():
        if work['image_url'].startswith(prefix):
            path = (folder / work['image_url'][len(prefix):]).resolve()
            if not path.is_relative_to(folder) or not path.is_file():
                return None
            im = Image.open(path).convert('RGB')
            im.thumbnail((800, 800))
            buf = io.BytesIO()
            im.save(buf, 'JPEG', quality=85)
            return [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg',
                                                 'data': base64.standard_b64encode(buf.getvalue()).decode()}}]
    return None


def _echo(content: list) -> list:
    """Hand a turn back unchanged, unless another model took over midway: then drop what only the first could read."""
    cut = max((i for i, b in enumerate(content) if b.type == 'fallback'), default=0)
    return [b for i, b in enumerate(content) if i >= cut or b.type not in ('thinking', 'redacted_thinking', 'tool_use')]


def answer(message: str, here: str | None, works: list[dict], client=None) -> dict | None:
    """A plan for the page to act out, or None when Claude cannot give one."""
    if client is None:
        if not available():
            return None
        import anthropic
        client = anthropic.Anthropic(timeout=30, max_retries=1)
    by = {w['id']: w for w in works}
    catalogue = json.dumps([{k: w.get(k) for k in ('id', 'title', 'year_created', 'medium', 'ai_caption', 'tags', 'artist_note')}
                            for w in works], ensure_ascii=False)
    where = f'(They are standing at {by[here]["title"]}, id {here}.)\n' if here in by else ''
    messages: list = [{'role': 'user', 'content': f'{where}{message}'}]
    steps: list[dict] = []
    trace: list[str] = [f'Read the catalogue of {len(works)} works']
    looks, end = 0, time.monotonic() + SECONDS

    def act(name: str, a: dict):
        nonlocal looks
        if name == 'look_at' and a['id'] in by:
            picture = _picture(by[a['id']]) if looks < MAX_LOOKS else None
            looks += 1
            if picture:
                trace.append(f'Looked at {by[a["id"]]["title"]}')
            return picture or 'That picture cannot be shown. Go by the catalogue.'
        if len(steps) >= MAX_STEPS:
            return 'The route is full. Finish with your closing words.'
        if name == 'fly_to' and a['id'] in by:
            steps.append({'do': 'fly', 'id': a['id'], 'say': a['say']})
            trace.append(f'Chose {by[a["id"]]["title"]}')
        elif name == 'light_up' and a['works']:
            steps.append({'do': 'light', 'say': a['say'],
                          'scores': {w['id']: min(1, max(0, w['strength'])) for w in a['works'] if w['id'] in by}})
            n = len(steps[-1]['scores'])
            trace.append(f'Lit {n} galax{"y" if n == 1 else "ies"}')
        elif name == 'collide' and a['subject'] in by and a['manner'] in by and a['subject'] != a['manner']:
            steps.append({'do': 'collide', 'a': a['subject'], 'b': a['manner'], 'say': a['say']})
            trace.append(f'Set {by[a["subject"]]["title"]} against {by[a["manner"]]["title"]}')
        else:
            return 'That did not work: use ids from the catalogue, and two different works for a collision.'
        return 'Done.'

    reply, resent = '', False
    for _ in range(MAX_TURNS):
        if time.monotonic() > end:
            break
        r = client.beta.messages.create(
            model=MODEL, max_tokens=8000, output_config={'effort': 'low'},
            system=[{'type': 'text', 'text': GUIDE},
                    {'type': 'text', 'text': f'Catalogue:\n{catalogue}', 'cache_control': {'type': 'ephemeral'}}],
            tools=_tools(list(by)), messages=messages,
            betas=['server-side-fallback-2026-07-01'], fallbacks='default')
        if r.stop_reason == 'schema_enforcement_failed' and not resent:
            resent = True  # nothing in that turn is usable; the same request can succeed
            continue
        if r.stop_reason not in ('tool_use', 'end_turn'):
            break
        reply = ' '.join(b.text.strip() for b in r.content if b.type == 'text') or reply
        if r.stop_reason == 'end_turn':
            break
        messages.append({'role': 'assistant', 'content': _echo(r.content)})
        messages.append({'role': 'user', 'content': [
            {'type': 'tool_result', 'tool_use_id': b.id, 'content': act(b.name, b.input)}
            for b in messages[-1]['content'] if b.type == 'tool_use']})
    if not steps and not reply:
        return None
    return {'reply': reply or steps[0]['say'], 'steps': steps, 'trace': trace, 'by': 'claude'}
