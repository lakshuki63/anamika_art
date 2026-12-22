> **Historical.** This was the specification for the first version. The site has since been redesigned; see README.md.

# ArtMind Gallery — Build Specification

> Working codename: **ArtMind**. Rename freely — search-and-replace "ArtMind" once you pick a name.
>
> **Purpose of this document**: this is a complete build spec for a personal digital art gallery with a multimodal AI layer, built entirely on free-tier resources. Hand this whole file to an AI coding agent (Claude Code, Cursor, etc.) as the source of truth, or follow it yourself phase by phase. Each phase has a "definition of done" so you always know what "finished" looks like before moving on.

---

## 1. Vision

A personal gallery for your drawings that isn't just a static grid of images — it understands your art. Visitors can search it by feeling rather than keyword, watch your style evolve over time on an interactive map, and ask an AI guide questions that it answers using both what you've written about each piece *and* the visual relationships between your works.

### 1.1 The three novelty pillars

Personal art portfolios with an "AI chatbot bolted on" are common. The combination below is not — each pillar individually exists elsewhere, but stitched together around one body of personal work, this specific combination is genuinely uncommon:

1. **Search by vibe, not keyword.** A visitor types "something dark and chaotic" or "calm, minimal, ink" and gets back actual matching pieces — using CLIP's joint text-image embedding space, not tag matching. No one tagged "chaotic" anywhere; the model just understands the visual concept.
2. **An interactive style map.** Every drawing is plotted as a point in a 2D space (via UMAP on CLIP embeddings), colored by date. Visitors can literally watch clusters form and drift — your "style evolution," visualized rather than described.
3. **A multimodal RAG art guide.** The chatbot doesn't only retrieve text (artist notes, captions) — it can also reason over the visual embedding space itself ("which of my pieces is most visually similar to this one," "describe how my style has shifted"). Most "chat with my portfolio" bots are text-only RAG; this one can answer questions that require *seeing* relationships between pieces.

None of these require a GPU, a paid API, or training a model from scratch — all three run on free, pretrained models.

---

## 2. Feature list

### Core (must-have)
- Public gallery: responsive grid, lightbox view, per-piece detail page (title, year, medium, story/caption, tags)
- Admin panel (authenticated): upload artwork, edit metadata, publish/unpublish, delete
- Automatic image cleanup on upload (deskew, crop, color correction)
- Automatic style/mood tagging on upload (zero-shot, no manual tagging required)
- Automatic draft caption generation on upload (editable before publishing)
- "Search by vibe" — natural-language semantic search across the whole gallery
- AI art guide chatbot, grounded in your real metadata, available on every piece and gallery-wide

### Differentiator (the novelty pillars)
- Interactive style map (UMAP scatterplot of embeddings, colored/filterable by date)
- "Find visually similar pieces" on every artwork detail page
- AI-generated "style evolution" summary, regenerated as you add new work

### Stretch (optional, do later)
- LoRA-style fine-tuning of caption tone on your own writing voice
- Public "guess the year" mini-game using the embeddings
- RSS/social auto-post when you publish a new piece

---

## 3. Tech stack (free-tier first)

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite + Tailwind | Fast, free hosting on Vercel/Netlify |
| Backend | FastAPI (Python) | One language across API + ML pipeline — simpler than splitting Node/Python |
| Database | PostgreSQL (Render/Neon free tier) or SQLite for local dev | Metadata storage |
| Vector store | Chroma (embedded, local disk) | Free, no separate server, persists to disk |
| Image embeddings + zero-shot tagging | `openai/clip-vit-base-patch32` via HF `transformers`, run **locally** in the backend | Free, small enough (~600MB) to run on a free server tier, no network dependency for indexing |
| Text embeddings (for RAG) | `sentence-transformers/all-MiniLM-L6-v2`, run **locally** | Free, ~80MB, fast |
| Draft captioning | `Salesforce/blip-image-captioning-base` via `transformers`, run **locally** | Free, lightweight image-to-text |
| Chat generation (the actual LLM) | **Hugging Face Inference API** (serverless, free tier) — default model `mistralai/Mistral-7B-Instruct-v0.3` | Running a 7B+ LLM locally isn't realistic on free hosting; HF's hosted inference is the free way to get real generation quality |
| Dimensionality reduction | `umap-learn` (free Python lib) | Powers the style map |
| Image cleanup | OpenCV (`opencv-python`) | Deskew/crop/color-correct scans |
| Auth (admin) | Simple JWT auth, single admin user, password hashed with `passlib` | You're the only admin — no need for a full user system |
| Frontend hosting | Vercel or Netlify (free) | |
| Backend hosting | Render or Railway (free tier) | |

**Note on the local-vs-API split**: embeddings/tagging/captioning run locally because they're small, need to run on every upload, and shouldn't depend on network/rate limits during indexing. Chat generation goes through the HF Inference API because it's the one piece too large to self-host for free. If you later want higher-quality chat, the backend's chat module is written so you can swap in the Claude API by changing one function — see §8.4.

---

## 4. System architecture

```
                         ┌─────────────┐
                         │   Visitor    │
                         └──────┬──────┘
                                │
                       ┌────────▼─────────┐
                       │  React frontend   │
                       │ gallery / search / │
                       │  chat / style map  │
                       └────────┬──────────┘
                                │  REST (JSON)
                       ┌────────▼──────────┐
                       │  FastAPI backend   │
                       │  /gallery /search   │
                       │  /chat /admin       │
                       └──┬──────┬──────┬──┘
                          │      │      │
              ┌───────────┘      │      └────────────┐
              ▼                  ▼                   ▼
      ┌───────────────┐  ┌──────────────┐   ┌──────────────────┐
      │  Postgres DB   │  │ Chroma store  │   │ HF Inference API  │
      │ artwork metadata│  │ CLIP + text   │   │ (chat generation)  │
      │                │  │  embeddings   │   │                    │
      └───────────────┘  └──────────────┘   └──────────────────┘
              ▲                  ▲
              │                  │
        ┌─────┴──────────────────┴─────┐
        │      Ingestion pipeline       │
        │  OpenCV cleanup → BLIP caption │
        │  → CLIP embed/tag → UMAP refit │
        └───────────────┬───────────────┘
                         │
                ┌────────▼────────┐
                │  Admin uploads   │
                │ (scans / photos) │
                └─────────────────┘
```

---

## 5. Data model

```sql
CREATE TABLE artworks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title           TEXT NOT NULL,
    year_created    INT,
    medium          TEXT,                 -- e.g. "ink on paper", "digital"
    artist_note     TEXT,                 -- your own words, optional
    ai_caption      TEXT,                 -- BLIP-generated, editable
    tags            TEXT[],               -- CLIP zero-shot tags, editable
    image_url       TEXT NOT NULL,        -- cleaned image
    raw_image_url   TEXT,                 -- original upload, kept for reference
    clip_embedding  FLOAT8[],             -- duplicated into Chroma; kept here too for the style map query
    is_published    BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT now(),
    updated_at      TIMESTAMP DEFAULT now()
);

CREATE TABLE admin_user (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username        TEXT UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL
);
```

Chroma holds two collections:
- `artwork_image_embeddings` — CLIP image embeddings, keyed by artwork id (powers vibe search + similarity)
- `artwork_text_chunks` — sentence-transformer embeddings of artist_note + ai_caption, keyed by artwork id (powers the RAG chatbot)

---

## 6. API specification

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/artworks` | none | List published artworks (paginated) |
| GET | `/api/artworks/{id}` | none | Single artwork detail |
| GET | `/api/artworks/{id}/similar` | none | Top-k visually similar published artworks (CLIP cosine search) |
| GET | `/api/search?q=` | none | Vibe search — embeds `q` with CLIP text encoder, returns nearest artworks |
| GET | `/api/style-map` | none | All published artworks' 2D UMAP coordinates + date, for the map view |
| POST | `/api/chat` | none | `{message, artwork_id?}` → RAG-grounded reply from the art guide |
| POST | `/api/admin/login` | none | `{username, password}` → JWT |
| POST | `/api/admin/artworks` | JWT | Upload raw image; triggers the ingestion pipeline; returns draft record |
| PATCH | `/api/admin/artworks/{id}` | JWT | Edit metadata, set `is_published` |
| DELETE | `/api/admin/artworks/{id}` | JWT | Remove artwork (and its embeddings) |
| POST | `/api/admin/recompute-style-map` | JWT | Re-run UMAP fit after a batch of changes |

---

## 7. Admin panel & upload workflow

This answers "when do I upload my art": **through the admin panel, whenever you want — there's no fixed schedule.** The workflow per piece:

1. Log in at `/admin` with your single admin account.
2. Upload a raw scan or phone photo (`POST /api/admin/artworks`).
3. The ingestion pipeline runs automatically and returns a **draft**:
   - OpenCV-cleaned image (deskewed, cropped, color-corrected)
   - A BLIP draft caption
   - 3–5 CLIP zero-shot tags from a fixed candidate label set (style, mood, medium-ish descriptors)
   - A CLIP image embedding (stored, not shown)
4. You review the draft in the admin UI — edit the caption, adjust tags, add your own artist note, set the year/medium.
5. Click **Publish**. This:
   - Sets `is_published = true`
   - Writes the image embedding into Chroma's image collection
   - Embeds `artist_note + ai_caption` into Chroma's text collection (for the chatbot)
   - Marks the style map as stale (recomputed on the next batch or on demand via `/api/admin/recompute-style-map`)
6. The piece is now live on the public gallery, searchable by vibe, chattable, and plotted on the style map.

You can publish one piece at a time as you digitize your backlog — there's no requirement to batch-upload everything before launch. A gallery with 5 pieces and a working chatbot is a better demo than an empty gallery with a roadmap.

---

## 8. ML/AI pipeline details

### 8.1 Image cleanup (OpenCV)
- Convert to grayscale, threshold to find the paper boundary, perspective-warp to a clean rectangle (handles photographed-at-an-angle scans)
- Auto white-balance / contrast stretch
- Save both the raw and cleaned image; only the cleaned one is shown publicly

### 8.2 Captioning + tagging
- BLIP (`blip-image-captioning-base`) generates a one-sentence draft caption — purely a starting point for you to edit, never published unedited
- CLIP zero-shot classification against a fixed label set, e.g.:
  `["surreal", "realistic", "abstract", "minimal", "chaotic", "calm", "dark", "vibrant", "ink", "pencil sketch", "digital painting", "watercolor", "monochrome", "geometric", "organic"]`
  Take the top-5 scoring labels as tags. Extend this list as you notice gaps in your own work.

### 8.3 Embeddings
- CLIP image embedding → Chroma `artwork_image_embeddings` (powers vibe search + similarity + style map)
- Sentence-transformer embedding of text fields → Chroma `artwork_text_chunks` (powers chatbot retrieval)

### 8.4 Chat generation (swappable)
Write one function, `generate_reply(prompt: str) -> str`, with two implementations behind a flag:
- **Default (free)**: call the HF Inference API (`mistralai/Mistral-7B-Instruct-v0.3` or similar instruct model) with the retrieved context + question.
- **Optional upgrade**: swap in the Anthropic API (Claude) for noticeably better instruction-following and reasoning, if you decide it's worth a small paid cost later. Keep both implementations behind one interface so switching is a one-line change.

RAG flow for `/api/chat`:
1. Embed the user's question with the sentence-transformer.
2. Retrieve top-k chunks from `artwork_text_chunks` (and, if the question seems to be about visual similarity/style — detect via simple keyword check, e.g. "similar", "style", "compare" — also query `artwork_image_embeddings`).
3. Build a prompt: system instructions (you're a guide to this artist's gallery, answer only from the given context, be concise) + retrieved context + question.
4. Call `generate_reply`, return the answer.

### 8.5 Style map
- Pull all published CLIP embeddings, fit `umap-learn` down to 2D
- Store `(x, y)` per artwork alongside `year_created` for coloring
- Recompute on demand (`/api/admin/recompute-style-map`) rather than on every single upload — UMAP needs the full set to produce a stable layout

---

## 9. Repository structure

```
artmind-gallery/
├── frontend/
│   ├── src/
│   │   ├── components/   (Gallery, Lightbox, ChatWidget, StyleMap, SearchBar)
│   │   ├── pages/         (Home, ArtworkDetail, Admin)
│   │   └── api/            (typed fetch wrappers)
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── routers/        (gallery.py, search.py, chat.py, admin.py)
│   │   ├── pipeline/       (cleanup.py, caption.py, tag.py, embed.py)
│   │   ├── rag/            (retrieve.py, generate.py)
│   │   ├── models.py
│   │   ├── auth.py
│   │   └── main.py
│   ├── requirements.txt
│   └── .env.example
├── data/
│   ├── raw/                (original uploads)
│   └── processed/          (cleaned images)
└── README.md
```

---

## 10. Environment variables

```
DATABASE_URL=postgresql://...
HF_API_TOKEN=...              # free HF account token, for the Inference API
JWT_SECRET=...
ADMIN_USERNAME=...
ADMIN_PASSWORD=...            # hashed at setup, not stored in plaintext
CHROMA_PERSIST_DIR=./chroma_data
```

---

## 11. Build roadmap (phased, with definitions of done)

**Phase 0 — Content prep**
- Digitize whatever drawings you can this week (phone photo is fine).
- Done when: you have at least 5–10 images in `data/raw/`.

**Phase 1 — Static gallery MVP**
- React grid + lightbox, FastAPI serving artwork records from Postgres/SQLite, no AI yet.
- Done when: deployed, publicly viewable, shows your real pieces.

**Phase 2 — Ingestion pipeline**
- OpenCV cleanup + BLIP captioning + CLIP tagging/embedding, wired into the admin upload endpoint.
- Done when: uploading a raw photo produces a cleaned image + draft caption + tags automatically.

**Phase 3 — Admin panel**
- Login, upload form, edit/publish/delete UI.
- Done when: you can fully manage the gallery without touching the database directly.

**Phase 4 — Vibe search + similarity**
- `/api/search` and `/api/artworks/{id}/similar` wired to the CLIP image collection.
- Done when: typing a mood phrase returns sensible matches.

**Phase 5 — Style map**
- UMAP fit, `/api/style-map`, interactive scatterplot on the frontend.
- Done when: clicking a point opens that artwork; clusters are visually distinguishable.

**Phase 6 — RAG chatbot**
- Text embeddings, retrieval, HF Inference API generation, chat widget.
- Done when: the bot answers real questions about specific pieces without hallucinating facts not in your metadata.

**Phase 7 — Polish + README**
- Mobile responsiveness, loading states, demo GIF, architecture diagram in the README.
- Done when: a stranger can understand and try the project from the README alone.

---

## 12. Stretch goals (after launch)
- Fine-tune caption tone on your own writing style (LoRA on a small open model)
- "Style evolution" auto-generated written summary, regenerated as new work is added
- Public API rate-limited demo mode so visitors can try the chatbot without auth

---

## 13. GitHub presentation checklist
- [ ] README has a live demo link
- [ ] README has a short GIF of: vibe search → style map → chatbot
- [ ] Architecture diagram embedded in README
- [ ] Clear "why this is different" section (the three novelty pillars)
- [ ] `LICENSE` file
- [ ] Pinned on your profile