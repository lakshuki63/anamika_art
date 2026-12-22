<p align="center"><img src="docs/banner.svg" alt="Anamika: a universe made of paint" width="100%"></p>

<p align="center">
  <img src="https://img.shields.io/badge/three.js-1d82b2?style=for-the-badge&logo=threedotjs&logoColor=white" alt="three.js">
  <img src="https://img.shields.io/badge/GLSL_shaders-04b5b6?style=for-the-badge&logo=opengl&logoColor=white" alt="GLSL shaders">
  <img src="https://img.shields.io/badge/React_19-2a55b8?style=for-the-badge&logo=react&logoColor=white" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-0d02c8?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Deep_learning-b22e73?style=for-the-badge&logo=tensorflow&logoColor=white" alt="Deep learning">
  <img src="https://img.shields.io/badge/Claude_agent-f6660a?style=for-the-badge&logo=anthropic&logoColor=white" alt="Claude agent">
  <img src="https://img.shields.io/badge/FastAPI-c38109?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI">
</p>

<h3 align="center"><i>Before there was a sky, there was a sheet of paper.<br>Then one drop fell.</i></h3>

**Anamika** means *the one without a name*. This is the story of a single nameless drop of paint, told across a universe where **every galaxy is a real painting**, taken apart pixel by pixel and sorted by colour.

Scroll, and a galaxy remembers what it was. Keep scrolling, and you fly *through* the paint to the next one.

## 🌌 Four ways to get lost

### 🔵 Follow the drop
Ten paintings, ten chapters. Ink becomes space, space bursts into pigment, pigment becomes pictures. Move across a painting and it comes apart under your pointer.

### 🟢 Roam the sky
All 19 paintings on one map. A vision network placed the ones that look alike side by side, and nobody told it which were eyes. Point at a galaxy and it gathers into its picture.

### 🔴 Collide two paintings
Send two galaxies into each other. A neural network, running in your own browser, paints what is born.

### 🟡 Tell the sky how you feel

| You say | The sky does |
| :-- | :-- |
| *"I feel angry today"* | flies you to **The Roar** |
| *"something peaceful, like evening"* | flies you to **Red Tide** |
| *"the closest thing to space, then collide it with the sea"* | finds **The Sky Inside**, then crashes it into **Red Tide** |

## 🧪 How a painting becomes a galaxy

```mermaid
flowchart LR
    A([A painting]) --> B[Find its pigments<br/>k-means in OKLab]
    B --> C[One spiral arm<br/>per pigment]
    C --> D([A galaxy])
    A --> E[MobileNetV3<br/>looks at it]
    E --> F[Its place on the map<br/>and its nearest kin]
    F --> D
    D --> G{Two collide}
    G --> H[Neural style transfer]
    H --> I([A new painting])
    style A fill:#1d82b2,color:#fff,stroke:none
    style B fill:#04b5b6,color:#06222a,stroke:none
    style C fill:#afc917,color:#1c2200,stroke:none
    style D fill:#eda70c,color:#2a1a00,stroke:none
    style E fill:#2a55b8,color:#fff,stroke:none
    style F fill:#5b4bd6,color:#fff,stroke:none
    style G fill:#f6660a,color:#2a0f00,stroke:none
    style H fill:#b43217,color:#fff,stroke:none
    style I fill:#b22e73,color:#fff,stroke:none
```

| | Piece | What is under it |
| :-: | :-- | :-- |
| ✨ | **Galaxies** | About a million GPU particles in custom GLSL. Bright paint falls to the core |
| 🏔️ | **Paint in relief** | Each pigment floats by how far it departs from the ground colour, so pictures have real depth |
| 🌫️ | **Space** | Domain-warped noise, tinted by whichever painting is nearest |
| 🗺️ | **The map** | MobileNetV3 embeddings, PCA for position, cosine similarity for neighbours |
| 💥 | **Collisions** | Two style-transfer networks in a web worker, through LiteRT |
| 💬 | **Guide, on device** | Universal Sentence Encoder, corrected for hubness, plus a small planner |
| 🤖 | **Guide, on server** | Claude in a tool-use loop: `look_at` · `light_up` · `fly_to` · `collide` ([muse.py](backend/app/muse.py)) |
| 🎵 | **Sound** | Every painting hums its own colours. Hue picks the note, brightness the octave |

The scene lowers its own detail when a device struggles, and visitors who prefer less motion get a calm gallery instead.

## 🚀 Launch it

The whole universe runs on its own:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**.

<details>
<summary><b>🛠️ Add the studio and the Claude guide</b></summary>
<br>

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

The studio is at `/admin`. For Claude, put `ANTHROPIC_API_KEY` in `backend/.env`; without it, the guide runs in the visitor's browser. The default model needs an organisation with 30-day data retention; set `CLAUDE_MODEL` to use another.

> ⚠️ **Before putting the backend online**, change `JWT_SECRET`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `backend/.env`. The defaults, `studio` / `artmind`, are public in this repository.

</details>

<details>
<summary><b>▲ Deploy to Vercel</b></summary>
<br>

Import the repository and set **Root Directory** to `frontend`. Everything else is detected, and `frontend/vercel.json` makes addresses such as `/sky` open directly.

This leaves out the studio and the Claude guide. They need the backend, which keeps a database and uploads on disk, so host it somewhere with permanent storage.

To host the site in any plain folder instead, build it with `PORTABLE=1 npm run build`.

</details>

<details>
<summary><b>🖌️ Add a painting</b></summary>
<br>

1. Drop photos in `art-inbox/`. A file called `Red Tide 2025.jpg` brings its own title and year.
2. In `backend/`, run `python -m app.forge`.

The forge straightens each picture, looks at it, finds its kin and gives it a place in the sky. With a Claude key it also drafts a caption, tags and a chapter.

All the words live in `frontend/src/works.json`, and their order is the order of the story. A work with a `chapter` is on the scrolling path; to use a drafted one, rename `chapter_draft` to `chapter`. `artist_note` is printed as a quotation, so only the artist should fill it in.

</details>

## 🌠 And in the end

<p align="center"><i>It never did find a name. It had been every colour instead.</i></p>

<sub>**Credits.** Style networks: Magenta's arbitrary image stylization (Ghiasi et al., 2017). Sentence encoder and MobileNetV3: Google MediaPipe. All Apache 2.0. Type: IM Fell Great Primer and Familjen Grotesk, both OFL. Code is under the [MIT License](LICENSE); the paintings belong to the artist and are not covered by it.</sub>
