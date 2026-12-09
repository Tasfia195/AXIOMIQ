#!/usr/bin/env bash
# AXIOMIQ FastAPI backend (macOS / Linux)
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
[ -f .env ] || cp .env.example .env
[ -f .venv/installed.flag ] || { pip install -r requirements.txt && touch .venv/installed.flag; }
uvicorn app.main:app --reload --port 8000
