# Anamika

An art website where every painting is a galaxy.

*Anamika* means "the one without a name". The site tells the story of one nameless drop of paint. It falls onto blank paper, the stain opens into space, and a big bang of pigment scatters into galaxies. Each galaxy is a real painting with its pixels sorted by colour. Scroll and the galaxy gathers itself into the painting; keep scrolling and you fly through the layers of paint to the next one.

| Place | What happens |
| --- | --- |
| **Story** `/` | The drop's journey through ten paintings, and back to paper |
| **Sky** `/sky` | Every painting on a map, look-alikes together. Point at a galaxy and it becomes its picture |
| **Collide** `/collide` | Two galaxies fall together and a neural network paints their child |
| **The guide** | Say how you feel; it plans a route and flies you there |
| **Works** `/works` | All the paintings, plainly. Also shown to visitors who prefer less motion or have no WebGL |
| **Studio** `/admin` | Upload, publish and delete |

## Run it

The site works on its own:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The backend adds the studio and the Claude guide:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

**Before putting it online**, change `JWT_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `backend/.env`. The defaults are `studio` / `artmind` and are public in this repository.

For Claude, put `ANTHROPIC_API_KEY` in `backend/.env`. Without it the guide runs in the visitor's browser instead. The default model needs an organisation with 30-day data retention; set `CLAUDE_MODEL` to use another.

## Deploy to Vercel

Import the repository on Vercel and set **Root Directory** to `frontend`. Everything else is detected. `frontend/vercel.json` makes addresses such as `/sky` open directly.

This puts the site online without the studio or the Claude guide: those need the backend, which keeps a database and uploads on disk, so host it somewhere with permanent storage.

## Add paintings

1. Drop photos in `art-inbox/`. A file called `Red Tide 2025.jpg` brings its own title and year.
2. Run `python -m app.forge` in `backend/`.

The forge straightens and resizes each picture, reads it with a vision network, finds its neighbours and gives it a place in the sky. With a Claude key it also drafts a caption, tags and a chapter.

All the words live in `frontend/src/works.json`. The order there is the order of the story. A work with a `chapter` is on the scrolling path; to use a drafted one, rename `chapter_draft` to `chapter`. `artist_note` is printed as a quotation, so only the artist should fill it in.

## How it is made

| Part | Technique |
| --- | --- |
| Galaxies | k-means in OKLab finds each painting's pigments; every pigment winds one spiral arm. About a million GPU particles in custom GLSL (three.js) |
| Paint relief | Each pigment floats by how far it departs from the ground colour, so pictures have real depth |
| Space | Domain-warped noise coloured by whichever painting is nearest |
| Map | MobileNetV3 image embeddings, PCA for position, cosine similarity for neighbours |
| Collisions | Arbitrary neural style transfer, two networks running in a web worker through LiteRT |
| Guide, on device | Universal Sentence Encoder, centred and corrected for hubness, plus a small planner |
| Guide, on server | Claude in a tool-use loop: `look_at`, `light_up`, `fly_to`, `collide` (`backend/app/muse.py`) |
| Sound | Hue picks the note, brightness the octave (Web Audio) |
| Rest | React, TypeScript, Vite, FastAPI, SQLite |

The scene lowers its own resolution and particle count when a device struggles.

`PORTABLE=1 npm run build` makes a build with relative paths that can be hosted in any folder.

## Credits

Style networks: Magenta's arbitrary image stylization (Ghiasi et al., 2017). Sentence encoder and MobileNetV3: Google MediaPipe. All Apache 2.0. Type: IM Fell Great Primer and Familjen Grotesk, both OFL.

The paintings belong to the artist and are not covered by the code's licence.
