"""Application settings, loaded from environment variables / .env file."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- General ---
    APP_NAME: str = "AXIOMIQ API"
    ENVIRONMENT: str = "development"
    CORS_ORIGINS: str = "http://localhost:3000"  # comma separated

    # --- Security ---
    JWT_SECRET: str = "change-me-in-production-please-use-a-long-random-string"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day
    ADMIN_EMAIL: str = ""  # the account registered with this email becomes admin

    # --- PostgreSQL (with the pgvector extension) ---
    DATABASE_URL: str = "sqlite:///./axiomiq.db"  # or postgresql+psycopg://... for PostgreSQL + pgvector

    # --- Object storage ---
    STORAGE_BACKEND: str = "local"  # "local" (folder on disk) or "s3" (AWS S3 / Supabase Storage / MinIO)
    S3_BUCKET: str = "axiomiq"
    S3_REGION: str = "us-east-1"
    S3_ENDPOINT_URL: str = ""  # e.g. http://localhost:9000 for MinIO. Leave empty for real AWS S3.
    S3_PUBLIC_ENDPOINT_URL: str = ""  # URL the *browser* uses for presigned links (MinIO in Docker)
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    LOCAL_STORAGE_DIR: str = "./storage"

    # --- AI engine ---
    # "mock"   : works offline with no API key (good for demos and tests)
    # "gemini" : Google Gemini (free API key at https://aistudio.google.com)
    # "openai" : OpenAI
    # "groq"   : Groq (chat only; embeddings fall back to local)
    # "ollama" : local models via Ollama
    AI_PROVIDER: str = "mock"
    AI_API_KEY: str = ""
    AI_BASE_URL: str = ""  # optional override of the provider's OpenAI-compatible URL
    AI_CHAT_MODEL: str = ""  # optional override; sensible default per provider
    AI_VISION_MODEL: str = ""
    AI_EMBEDDING_MODEL: str = ""
    EMBEDDING_DIM: int = 768  # size of the pgvector column. Do not change after first run.
    AI_TEMPERATURE: float = 0.3
    RAG_TOP_K: int = 5

    # --- Limits ---
    MAX_DATASET_MB: int = 25
    MAX_DOCUMENT_MB: int = 20
    MAX_IMAGE_MB: int = 8

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
