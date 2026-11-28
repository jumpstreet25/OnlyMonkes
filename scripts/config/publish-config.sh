#!/usr/bin/env bash
# Publish config/ (+ the two shared images) from master to R2 bucket onlymonkes-config, served at
# https://onlymonkes.app/svc/config/<file> (web front door, web-app scripts/web/site-router.ts).
# Since 2026-11-28 phones, the bot, the website and the actions worker read config here first and
# raw.githubusercontent.com only as a fallback (the GitHub account was hidden from the public and
# every raw URL answered 404). Run after any config/ change merges to master.
#   scripts/config/publish-config.sh           upload every file
#   scripts/config/publish-config.sh --check   compare R2 with master, upload nothing
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
WRANGLER="$PWD/worker-actions/node_modules/.bin/wrangler"
[ -x "$WRANGLER" ] || { echo "refusing: install worker-actions first (cd worker-actions && npm ci)"; exit 1; }
[ "$(git rev-parse --abbrev-ref HEAD)" = master ] || { echo "refusing: not on master"; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no -- config assets/icon.png assets/watermark.png)" ] || { echo "refusing: uncommitted config changes"; exit 1; }
git fetch -q origin master
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/master)" ] || { echo "refusing: master is not pushed / not up to date"; exit 1; }

BUCKET=onlymonkes-config
files=$(git ls-files config; echo assets/icon.png; echo assets/watermark.png)
type_of() { case "$1" in *.json) echo "application/json; charset=utf-8" ;; *.png) echo image/png ;; *) echo application/octet-stream ;; esac; }

if [ "${1:-}" = "--check" ]; then
  bad=0
  for f in $files; do
    want=$(sha256sum "$f" | cut -c1-64)
    got=$(curl -s -m 20 "https://onlymonkes.app/svc/config/${f#config/}" | sha256sum | cut -c1-64)
    [ "${f#config/}" != "$f" ] || got=$(curl -s -m 20 "https://onlymonkes.app/svc/asset/${f#assets/}" | sha256sum | cut -c1-64)
    if [ "$want" = "$got" ]; then echo "  ok    $f"; else echo "  STALE $f"; bad=1; fi
  done
  exit $bad
fi

for f in $files; do
  "$WRANGLER" r2 object put "$BUCKET/$f" --file "$f" --content-type "$(type_of "$f")" --remote >/dev/null
  echo "  put $f"
done
echo "published $(echo "$files" | wc -l) files from $(git rev-parse --short HEAD) to $BUCKET"
