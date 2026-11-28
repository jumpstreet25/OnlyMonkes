#!/bin/bash
#
# publish-dapp-store.sh — upload a release to the Solana dApp Store portal from this PC (WSL), then mint and
# submit it on the Seeker. Nothing on this PC holds the publisher wallet or signs anything.
#
#   bash scripts/publish-dapp-store.sh [path/to/store.apk]          # upload; prints the release link + QR
#   bash scripts/publish-dapp-store.sh --dry-run [path/to/store.apk]
#
# Default APK: the newest OnlyMonkes-*-store-*.apk in C:\Users\Jump\Downloads (from ~/om-build-3.1-store.sh).
# Portal API key: $DAPP_STORE_API_KEY, else ~/.config/onlymonkes/dapp-store-api-key (save it from the Windows
# clipboard with ~/om-save-dapp-key.sh). Never pass the key on the command line.
#
# Why a patched CLI: dapp-store-cli 1.0.0 insists on --keypair, checks that key holds ≥0.016 SOL, mints with it,
# and on a signer mismatch DELETES the uploaded release. The publisher wallet (Bzya…Qc2o) lives on the Seeker
# only. So we run a private copy (~/.cache/onlymonkes/dapp-store-cli-<ver>) with two edits, active only when
# OM_STOP_BEFORE_MINT=1: skip the balance check, and stop (release kept, stage PreparedForMint) where the CLI
# would compare signers. It gets an unfunded throwaway key that never signs. If the CLI's code changes, the
# patch refuses instead of guessing.
#
# Then: open the printed link on the Seeker in the Solflare browser (or Chrome + MWA), connect Bzya…Qc2o,
# Mint Release NFT, Submit. The iPhone Solflare browser fails with "NOT CONNECTED" (2026-11-28).
#
# Before a release: bump versionCode (android/app/build.gradle) + version (app.config.ts), write new_in_version
# in dapp-store/config.yaml, build with ~/om-build-3.1-store.sh.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

CLI_VER="1.0.0"
CACHE="$HOME/.cache/onlymonkes/dapp-store-cli-$CLI_VER"
KEY_FILE="$HOME/.config/onlymonkes/dapp-store-api-key"
EXPECTED_APP_NFT="EFfZv9iWGEtFijK3VBoJF3CnPxXJnayHjVGNMyZyoi6d"
PACKAGE="com.onlymonkes.app"
PORTAL="https://publish.solanamobile.com"
AAPT="$(ls -d "$HOME"/Android/Sdk/build-tools/*/ 2>/dev/null | sort -V | tail -1)aapt2"
LOG="$(mktemp -t om-publish-XXXXXX.log)"

DRY_RUN=false
APK=""
for a in "$@"; do
  case "$a" in
    --dry-run) DRY_RUN=true ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) APK="$a" ;;
  esac
done
if [ -z "$APK" ]; then
  APK=$(ls -t /mnt/c/Users/Jump/Downloads/OnlyMonkes-*-store-*.apk 2>/dev/null | head -1 || true)
fi
fail() { echo "❌ $*"; exit 1; }

echo "──────── PRECHECKS ────────"
[ -n "$APK" ] && [ -f "$APK" ] || fail "no APK found — pass a path or build with ~/om-build-3.1-store.sh"
[ -x "$AAPT" ] || fail "aapt2 not found under ~/Android/Sdk/build-tools"
BADGE=$("$AAPT" dump badging "$APK" | awk 'NR==1')
APK_PKG=$(sed -nE "s/^package: name='([^']+)'.*/\1/p" <<<"$BADGE")
APK_VC=$(sed -nE "s/.*versionCode='([0-9]+)'.*/\1/p" <<<"$BADGE")
APK_VN=$(sed -nE "s/.*versionName='([^']+)'.*/\1/p" <<<"$BADGE")
[ "$APK_PKG" = "$PACKAGE" ] || fail "APK package is $APK_PKG, expected $PACKAGE"
echo "✅ APK $(basename "$APK"): $APK_VN ($APK_VC), $(( $(stat -c %s "$APK") / 1048576 )) MB"

read -r CFG_ADDR WHATS_NEW_FILE < <(python3 -I - "$REPO_ROOT/dapp-store/config.yaml" <<'PY'
import sys, yaml, tempfile
d = yaml.safe_load(open(sys.argv[1]))
rel = d["release"]
cat = rel.get("catalog", {}).get("en-US", rel)
wn = (cat.get("new_in_version") or "").strip()
f = tempfile.NamedTemporaryFile("w", delete=False, suffix=".txt"); f.write(wn); f.close()
print(d["app"].get("address", "") or "-", f.name)
PY
)
trap 'rm -f "$WHATS_NEW_FILE"' EXIT
[ "$CFG_ADDR" = "$EXPECTED_APP_NFT" ] || fail "dapp-store/config.yaml app.address is '$CFG_ADDR' (must be $EXPECTED_APP_NFT, or the portal mints a duplicate app)"
echo "✅ app.address = $EXPECTED_APP_NFT"
[ -s "$WHATS_NEW_FILE" ] || fail "new_in_version is empty in dapp-store/config.yaml"
grep -qE "v?${APK_VN//./\\.}\b" "$WHATS_NEW_FILE" || fail "new_in_version doesn't mention v$APK_VN — write this release's notes first"
echo "✅ new_in_version mentions v$APK_VN ($(wc -c < "$WHATS_NEW_FILE") chars)"

if [ -z "${DAPP_STORE_API_KEY:-}" ]; then
  [ -s "$KEY_FILE" ] || fail "no portal API key — copy it and run ~/om-save-dapp-key.sh"
  DAPP_STORE_API_KEY=$(tr -d '\r\n ' < "$KEY_FILE")
fi
[[ "$DAPP_STORE_API_KEY" == dpk_* ]] || fail "portal API key doesn't start with dpk_"
echo "✅ portal API key loaded (${#DAPP_STORE_API_KEY} chars)"

echo ""
echo "──────── PATCHED CLI ($CLI_VER) ────────"
if [ ! -f "$CACHE/.om-patched" ]; then
  rm -rf "$CACHE"; mkdir -p "$CACHE"
  npm install --silent --prefix "$CACHE" "@solana-mobile/dapp-store-cli@$CLI_VER" >/dev/null 2>&1 || fail "npm install of the CLI failed"
  python3 -I - "$CACHE/node_modules/@solana-mobile" <<'PY' || fail "the CLI's code changed — re-check the patch before publishing"
import sys, glob
root = sys.argv[1]
ex = glob.glob(f"{root}/**/dapp-store-publishing-tools/lib/portal/workflow/execution.js", recursive=True)
fp = glob.glob(f"{root}/dapp-store-cli/lib/publication/fundingPreflight.js")
assert len(ex) == 1 and len(fp) == 1, (ex, fp)
s = open(ex[0]).read()
a = '''if (signer.publicKey !== requiredSignerAddress) {'''
assert s.count(a) == 1
s = s.replace(a, '''if (signer.publicKey !== requiredSignerAddress && process.env.OM_STOP_BEFORE_MINT === "1") {
                        console.log("\\n__OM_READY_TO_MINT__ " + JSON.stringify({ releaseId: normalizedBundle.releaseId, stage: normalizedSession.stage, requiredSigner: requiredSignerAddress }));
                        process.exit(0);
                    }
                    ''' + a)
open(ex[0], "w").write(s)
s = open(fp[0]).read()
a = "if (balanceLamports < MIN_PUBLICATION_SIGNER_BALANCE_LAMPORTS) {"
assert s.count(a) == 1
open(fp[0], "w").write(s.replace(a, 'if (process.env.OM_STOP_BEFORE_MINT !== "1" && balanceLamports < MIN_PUBLICATION_SIGNER_BALANCE_LAMPORTS) {'))
PY
  (cd "$CACHE" && umask 077 && node -e 'const {Keypair}=require("@solana/web3.js");require("fs").writeFileSync("throwaway.json",JSON.stringify([...Keypair.generate().secretKey]))') || fail "couldn't make the throwaway key"
  touch "$CACHE/.om-patched"
fi
echo "✅ $CACHE (stops before mint; unfunded throwaway key)"

if [ "$DRY_RUN" = true ]; then
  echo ""; echo "──────── DRY RUN — nothing uploaded ────────"; exit 0
fi

echo ""
echo "──────── UPLOADING $APK_VN ($APK_VC) ────────"
set +e
printf '%s' "$DAPP_STORE_API_KEY" | OM_STOP_BEFORE_MINT=1 node "$CACHE/node_modules/.bin/dapp-store" \
  --apk-file "$APK" --whats-new "$(cat "$WHATS_NEW_FILE")" --api-key-stdin \
  --keypair "$CACHE/throwaway.json" --idempotency-key "om-$APK_VN-vc$APK_VC-$(sha256sum "$APK" | cut -c1-8)" \
  --verbose 2>&1 | grep -v "^bigint:" | tee "$LOG"
set -e
READY=$(grep -m1 "__OM_READY_TO_MINT__" "$LOG" || true)
[ -n "$READY" ] || fail "upload didn't reach the mint step — see $LOG (if a release was created, the portal keeps it under Releases)"
RELEASE_ID=$(sed -nE 's/.*"releaseId":"([^"]+)".*/\1/p' <<<"$READY")
URL="$PORTAL/dapp/$PACKAGE/release/$RELEASE_ID"

echo ""
echo "──────── NEXT: MINT + SUBMIT ON THE SEEKER ────────"
echo "Release $RELEASE_ID is uploaded and waiting for the mint (wallet Bzya…Qc2o, ~0.016 SOL)."
echo "Open on the Seeker in the Solflare browser (or Chrome + MWA):"
echo "  $URL"
echo ""
if command -v qrencode >/dev/null 2>&1; then qrencode -t ANSIUTF8 "$URL"
elif [ -d "$REPO_ROOT/node_modules/qrcode-terminal" ]; then (cd "$REPO_ROOT" && node -e 'require("qrcode-terminal").generate(process.argv[1],{small:true})' "$URL")
else npx -y qrcode-terminal "$URL" 2>/dev/null || true; fi
echo "Then: Mint Release NFT → Submit for review."
