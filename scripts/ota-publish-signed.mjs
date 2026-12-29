#!/usr/bin/env node
/**
 * Signed OTA publish for the 3.1+ app (2026-11-21) — our own update server, not Expo.
 *
 * The 3.1 binary has certs/certificate.pem built in and installs only updates signed with
 * the matching private key (~/.onlymonkes-keys/ota-signing/private-key.pem, backup on the
 * MyPassport; never in git, never on Expo or Cloudflare). This script:
 *   1. checks the public build settings the bundle needs are set (the Oct 22 empty-settings bug),
 *   2. exports the Android bundle (expo export),
 *   3. builds the expo-updates manifest, signs it here, and checks the signature against the
 *      certificate in the repo (so a wrong key can't brick updates for the binary),
 *   4. uploads assets to R2 (onlymonkes-updates, content-addressed) and the manifest last.
 * Served by worker-updates on master at https://updates.onlymonkes.app.
 *
 *   node scripts/ota-publish-signed.mjs --channel production --message "fix: …" [--dist DIR] [--dry-run]
 * Normally run through scripts/ota-publish.sh (branch/runtime/clean-tree checks first).
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, createSign, createVerify, randomUUID, X509Certificate } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const BASE_URL = "https://updates.onlymonkes.app";
const BUCKET = "onlymonkes-updates";
const NEEDED_ENV = ["LIVEKIT_URL", "LIVEKIT_TOKEN_URL", "SKR_MINT", "SENTRY_DSN"];
const TYPES = {
  ".hbc": "application/javascript", ".js": "application/javascript", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ttf": "font/ttf", ".otf": "font/otf", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".wav": "audio/wav",
  ".mp4": "video/mp4", ".glb": "model/gltf-binary", ".txt": "text/plain",
};

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(`--${name}`);
const die = (msg) => { console.error(`refusing: ${msg}`); process.exit(1); };

const channel = opt("channel") ?? "production";
const message = opt("message") ?? "";
const dryRun = flag("dry-run");
if (!/^[a-z0-9][a-z0-9.-]{0,31}$/.test(channel)) die(`bad channel "${channel}"`);
const keyPath = process.env.OTA_SIGNING_KEY ?? join(process.env.HOME ?? "", ".onlymonkes-keys/ota-signing/private-key.pem");
const wrangler = process.env.WRANGLER ?? join(process.env.HOME ?? "", "OnlyMonkes/worker-updates/node_modules/.bin/wrangler");

const appConfig = readFileSync("app.config.ts", "utf8");
const runtime = /runtimeVersion:\s*'([^']+)'/.exec(appConfig)?.[1];
if (!runtime) die("no runtimeVersion in app.config.ts");
if (!/updates\.onlymonkes\.app/.test(appConfig)) die("app.config.ts updates.url is not updates.onlymonkes.app");
if (!existsSync(keyPath)) die(`signing key not found at ${keyPath} (restore it from the MyPassport backup)`);
if (!dryRun && !existsSync(wrangler)) die(`wrangler not found at ${wrangler} (npm install in ~/OnlyMonkes/worker-updates, or set WRANGLER)`);

// 1. Public build settings the bundle inlines (@env) and app.config extra reads. Names only, never values.
const dotenv = existsSync(".env") ? readFileSync(".env", "utf8") : "";
const missing = NEEDED_ENV.filter((k) => !process.env[k] && !new RegExp(`^${k}=\\S+`, "m").test(dotenv));
if (missing.length) die(`build settings missing: ${missing.join(", ")} (set them in .env)`);

// 2. Export.
let dist = opt("dist");
if (!dist) {
  dist = mkdtempSync(join(tmpdir(), "om-ota-"));
  console.log(`exporting the Android bundle → ${dist}`);
  execFileSync("npx", ["expo", "export", "--platform", "android", "--output-dir", dist], { stdio: "inherit" });
}
const metadata = JSON.parse(readFileSync(join(dist, "metadata.json"), "utf8"));
const android = metadata?.fileMetadata?.android;
if (!android?.bundle) die("export has no Android bundle");
// 2026-12-29: with node_modules as a symlink, Metro exported a 2.4 MB bundle holding only the router (no app code), and
// it was live for two minutes. The real bundle is ~20 MB and always contains the chat code.
const bundleBytes = readFileSync(join(dist, android.bundle));
if (bundleBytes.length < 12e6 || !bundleBytes.includes("JOIN_REQUEST")) die(`the bundle is ${(bundleBytes.length / 1e6).toFixed(1)} MB or has no app code in it (is node_modules a real folder, not a symlink?)`);
const expoClient = JSON.parse(execFileSync("npx", ["expo", "config", "--json", "--type", "public"], { encoding: "utf8" }));
for (const k of ["livekitUrl", "livekitTokenUrl", "skrMint", "sentryDsn"]) {
  if (!expoClient?.extra?.[k]) die(`app config extra.${k} is empty — build settings didn't load`);
}

// 3. Manifest.
const files = new Map(); // sha256 hex → { path, contentType }
function describe(relPath, ext) {
  const path = join(dist, relPath);
  const bytes = readFileSync(path);
  const hex = createHash("sha256").update(bytes).digest("hex");
  const fileExtension = ext ? `.${ext.replace(/^\./, "")}` : extname(relPath);
  const contentType = TYPES[fileExtension.toLowerCase()] ?? "application/octet-stream";
  files.set(hex, { path, contentType });
  return {
    hash: createHash("sha256").update(bytes).digest("base64url"),
    key: createHash("md5").update(bytes).digest("hex"),
    contentType,
    fileExtension,
    url: `${BASE_URL}/assets/${hex}`,
  };
}
const launch = describe(android.bundle, ".hbc");
const manifest = {
  id: randomUUID(),
  createdAt: new Date().toISOString(),
  runtimeVersion: runtime,
  launchAsset: { hash: launch.hash, key: launch.key, contentType: "application/javascript", url: launch.url },
  assets: android.assets.map((a) => describe(a.path, a.ext)),
  metadata: {
    commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(),
    message: message.slice(0, 200),
  },
  extra: { expoClient },
};
const body = JSON.stringify(manifest);
const privateKey = readFileSync(keyPath, "utf8");
const signature = createSign("RSA-SHA256").update(body).sign(privateKey, "base64");
const cert = new X509Certificate(readFileSync("certs/certificate.pem"));
if (!createVerify("RSA-SHA256").update(body).verify(cert.publicKey, signature, "base64")) {
  die("signature doesn't match certs/certificate.pem — wrong key; publishing would be refused by every phone");
}
const totalMb = [...files.values()].reduce((n, f) => n + statSync(f.path).size, 0) / 1e6;
console.log(`update ${manifest.id}: runtime ${runtime}, channel ${channel}, ${files.size} files, ${totalMb.toFixed(1)} MB, signed ✓`);
if (dryRun) { console.log("dry run — nothing uploaded"); process.exit(0); }

// 4. Upload: assets first (content-addressed, safe to repeat), manifest last.
function put(key, file, contentType) {
  return new Promise((resolve, reject) => {
    const p = spawn(wrangler, ["r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", contentType, "--remote"], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += d; });
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`upload ${key} failed: ${err.slice(-300)}`))));
  });
}
const queue = [...files.entries()];
let done = 0;
async function worker() {
  for (let item = queue.shift(); item; item = queue.shift()) {
    const [hex, f] = item;
    for (let attempt = 1; ; attempt++) {
      try { await put(`assets/${hex}`, f.path, f.contentType); break; } catch (e) { if (attempt >= 3) throw e; }
    }
    process.stdout.write(`\r  assets ${++done}/${files.size}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log("");
const stored = join(mkdtempSync(join(tmpdir(), "om-ota-m-")), "manifest.json");
writeFileSync(stored, JSON.stringify({ body, signature, keyid: "main" }));
await put(`manifests/${runtime}/${channel}/${manifest.id}.json`, stored, "application/json");
await put(`manifests/${runtime}/${channel}/latest.json`, stored, "application/json");
console.log(`published ${manifest.id} → ${runtime}/${channel}. Phones pick it up on their next launch.`);
