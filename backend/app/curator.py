"""Claude looks at a painting and drafts the words around it.

Drafts only: the artist's own title and note always win, and `artist_note` is
never written by the model, because it is printed on the site as a quotation.
"""
from __future__ import annotations
import base64, io, os
from pathlib import Path
from dotenv import load_dotenv
from PIL import Image
from pydantic import BaseModel, Field

load_dotenv(Path(__file__).resolve().parents[1] / '.env')
MODEL = os.getenv('CLAUDE_MODEL') or 'claude-opus-5-6'

STORY = """You write for an online universe where every painting is a galaxy.
One story runs through it: a single drop of pigment with no name ("Anamika" means
"the one without a name") falls onto blank paper, bursts into every colour, and
travels from painting to painting, changed a little by each one.

Look closely at the painting and write only what this picture supports. Plain,
concrete words and short sentences. No art-critic phrases, no exclamation marks,
no claims about what the artist intended or felt."""


class Draft(BaseModel):
    title: str = Field(description='A short title, two to four words')
    ai_caption: str = Field(description='One sentence saying what is visible')
    tags: list[str] = Field(description='Five lowercase one-word tags for mood, form and medium')
    medium: str = Field(description='Best guess at the medium, for example "Ink on paper"')
    chapter_head: str = Field(description='What happens to the drop here, past tense, three to six words')
    chapter_body: str = Field(description='Two short sentences continuing the drop\'s story through this picture')


def available() -> bool:
    if os.getenv('ANTHROPIC_API_KEY') or os.getenv('ANTHROPIC_AUTH_TOKEN'):
        return True
    return (Path.home() / '.config' / 'anthropic').is_dir()


def draft(image: Image.Image) -> Draft | None:
    """Return a draft, or None when Claude is unavailable or declines."""
    if not available():
        return None
    import anthropic
    small = image.convert('RGB').copy()
    small.thumbnail((1200, 1200))
    buf = io.BytesIO()
    small.save(buf, 'JPEG', quality=88)
    try:
        reply = anthropic.Anthropic().messages.parse(
            model=MODEL, max_tokens=16000, system=STORY, output_format=Draft,
            messages=[{'role': 'user', 'content': [
                {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/jpeg',
                                             'data': base64.standard_b64encode(buf.getvalue()).decode()}},
                {'type': 'text', 'text': 'Draft the words for this painting.'}]}])
    except (anthropic.APIError, ValueError) as e:
        print(f'  Claude could not draft this one ({type(e).__name__}); fill the words in by hand.')
        return None
    return reply.parsed_output if reply.stop_reason == 'end_turn' else None
