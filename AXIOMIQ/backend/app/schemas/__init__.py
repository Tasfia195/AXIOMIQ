"""Pydantic request/response schemas."""
from datetime import datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field

# SQLite returns naive datetimes; they are stored in UTC, so mark them as UTC.
UTCDateTime = Annotated[datetime, AfterValidator(lambda d: d if d.tzinfo else d.replace(tzinfo=timezone.utc))]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True, protected_namespaces=())


# ---------- auth / users ----------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: str
    email: str
    display_name: str
    role: str
    plan: str
    created_at: UTCDateTime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    email: EmailStr | None = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class PlanIn(BaseModel):
    plan: Literal["Free", "Pro Student", "Pro Researcher"]


class ActivityIn(BaseModel):
    event_type: str = Field(max_length=80)
    tool_name: str = Field(max_length=100)
    description: str = Field(default="", max_length=500)


class ActivityOut(ORM):
    id: int
    user_id: str
    event_type: str
    tool_name: str
    description: str
    created_at: UTCDateTime


# ---------- datasets ----------
class DatasetOut(ORM):
    id: str
    parent_id: str | None
    name: str
    size_bytes: int
    n_rows: int
    n_columns: int
    created_at: UTCDateTime


class DatasetDetail(DatasetOut):
    profile: dict[str, Any]


class CleanIn(BaseModel):
    missing: Literal["none", "mean", "median", "mode", "drop"] = "none"
    drop_duplicates: bool = False
    scaling: Literal["none", "minmax", "zscore"] = "none"
    remove_outliers: bool = False
    drop_columns: list[str] = []
    name: str | None = None


class Rule(BaseModel):
    column: str
    min: float | None = None
    max: float | None = None


class ValidateIn(BaseModel):
    rules: list[Rule] = []


class TrainIn(BaseModel):
    model_config = ConfigDict(protected_namespaces=())
    target: str
    model: str = "random_forest"
    task: Literal["auto", "classification", "regression"] = "auto"
    test_size: int = Field(default=25, ge=10, le=50)
    exclude_features: list[str] = []
    project_id: str | None = None


class ExperimentOut(ORM):
    id: str
    project_id: str | None
    dataset_id: str
    target: str
    task_type: str
    model_name: str
    test_size: int
    results: dict[str, Any]
    created_at: UTCDateTime


class EvaluateIn(BaseModel):
    actual: list[str]
    predicted: list[str]


# ---------- knowledge base ----------
class DocumentOut(ORM):
    id: str
    title: str
    content_type: str
    size_bytes: int
    n_chunks: int
    n_characters: int
    status: str
    error: str
    created_at: UTCDateTime


class SearchIn(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)
    document_ids: list[str] | None = None


# ---------- AI ----------
class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=8000)
    session_id: str | None = None
    mode: Literal["general", "explain", "code", "research", "math"] = "general"
    use_knowledge_base: bool = True
    document_ids: list[str] | None = None
    dataset_id: str | None = None


class ChatMessageOut(ORM):
    id: int
    role: str
    content: str
    sources: list[Any]
    created_at: UTCDateTime


class ChatSessionOut(ORM):
    id: str
    title: str
    mode: str
    created_at: UTCDateTime


class ChatOut(BaseModel):
    session_id: str
    answer: str
    sources: list[dict[str, Any]]
    provider: str


class ImageSolveOut(ORM):
    id: str
    instructions: str
    answer: str
    created_at: UTCDateTime
    image_url: str | None = None


# ---------- research ----------
class ProjectIn(BaseModel):
    topic: str = Field(default="", max_length=300)
    field: str = Field(default="", max_length=120)
    status: str = Field(default="Planning", max_length=40)
    objectives: str = ""
    notes: str = ""
    dataset_id: str | None = None


class ProjectOut(ORM):
    id: str
    topic: str
    field: str
    status: str
    objectives: str
    notes: str
    dataset_id: str | None
    report: str
    created_at: UTCDateTime
    updated_at: UTCDateTime


class RoleIn(BaseModel):
    role: Literal["user", "admin"]
