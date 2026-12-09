"""Shared FastAPI dependencies."""
import jwt
from fastapi import Depends, HTTPException, UploadFile, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import ActivityLog, User

bearer = HTTPBearer(auto_error=False)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in.")
    try:
        payload = decode_access_token(creds.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired. Please sign in again.")
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token.")
    user = db.get(User, payload.get("sub"))
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account no longer exists.")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required.")
    return user


def log_activity(db: Session, user: User, event_type: str, tool_name: str, description: str = "") -> None:
    db.add(ActivityLog(user_id=user.id, event_type=event_type[:80], tool_name=tool_name[:100],
                       description=description[:500]))


async def read_upload(file: UploadFile, max_mb: int, allowed_ext: set[str] | None = None) -> bytes:
    name = (file.filename or "").lower()
    if allowed_ext and not any(name.endswith(ext) for ext in allowed_ext):
        raise HTTPException(400, f"Unsupported file type. Allowed: {', '.join(sorted(allowed_ext))}")
    data = await file.read(max_mb * 1024 * 1024 + 1)
    if len(data) > max_mb * 1024 * 1024:
        raise HTTPException(413, f"File is larger than {max_mb} MB.")
    if not data:
        raise HTTPException(400, "The uploaded file is empty.")
    return data
