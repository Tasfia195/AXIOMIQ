"""AXIOMIQ AI engine.

One small interface over several providers. Every provider listed here exposes an
OpenAI-compatible API, so the official `openai` Python SDK is used for all of them:

    provider   chat / vision                    embeddings
    --------   ------------------------------   -------------------------------
    gemini     gemini-2.5-flash                 gemini-embedding-001
    openai     gpt-4o-mini                      text-embedding-3-small
    groq       llama-3.3-70b-versatile          (local hashing embeddings)
    ollama     llama3.2 / llava                 nomic-embed-text
    mock       offline template answers         local hashing embeddings

All model names can be overridden in .env. Embeddings are always resized to
EMBEDDING_DIM so they fit the pgvector column.
"""
from __future__ import annotations

import base64
import hashlib
import logging
import math
import re
from dataclasses import dataclass
from functools import lru_cache

from app.core.config import settings

log = logging.getLogger("axiomiq.ai")


class AIError(RuntimeError):
    """Raised when the configured AI provider cannot complete a request."""


@dataclass(frozen=True)
class ProviderDefaults:
    base_url: str | None
    chat_model: str
    vision_model: str
    embedding_model: str | None  # None -> use local embeddings


PROVIDERS: dict[str, ProviderDefaults] = {
    "openai": ProviderDefaults(None, "gpt-4o-mini", "gpt-4o-mini", "text-embedding-3-small"),
    "gemini": ProviderDefaults(
        "https://generativelanguage.googleapis.com/v1beta/openai/",
        "gemini-2.5-flash",
        "gemini-2.5-flash",
        "gemini-embedding-001",
    ),
    "groq": ProviderDefaults(
        "https://api.groq.com/openai/v1",
        "llama-3.3-70b-versatile",
        "meta-llama/llama-4-scout-17b-16e-instruct",
        None,
    ),
    "ollama": ProviderDefaults("http://localhost:11434/v1", "llama3.2", "llava", "nomic-embed-text"),
    "mock": ProviderDefaults(None, "mock", "mock", None),
}


# ---------------------------------------------------------------------------
# Local embeddings (no API key needed)
# ---------------------------------------------------------------------------
_TOKEN = re.compile(r"\w+", re.UNICODE)
_STOP = set(
    "a an and are as at be by can do does for from has have how i in is it its of on or that the this to "
    "was what when where which who why will with you your".split()
)


def _tokens(text: str) -> list[str]:
    words = [w.lower() for w in _TOKEN.findall(text) if w.lower() not in _STOP]
    return words + [f"{a}_{b}" for a, b in zip(words, words[1:])]


def local_embedding(text: str, dim: int | None = None) -> list[float]:
    """Feature-hashing embedding (unigrams + bigrams, signed buckets, sublinear tf, L2-normalised).

    It captures word overlap rather than deep meaning, but it is deterministic, fast,
    works for English and Bangla text, and lets pgvector search run fully offline.
    """
    dim = dim or settings.EMBEDDING_DIM
    counts: dict[str, int] = {}
    for tok in _tokens(text):
        counts[tok] = counts.get(tok, 0) + 1
    vec = [0.0] * dim
    for tok, c in counts.items():
        h = hashlib.blake2b(tok.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(h[:4], "little") % dim
        sign = 1.0 if h[4] & 1 else -1.0
        vec[idx] += sign * (1.0 + math.log(c))
    return _normalise(vec)


def _normalise(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    return [v / norm for v in vec] if norm else vec


def fit_dimension(vec: list[float], dim: int | None = None) -> list[float]:
    """Truncate or zero-pad a vector to `dim`, then re-normalise.

    Modern embedding models (OpenAI text-embedding-3, Gemini embedding) are trained so
    that truncated prefixes remain good embeddings (Matryoshka representation).
    """
    dim = dim or settings.EMBEDDING_DIM
    vec = list(vec[:dim]) + [0.0] * max(0, dim - len(vec))
    return _normalise(vec)


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------
class AIEngine:
    def __init__(self) -> None:
        self.provider = (settings.AI_PROVIDER or "mock").lower()
        if self.provider not in PROVIDERS:
            raise AIError(f"Unknown AI_PROVIDER '{self.provider}'. Use one of: {', '.join(PROVIDERS)}")
        d = PROVIDERS[self.provider]
        self.chat_model = settings.AI_CHAT_MODEL or d.chat_model
        self.vision_model = settings.AI_VISION_MODEL or d.vision_model
        self.embedding_model = settings.AI_EMBEDDING_MODEL or d.embedding_model
        self._client = None
        if self.provider != "mock":
            from openai import OpenAI

            api_key = settings.AI_API_KEY or ("ollama" if self.provider == "ollama" else "")
            if not api_key:
                raise AIError(f"AI_PROVIDER is '{self.provider}' but AI_API_KEY is empty.")
            self._client = OpenAI(
                api_key=api_key, base_url=settings.AI_BASE_URL or d.base_url, timeout=90, max_retries=2
            )

    # -- info ---------------------------------------------------------------
    @property
    def is_mock(self) -> bool:
        return self.provider == "mock"

    @property
    def embedding_backend(self) -> str:
        if self.is_mock or not self.embedding_model:
            return f"local-hashing-{settings.EMBEDDING_DIM}"
        return f"{self.provider}:{self.embedding_model}"

    def info(self) -> dict:
        return {
            "provider": self.provider,
            "chat_model": self.chat_model,
            "vision_model": self.vision_model,
            "embedding_backend": self.embedding_backend,
            "embedding_dim": settings.EMBEDDING_DIM,
            "live": not self.is_mock,
        }

    # -- chat ---------------------------------------------------------------
    def chat(self, messages: list[dict], temperature: float | None = None, max_tokens: int = 4096) -> str:
        if self.is_mock:
            return mock_chat(messages)
        try:
            resp = self._client.chat.completions.create(
                model=self.chat_model,
                messages=messages,
                temperature=settings.AI_TEMPERATURE if temperature is None else temperature,
                max_tokens=max_tokens,
            )
            return (resp.choices[0].message.content or "").strip()
        except Exception as exc:  # noqa: BLE001 - surface a clean message to the API layer
            log.exception("chat request failed")
            raise AIError(f"The AI provider returned an error: {exc}") from exc

    # -- vision -------------------------------------------------------------
    def vision(self, prompt: str, image: bytes, mime_type: str, system: str | None = None) -> str:
        if self.is_mock:
            return mock_vision(prompt, len(image))
        data_url = f"data:{mime_type};base64,{base64.b64encode(image).decode()}"
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append(
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            }
        )
        try:
            resp = self._client.chat.completions.create(
                model=self.vision_model, messages=messages, temperature=0.2, max_tokens=4096
            )
            return (resp.choices[0].message.content or "").strip()
        except Exception as exc:  # noqa: BLE001
            log.exception("vision request failed")
            raise AIError(f"The AI provider could not read the image: {exc}") from exc

    # -- embeddings ---------------------------------------------------------
    def embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        if self.is_mock or not self.embedding_model:
            return [local_embedding(t) for t in texts]
        out: list[list[float]] = []
        for start in range(0, len(texts), 64):  # batch to stay within provider limits
            batch = texts[start : start + 64]
            try:
                resp = self._client.embeddings.create(model=self.embedding_model, input=batch)
            except Exception as exc:  # noqa: BLE001
                log.exception("embedding request failed")
                raise AIError(f"Embedding request failed: {exc}") from exc
            out.extend(fit_dimension(item.embedding) for item in sorted(resp.data, key=lambda d: d.index))
        return out


@lru_cache
def get_engine() -> AIEngine:
    return AIEngine()


# ---------------------------------------------------------------------------
# Offline "mock" provider: keeps every feature usable without an API key.
# ---------------------------------------------------------------------------
def mock_chat(messages: list[dict]) -> str:
    question = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
    if isinstance(question, list):
        question = " ".join(p.get("text", "") for p in question if isinstance(p, dict))
    system = " ".join(m["content"] for m in messages if m["role"] == "system" and isinstance(m["content"], str))

    parts = ["**Offline demo mode** (no AI provider configured — set `AI_PROVIDER` and `AI_API_KEY` in `backend/.env`).", ""]
    excerpts = re.findall(r"\[Source (\d+)[^\]]*\]\n(.+?)(?=\n\[Source |\Z)", system, flags=re.S)
    if excerpts:
        parts.append("The most relevant passages found in your knowledge base (pgvector similarity search):")
        for num, text in excerpts[:3]:
            snippet = " ".join(text.split())[:350]
            parts.append(f"- **[{num}]** {snippet}…")
        parts.append("")
        parts.append("A live model would now write an answer grounded in these passages.")
    elif "DATASET PROFILE" in system:
        parts.append("Your dataset profile was attached to this request. A live model would interpret it — "
                     "for example which columns need cleaning and which models suit the target variable.")
    else:
        parts.append(f"You asked: “{question.strip()[:300]}”")
        parts.append("")
        parts.append("Connect a provider (Gemini has a free tier) to get a full step-by-step answer.")
    return "\n".join(parts)


def mock_vision(prompt: str, n_bytes: int) -> str:
    return (
        "**Offline demo mode** — the image was uploaded to S3 successfully "
        f"({n_bytes / 1024:.1f} KB), but no vision model is configured.\n\n"
        "Set `AI_PROVIDER=gemini` (or `openai`) and `AI_API_KEY` in `backend/.env`, restart the API, "
        "and this page will return a full step-by-step solution."
    )
