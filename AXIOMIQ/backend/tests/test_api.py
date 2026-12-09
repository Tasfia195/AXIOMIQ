"""End-to-end API tests. By default they use a temporary SQLite database (no setup).
To test PostgreSQL + pgvector instead:  set DATABASE_URL=postgresql+psycopg://...  then run pytest.
"""
import os
import uuid

os.environ.setdefault("DATABASE_URL", "sqlite:///./.test-axiomiq.db")
os.environ.setdefault("STORAGE_BACKEND", "local")
os.environ.setdefault("LOCAL_STORAGE_DIR", "./.test-storage")
os.environ.setdefault("AI_PROVIDER", "mock")

import pytest
from sqlalchemy import text

from app.db.session import engine

try:
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    DB_UP = True
except Exception:  # noqa: BLE001
    DB_UP = False

pytestmark = pytest.mark.skipif(not DB_UP, reason="Database is not reachable")


@pytest.fixture(scope="module")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def auth(client):
    email = f"test-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/auth/register", json={"email": email, "password": "password123", "display_name": "Tester"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_health(client):
    body = client.get("/api/health").json()
    assert body["database"]
    if body["database_engine"] == "postgresql":
        assert body["pgvector"]


def test_requires_login(client):
    assert client.get("/api/me").status_code == 401


def test_dataset_flow(client, auth):
    rows = "\n".join(f"{i},{i * 2 + (i % 3)},{'a' if i % 2 else 'b'}" for i in range(60))
    csv = ("x,y,label\n" + rows + "\n").encode()
    r = client.post("/api/datasets", headers=auth, files={"file": ("demo.csv", csv, "text/csv")})
    assert r.status_code == 201, r.text
    ds = r.json()
    assert ds["n_rows"] == 60

    r = client.post(f"/api/datasets/{ds['id']}/clean", headers=auth, json={"missing": "mean", "drop_duplicates": True})
    assert r.status_code == 201 and r.json()["parent_id"] == ds["id"]

    r = client.post(f"/api/datasets/{ds['id']}/train", headers=auth, json={"target": "label", "model": "decision_tree"})
    assert r.status_code == 201, r.text
    assert r.json()["task_type"] == "classification"


def test_knowledge_and_chat(client, auth):
    doc = b"The central limit theorem says sample means are approximately normal for large n."
    r = client.post("/api/knowledge", headers=auth, files={"file": ("clt.txt", doc, "text/plain")})
    assert r.status_code == 201, r.text
    r = client.post("/api/knowledge/search", headers=auth, json={"query": "central limit theorem"})
    assert r.json()["results"][0]["title"] == "clt.txt"
    r = client.post("/api/ai/chat", headers=auth, json={"message": "Explain the central limit theorem"})
    assert r.status_code == 200 and r.json()["sources"]


def test_research_report(client, auth):
    r = client.post("/api/research/projects", headers=auth, json={"topic": "Test project"})
    pid = r.json()["id"]
    r = client.post(f"/api/research/projects/{pid}/report", headers=auth)
    assert r.status_code == 200 and "Test project" in r.json()["report"]
