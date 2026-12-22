"""Turn paintings into galaxies.

    python -m app.forge          forge everything in ../art-inbox

The order of works.json is the order of the sky. A work with a `chapter` is part
of the scrolling story; one without still has its galaxy, just off the path.

For each image: straighten and resize it, read it with MobileNetV3, draft words
with Claude when credentials exist, then place every work in space so that
pictures which look alike sit near each other.
"""
from __future__ import annotations
import argparse, colorsys, json, re, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from . import curator

ROOT = Path(__file__).resolve().parents[2]
INBOX, PUBLIC = ROOT / 'art-inbox', ROOT / 'frontend' / 'public'
WORKS = ROOT / 'frontend' / 'src' / 'works.json'
MODEL = ROOT / 'backend' / 'models' / 'mobilenet.tflite'
MODEL_URL = ('https://storage.googleapis.com/mediapipe-models/image_embedder/'
             'mobilenet_v3_large/float32/1/mobilenet_v3_large.tflite')
KINDS = {'.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff', '.heic', '.heif'}
try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass


def embedder():
    from ai_edge_litert.interpreter import Interpreter
    if not MODEL.exists():
        MODEL.parent.mkdir(exist_ok=True)
        print('Fetching the vision network (11 MB)...')
        urllib.request.urlretrieve(MODEL_URL, MODEL)
    net = Interpreter(model_path=str(MODEL))
    net.allocate_tensors()
    i, o = net.get_input_details()[0]['index'], net.get_output_details()[0]['index']

    def run(im: Image.Image) -> np.ndarray:
        x = np.asarray(im.convert('RGB').resize((224, 224), Image.LANCZOS), np.float32)[None] / 255
        net.set_tensor(i, x)
        net.invoke()
        v = net.get_tensor(o)[0].copy()
        return v / (np.linalg.norm(v) or 1)
    return run


def accent(im: Image.Image) -> str:
    """The loudest pigment: the average of the most colourful 0.4% of the picture."""
    px = np.asarray(im.convert('RGB').resize((160, 160), Image.LANCZOS), np.float32).reshape(-1, 3) / 255
    tint = px - px.mean(1, keepdims=True)          # colour without brightness
    # colourful in itself, and away from the paper's own tint
    chroma = np.linalg.norm(tint - np.median(tint, 0), axis=1) * np.linalg.norm(tint, axis=1)
    loud = np.argsort(-chroma)[:100]
    dev = tint - np.median(tint, 0)
    same = dev[loud] @ dev[loud[0]] >= .6 * np.linalg.norm(dev[loud], axis=1) * np.linalg.norm(dev[loud[0]])
    r, g, b = px[loud[same]].mean(0)               # one hue, so blue and rust do not average to grey
    h, s, v = colorsys.rgb_to_hsv(float(r), float(g), float(b))
    return '#%02x%02x%02x' % tuple(round(x * 255) for x in colorsys.hsv_to_rgb(h, s, max(v, .7)))


def name_from(path: Path) -> tuple[str, int | None]:
    words = re.sub(r'[_\-.]+', ' ', path.stem)
    year = re.search(r'\b(19|20)\d{2}\b', words)
    if year:
        words = words.replace(year.group(), ' ')
    words = ' '.join(words.split())
    if re.fullmatch(r'(img|image|dsc|pxl|photo|whatsapp image|screenshot)?[\d\s()]*(wa\d+)?', words, re.I):
        words = ''
    return words.title(), int(year.group()) if year else None


def place(works: list[dict], vectors: np.ndarray) -> None:
    """PCA to two axes for position, cosine for neighbours."""
    n = len(works)
    c = vectors - vectors.mean(0)
    xy = np.zeros((n, 2))
    if n > 2:
        u, s, _ = np.linalg.svd(c, full_matrices=False)
        xy = u[:, :2] * s[:2]
        xy /= np.abs(xy).max(0) + 1e-9
    elif n == 2:
        xy = np.array([[-.6, .3], [.6, -.3]])
    sim = vectors @ vectors.T
    for i, w in enumerate(works):
        w['x'], w['y'] = (round(float(50 + 38 * v), 1) for v in xy[i])
        w['near'] = [works[j]['id'] for j in np.argsort(-sim[i]) if j != i][:3]


def main() -> None:
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    works = json.loads(WORKS.read_text())
    (PUBLIC / 'art' / 'web').mkdir(parents=True, exist_ok=True)
    found = sorted(p for p in INBOX.iterdir() if p.suffix.lower() in KINDS)
    forged: list[Path] = []
    for path in found:
        try:
            im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
        except Exception as e:
            print(f'{path.name}: skipped, not readable ({e})')
            continue
        title, year = name_from(path)
        print(path.name)
        d = curator.draft(im)
        title = title or (d.title if d else 'Untitled')
        base = slug = re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-') or 'untitled'
        k = 2
        while any(w['id'] == slug for w in works):
            slug, k = f'{base}-{k}', k + 1
        im.thumbnail((2400, 2400), Image.LANCZOS)
        im.save(PUBLIC / 'art' / f'{slug}.jpg', quality=92, optimize=True)
        works.append({
            'id': slug, 'title': title, 'year_created': year,
            'medium': d.medium if d else '', 'artist_note': '',
            'ai_caption': d.ai_caption if d else '', 'tags': d.tags if d else [],
            'image_url': f'/art/{slug}.jpg', 'is_published': True,
            # drafted, but left out of the story until renamed to "chapter"
            **({'chapter_draft': {'head': d.chapter_head, 'body': d.chapter_body}} if d else {})})
        forged.append(path)
    look, vectors = embedder(), []
    for w in works:
        im = Image.open(PUBLIC / w['image_url'].lstrip('/')).convert('RGB')
        vectors.append(look(im))
        w['accent'] = accent(im)
        web = im.copy()
        web.thumbnail((1400, 1400), Image.LANCZOS)
        web.save(PUBLIC / 'art' / 'web' / f"{w['id']}.webp", quality=86, method=6)
        w['texture_url'] = f"/art/web/{w['id']}.webp"
    place(works, np.array(vectors))
    WORKS.write_text(json.dumps(works, indent=2, ensure_ascii=False) + '\n')
    for path in forged:  # only once everything is saved
        (INBOX / 'done').mkdir(exist_ok=True)
        path.rename(INBOX / 'done' / path.name)
    print(f'{len(forged)} new, {len(works)} galaxies in the sky.')


if __name__ == '__main__':
    main()
