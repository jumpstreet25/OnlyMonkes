#!/usr/bin/env node
// Play this checkout of MonkeCaves on your own machine, before anything is deployed (2026-12-29).
//   node scripts/web/caves-try.mjs [port=8123] [monke number=8982]   → http://localhost:8123
// The page sits in a same-origin frame, as in the app, so every cave is there; all ten count as
// beaten in this browser only. There is no server behind it: no board, no bananas, no sign-in.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const port = +(process.argv[2] || 8123), n = parseInt(process.argv[3] || "8982", 10);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
const HOME = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>MonkeCaves test version</title>
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100dvh;display:block}</style>
<script>localStorage.setItem("caves:beaten10","10")</script><iframe src="/viewer/caves.html?n=${n}" allow="autoplay;gamepad;fullscreen;accelerometer;gyroscope"></iframe><script>document.querySelector("iframe").onload=function(){this.contentWindow.focus()}</script>`;
http.createServer((q, res) => {
  const url = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (url === "/") { res.writeHead(200, { "content-type": "text/html" }).end(HOME); return; }
  const p = path.join(PUB, url);
  if (!p.startsWith(PUB + path.sep) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream", "cache-control": "no-store" }).end(fs.readFileSync(p));
}).on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use by another program.` : e); process.exit(1); }).listen(port, "127.0.0.1", () => console.log(`MonkeCaves test version: http://localhost:${port}  (Ctrl+C stops it)`));
