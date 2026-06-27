# ArtMind Gallery

An AI-aware personal art gallery: browse an editorial collection, search by feeling, explore visual relationships on a style map, and ask a grounded gallery guide about the work.

## What makes it different

- **Vibe search** ranks artwork using a shared semantic vocabulary instead of literal title matching.
- **Style map** turns image embeddings into a navigable visual timeline.
- **Grounded guide** answers from artwork metadata and visual relationships, with an optional Hugging Face generation layer.

## Run locally

### Backend

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Demo admin credentials are `studio` / `artmind` (change them in production).

The frontend includes the curated demo dataset as an offline fallback, so the full public experience remains usable when the API is not running.

## Configuration

Copy `backend/.env.example` to `backend/.env`. The ML stack is deliberately progressive: the app works immediately with lightweight deterministic embeddings, captions, and tags; installing the optional packages and enabling `USE_ML_MODELS=true` activates CLIP/BLIP/SentenceTransformer inference.

## API

FastAPI exposes the complete contract at `http://localhost:8000/docs`: gallery, detail, similarity, vibe search, style map, chat, JWT login, upload, edit, publish, delete, and map recomputation.

## Generated demo artwork

The four bundled demo images were generated specifically for this project and can be replaced from the admin studio with the artist's own scans.

## License

MIT
