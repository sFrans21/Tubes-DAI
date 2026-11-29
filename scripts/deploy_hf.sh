#!/usr/bin/env bash
# Deploy the web app to a Hugging Face Docker Space (free, no credit card).
# Usage: bash scripts/deploy_hf.sh <hf-username>/<space-name>
#
# Pushes a fresh one-commit snapshot of only the files the app needs, because
# Hugging Face rejects binary files (the PDF, old .pyc/.venv) found in this
# repo's history. Git asks for your HF username and an access token with
# "write" permission as the password.
set -euo pipefail

SPACE="${1:?usage: bash scripts/deploy_hf.sh <hf-username>/<space-name>}"
ROOT="$(git rev-parse --show-toplevel)"
REV="$(git -C "$ROOT" rev-parse --short HEAD)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/src"
cp "$ROOT/Dockerfile" "$ROOT/requirements.txt" "$TMP/"
cp "$ROOT/src/__init__.py" "$TMP/src/"
cp -r "$ROOT/src/core" "$ROOT/src/backend" "$ROOT/src/frontend" "$TMP/src/"
find "$TMP" -name __pycache__ -prune -exec rm -rf {} +

# Hugging Face reads the Space settings from this README front matter.
cat > "$TMP/README.md" <<'EOF'
---
title: Magic Cube Solver
emoji: 🧊
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 8000
pinned: false
---

Live solver for the 5×5×5 diagonal magic cube (Steepest Hill-Climbing,
Simulated Annealing, Genetic Algorithm).
Source: https://github.com/sFrans21/Tubes-DAI
EOF

cd "$TMP"
git init -q -b main
git add -A
git -c user.name="deploy" -c user.email="deploy@localhost" commit -q -m "Deploy $REV"
git push --force "https://huggingface.co/spaces/$SPACE" main
echo "Pushed $REV. Build log: https://huggingface.co/spaces/$SPACE"
