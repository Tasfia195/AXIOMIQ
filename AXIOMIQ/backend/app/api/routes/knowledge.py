"""Knowledge base: upload study material to S3, embed it into pgvector, semantic search."""
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity, read_upload
from app.core.config import settings
from app.db.session import get_db
from app.models import Document, User
from app.schemas import DocumentOut, SearchIn
from app.services.ai import rag
from app.services.ai.documents import SUPPORTED_EXTENSIONS, ExtractionError
from app.services.ai.engine import AIError, get_engine
from app.services.storage import build_key, get_storage

router = APIRouter(prefix="/knowledge", tags=["knowledge base"])


def _owned(db: Session, user: User, document_id: str) -> Document:
    doc = db.get(Document, document_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(404, "Document not found.")
    return doc


@router.get("", response_model=list[DocumentOut])
def list_documents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Document).where(Document.user_id == user.id).order_by(Document.created_at.desc())).all()


@router.post("", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    data = await read_upload(file, settings.MAX_DOCUMENT_MB, SUPPORTED_EXTENSIONS)
    filename = file.filename or "document.txt"
    key = build_key(user.id, "documents", filename)
    await run_in_threadpool(get_storage().put, key, data, file.content_type or "application/octet-stream")
    doc = Document(user_id=user.id, title=filename, s3_key=key, content_type=file.content_type or "",
                   size_bytes=len(data))
    db.add(doc)
    db.flush()
    try:
        await run_in_threadpool(rag.index_document, db, doc, filename, data)
    except (ExtractionError, AIError) as exc:
        doc.status, doc.error = "failed", str(exc)
    log_activity(db, user, "document_uploaded", "knowledge-base", f"{filename} ({doc.status})")
    db.commit()
    if doc.status == "failed":
        raise HTTPException(400, doc.error)
    return doc


@router.delete("/{document_id}", status_code=204)
def delete_document(document_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _owned(db, user, document_id)
    get_storage().delete(doc.s3_key)
    db.delete(doc)
    db.commit()


@router.get("/{document_id}/download")
def download_document(document_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _owned(db, user, document_id)
    url = get_storage().presigned_url(doc.s3_key, expires=600, download_name=doc.title)
    if url:
        return {"url": url}
    return Response(
        get_storage().get(doc.s3_key), media_type=doc.content_type or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{doc.title}"'},
    )


@router.post("/search")
async def search(body: SearchIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        hits = await run_in_threadpool(rag.search, db, user.id, body.query, body.top_k, body.document_ids)
    except AIError as exc:
        raise HTTPException(502, str(exc))
    return {"query": body.query, "embedding_backend": get_engine().embedding_backend, "results": hits}


@router.post("/reindex")
async def reindex(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Re-embed every document (needed after switching the embedding provider)."""
    docs = db.scalars(select(Document).where(Document.user_id == user.id)).all()
    done, failed = 0, 0
    for doc in docs:
        try:
            data = await run_in_threadpool(get_storage().get, doc.s3_key)
            await run_in_threadpool(rag.index_document, db, doc, doc.title, data)
            done += 1
        except (ExtractionError, AIError) as exc:
            doc.status, doc.error = "failed", str(exc)
            failed += 1
    db.commit()
    return {"reindexed": done, "failed": failed, "embedding_backend": get_engine().embedding_backend}
