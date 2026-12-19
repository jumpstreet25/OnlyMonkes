#!/usr/bin/env bash
# Memes made through the worker (Workers AI fallback) per UTC day, from the global day counter
# (kept 35 days since 2026-12-19; days before that were only kept 2 days). Net of failed draws,
# which give their slot back. Draws made on the Hugging Face Space run in the user's browser and
# are not counted here.   scripts/monkememe-tally.sh [days=14]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)/worker-actions"
NS=272632d79eb043a69586f7cb4013c080
DAYS="${1:-14}"
for i in $(seq 0 $((DAYS - 1))); do
  d=$(date -u -d "-$i day" +%F)
  v=$(WRANGLER_HIDE_BANNER=true npx wrangler kv key get --remote --namespace-id "$NS" "monkememe:global:$d" 2>/dev/null | tail -1 || true)
  case "$v" in ''|*[!0-9]*) v="-";; esac
  echo "$d  $v"
done
