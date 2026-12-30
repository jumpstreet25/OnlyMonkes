#!/usr/bin/env node
// Play this checkout of MonkeCaves on your own machine, before anything is deployed (2026-12-29).
//   node scripts/web/caves-try.mjs [port=8123] [monke number=8982] [master checkout]   → http://localhost:8123
// The page sits in a same-origin frame, as in the app, so every cave is there; all ten count as
// beaten in this browser only. With a master checkout given, its real leaderboard code runs in memory
// (caves-try-worker.mjs): boards, bananas and the Crown finish work for one test player, until it stops.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorker } from "./caves-try-worker.mjs";
const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const port = +(process.argv[2] || 8123), n = parseInt(process.argv[3] || "8982", 10);
const worker = process.argv[4] ? await loadWorker(path.resolve(process.argv[4])) : null;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".mp3": "audio/mpeg" };
const HOME = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>MonkeCaves test version</title>
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100dvh;display:block}</style>
<script>localStorage.setItem("caves:beaten10","10")</script><iframe src="/viewer/caves.html?n=${n}" allow="autoplay;gamepad;fullscreen;accelerometer;gyroscope"></iframe><script>const f=document.querySelector("iframe");f.onload=function(){this.contentWindow.focus()};
// The app's part: a clear or a progress request goes to the leaderboard, the reply goes back to the game.
addEventListener("message",async e=>{let d;try{d=JSON.parse(e.data)}catch{return}if(d.type!=="caves"||(d.event!=="clear"&&d.event!=="progress"))return;
const run=d.event==="clear",r=await fetch("/api/caves/"+(run?"run":"progress"),{method:"POST",body:JSON.stringify({proof:{kind:"holder",token:"t"},...(run?{v:d.v,cave:d.level,timeMs:d.timeMs,kills:d.kills,secrets:d.secrets,replay:d.replay,n:${n}}:{})})}).catch(()=>null);
if(r&&r.ok)f.contentWindow.postMessage(JSON.stringify({type:run?"cavesRun":"cavesProgress",...await r.json()}),location.origin)})</script>`;
http.createServer(async (q, res) => {
  if (worker && q.url.startsWith("/api/caves/")) {
    let body = ""; for await (const c of q) body += c;
    const r = await worker(q.url, q.method, body).catch((e) => new Response(String(e), { status: 500 }));
    res.writeHead(r.status, { "content-type": "application/json", "cache-control": "no-store" }).end(await r.text()); return;
  }
  const url = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (url === "/") { res.writeHead(200, { "content-type": "text/html" }).end(HOME); return; }
  const p = path.join(PUB, url);
  if (!p.startsWith(PUB + path.sep) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream", "cache-control": "no-store" }).end(fs.readFileSync(p));
}).on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use by another program.` : e); process.exit(1); }).listen(port, "127.0.0.1", () => console.log(`MonkeCaves test version: http://localhost:${port}  (Ctrl+C stops it)`));
