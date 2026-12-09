"""AI engine endpoints: assistant chat (with RAG), image solver, dataset insights."""
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity, read_upload
from app.core.config import settings
from app.db.session import get_db
from app.models import ChatMessage, ChatSession, Dataset, Document, ImageSolve, User
from app.schemas import ChatIn, ChatMessageOut, ChatOut, ChatSessionOut, ImageSolveOut
from app.services.ai import prompts, rag
from app.services.ai.engine import AIEngine, AIError, get_engine
from app.services.storage import build_key, get_storage

router = APIRouter(prefix="/ai", tags=["ai"])

IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}


def engine_or_503() -> AIEngine:
    try:
        return get_engine()
    except AIError as exc:
        raise HTTPException(503, str(exc))


def summarize_profile(name: str, profile: dict, limit: int = 6000) -> str:
    """Compact text version of a dataset profile to put in an LLM prompt."""
    q = profile.get("quality", {})
    lines = [
        f"DATASET PROFILE — {name}",
        f"Rows: {profile.get('n_rows')}, Columns: {profile.get('n_columns')}, "
        f"Quality score: {q.get('score')}/100, Missing cells: {q.get('missing_cells')} ({q.get('missing_pct')}%), "
        f"Duplicate rows: {q.get('duplicate_rows')}, Outlier values: {q.get('outlier_values')}",
        "Columns:",
    ]
    for c in profile.get("columns", []):
        line = f"- {c['name']} [{c['kind']}] missing {c['missing_pct']}%, unique {c['unique']}"
        if c.get("stats"):
            s = c["stats"]
            line += (f", mean {s.get('mean')}, std {s.get('std')}, min {s.get('min')}, "
                     f"median {s.get('median')}, max {s.get('max')}, outliers {c.get('outliers', 0)}")
        elif c.get("top_values"):
            line += ", top: " + ", ".join(f"{t['value']} ({t['count']})" for t in c["top_values"][:3])
        lines.append(line)
    corr = profile.get("correlation")
    if corr:
        cols, m = corr["columns"], corr["matrix"]
        pairs = [
            (abs(m[i][j]), cols[i], cols[j], m[i][j])
            for i in range(len(cols)) for j in range(i + 1, len(cols)) if m[i][j] is not None
        ]
        pairs.sort(reverse=True)
        if pairs:
            lines.append("Strongest correlations: " + "; ".join(f"{a}~{b}: {r:.2f}" for _, a, b, r in pairs[:6]))
    if profile.get("warnings"):
        lines.append("Warnings: " + " ".join(profile["warnings"]))
    text = "\n".join(lines)
    return text[:limit]


@router.get("/status")
def status():
    try:
        return get_engine().info()
    except AIError as exc:
        return {"provider": settings.AI_PROVIDER, "live": False, "error": str(exc)}


# ---------------------------------------------------------------- chat ----
@router.post("/chat", response_model=ChatOut)
async def chat(body: ChatIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    engine = engine_or_503()

    if body.session_id:
        session = db.get(ChatSession, body.session_id)
        if not session or session.user_id != user.id:
            raise HTTPException(404, "Conversation not found.")
    else:
        session = ChatSession(user_id=user.id, title=body.message.strip()[:80], mode=body.mode)
        db.add(session)
        db.flush()

    system = prompts.system_prompt(body.mode)

    if body.dataset_id:
        ds = db.get(Dataset, body.dataset_id)
        if not ds or ds.user_id != user.id:
            raise HTTPException(404, "Dataset not found.")
        system += "\n\nThe student attached this dataset. Use it when answering.\n" + summarize_profile(ds.name, ds.profile)

    hits: list[dict] = []
    if body.use_knowledge_base:
        has_docs = db.scalar(select(func.count(Document.id)).where(Document.user_id == user.id, Document.status == "ready"))
        if has_docs:
            try:
                hits = await run_in_threadpool(rag.search, db, user.id, body.message, settings.RAG_TOP_K, body.document_ids)
            except AIError as exc:
                raise HTTPException(502, str(exc))
            hits = [h for h in hits if h["score"] > 0.05]
            if hits:
                system += f"\n\n{prompts.RAG_INSTRUCTIONS}\n\nSOURCES:\n{rag.format_sources(hits)}"

    history = db.scalars(
        select(ChatMessage).where(ChatMessage.session_id == session.id).order_by(ChatMessage.id.desc()).limit(10)
    ).all()
    messages = [{"role": "system", "content": system}]
    messages += [{"role": m.role, "content": m.content} for m in reversed(history)]
    messages.append({"role": "user", "content": body.message})

    try:
        answer = await run_in_threadpool(engine.chat, messages)
    except AIError as exc:
        raise HTTPException(502, str(exc))

    sources = [{k: h[k] for k in ("document_id", "title", "chunk_index", "score")} | {"excerpt": h["content"][:300]}
               for h in hits]
    db.add(ChatMessage(session_id=session.id, role="user", content=body.message, sources=[]))
    db.add(ChatMessage(session_id=session.id, role="assistant", content=answer, sources=sources))
    log_activity(db, user, "ai_chat", "ai-assistant", f"{body.mode}: {body.message[:120]}")
    db.commit()
    return ChatOut(session_id=session.id, answer=answer, sources=sources, provider=engine.provider)


@router.get("/sessions", response_model=list[ChatSessionOut])
def sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(ChatSession).where(ChatSession.user_id == user.id).order_by(ChatSession.created_at.desc()).limit(50)
    return db.scalars(stmt).all()


@router.get("/sessions/{session_id}", response_model=list[ChatMessageOut])
def session_messages(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = db.get(ChatSession, session_id)
    if not session or session.user_id != user.id:
        raise HTTPException(404, "Conversation not found.")
    return session.messages


@router.delete("/sessions/{session_id}", status_code=204)
def delete_session(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = db.get(ChatSession, session_id)
    if not session or session.user_id != user.id:
        raise HTTPException(404, "Conversation not found.")
    db.delete(session)
    db.commit()


# -------------------------------------------------------- image solver ----
@router.post("/solve-image", response_model=ImageSolveOut, status_code=201)
async def solve_image(
    image: UploadFile = File(...),
    instructions: str = Form(default=""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    engine = engine_or_503()
    if image.content_type not in IMAGE_TYPES:
        raise HTTPException(400, "Upload a PNG, JPEG or WEBP image.")
    data = await read_upload(image, settings.MAX_IMAGE_MB)
    key = build_key(user.id, "images", image.filename or "problem.png")
    await run_in_threadpool(get_storage().put, key, data, image.content_type)

    prompt = "Solve the problem in this image."
    if instructions.strip():
        prompt += f"\nStudent's instructions: {instructions.strip()[:1000]}"
    try:
        answer = await run_in_threadpool(engine.vision, prompt, data, image.content_type, prompts.IMAGE_SOLVER)
    except AIError as exc:
        raise HTTPException(502, str(exc))

    solve = ImageSolve(user_id=user.id, s3_key=key, instructions=instructions.strip(), answer=answer)
    db.add(solve)
    log_activity(db, user, "image_solved", "ai-solver", image.filename or "")
    db.commit()
    out = ImageSolveOut.model_validate(solve)
    out.image_url = get_storage().presigned_url(key) or None
    return out


@router.get("/solves", response_model=list[ImageSolveOut])
def solves(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(ImageSolve).where(ImageSolve.user_id == user.id).order_by(ImageSolve.created_at.desc()).limit(20)
    ).all()
    storage = get_storage()
    out = []
    for r in rows:
        item = ImageSolveOut.model_validate(r)
        item.image_url = storage.presigned_url(r.s3_key) or None
        out.append(item)
    return out


# ---------------------------------------------------- dataset insights ----
@router.post("/datasets/{dataset_id}/insights")
async def dataset_insights(dataset_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    engine = engine_or_503()
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.user_id != user.id:
        raise HTTPException(404, "Dataset not found.")
    messages = [
        {"role": "system", "content": prompts.DATASET_INSIGHTS + "\n\n" + summarize_profile(ds.name, ds.profile)},
        {"role": "user", "content": "Review this dataset and give me your insights."},
    ]
    try:
        text = await run_in_threadpool(engine.chat, messages)
    except AIError as exc:
        raise HTTPException(502, str(exc))
    log_activity(db, user, "ai_insights", "dataset-analyzer", ds.name)
    db.commit()
    return {"dataset_id": ds.id, "insights": text, "provider": engine.provider}
