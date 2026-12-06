// Daily Cave (2026-12-05, games plan phase 2): one short arena a day, the same layout for everyone
// on that date, built here from the date alone (no server, no download). Six rooms in a chain; beat
// every enemy and the exit opens (lv.arena, caves-sim.js). Same level shape as caves-levels.js.
// The day turns over at 3am local, like the MonkeKart track. Changing this builder changes every
// day's layout → bump DAILY_VERSION (the worker keeps one board per day and version).
export const DAILY_VERSION = 1;
export const DAILY_START_H = 3;
const W = 40, H = 40, CELL = 13;
const THEMES = [
  { theme: "jungle", foes: "JJcGn", name: "JUNGLE PIT" },
  { theme: "tech", foes: "JacnGE", name: "SERVER ROOM" },
  { theme: "feed", foes: "Lancj", name: "DOOMSCROLL" },
  { theme: "garden", foes: "JacGn", name: "THE GARDEN" },
  { theme: "factory", foes: "ALaJc", name: "AD MILL" },
  { theme: "cloud", foes: "EancJ", name: "CLOUD NINE" },
  { theme: "hq", foes: "JaEcLn", name: "THE BOARDROOM" },
];

/** The player's daily-cave date (YYYY-MM-DD), turning over at 3am local. */
export function dailyDay(now = Date.now()) {
  const d = new Date(now - DAILY_START_H * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
/** Daily number: #1 = 2026-12-05 (launch day). */
export const dailyNumber = (day) => Math.round((Date.UTC(...day.split("-").map((v, i) => +v - (i === 1 ? 1 : 0))) - Date.UTC(2026, 11, 5)) / 86400_000) + 1;
const valid = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day);

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

function attempt(day, k) {
  const r = rng(hash(`om-daily:${DAILY_VERSION}:${day}:${k}`)), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const g = Array.from({ length: H }, () => Array(W).fill("#")), roof = Array.from({ length: H }, () => Array(W).fill("."));
  // A chain of 6 cells through a 3×3 grid (a self-avoiding walk), one room in each.
  let path = null;
  for (let tries = 0; tries < 200 && !path; tries++) {
    const p = [[ri(0, 2), ri(0, 2)]];
    while (p.length < 6) {
      const [cx, cy] = p[p.length - 1];
      const next = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [cx + dx, cy + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < 3 && y < 3 && !p.some((q) => q[0] === x && q[1] === y));
      if (!next.length) break;
      p.push(next[Math.floor(r() * next.length)]);
    }
    if (p.length === 6) path = p;
  }
  const rooms = path.map(([cx, cy], i) => {
    const w = ri(i === 0 ? 5 : 6, 9), h = ri(i === 0 ? 5 : 6, 9);
    const x = 1 + cx * CELL + ri(1, CELL - w - 1), y = 1 + cy * CELL + ri(1, CELL - h - 1);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { g[yy][xx] = "."; if (w >= 7 && h >= 7) roof[yy][xx] = "2"; }
    return { x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) };
  });
  // Halls: L-shaped, 1 or 2 wide, room centre to room centre.
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1], b = rooms[i], wide = r() < 0.5 ? 2 : 1, xFirst = r() < 0.5;
    const dig = (x, y) => { for (let d = 0; d < wide; d++) { if (g[y]?.[x + d] !== undefined && x + d < W - 1) g[y][x + d] = "."; if (g[y + d]?.[x] !== undefined && y + d < H - 1) g[y + d][x] = "."; } };
    const [mx, my] = xFirst ? [b.cx, a.cy] : [a.cx, b.cy];
    for (let x = Math.min(a.cx, mx); x <= Math.max(a.cx, mx); x++) dig(x, a.cy === my ? a.cy : my);
    for (let y = Math.min(a.cy, b.cy); y <= Math.max(a.cy, b.cy); y++) dig(mx, y);
    for (let x = Math.min(mx, b.cx); x <= Math.max(mx, b.cx); x++) dig(x, b.cy);
    for (let y = Math.min(a.cy, my); y <= Math.max(a.cy, my); y++) dig(a.cx, y);
  }
  // Cover: a few pillars inside the bigger rooms, never on a room's edge row/column.
  const T = THEMES[hash(day) % THEMES.length];
  for (const rm of rooms.slice(1)) if (rm.w >= 7 && rm.h >= 7) for (let n = ri(1, 3); n > 0; n--) {
    const x = ri(rm.x + 2, rm.x + rm.w - 3), y = ri(rm.y + 2, rm.y + rm.h - 3);
    if (Math.abs(x - rm.cx) + Math.abs(y - rm.cy) > 1) g[y][x] = r() < 0.5 ? "B" : "#";
  }
  const free = (rm) => { for (let t = 0; t < 40; t++) { const x = ri(rm.x, rm.x + rm.w - 1), y = ri(rm.y, rm.y + rm.h - 1); if (g[y][x] === ".") return [x, y]; } return null; };
  const put = (rm, ch) => { const c = free(rm); if (c) g[c[1]][c[0]] = ch; return !!c; };
  const s = rooms[0]; g[s.cy][s.cx] = "P";
  // Exit: on the far wall of the last room, rock behind it.
  const L = rooms[5], walls = [];
  for (let x = L.x; x < L.x + L.w; x++) walls.push([x, L.y - 1, 0, -1], [x, L.y + L.h, 0, 1]);
  for (let y = L.y; y < L.y + L.h; y++) walls.push([L.x - 1, y, -1, 0], [L.x + L.w, y, 1, 0]);
  const ok = walls.filter(([x, y, dx, dy]) => x > 0 && y > 0 && x < W - 1 && y < H - 1 && g[y][x] === "#" && g[y + dy]?.[x + dx] === "#");
  if (!ok.length) return null;
  const [ex, ey] = ok[Math.floor(r() * ok.length)]; g[ey][ex] = "D";
  // Enemies: more the further in; pickups along the way.
  let foes = 0;
  rooms.forEach((rm, i) => {
    if (i === 0) { put(rm, "b"); return; }
    for (let n = 1 + Math.floor(i * 0.7) + ri(0, 1); n > 0; n--) if (put(rm, T.foes[ri(0, T.foes.length - 1)].replace("j", "J"))) foes++;
    put(rm, i % 2 ? "q" : "h"); put(rm, "b");
    if (i === 3) put(rm, "H");
  });
  const rows = g.map((row) => row.join("")), dir = [rooms[1].cx - s.cx, rooms[1].cy - s.cy];
  const face = Math.abs(dir[0]) >= Math.abs(dir[1]) ? (dir[0] >= 0 ? 0 : 180) : (dir[1] >= 0 ? 90 : 270);
  const blank = Array(H).fill(".".repeat(W));
  return { name: `DAILY · ${T.name}`, theme: T.theme, par: 60 + foes * 4, face, arena: true, rng: 500 + (hash(day) % 997), daily: day, looks: [],
    rows, height: blank, roof: roof.map((row) => row.join("")), floor: blank, ceil: blank, foes };
}

/** Every floor, foe and pickup reachable from the start, and the exit too. */
export function dailyProblem(lv) {
  if (!lv) return "no layout";
  const g = lv.rows, H2 = g.length, W2 = g[0].length;
  let sx = -1, sy = -1;
  g.forEach((row, y) => { const x = row.indexOf("P"); if (x >= 0) [sx, sy] = [x, y]; });
  const seen = new Set([sy * W2 + sx]), q = [[sx, sy]];
  let door = false;
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, c = g[ny]?.[nx];
      if (c === "D") door = true;
      if (!c || "#BD".includes(c) || seen.has(ny * W2 + nx)) continue;
      seen.add(ny * W2 + nx); q.push([nx, ny]);
    }
  }
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (!"#BD".includes(g[y][x]) && !seen.has(y * W2 + x)) return `cut-off cell ${x},${y}`;
  return door ? null : "exit unreachable";
}

/** The day's arena (null for a bad date). */
export function dailyCave(day) {
  if (!valid(day)) return null;
  for (let k = 0; k < 20; k++) { const lv = attempt(day, k); if (lv && !dailyProblem(lv)) return lv; }
  return null;
}
