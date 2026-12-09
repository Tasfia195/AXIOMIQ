"""Retrieval-Augmented Generation on top of pgvector."""
from __future__ import annotations

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import uses_pgvector
from app.models import Document, DocumentChunk
from app.services.ai.documents import chunk_text, extract_text
from app.services.ai.engine import get_engine


def index_document(db: Session, document: Document, filename: str, data: bytes) -> int:
    """Extract text, split into chunks, embed and store the vectors. Returns the number of chunks."""
    text = extract_text(filename, data)
    chunks = chunk_text(text)
    vectors = get_engine().embed(chunks)
    db.query(DocumentChunk).filter(DocumentChunk.document_id == document.id).delete()
    for i, (content, vec) in enumerate(zip(chunks, vectors)):
        db.add(
            DocumentChunk(
                document_id=document.id, user_id=document.user_id, chunk_index=i, content=content, embedding=vec
            )
        )
    document.n_chunks = len(chunks)
    document.n_characters = len(text)
    document.status = "ready"
    document.error = ""
    return len(chunks)


def search(
    db: Session, user_id: str, query: str, top_k: int | None = None, document_ids: list[str] | None = None
) -> list[dict]:
    """Cosine-similarity search over the user's chunks (pgvector `<=>` operator)."""
    top_k = top_k or settings.RAG_TOP_K
    qvec = get_engine().embed([query])[0]
    if not uses_pgvector():
        return _search_numpy(db, user_id, qvec, top_k, document_ids)
    distance = DocumentChunk.embedding.cosine_distance(qvec).label("distance")
    stmt = (
        select(DocumentChunk, Document.title, distance)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(DocumentChunk.user_id == user_id)
        .order_by(distance)
        .limit(top_k)
    )
    if document_ids:
        stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))
    results = []
    for chunk, title, dist in db.execute(stmt).all():
        results.append(
            {
                "document_id": chunk.document_id,
                "title": title,
                "chunk_index": chunk.chunk_index,
                "content": chunk.content,
                "score": round(1 - float(dist), 4),  # cosine similarity
            }
        )
    return results


def _search_numpy(db: Session, user_id: str, qvec: list[float], top_k: int, document_ids: list[str] | None) -> list[dict]:
    """Same search without pgvector (SQLite mode): cosine similarity computed with NumPy."""
    stmt = (
        select(DocumentChunk, Document.title)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(DocumentChunk.user_id == user_id)
    )
    if document_ids:
        stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))
    rows = db.execute(stmt).all()
    if not rows:
        return []
    matrix = np.array([chunk.embedding for chunk, _ in rows], dtype=float)
    q = np.array(qvec, dtype=float)
    norms = np.linalg.norm(matrix, axis=1) * (np.linalg.norm(q) or 1.0)
    sims = matrix @ q / np.where(norms == 0, 1.0, norms)
    order = np.argsort(-sims)[:top_k]
    return [
        {
            "document_id": rows[i][0].document_id,
            "title": rows[i][1],
            "chunk_index": rows[i][0].chunk_index,
            "content": rows[i][0].content,
            "score": round(float(sims[i]), 4),
        }
        for i in order
    ]


def format_sources(hits: list[dict]) -> str:
    return "\n\n".join(
        f"[Source {i + 1} — {h['title']}, part {h['chunk_index'] + 1}]\n{h['content']}" for i, h in enumerate(hits)
    )
