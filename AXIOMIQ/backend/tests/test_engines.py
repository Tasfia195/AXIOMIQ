"""Unit tests for the ML engine and AI helpers (no database, no network)."""
import numpy as np
import pandas as pd
import pytest

from app.services import ml_engine as ml
from app.services.ai.documents import chunk_text, extract_text
from app.services.ai.engine import fit_dimension, local_embedding, mock_chat


@pytest.fixture
def df():
    rng = np.random.default_rng(0)
    n = 200
    x1 = rng.normal(50, 10, n)
    x2 = rng.normal(0, 1, n)
    city = rng.choice(["Dhaka", "Chattogram", "Khulna"], n)
    label = np.where(x1 + 5 * x2 > 50, "yes", "no")
    frame = pd.DataFrame({"x1": x1, "x2": x2, "city": city, "label": label, "y": 2 * x1 + rng.normal(0, 1, n)})
    frame.loc[:4, "x1"] = np.nan
    return pd.concat([frame, frame.iloc[:3]], ignore_index=True)


def test_read_csv_roundtrip(df):
    back = ml.read_csv(ml.to_csv_bytes(df))
    assert back.shape == df.shape


def test_read_csv_semicolon():
    assert ml.read_csv(b"a;b\n1;2\n3;4\n").shape == (2, 2)


def test_read_csv_empty():
    with pytest.raises(ml.DataError):
        ml.read_csv(b"")


def test_profile(df):
    p = ml.profile(df)
    assert p["n_rows"] == len(df)
    assert p["quality"]["duplicate_rows"] == 3
    assert p["quality"]["missing_cells"] == 8  # 5 originals + 3 duplicated copies
    assert {c["name"] for c in p["columns"]} == set(df.columns)


def test_clean(df):
    out, log = ml.clean(df, missing="median", drop_duplicates=True, scaling="minmax")
    assert out.isna().sum().sum() == 0
    assert len(out) == len(df) - 3
    assert out["x2"].min() == pytest.approx(0) and out["x2"].max() == pytest.approx(1)
    assert len(log) == 3


def test_validate_rules(df):
    r = ml.validate(df, [{"column": "x1", "min": 40, "max": 60}])
    assert r["rule_violations"] > 0
    assert any(f["issue"] == "Duplicate rows" for f in r["findings"])


def test_train_classification(df):
    r = ml.train_model(df, "label", "random_forest", test_size=25)
    assert r["task"] == "classification"
    assert r["metrics"]["accuracy"] > r["metrics"]["baseline_accuracy"]
    assert r["feature_importance"][0]["feature"] in {"x1", "x2", "y"}


def test_train_regression(df):
    r = ml.train_model(df.drop(columns=["label"]), "y", "linear_regression")
    assert r["task"] == "regression"
    assert r["metrics"]["r2"] > 0.9


def test_bad_target(df):
    with pytest.raises(ml.DataError):
        ml.train_model(df, "nope")


def test_rank_features(df):
    r = ml.rank_features(df, "label")
    assert r["features"][0]["feature"] in {"x1", "y", "x2"}


def test_chunking_and_embeddings():
    text = "Regression predicts numbers. " * 100 + "\n\n" + "Classification predicts labels. " * 100
    chunks = chunk_text(text, chunk_size=500, overlap=50)
    assert len(chunks) > 4 and all(len(c) <= 600 for c in chunks)
    q = local_embedding("classification labels")
    sims = [sum(a * b for a, b in zip(q, local_embedding(c))) for c in chunks]
    assert "Classification" in chunks[int(np.argmax(sims))]
    assert len(fit_dimension([1.0] * 3072)) == len(q)


def test_extract_text_rejects_unknown():
    with pytest.raises(ValueError):
        extract_text("x.exe", b"abc")


def test_mock_chat_mentions_sources():
    msgs = [
        {"role": "system", "content": "x\n\nSOURCES:\n[Source 1 — notes.pdf, part 1]\nBayes theorem relates conditional probabilities."},
        {"role": "user", "content": "What is Bayes?"},
    ]
    assert "Bayes theorem" in mock_chat(msgs)
