"""Admin panel endpoints (role = admin)."""
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.db.session import get_db
from app.models import (
    ActivityLog,
    ChatMessage,
    Dataset,
    Document,
    DocumentChunk,
    Experiment,
    ImageSolve,
    ResearchProject,
    User,
)
from app.schemas import RoleIn, UserOut
from app.services.ai.engine import AIError, get_engine

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats")
def stats(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    def count(model) -> int:
        return db.scalar(select(func.count()).select_from(model)) or 0

    storage_bytes = (db.scalar(select(func.coalesce(func.sum(Dataset.size_bytes), 0))) or 0) + (
        db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0))) or 0
    )
    top_tools = db.execute(
        select(ActivityLog.tool_name, func.count().label("n"))
        .group_by(ActivityLog.tool_name).order_by(func.count().desc()).limit(8)
    ).all()
    try:
        ai = get_engine().info()
    except AIError as exc:
        ai = {"live": False, "error": str(exc)}
    return {
        "users": count(User),
        "activities": count(ActivityLog),
        "datasets": count(Dataset),
        "documents": count(Document),
        "vector_chunks": count(DocumentChunk),
        "chat_messages": count(ChatMessage),
        "image_solves": count(ImageSolve),
        "projects": count(ResearchProject),
        "experiments": count(Experiment),
        "storage_bytes": int(storage_bytes),
        "top_tools": [{"tool": t, "count": n} for t, n in top_tools],
        "ai": ai,
    }


@router.get("/users", response_model=list[UserOut])
def users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.created_at.desc()).limit(500)).all()


@router.patch("/users/{user_id}/role", response_model=UserOut)
def set_role(user_id: str, body: RoleIn, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if user.id == admin.id and body.role != "admin":
        raise HTTPException(400, "You cannot remove your own admin role.")
    user.role = body.role
    db.commit()
    return user


@router.get("/activity")
def activity(limit: int = 50, _: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.execute(
        select(ActivityLog, User.email)
        .join(User, User.id == ActivityLog.user_id)
        .order_by(ActivityLog.created_at.desc())
        .limit(min(limit, 500))
    ).all()
    return [
        {
            "id": a.id,
            "email": email,
            "event_type": a.event_type,
            "tool_name": a.tool_name,
            "description": a.description,
            "created_at": a.created_at if a.created_at.tzinfo else a.created_at.replace(tzinfo=timezone.utc),
        }
        for a, email in rows
    ]
