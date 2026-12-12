// Monke KO: your fighter, built from your Saga Monke's traits in the collection's own style.
// The head is the PFP itself (every face/head trait kept); the body wears your Clothing trait,
// coloured from the clothes actually visible in the PFP's bottom rows. Boxing shorts and gloves
// are picked from your monke's own colours, so naked monkes still get a matching kit.
// Saga Monkes style: one PFP pixel = one sprite pixel, flat colours, a single shadow step on the
// side away from the light, no inner outlines. Pure (no DOM).

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sat = (c) => { const mx = Math.max(...c), mn = Math.min(...c); return mx === 0 ? 0 : (mx - mn) / mx; };
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const dark = (c, k) => c.map((v) => Math.round(v * k));

/**
 * Per Clothing trait: how its back looks and its catalog colours (used when the PFP shows too
 * little of the clothes to sample). sleeve: long | short | none. hood: a hood bunched under the
 * head. detail: a small back feature drawn by drawOutfitBack.
 */
export const OUTFITS = {
  None: { sleeve: "none", body: "fur" },
  "Gold Chain": { sleeve: "none", body: "fur", main: [250, 190, 40], detail: "chain" },
  "IP Deal": { sleeve: "short", main: [238, 238, 238], accent: [0, 190, 80], detail: "tag" },
  "Graphic Tee": { sleeve: "short", main: [30, 30, 34], accent: [240, 110, 150], detail: "backprint" },
  "Denim Jacket": { sleeve: "long", main: [40, 140, 230], accent: [238, 238, 238], detail: "yoke" },
  "Beige Cardigan": { sleeve: "long", main: [232, 222, 196], accent: [205, 190, 150], detail: "hem" },
  "Solana Pullover": { sleeve: "long", main: [130, 30, 230], accent: [80, 200, 170], detail: "solstripe" },
  "Band Hoodie": { sleeve: "long", main: [30, 30, 34], accent: [220, 230, 40], hood: true, detail: "backprint" },
  HazMonke: { sleeve: "long", main: [150, 220, 40], accent: [40, 40, 40], hood: true, detail: "hazband" },
  Hoodiegate: { sleeve: "long", main: [250, 110, 20], accent: [255, 200, 150], hood: true },
  "Air Monke": { sleeve: "none", main: [190, 30, 40], accent: [245, 245, 245], detail: "number" },
  "Event Fleece": { sleeve: "long", main: [120, 90, 230], accent: [245, 245, 245], detail: "zipcollar" },
  "Bomber Jacket": { sleeve: "long", main: [110, 110, 70], accent: [230, 30, 40], detail: "ribs" },
  Cypherpunk: { sleeve: "long", main: [250, 220, 30], accent: [40, 200, 170], detail: "trim" },
  "AI Agent": { sleeve: "long", main: [26, 26, 30], accent: [242, 242, 242], detail: "collar" },
};

/** Colours in the PFP's clothing rows (13–15) that aren't fur, skin or background, most common first. */
function clothingColours(px, solid, looks) {
  const seen = [];
  for (let y = 13; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!solid[y]?.[x]) continue;
    const c = px[y][x].slice(0, 3);
    if (dist(c, looks.fur) < 30 || dist(c, looks.furDark) < 30 || dist(c, looks.skin) < 40) continue;
    const hit = seen.find((s) => dist(s.c, c) < 28);
    if (hit) hit.n++; else seen.push({ c, n: 1 });
  }
  return seen.sort((a, b) => b.n - a.n).map((s) => s.c);
}
/** Saturated colours on the head (hair, headwear, eyes): candidates for shorts and gloves. */
function headAccents(px, solid, looks) {
  const seen = [];
  for (let y = 0; y < 13; y++) for (let x = 0; x < 16; x++) {
    if (!solid[y]?.[x]) continue;
    const c = px[y][x].slice(0, 3);
    if (sat(c) < 0.45 || lum(c) < 40 || dist(c, looks.skin) < 50 || dist(c, looks.fur) < 40) continue;
    const hit = seen.find((s) => dist(s.c, c) < 40);
    if (hit) hit.n++; else seen.push({ c, n: 1 });
  }
  return seen.sort((a, b) => b.n - a.n).map((s) => s.c);
}

/** Each Fur trait's two tones as drawn in the collection (measured from the PFPs, 2026-12-12). */
export const FUR_TONES = {
  Dark: [[83, 82, 103], [66, 65, 82]],
  Mocha: [[103, 92, 82], [86, 77, 69]],
  "Cherry Blossom": [[228, 151, 187], [234, 129, 178]],
  Mahogany_: [[103, 82, 90], [90, 72, 79]],
  Zombie: [[82, 103, 95], [67, 84, 77]],
  "Gold Idol": [[255, 195, 0], [255, 160, 0]],
  AutonoMonke: [[174, 173, 158], [139, 138, 126]],
};

const RED = [214, 40, 48], ROYAL = [44, 80, 210], GOLD = [246, 190, 40], WHITE = [240, 240, 244], BLACK = [34, 32, 40];

/**
 * Everything needed to draw your fighter. traits = { fur, clothing } from box-traits.js, or null
 * (Wave 2 1/1s): then the clothes come from the PFP alone.
 */
export function fighterLook(n, px, solid, looks, traits) {
  const cloth = traits?.clothing ?? null;
  const spec = OUTFITS[cloth] || null;
  const seen = clothingColours(px, solid, looks);
  const accents = headAccents(px, solid, looks);
  let outfit;
  if (spec) {
    const fur = spec.body === "fur";
    // Prefer the colours really in the PFP; catalog colours only when it shows too little.
    const main = fur ? null : seen[0] && dist(seen[0], spec.main) < 130 ? seen[0] : spec.main;
    const accent = spec.accent ? seen.find((c) => main && dist(c, main) > 60 && dist(c, spec.accent) < 140) || spec.accent : null;
    outfit = { ...spec, name: cloth, main, accent, chain: spec.detail === "chain" ? seen[0] && sat(seen[0]) > 0.4 ? seen[0] : spec.main : null };
  } else if (seen.length) {
    outfit = { name: "PFP", sleeve: "short", main: seen[0], accent: seen[1] || null };
  } else {
    outfit = { name: "None", sleeve: "none", body: "fur" };
  }
  // Shorts + gloves from your own colours. Naked: the head's strongest colour is the trunks;
  // dressed: trunks match the outfit (a shade darker), gloves take its accent or your head's colour.
  const far = (c, ...others) => others.every((o) => !o || dist(c, o) > 70);
  const farG = (c, sh, ...others) => dist(c, sh) > 120 && far(c, ...others); // gloves stand out from the trunks
  const pick = (cands, ...avoid) => cands.find((c) => c && far(c, ...avoid));
  let shorts, gloves;
  if (outfit.body === "fur") {
    shorts = pick([accents[0], ROYAL, RED], looks.fur, looks.skin) || ROYAL;
    gloves = [accents[1], RED, GOLD, WHITE].find((c) => c && farG(c, shorts, looks.fur)) || GOLD;
  } else {
    shorts = lum(outfit.main) > 200 ? pick([outfit.accent, accents[0], ROYAL], looks.fur) || ROYAL : dark(outfit.main, 0.8);
    gloves = [sat(outfit.accent || [0, 0, 0]) > 0.4 ? outfit.accent : null, accents[0], RED, GOLD, WHITE].find((c) => c && farG(c, shorts, outfit.main, looks.fur)) || GOLD;
  }
  const shoes = lum(shorts) > 170 ? BLACK : dark(shorts, 0.45);
  return { n, outfit, shorts, gloves, shoes, fur: looks.fur, furDark: looks.furDark, skin: looks.skin };
}

// 3×5 digits for the Air Monke jersey number.
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001010010010", "111101111101111", "111101111001111"];
function digit(sp, d, x, y, m) {
  const g = DIGITS[d];
  for (let i = 0; i < 15; i++) if (g[i] === "1") sp.dot(x + (i % 3), y + Math.floor(i / 3), m, 2);
}

/**
 * The back of the outfit on a torso box (x0..x0+w-1, y0..y0+h-1, sprite cells) already filled
 * with the main colour (part already open). mats: { main, mainD, accent, chain, fur }.
 */
export function drawOutfitBack(sp, look, mats, x0, y0, w, h) {
  const o = look.outfit, cx = x0 + Math.floor(w / 2);
  const row = (y, m, t = 2, inset = 0) => { for (let x = x0 + inset; x < x0 + w - inset; x++) sp.dot(x, y, m, t); };
  switch (o.detail) {
    case "chain": for (let x = cx - 3; x <= cx + 2; x++) sp.dot(x, y0 + (x === cx - 3 || x === cx + 2 ? 0 : 1), mats.chain, 3); break;
    case "tag": sp.dot(cx, y0, mats.accent, 2); break;
    case "backprint": if (mats.accent != null) { for (let y = 2; y < 5; y++) for (let x = -2; x < 2; x++) if ((x + y) % 2 === 0 || y === 3) sp.dot(cx + x, y0 + y, mats.accent, y === 3 ? 2 : 1); } break;
    case "yoke": row(y0 + 2, mats.main, 1, 1); break;
    case "hem": row(y0 + h - 1, mats.main, 1); break;
    case "solstripe": if (mats.accent != null) { row(y0 + 3, mats.accent, 3); row(y0 + 4, mats.accent, 2); } break;
    case "hazband": if (mats.accent != null) row(y0 + h - 3, mats.accent, 2); break;
    case "number": {
      const num = String(look.n % 100).padStart(2, "0");
      if (mats.accent != null) { digit(sp, +num[0], cx - 3, y0 + 2, mats.accent); digit(sp, +num[1], cx + 1, y0 + 2, mats.accent); }
      break;
    }
    case "zipcollar": if (mats.accent != null) row(y0, mats.accent, 2, 3); break;
    case "ribs": row(y0 + h - 1, mats.main, 1); if (mats.accent != null) sp.dot(cx - 1, y0, mats.accent, 2).dot(cx, y0, mats.accent, 2); break;
    case "trim": if (mats.accent != null) row(y0 + h - 1, mats.accent, 2); break;
    case "collar": if (mats.accent != null) sp.dot(cx - 1, y0, mats.accent, 2).dot(cx, y0, mats.accent, 2); sp.dot(cx, y0 + h - 1, mats.main, 1).dot(cx, y0 + h - 2, mats.main, 1); break;
    default: break;
  }
}
