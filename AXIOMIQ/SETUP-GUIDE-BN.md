# AXIOMIQ 2.0 — সেটআপ গাইড (বাংলা) — Docker ছাড়া

| অংশ | Technology |
|---|---|
| Backend | **FastAPI (Python)** |
| Frontend | **Next.js / React** |
| AI Engine | Gemini / OpenAI / Groq / Ollama (key না থাকলে offline demo mode) |
| Vector DB | **PostgreSQL + pgvector** (Supabase) — setup ছাড়া চালালে SQLite + NumPy |
| File Storage | **S3** (Supabase Storage / AWS) — setup ছাড়া চালালে local folder |

Docker লাগবে না। শুধু **Python** আর **Node.js** লাগবে।

---

## ধাপ ১ — Python ও Node.js install (একবারই)

1. **Python 3.12**: https://www.python.org/downloads/release/python-3128/ → "Windows installer (64-bit)"
   - ⚠ প্রথম screen-এ **"Add python.exe to PATH"** অবশ্যই tick দেবে।
2. **Node.js LTS**: https://nodejs.org → default option-এ install।
3. নতুন Command Prompt খুলে check করো:
   ```
   python --version
   node --version
   ```

## ধাপ ২ — Backend চালাও (FastAPI)

`AXIOMIQ\backend` folder-এ **`start-backend.bat`** double-click করো।
- প্রথমবার package install হতে ৩–৫ মিনিট লাগবে।
- `Uvicorn running on http://127.0.0.1:8000` দেখলে backend ready।
- Browser-এ http://localhost:8000/docs খুললে সব API দেখা যাবে।
- **এই window বন্ধ করবে না।**

## ধাপ ৩ — Frontend চালাও (Next.js)

`AXIOMIQ\frontend` folder-এ **`start-frontend.bat`** double-click করো।
- প্রথমবার `npm install` হতে কয়েক মিনিট লাগবে।
- `Ready` দেখলে browser-এ খোলো: **http://localhost:3000**
- **এই window-ও খোলা রাখো।**

## ধাপ ৪ — Account

**Create an account** → email **`admin@axiomiq.dev`** দিয়ে register করো → এটা admin account হবে (Admin Panel দেখা যাবে)।

✅ এখানেই app পুরোপুরি চলবে।

---

## ধাপ ৫ — Submission-এর জন্য: PGVector + S3 চালু করা (Supabase, free, ~১৫ মিনিট)

Teacher PGVector আর S3 চেয়েছেন, তাই এই ধাপটা করে নেওয়া ভালো। শুধু `.env` file বদলাতে হবে, code না।

1. https://supabase.com → Sign up → **New project**
   - Password: শুধু অক্ষর আর সংখ্যা (যেমন `Axiomiq2026db`)
   - Region: **Singapore**
2. **Database URL**: উপরে **Connect** → **Session pooler** → URI copy করো।
3. **Bucket**: বাঁ দিকে **Storage** → **New bucket** → নাম `axiomiq` → Private → Create।
4. **S3 key**: **Project Settings → Storage → S3 Connection** → Endpoint ও Region copy করো → **New access key** → Access key ID ও Secret copy করো (secret একবারই দেখায়)।
5. `backend\.env` file Notepad-এ খুলে এই লাইনগুলো বদলাও:
   ```
   DATABASE_URL=postgresql+psycopg://postgres.তোমার-ref:তোমার-password@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   STORAGE_BACKEND=s3
   S3_BUCKET=axiomiq
   S3_REGION=ap-southeast-1
   S3_ENDPOINT_URL=https://তোমার-ref.supabase.co/storage/v1/s3
   S3_PUBLIC_ENDPOINT_URL=https://তোমার-ref.supabase.co/storage/v1/s3
   AWS_ACCESS_KEY_ID=তোমার-access-key
   AWS_SECRET_ACCESS_KEY=তোমার-secret
   ```
   ⚠ `postgresql://` এর জায়গায় **`postgresql+psycopg://`** লিখবে। `[YOUR-PASSWORD]` এর জায়গায় আসল password (bracket ছাড়া)।
   (লাইনের শুরুতে `#` থাকলে মুছে দেবে।)
6. Backend window বন্ধ করে আবার `start-backend.bat` চালাও।
7. Check: http://localhost:8000/api/health → `"pgvector": true` দেখালে PGVector চালু। নতুন database তাই আবার register করতে হবে।

## ধাপ ৬ — আসল AI (optional, free)

1. https://aistudio.google.com/apikey থেকে key নাও।
2. `backend\.env`-এ: `AI_PROVIDER=gemini` আর `AI_API_KEY=তোমার-key`
3. Backend restart → Knowledge Base-এ **Re-index all**।

---

## Teacher-কে Demo (৫ মিনিট)

1. **Dataset Analyzer** → `samples\student_performance.csv` upload → quality score, missing, duplicate।
   **DataGuard**: `attendance_pct` rule 0–100 → ৩টা ভুল ধরা পড়বে। **Clean**: median + remove duplicates। **Visualize**। **AI Insights**।
2. **Supabase → Storage → axiomiq** → upload হওয়া file দেখাও (S3)।
3. **Research Workspace** → নতুন project → cleaned dataset link → target `result`, Random Forest → accuracy 1.0 + **leakage warning**।
   `final_score` ও `student_id` exclude করে আবার train → বাস্তব accuracy + feature importance → **Generate Report**।
4. **Knowledge Base** → `samples\statistics-notes.md` upload → search: `which test compares two group means`।
5. **AI Assistant** → একই প্রশ্ন → উত্তরে [1] source (RAG)।
6. **Supabase → Table Editor → document_chunks** → `embedding` column = pgvector।
7. **Admin Panel**।

## Viva-র জন্য: কোন জিনিস কোথায়

- **FastAPI backend:** `backend/app/main.py`, routes: `backend/app/api/routes/`
- **AI engine:** `backend/app/services/ai/engine.py`, `rag.py`, `prompts.py`
- **PGVector:** `backend/app/models/__init__.py` (`Vector(768)` + HNSW index), search: `rag.py` (`cosine_distance`)
- **S3:** `backend/app/services/storage.py` (boto3)
- **Next.js:** `frontend/app/` (প্রতিটা tool আলাদা page), API call: `frontend/lib/api.ts`
- **ML:** `backend/app/services/ml_engine.py`

## সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| `python is not recognized` | Python আবার install করো, **Add to PATH** tick দিয়ে |
| pip install-এ error (numpy/pandas build) | Python **3.12** ব্যবহার করো |
| "Cannot reach the AXIOMIQ API" | Backend window চালু আছে কিনা দেখো |
| Database connection error | **Session pooler** URL, `postgresql+psycopg://`, আর password ঠিক আছে কিনা দেখো |
| S3 error, সময় নেই | `.env`-এ `STORAGE_BACKEND=local` দিয়ে restart করো |
| Port 8000/3000 busy | আগের window বন্ধ করো |
