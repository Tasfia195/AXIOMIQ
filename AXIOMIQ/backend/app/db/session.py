"""Database engine, session factory and startup initialisation.

Two modes, chosen only by DATABASE_URL in .env:
  * sqlite:///./axiomiq.db             -> zero setup (default). Vectors stored as JSON, cosine search in NumPy.
  * postgresql+psycopg://...           -> PostgreSQL + pgvector (Supabase, local Postgres, ...). HNSW vector index.
"""
from collections.abc import Generator

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

IS_SQLITE = settings.DATABASE_URL.startswith("sqlite")

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    connect_args={"check_same_thread": False} if IS_SQLITE else {},
)

if IS_SQLITE:
    @event.listens_for(engine, "connect")
    def _sqlite_foreign_keys(dbapi_connection, _record):  # enforce ON DELETE CASCADE in SQLite
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def uses_pgvector() -> bool:
    return engine.dialect.name == "postgresql"


def init_db() -> None:
    """Enable pgvector (PostgreSQL only) and create all tables."""
    from app import models  # noqa: F401  (registers all models on Base.metadata)

    if uses_pgvector():
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.create_all(bind=engine)
