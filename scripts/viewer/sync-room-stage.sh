#!/usr/bin/env bash
# Copies the Avatar Room 3D stage from web-app (public/viewer) into assets/viewer, where the 3.1
# app bundles it (src/lib/roomStageHtml.ts). Run after a room/monke viewer change ships on the web,
# then publish an OTA — rooms on 3.1 don't load the web page unless the bundled one fails.
# Usage: scripts/viewer/sync-room-stage.sh [git ref, default origin/web-app]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
REF="${1:-origin/web-app}"
git fetch -q origin web-app
git show "$REF:public/viewer/room.html" > assets/viewer/room.html
# every module the stage imports (keep in step with ROOM_MODULES in src/lib/roomStageHtml.ts)
for f in monkeModel monkeImage blockShape toonFor monkeToon monkeToonTraits monkeToonWave2 monke-traits box-looks box-outfits; do
  git show "$REF:public/viewer/$f.js" > "assets/viewer/$f.js.txt"
done
echo "synced from $REF ($(git rev-parse --short "$REF"))"
