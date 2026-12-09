#!/usr/bin/env bash
# AXIOMIQ Next.js frontend (macOS / Linux)
cd "$(dirname "$0")"
[ -f .env.local ] || cp .env.local.example .env.local
[ -d node_modules ] || npm install
npm run dev
