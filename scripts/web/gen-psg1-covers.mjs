// PSG1 Library covers (2026-12-28, owner: "tune them … up to par with the other PSG1 game icons").
// The other games there use cover art: the name in big lettering, a full scene, a large character.
// Each cover = the approved monke (game-icons/cut/) in a drawn scene + the game's name + a DEMO tag.
//
// monkecaves-full = the full MonkeCaves app's PSG1 cover (no DEMO ribbon). monkecaves-phone = the same scene as an
// adaptive icon layer: phones show the middle 2/3 of it, often as a circle, so everything that matters sits inside that.
//
//   node scripts/web/gen-psg1-covers.mjs <out-dir>   → <game>.png, 1024×1024 (env as gen-stunt-icon.mjs)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const HERE = path.dirname(new URL(import.meta.url).pathname), OUT = path.resolve(process.argv[2]);
const { chromium } = createRequire(process.env.PW || import.meta.url)("playwright-core");
const b64 = (f) => fs.readFileSync(path.resolve(HERE, f)).toString("base64");
const R = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const rays = (cx, cy, n, c, o = 1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, w = Math.PI / n / 1.0; const p = (t) => `${cx + Math.cos(t) * 1600},${cy + Math.sin(t) * 1600}`; return `<polygon points="${cx},${cy} ${p(a)} ${p(a + w)}" fill="${c}" opacity="${o}"/>`; }).join("");
const streaks = (seed, n, cx, cy, c) => { const r = R(seed); return Array.from({ length: n }, () => { const a = r() * 2 * Math.PI, d = 470 + r() * 160, l = 160 + r() * 260, w = 0.008 + r() * 0.012; const p = (t, q) => `${cx + Math.cos(t) * q},${cy + Math.sin(t) * q}`; return `<polygon points="${p(a, d)} ${p(a - w, d + l)} ${p(a + w, d + l)}" fill="${c}"/>`; }).join(""); };
const grad = (id, stops, attr = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${attr}>${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
const radial = (id, cx, cy, r, stops) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("")}</radialGradient>`;
/** Lettering: a dark block shadow, a thick dark edge, a white edge, then the coloured face with a shine. */
const word = (t, x, y, size, face, { ink = "#0b1030", white = "#fff", tilt = 0, w = null } = {}) => {
  const a = `x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Fredoka" font-weight="800"${w ? ` textLength="${w}" lengthAdjust="spacingAndGlyphs"` : ""}`, k = size / 200;
  return `<g transform="rotate(${tilt} ${x} ${y})" stroke-linejoin="round">
  <text ${a} transform="translate(0 ${16 * k})" fill="${ink}" stroke="${ink}" stroke-width="${58 * k}">${t}</text><text ${a} fill="${ink}" stroke="${ink}" stroke-width="${58 * k}">${t}</text>
  <text ${a} fill="${white}" stroke="${white}" stroke-width="${28 * k}">${t}</text><text ${a} fill="url(#${face})">${t}</text></g>`;
};
const img = (n, x, y, w, extra = "") => `<g clip-path="url(#top)"><image href="data:image/png;base64,${b64(`game-icons/cut/${n}.png`)}" x="${x}" y="${y}" width="${w}" ${extra}/></g>`; // legs stop behind the title
const demo = `<g transform="translate(878 146) rotate(45)"><rect x="-330" y="-42" width="660" height="90" fill="#0b1030" opacity=".55"/><rect x="-330" y="-46" width="660" height="80" fill="#ffd23f"/><rect x="-330" y="-46" width="660" height="7" fill="#fff3b0"/><text y="17" font-size="66" text-anchor="middle" font-family="Fredoka" font-weight="800" letter-spacing="6" fill="#0b1030">DEMO</text></g>`;
const YEL = grad("yel", [[0, "#fff27a"], [0.5, "#ffd21f"], [0.52, "#ffb800"], [1, "#ff8a00"]]);

const COVERS = {
  // the ring under the lights
  monkeko: `<defs>${YEL}${radial("bg", 512, 400, 760, [[0, "#ffd9a0"], [0.25, "#ff7a45"], [0.62, "#c3213f"], [1, "#5a0c33"]])}${grad("red", [[0, "#ff8a7a"], [0.5, "#f0323c"], [0.52, "#d81e30"], [1, "#a80f2c"]])}${grad("mat", [[0, "#5fb4ff"], [1, "#1c56b8"]])}</defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>${rays(512, 400, 16, "#fff", 0.13)}
  ${[[90, 0], [934, 0]].map(([x]) => `<polygon points="${x - 40},0 ${x + 40},0 ${512 + (x - 512) * 0.2 + 260},760 ${512 + (x - 512) * 0.2 - 260},760" fill="#fff" opacity=".13"/>`).join("")}
  <path d="M0 700 L1024 700 L1024 1024 L0 1024Z" fill="url(#mat)"/><rect y="694" width="1024" height="14" fill="#0b1030"/>
  ${[[430, "#fff"], [530, "#6cb4ee"], [630, "#fff"]].map(([y, c]) => `<path d="M0 ${y} Q512 ${y + 26} 1024 ${y}" stroke="#0b1030" stroke-width="30" fill="none"/><path d="M0 ${y} Q512 ${y + 26} 1024 ${y}" stroke="${c}" stroke-width="16" fill="none"/>`).join("")}
  <g transform="translate(232 470)"><polygon points="${Array.from({ length: 24 }, (_, i) => { const q = i % 2 ? 105 : 200, a = (i / 24) * 2 * Math.PI; return `${Math.cos(a) * q},${Math.sin(a) * q}`; })}" fill="#fff" stroke="#0b1030" stroke-width="14"/><polygon points="${Array.from({ length: 24 }, (_, i) => { const q = i % 2 ? 62 : 130, a = (i / 24) * 2 * Math.PI; return `${Math.cos(a) * q},${Math.sin(a) * q}`; })}" fill="#ffd23f"/></g>
  ${img("monkeko", 232, 30, 560, 'filter="url(#sh)"')}
  ${word("KO!", 520, 966, 300, "red", { tilt: -4 })}${word("MONKE", 350, 716, 176, "yel", { tilt: -4 })}`,
  // flat out on the track
  monkekart: `<defs>${YEL}${grad("sky", [[0, "#1583ff"], [0.6, "#7fd3ff"], [1, "#d9f5ff"]])}${grad("road", [[0, "#5a6075"], [1, "#2a2e40"]])}${grad("blu", [[0, "#a8e4ff"], [0.5, "#3aa0ff"], [0.52, "#1c7ef0"], [1, "#0d4fc0"]])}</defs>
  <rect width="1024" height="1024" fill="url(#sky)"/>${rays(560, 480, 18, "#fff", 0.2)}
  <path d="M0 500 Q160 400 330 480 T700 450 T1024 470 V700 H0Z" fill="#2fae5a"/><path d="M0 560 Q240 470 520 540 T1024 520 V720 H0Z" fill="#58d06a"/>
  <polygon points="0,610 1024,560 1024,1024 0,1024" fill="url(#road)"/>
  ${Array.from({ length: 12 }, (_, i) => `<polygon points="${i * 92 - 20},${616 - i * 4.5} ${i * 92 + 72},${611 - i * 4.5} ${i * 92 + 58},${655 - i * 4.5} ${i * 92 - 34},${660 - i * 4.5}" fill="${i % 2 ? "#fff" : "#f0323c"}"/>`).join("")}
  ${streaks(11, 26, 540, 480, "#ffffff")}
  <g transform="translate(150 610) rotate(-6)"><path d="M130 -60 Q-60 -80 -190 0 Q-60 70 130 60Z" fill="#ff8a00"/><path d="M130 -36 Q0 -48 -90 0 Q0 44 130 36Z" fill="#ffe14a"/></g>
  ${img("monkekart", 130, 22, 750, 'filter="url(#sh)"')}
  ${word("KART", 590, 972, 246, "blu", { tilt: -5 })}${word("MONKE", 330, 772, 168, "yel", { tilt: -5 })}`,
  // in the cave, crystals lit
  monkecaves: `<defs>${YEL}${radial("bg", 600, 420, 720, [[0, "#b9f3ff"], [0.22, "#3fb2f2"], [0.6, "#1d4fae"], [1, "#0c1646"]])}${grad("ice", [[0, "#ffffff"], [0.5, "#9be8ff"], [0.52, "#5fcaf7"], [1, "#2a86e0"]])}${grad("cr", [[0, "#d8fbff"], [1, "#35a9ee"]])}${grad("cp", [[0, "#ffd6ff"], [1, "#9a4df0"]])}${radial("fl", 930, 470, 190, [[0, "#fff"], [0.3, "#d8fbff", 0.9], [1, "#7fe0ff", 0]])}</defs>
  <rect width="1024" height="1024" fill="url(#bg)"/>${rays(620, 430, 14, "#fff", 0.09)}
  <path d="M0 0H1024V120L960 260 900 90 820 190 740 50 640 130 540 30 430 120 330 40 250 210 170 80 90 300 0 180Z" fill="#101a4c"/><path d="M0 0H1024V60L930 130 860 40 700 80 560 10 420 60 280 20 200 110 110 40 40 170 0 90Z" fill="#0a1136"/>
  ${[[70, 640, 1.5, "cr", -14], [165, 690, 1.0, "cp", 10], [965, 640, 1.55, "cr", 12], [880, 700, 0.95, "cp", -10]].map(([x, y, s, g, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" stroke="#0b1030" stroke-width="9" stroke-linejoin="round"><polygon points="0,-150 46,-80 34,60 -34,60 -46,-80" fill="url(#${g})"/><polygon points="0,-150 10,-70 4,60 -34,60 -46,-80" fill="#fff" opacity=".4" stroke="none"/></g>`).join("")}
  <path d="M0 720 L140 690 320 715 520 690 720 712 900 688 1024 710 V1024 H0Z" fill="#101a4c"/>
  ${img("monkecaves", 60, 62, 850, 'filter="url(#lift)"')}<circle cx="930" cy="470" r="190" fill="url(#fl)"/>
  ${word("CAVES", 540, 968, 238, "ice", { tilt: -4 })}${word("MONKE", 330, 772, 172, "yel", { tilt: -4 })}`,
  // wheelie down the street at sunset
  stuntmonke: `<defs>${YEL}${grad("sky", [[0, "#5b2bd0"], [0.4, "#ff4f8b"], [0.72, "#ffb648"], [1, "#ffe58a"]])}${grad("red", [[0, "#ff9a7a"], [0.5, "#ff3b3b"], [0.52, "#e8202c"], [1, "#b01030"]])}${grad("road", [[0, "#4a3a66"], [1, "#241a3c"]])}</defs>
  <rect width="1024" height="1024" fill="url(#sky)"/><circle cx="640" cy="430" r="270" fill="#fff1a8" opacity=".9"/>${rays(640, 430, 18, "#fff", 0.13)}
  ${[[0, 330, 130], [120, 230, 110], [225, 400, 120], [760, 360, 110], [860, 210, 120], [965, 320, 90]].map(([x, y, w], i) => `<rect x="${x}" y="${y}" width="${w}" height="500" fill="${i % 2 ? "#4b1f7a" : "#5d2a92"}"/>${Array.from({ length: 12 }, (_, k) => `<rect x="${x + 16 + (k % 3) * (w - 30) / 3}" y="${y + 26 + Math.floor(k / 3) * 66}" width="18" height="30" fill="#ffd86b" opacity="${(k * 7 + i * 3) % 5 ? 0.85 : 0.2}"/>`).join("")}`).join("")}
  <rect y="700" width="1024" height="324" fill="url(#road)"/><rect y="694" width="1024" height="16" fill="#ffd23f"/>
  ${streaks(5, 22, 540, 440, "#ffffff")}
  ${img("stuntmonke", 100, 24, 830, 'filter="url(#sh)"')}
  ${word("MONKE", 555, 974, 222, "yel", { tilt: -5 })}${word("STUNT", 330, 796, 176, "red", { tilt: -5 })}`,
};
COVERS["monkecaves-full"] = COVERS.monkecaves;
const defs = COVERS.monkecaves.slice(0, COVERS.monkecaves.indexOf("</defs>") + 7);
const crystal = ([x, y, s, g, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})" stroke="#0b1030" stroke-width="9" stroke-linejoin="round"><polygon points="0,-150 46,-80 34,60 -34,60 -46,-80" fill="url(#${g})"/><polygon points="0,-150 10,-70 4,60 -34,60 -46,-80" fill="#fff" opacity=".4" stroke="none"/></g>`;
COVERS["monkecaves-phone"] = `${defs}<rect width="1024" height="1024" fill="url(#bg)"/>${rays(560, 430, 14, "#fff", 0.09)}
  <path d="M0 0H1024V260L900 330 850 220 780 290 720 200 640 250 560 180 470 245 390 185 320 280 250 215 170 340 0 260Z" fill="#101a4c"/><path d="M0 0H1024V190L880 250 820 175 700 215 580 160 450 200 330 165 240 240 150 180 0 250Z" fill="#0a1136"/>
  ${[[212, 600, 0.95, "cr", -14], [290, 640, 0.6, "cp", 10], [822, 590, 0.95, "cr", 12], [745, 640, 0.6, "cp", -10]].map(crystal).join("")}
  <path d="M0 650 L140 632 320 650 520 632 720 650 900 632 1024 648 V1024 H0Z" fill="#101a4c"/>
  <clipPath id="legs"><rect width="1024" height="690"/></clipPath><g clip-path="url(#legs)"><image href="data:image/png;base64,${b64("game-icons/cut/monkecaves.png")}" x="278" y="226" width="474" filter="url(#lift)"/></g>
  <g transform="translate(780 446) scale(.5) translate(-930 -470)"><circle cx="930" cy="470" r="190" fill="url(#fl)"/></g>
  ${word("CAVES", 516, 772, 138, "ice", { tilt: -4 })}${word("MONKE", 430, 656, 104, "yel", { tilt: -4 })}`;
const NO_RIBBON = new Set(["stuntmonke", "monkecaves-full", "monkecaves-phone"]);
const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--no-sandbox"] });
try {
  fs.mkdirSync(OUT, { recursive: true });
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  for (const [n, body] of Object.entries(COVERS)) {
    await p.setContent(`<style>@font-face{font-family:Fredoka;font-weight:600 800;src:url(data:font/ttf;base64,${b64("../../public/viewer/fonts/Fredoka-Bold.ttf")})}body{margin:0;font-family:Fredoka}</style><svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg" style="display:block">
      <clipPath id="top"><rect width="1024" height="${n === "stuntmonke" ? 1024 : 790}"/></clipPath><filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="e"/><feMerge><feMergeNode in="e"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="lift" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="6" result="d"/><feFlood flood-color="#c9f6ff"/><feComposite in2="d" operator="in" result="e"/><feComponentTransfer in="SourceGraphic" result="g"><feFuncR type="gamma" exponent=".84" amplitude="1.14"/><feFuncG type="gamma" exponent=".84" amplitude="1.14"/><feFuncB type="gamma" exponent=".84" amplitude="1.14"/></feComponentTransfer><feMerge><feMergeNode in="e"/><feMergeNode in="g"/></feMerge></filter>
      ${body}${NO_RIBBON.has(n) ? "" : demo}</svg>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(OUT, `${n}.png`) });
  }
} finally { await b.close(); }
