#!/usr/bin/env bash
# Deploy the web app to a Hugging Face *Static* Space (free, no credit card).
# Usage: bash scripts/deploy_hf.sh <hf-username>/<space-name>
#
# The site is fully static: the Python solvers in src/core run in the
# visitor's browser via Pyodide. This pushes a fresh one-commit snapshot of
# only the site files, because Hugging Face rejects the binary files (the PDF,
# old .pyc/.venv) found in this repo's history. Git asks for your HF username
# and an access token with "write" permission as the password.
set -euo pipefail

SPACE="${1:?usage: bash scripts/deploy_hf.sh <hf-username>/<space-name>}"
ROOT="$(git rev-parse --show-toplevel)"
REV="$(git -C "$ROOT" rev-parse --short HEAD)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/py"
cp "$ROOT/src/frontend/index.html" "$TMP/"
cp -r "$ROOT/src/frontend/static" "$TMP/"
cp "$ROOT"/src/core/*.py "$TMP/py/"

# Hugging Face reads the Space settings from this README front matter.
cat > "$TMP/README.md" <<'EOF'
---
title: Magic Cube Solver
emoji: 🧊
colorFrom: blue
colorTo: gray
sdk: static
app_file: index.html
pinned: false
---

Live solver for the 5×5×5 diagonal magic cube (Steepest Hill-Climbing,
Simulated Annealing, Genetic Algorithm), running Python in the browser.
Source: https://github.com/sFrans21/Tubes-DAI
EOF

cd "$TMP"
git init -q -b main
git add -A
git -c user.name="deploy" -c user.email="deploy@localhost" commit -q -m "Deploy $REV"
git push --force "https://huggingface.co/spaces/$SPACE" main
echo "Pushed $REV. Site: https://huggingface.co/spaces/$SPACE"
