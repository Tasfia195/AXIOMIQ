"""Registration, login and the signed-in user's account."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity
from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models import ActivityLog, User
from app.schemas import (
    ActivityIn,
    ActivityOut,
    LoginIn,
    PasswordChange,
    PlanIn,
    ProfileUpdate,
    RegisterIn,
    TokenOut,
    UserOut,
)

router = APIRouter(tags=["auth"])


@router.post("/auth/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")
    is_admin = bool(settings.ADMIN_EMAIL) and email == settings.ADMIN_EMAIL.lower().strip()
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        display_name=body.display_name.strip() or email.split("@")[0],
        role="admin" if is_admin else "user",
    )
    db.add(user)
    db.flush()
    log_activity(db, user, "account_created", "account", "Account created")
    db.commit()
    return TokenOut(access_token=create_access_token(user.id, user.role), user=UserOut.model_validate(user))


@router.post("/auth/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower().strip()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password.")
    log_activity(db, user, "login", "account", "Signed in")
    db.commit()
    return TokenOut(access_token=create_access_token(user.id, user.role), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(body: ProfileUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.email and body.email.lower() != user.email:
        if db.scalar(select(User).where(User.email == body.email.lower())):
            raise HTTPException(409, "That email is already used by another account.")
        user.email = body.email.lower()
    if body.display_name is not None:
        if not body.display_name.strip():
            raise HTTPException(400, "Display name cannot be empty.")
        user.display_name = body.display_name.strip()
    log_activity(db, user, "profile_updated", "account")
    db.commit()
    return user


@router.post("/me/password", status_code=204)
def change_password(body: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect.")
    user.password_hash = hash_password(body.new_password)
    log_activity(db, user, "password_changed", "account")
    db.commit()


@router.post("/me/plan", response_model=UserOut)
def choose_plan(body: PlanIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Demo membership switch (no real payment)."""
    user.plan = body.plan
    log_activity(db, user, "plan_selected", "membership", body.plan)
    db.commit()
    return user


@router.post("/me/activity", status_code=204)
def track(body: ActivityIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    log_activity(db, user, body.event_type, body.tool_name, body.description)
    db.commit()


@router.get("/me/activity", response_model=list[ActivityOut])
def my_activity(limit: int = 30, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = (
        select(ActivityLog)
        .where(ActivityLog.user_id == user.id)
        .order_by(ActivityLog.created_at.desc())
        .limit(min(limit, 200))
    )
    return db.scalars(stmt).all()
