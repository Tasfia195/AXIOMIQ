"""AXIOMIQ API — FastAPI application entry point.

Run locally:   uvicorn app.main:app --reload
API docs:      http://localhost:8000/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.routes import admin, ai, auth, datasets, knowledge, research
from app.core.config import settings
from app.db.session import SessionLocal, engine, init_db, uses_pgvector
from app.services.storage import get_storage

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("axiomiq")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    try:
        get_storage().ensure_bucket()
    except Exception as exc:  # noqa: BLE001 - the API can still start; uploads will report the error
        log.warning("Object storage is not reachable yet: %s", exc)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    description="Backend for AXIOMIQ: auth, datasets (S3), ML engine, AI assistant with RAG (pgvector).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, datasets.router, knowledge.router, ai.router, research.router, admin.router):
    app.include_router(r, prefix="/api")


@app.get("/api/health", tags=["system"])
def health():
    db_ok, vector_ok = False, False
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
            db_ok = True
            if uses_pgvector():
                vector_ok = bool(db.execute(text("SELECT 1 FROM pg_extension WHERE extname='vector'")).scalar())
    except Exception:  # noqa: BLE001
        pass
    return {"status": "ok" if db_ok else "degraded", "database": db_ok, "database_engine": engine.dialect.name,
            "pgvector": vector_ok,
            "vector_search": "pgvector (HNSW, cosine)" if vector_ok else "NumPy cosine similarity",
            "storage": settings.STORAGE_BACKEND, "ai_provider": settings.AI_PROVIDER}
