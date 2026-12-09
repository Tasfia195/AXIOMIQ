# AXIOMIQ 2.0 — Full-Stack Data Science Workspace

AXIOMIQ is a workspace for mathematics, statistics, machine learning and data science.
Version 2.0 turns the original browser-only (HTML + localStorage) prototype into a full-stack application:

| Layer | Technology | What it does in AXIOMIQ |
|---|---|---|
| **Frontend** | **Next.js 15 (React 19, TypeScript)** | All original tools ported to React pages and the same design, plus new AI pages and an admin panel |
| **Backend** | **Python 3.12, FastAPI** | REST API, JWT authentication, bcrypt password hashing, validation |
| **AI engine** | OpenAI-compatible client (Gemini / OpenAI / Groq / Ollama) + offline mock | AI Assistant chat, RAG over your own notes, AI Image Solver (vision), AI dataset insights, AI-drafted research reports |
| **Vector DB** | **PostgreSQL + pgvector** (SQLite fallback for zero-setup development) | Stores document chunk embeddings; cosine-similarity search with an HNSW index |
| **Object storage** | **S3** (AWS S3 / Supabase Storage; local folder fallback) | Every uploaded CSV, PDF/DOCX note, problem image and generated report |
| **ML engine** | pandas + scikit-learn | Dataset profiling, cleaning, DataGuard validation, feature ranking, real model training with metrics and explainability |

---

## Architecture

```mermaid
flowchart LR
    U[Student's browser] -->|Next.js pages| FE[Frontend<br/>Next.js / React]
    FE -->|REST + JWT| API[FastAPI backend<br/>Python]
    API --> PG[(PostgreSQL<br/>+ pgvector)]
    API --> S3[(S3 / MinIO<br/>file storage)]
    API --> ML[ML engine<br/>pandas · scikit-learn]
    API --> AI[AI engine]
    AI -->|chat · vision · embeddings| LLM[Gemini / OpenAI / Groq / Ollama]
    U -. presigned download links .-> S3
```

**RAG pipeline (Knowledge Base → AI Assistant)**

```
Upload PDF/DOCX/TXT/MD ─► S3 ─► extract text ─► split into ~1000-char chunks ─► embeddings
      ─► pgvector (document_chunks.embedding, HNSW cosine index)
Question ─► embed ─► top-k cosine search (only this user's chunks) ─► chunks added to the prompt ─► LLM answer with [1] [2] citations
```

---

## Features

**Original tools (now React, instant in the browser):** Scientific Calculator, Statistics, Correlation, Probability
(basic, nPr/nCr, binomial), ML Metrics, Linear Algebra (any-size matrices, determinant up to 6×6, vectors),
Data Science Tools (scaling, IQR outliers, split planner, encoding), Research Labs (regression, confidence interval,
normal distribution with probabilities), Membership, My Account.

**New / now backed by the server:**

- **Accounts** — register/login with bcrypt + JWT, profile, password change, plan selection, activity log.
- **Dataset Analyzer (Python)** — CSV upload to S3; pandas profile (types, missing values, stats, outliers, top values,
  correlation heatmap, preview); histograms; cleaning (impute mean/median/mode, drop rows, duplicates, IQR outliers,
  Min-Max / Z-score) saved as a *new* dataset so the original is never changed; **DataGuard** validation with custom
  min/max rules, severity-ranked findings and recommendations; **AI insights** on the dataset profile.
- **Knowledge Base (RAG + pgvector)** — upload notes/papers, see chunk counts, semantic search with similarity scores,
  re-index after changing the embedding model.
- **AI Assistant** — chat sessions saved in Postgres, five modes (Q&A, explain, maths, Python code, research supervisor),
  answers grounded in your knowledge base with clickable sources, optionally aware of an attached dataset.
- **AI Image Solver** — image stored in S3, solved step by step by a vision model, history with images.
- **Research Workspace** — projects saved in Postgres, linked dataset, mutual-information feature ranking,
  **real model training** (8 classifiers / 8 regressors) with a proper preprocessing pipeline, held-out test metrics,
  baseline comparison, confusion matrix, permutation-importance explainability, **target-leakage warning**,
  experiment history, evaluation of your own predictions, and an **AI-drafted research report** (Markdown, saved to S3).
- **Admin Panel** — platform statistics, most-used tools, recent activity, user role management.

---

## Quick start (no Docker — FastAPI + Next.js)

Requirements: **Python 3.12** (tick “Add python.exe to PATH”) and **Node.js LTS**.

**Windows:** double-click `backend/start-backend.bat`, then double-click `frontend/start-frontend.bat`.
**macOS/Linux:** run `backend/start-backend.sh` and `frontend/start-frontend.sh` in two terminals.

Or manually:

```bash
# Terminal 1 — FastAPI backend
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env             # macOS/Linux: cp .env.example .env
uvicorn app.main:app --reload      # http://localhost:8000/docs

# Terminal 2 — Next.js frontend
cd frontend
copy .env.local.example .env.local
npm install
npm run dev                        # http://localhost:3000
```

Register with `admin@axiomiq.dev` to get the admin role.

### Configuration modes (all in `backend/.env`, no code changes)

| Setting | Default (zero setup) | Production / full requirement |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./axiomiq.db` — vectors stored as JSON, cosine search with NumPy | `postgresql+psycopg://…` — **PostgreSQL + pgvector**, HNSW index, `<=>` cosine search (free: Supabase → Connect → *Session pooler*) |
| `STORAGE_BACKEND` | `local` — files in `backend/storage/` | `s3` — **AWS S3** or **Supabase Storage** (S3-compatible) with presigned URLs |
| `AI_PROVIDER` | `mock` — offline demo answers | `gemini` (free key: https://aistudio.google.com/apikey), `openai`, `groq`, `ollama` |

`/api/health` shows which database, vector search and storage are active.
After switching the database or the embedding provider, open **Knowledge Base → Re-index all**.

**Supabase (PostgreSQL + pgvector + S3 in one free account):**
1. New project (region Singapore, password with letters/digits only).
2. *Connect → Session pooler* → copy the URI into `DATABASE_URL`, changing `postgresql://` to `postgresql+psycopg://`.
3. *Storage → New bucket* `axiomiq` (private). *Project Settings → Storage → S3 Connection* → endpoint, region, new access key.
4. Fill the `S3_…` lines in `.env`, set `STORAGE_BACKEND=s3`, restart the backend.

### Tests

```bash
cd backend
pytest        # ML engine unit tests + full API tests on a temporary SQLite database
```

---

## Demo script (≈5 minutes)

1. **Register** → dashboard shows the AI status pill.
2. **Dataset Analyzer** → upload `samples/student_performance.csv`. Point out quality score, missing cells, duplicates.
   *DataGuard*: add rule `attendance_pct` 0–100 → 3 violations. *Clean*: median + remove duplicates → new dataset.
   *Visualize*: histogram + correlation heatmap. *AI Insights*.
3. **Storage** → Supabase *Storage → axiomiq* (or `backend/storage/`) → files under `users/<id>/datasets/`.
4. **Research Workspace** → new project, link the cleaned dataset, target `result`, Random Forest → accuracy 1.0 and a
   **leakage warning** about `final_score`. Exclude `final_score`, retrain → realistic accuracy, permutation importance.
   Generate the AI report.
5. **Knowledge Base** → upload `samples/statistics-notes.md`, search “which test compares two group means”.
6. **AI Assistant** → ask the same question; the answer cites the note as [1].
7. **Admin Panel** (admin account) → statistics and activity.

---

## Project structure

```
AXIOMIQ/
├── samples/                    # demo CSV + study notes
├── backend/                    # Python / FastAPI
│   ├── app/
│   │   ├── main.py             # app, CORS, startup (pgvector extension, tables, storage), /api/health
│   │   ├── core/               # settings (.env), JWT + bcrypt
│   │   ├── db/session.py       # SQLAlchemy engine/session
│   │   ├── models/             # users, datasets, documents, document_chunks (Vector), chats, projects, experiments …
│   │   ├── schemas/            # Pydantic request/response models
│   │   ├── services/
│   │   │   ├── storage.py      # S3 (boto3) / local storage
│   │   │   ├── ml_engine.py    # pandas + scikit-learn engine
│   │   │   └── ai/             # engine.py (providers, embeddings), rag.py (pgvector), documents.py, prompts.py
│   │   ├── api/routes/         # auth, datasets, knowledge, ai, research, admin
│   │   └── scripts/create_admin.py
│   └── tests/
└── frontend/                   # Next.js / React / TypeScript
    ├── app/
    │   ├── login, register
    │   └── (workspace)/        # dashboard, scientific, statistics, … dataset-lab, knowledge-base, ai-assistant, admin
    ├── components/             # Shell (sidebar/topbar), charts, ui helpers
    └── lib/                    # api client, auth context, maths functions, navigation
```

## Main API endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Create account / sign in (returns JWT) |
| GET/PATCH | `/api/me` | Current user / update profile |
| POST | `/api/datasets` | Upload CSV → S3 + profile |
| POST | `/api/datasets/{id}/clean` · `/validate` · `/train` | Clean, DataGuard, train model |
| GET | `/api/datasets/{id}/histogram` · `/features` · `/download` | Chart data, feature ranking, presigned S3 URL |
| POST | `/api/knowledge` · `/api/knowledge/search` | Upload + embed document · vector search |
| POST | `/api/ai/chat` | Assistant with RAG |
| POST | `/api/ai/solve-image` | Vision solver |
| POST | `/api/ai/datasets/{id}/insights` | AI review of a dataset |
| CRUD | `/api/research/projects` · `POST …/{id}/report` | Research projects · AI report |
| GET | `/api/admin/stats` · `/users` · `/activity` | Admin |

Full, interactive documentation: http://localhost:8000/docs (while the backend is running)

## Security notes

Passwords are hashed with bcrypt; sessions use signed JWTs (change `JWT_SECRET`); every query is scoped to the signed-in
user; uploads have type and size limits; S3 objects are private and shared only through short-lived presigned URLs;
the calculator only evaluates whitelisted maths functions. For production also use HTTPS, a managed Postgres, and
rate limiting.
