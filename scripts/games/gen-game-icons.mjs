// Pixel icons for MonkeGames (assets/games, 192 px in the app; 512 px for store listings).
// Usage: node scripts/games/gen-game-icons.mjs <out-dir>  → <game>-{32,128,192,512}.png
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const OUT = process.argv[2] || new URL("./out/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const N = 32;
function grid() { return Array.from({ length: N }, () => Array(N).fill(null)); }
function put(g, x, y, c) { if (x >= 0 && y >= 0 && x < N && y < N && c) g[y][x] = c; }
function rect(g, x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(g, x + i, y + j, c); }
function rows(g, ox, oy, rs, pal) {
  rs.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== "." && ch !== " ") put(g, ox + i, oy + j, pal[ch]); }));
}
function save(g, name, sizes) {
  for (const S of sizes) {
    const k = S / N, buf = Buffer.alloc(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const c = g[Math.floor(y / k)][Math.floor(x / k)], o = (y * S + x) * 4;
      if (!c) continue;
      const [r, gg, b] = hex(c); buf[o] = r; buf[o + 1] = gg; buf[o + 2] = b; buf[o + 3] = 255;
    }
    writeFileSync(`${OUT}/${name}-${S}.png`, png(S, S, buf));
  }
}

// Generic monke (brown fur, no traits), facing right, like the collection's 16×16 heads.
const MONKE = {
  F: "#7a5236", f: "#5e3d27", S: "#f0d3ad", s: "#d9b48a", E: "#111111", M: "#e88c8c", W: "#ffffff",
};
const HEAD = [
  ".FFFFFF.....",
  "FFFFFFFF....",
  "fFSSFFSS....",
  "SFSSSSSSS...",
  "SFSESSSES...",
  "fFSSSSSSS...",
  "fFFSMMSs....",
  ".fFFFFF.....",
];

// ---------- MonkeCaves: lamp-lit cave, monke with the Monkegun, muzzle flash ----------
function caves() {
  const g = grid();
  // cave: near-black with rock bands, warm lamp glow behind the monke
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x - 13, y - 15);
    g[y][x] = d < 7 ? "#4a3326" : d < 10 ? "#3a281f" : d < 13 ? "#2c1f19" : "#1d1513";
  }
  // rock arch edges
  const rock = ["#3b3433", "#4b4342", "#2a2423"];
  const archL = [6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 3, 4, 5, 6];
  for (let y = 0; y < N; y++) {
    rect(g, 0, y, archL[y], 1, rock[y % 3]);
    rect(g, N - archL[y], y, archL[y], 1, rock[(y + 1) % 3]);
  }
  rect(g, 0, 0, N, 2, "#2a2423"); rect(g, 4, 2, 24, 1, "#3b3433");
  [[8, 3], [9, 3], [15, 3], [22, 3], [23, 3], [23, 4], [12, 3]].forEach(([x, y]) => put(g, x, y, "#3b3433")); // stalactites
  // floor
  rect(g, 0, 28, N, 4, "#2a2423"); rect(g, 3, 27, 26, 1, "#3b3433");
  // monke ×1 head in the middle, shoulders in a green tactical shirt
  rows(g, 7, 9, HEAD, MONKE);
  // headlamp strap + lamp
  rect(g, 7, 10, 8, 1, "#2b2b2b"); put(g, 15, 10, "#ffe680"); put(g, 16, 10, "#fff6c0");
  // lamp beam
  for (let i = 1; i <= 9; i++) for (let j = -Math.floor(i / 3); j <= Math.floor(i / 3); j++) put(g, 16 + i, 10 + j, i < 4 ? "#8a7046" : i < 7 ? "#6b5238" : "#55402e");
  // body
  rect(g, 6, 17, 9, 6, "#3e5a34"); rect(g, 5, 19, 1, 4, "#2f4628"); rect(g, 7, 17, 1, 6, "#2f4628");
  rect(g, 6, 23, 9, 4, "#334a2c");
  // Monkegun: chunky banana-yellow blaster held forward
  rows(g, 11, 18, [
    "..hhhhhhhhhhhH..",
    "hYYYYYYYYYYYYyBB",
    "hYYYYYYYYYYYYy..",
    ".yyyYYKKKyyyy...",
    "....SS.KK.......",
    "....SS..........",
  ], { h: "#fff2a0", Y: "#f2c230", y: "#c79318", B: "#555", K: "#5c4a2a", S: MONKE.S });
  // muzzle flash
  rows(g, 26, 16, [
    "..W...",
    ".WOW.W",
    "WOOOW.",
    ".WOW..",
    "W.W...",
  ], { W: "#fff6c0", O: "#ff9a2e" });
  return g;
}

// ---------- MonkeKart: monke in a red kart, checkered sky strip, speed lines ----------
function kart() {
  const g = grid();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y][x] = y < 20 ? (y < 10 ? "#5ab0e6" : "#7cc4ee") : "#5a5f66";
  // checkered banner
  for (let x = 0; x < N; x++) for (let y = 2; y < 6; y++) g[y][x] = ((x >> 1) + (y >> 1)) % 2 ? "#111" : "#f4f4f4";
  rect(g, 0, 6, N, 1, "#2a2a2a");
  // hills / grass
  for (let x = 0; x < N; x++) { const h = 17 + Math.round(1.5 * Math.sin(x / 4)); rect(g, x, h, 1, 20 - h, "#4caf50"); }
  rect(g, 0, 19, N, 1, "#3e8e41");
  // track stripes
  for (let x = 0; x < N; x += 6) rect(g, x, 26, 3, 1, "#e8e8e8");
  rect(g, 0, 20, N, 1, "#d33"); for (let x = 0; x < N; x += 4) rect(g, x, 20, 2, 1, "#f4f4f4");
  // speed lines
  [[1, 12, 5], [0, 15, 7], [2, 22, 4], [1, 24, 6]].forEach(([x, y, w]) => rect(g, x, y, w, 1, "#ffffff"));
  // monke head under a banana-yellow race helmet with a visor
  rows(g, 12, 9, HEAD, MONKE);
  rows(g, 11, 6, [
    "...YYYYYY....",
    "..YYYYYYYYY..",
    ".YYYYYYYYYYY.",
    "YYYKYYYYYYYYY",
    "YYYKYVVVVVVVv",
    "YYYKY........",
    "yYYY.........",
    "yYY..........",
  ], { Y: "#f2c230", y: "#c79318", K: "#222222", V: "#2c4f7a", v: "#9fd8ff" });
  // kart body
  rows(g, 6, 16, [
    "............sss.......",
    "...........sWWs.......",
    "..RRRRRRRRRRRRRRRRRr..",
    ".RRRRRRRRRRRRRRRRRRRRr",
    "RRRRRRRRWWWWRRRRRRRRRr",
    "rrrrrrrrrrrrrrrrrrrrr.",
  ], { R: "#21a99a", r: "#15776c", W: "#ffffff", s: "#cfcfcf" });
  // number plate "1"
  rect(g, 14, 18, 4, 3, "#ffffff"); rect(g, 16, 18, 1, 3, "#111"); put(g, 15, 18, "#111");
  // wheels
  const wheel = ["..KKK..", ".KKKKK.", "KKGGGKK", "KKGWGKK", "KKGGGKK", ".KKKKK.", "..KKK.."];
  rows(g, 6, 21, wheel, { K: "#151515", G: "#8a8a8a", W: "#dcdcdc" });
  rows(g, 20, 21, wheel, { K: "#151515", G: "#8a8a8a", W: "#dcdcdc" });
  // exhaust puffs
  [[3, 19], [2, 18], [1, 20], [4, 18]].forEach(([x, y]) => put(g, x, y, "#d8d8d8"));
  return g;
}

// ---------- Monke KO: ring ropes, monke with gloves up, KO burst ----------
function ko() {
  const g = grid();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot(x - 15, y - 12);
    g[y][x] = d < 9 ? "#3b2a63" : d < 14 ? "#2c1f4d" : "#1d1535";
  }
  // crowd dots
  for (let x = 1; x < N; x += 3) put(g, x, 5 + (x % 2), "#4a3a78");
  // ring ropes
  [[9, "#e84a4a"], [14, "#f4f4f4"], [19, "#3a6de8"]].forEach(([y, c]) => { rect(g, 0, y, N, 1, c); });
  rect(g, 1, 7, 2, 18, "#bdbdbd"); rect(g, 29, 7, 2, 18, "#bdbdbd");
  // canvas floor
  rect(g, 0, 25, N, 7, "#cfc6b0"); rect(g, 0, 25, N, 1, "#a99f88");
  // monke (front-ish: use the side head, a bit left), shirtless with red trunks
  rows(g, 9, 8, HEAD, MONKE);
  rect(g, 9, 16, 9, 6, MONKE.F); rect(g, 9, 16, 1, 6, MONKE.f);
  rect(g, 11, 17, 5, 4, "#9a6c4a"); // chest
  rect(g, 9, 22, 9, 3, "#d62b2b"); rect(g, 9, 22, 9, 1, "#ffffff");
  // gloves up: one guarding the chin, one big in front (punch)
  const glove = ["..GGGG..", ".GGGGGG.", "GGHGGGGG", "GGGGGGGg", "GGGGGGgg", ".GGGGgg.", "..LLLL..", "..LLLL.."];
  rows(g, 5, 12, glove, { G: "#e02424", g: "#a81616", H: "#ff8a8a", L: "#f4f4f4" });
  rows(g, 18, 13, ["...GGGGG...", "..GGGGGGGG.", ".GGHGGGGGGG", "GGGGGGGGGGg", "GGGGGGGGGgg", "GGGGGGGGggg", ".GGGGGGggg.", "LLGGGgggg..", "LL........."],
    { G: "#e02424", g: "#a81616", H: "#ff8a8a", L: "#f4f4f4" });
  // impact burst top-right
  rows(g, 24, 2, [
    "...Y....",
    "Y..Y..Y.",
    ".YYOYY..",
    "YYOWOYYY",
    ".YYOYY..",
    "Y..Y..Y.",
    "...Y....",
  ], { Y: "#ffd23a", O: "#ff8a1f", W: "#ffffff" });
  return g;
}

const SIZES = [32, 128, 192, 512];
save(caves(), "monkecaves", SIZES);
save(kart(), "monkekart", SIZES);
save(ko(), "monkeko", SIZES);
console.log("ok", OUT);
