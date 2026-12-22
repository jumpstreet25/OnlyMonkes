// Renders the MonkeCaves cNFT art. Usage (from the repo root, with Playwright + the headless shell available):
//   node scripts/web/cnft-art/render.mjs [outDir] [name ...]
// Serves public/viewer and this folder on a throwaway local port; nothing here ships to the site.
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const { chromium } = await import(process.env.PLAYWRIGHT_CORE || "playwright-core"); // PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
const outDir = path.resolve(process.argv[2] || "cnft-art-out"), names = process.argv.slice(3);
const ALL = ["founders_pack", "unlock_full", "unlock_royale", "clip_1", "clip_2", "clip_3", "collection", "finish_chrome", "finish_gold", "finish_holo", "finish_neon", "finish_camo", "tracer_pack", "gun_pistol", "gun_rifle", "gun_cannon", "gun_staff", "gun_tube", "gun_blade", "flash_pack", "spark_pack", "kill_pack", "cross_pack", "hud_pack", "bundle_jungle", "bundle_neon"];
const MIME = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".json": "application/json", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = u === "/" ? path.join(here, "scene.html") : u.startsWith("/art/") ? path.join(here, u.slice(5)) : path.join(root, "public", u);
  fs.readFile(file, (e, b) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" }); res.end(b); } });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const exeDir = process.env.PLAYWRIGHT_HEADLESS_SHELL || fs.readdirSync(process.env.HOME + "/.cache/ms-playwright").filter((d) => d.startsWith("chromium_headless_shell"))[0];
const browser = await chromium.launch({ executablePath: exeDir.startsWith("/") ? exeDir : `${process.env.HOME}/.cache/ms-playwright/${exeDir}/chrome-linux/headless_shell`, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
page.on("pageerror", (e) => console.log("PAGEERR", e.message));
page.on("console", (m) => { if (m.type() === "error" || /no toon/.test(m.text())) console.log("console:", m.text()); });
await page.goto(`http://127.0.0.1:${port}/`);
await page.waitForFunction(() => window.__ready, null, { timeout: 30000 });
fs.mkdirSync(outDir, { recursive: true });
for (const n of names.length ? names : ALL) {
  if (n === "tracer_pack") { const out = await page.evaluate(() => window.__tracerSet()); const w = (f, u) => fs.writeFileSync(path.join(outDir, f), Buffer.from(u.split(",")[1], "base64")); w("tracer_pack.jpg", out.collage); out.tiles.forEach((u, i) => w(`tracer_${i + 1}.jpg`, u)); console.log("wrote tracer_pack.jpg + 8 tiles"); continue; }
  await page.evaluate((n) => window.__shot(n), n);
  await page.locator("canvas").screenshot({ path: path.join(outDir, `${n}.png`) });
  console.log("wrote", n);
}
await browser.close(); server.close();
