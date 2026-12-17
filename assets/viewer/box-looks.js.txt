/**
 * Monke KO likeness (owner rule: your boxer is YOUR Saga Monke). Pure functions over the 16×16
 * grid that monkeImage.js reads (px[y][x] = [r,g,b,a], solid[y][x] = not background).
 *
 * The camera is behind you, so the art (a front / three-quarter portrait) can't be drawn as is.
 * The back of the head keeps what shows from behind: fur colour and its shading, ears, and
 * whatever sits on the head (hat, hair, horns, crown, headphones). The face goes, painted over in
 * fur; the head is mirrored from its back half so it reads as seen from behind. Your shirt colour
 * dresses the torso. Your front art still shows on the HUD, the intro and the end card.
 */
const key = (c) => (c[0] << 16) | (c[1] << 8) | c[2];
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
export const shade = (c, k) => [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)];
export const hex = (c) => "#" + c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("");

function mode(px, solid, cells, skip = () => false) {
  const n = new Map(), col = new Map();
  for (const [x, y] of cells) {
    if (!solid[y][x]) continue;
    const c = px[y][x];
    if (skip(c)) continue;
    const k = key(c);
    n.set(k, (n.get(k) || 0) + 1);
    col.set(k, c);
  }
  let best = null, bn = 0;
  for (const [k, v] of n) if (v > bn) { bn = v; best = k; }
  return best == null ? null : col.get(best).slice(0, 3);
}
const box = (x0, x1, y0, y1) => { const out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]); return out; };

/** Colours + the back-of-head grid (16 wide, rows 0..12; null = empty). */
/** furTones = [base, shadow] from the monke's Fur trait when known (hair can hang where fur is sampled). */
export function looksFromGrid(px, solid, furTones = null) {
  const skin = mode(px, solid, box(7, 10, 10, 11)) || [240, 210, 174];
  const isSkin = (c) => dist(c, skin) < 40;
  const fur = furTones?.[0] || mode(px, solid, box(3, 12, 5, 12), isSkin) || [102, 84, 90];
  const isFur = (c) => dist(c, fur) < 24;
  const furDark = furTones?.[1] || mode(px, solid, box(3, 12, 5, 12), (c) => isSkin(c) || isFur(c) || lum(c) >= lum(fur) || dist(c, fur) > 90) || shade(fur, 0.82);
  const isFurDark = (c) => dist(c, furDark) < 24;
  const cloth = mode(px, solid, box(2, 10, 13, 15), (c) => isSkin(c) || isFur(c) || isFurDark(c)) || fur;
  const clothDark = shade(cloth, 0.72);

  // Head top: first row with fur in the head's columns. Rows above it are headwear.
  let top = 5;
  for (let y = 0; y < 13; y++) { if ([4, 5, 6, 7, 8, 9, 10, 11].some((x) => solid[y][x] && isFur(px[y][x]))) { top = y; break; } }

  // Repaint: face box and skin → fur (the left-edge skin is an ear: keep it).
  const R = [];
  for (let y = 0; y <= 12; y++) {
    const row = [];
    for (let x = 0; x < 16; x++) {
      if (!solid[y][x]) { row.push(null); continue; }
      const c = px[y][x].slice(0, 3);
      const face = y >= top && x >= 6 && y >= 6;
      if (x <= 5 && isSkin(c) && y > top) row.push(skin);
      else if (face || isSkin(c)) row.push(fur);
      else row.push(c);
    }
    R.push(row);
  }
  const accessory = (c) => c && !isFur(c) && !isFurDark(c) && dist(c, skin) >= 40;
  const back = [];
  for (let y = 0; y <= 12; y++) {
    if (y < top) { back.push(R[y].slice()); continue; }
    const row = [];
    for (let x = 0; x < 16; x++) {
      if (x < 8) row.push(R[y][x]);
      else row.push(accessory(R[y][x]) ? R[y][x] : R[y][15 - x]);
    }
    back.push(row);
  }
  // Shade the head's outline one step darker so it reads as a round head.
  for (let y = top; y <= 12; y++) for (let x = 0; x < 16; x++) {
    const c = back[y][x];
    if (!c || !isFur(c)) continue;
    const edge = x === 0 || x === 15 || !back[y][x - 1] || !back[y][x + 1] || y === 12 || !back[y + 1]?.[x];
    if (edge) back[y][x] = furDark;
  }
  return { skin, fur, furDark, cloth, clothDark, top, back };
}

/** Distinct colours in a grid of rows (for the likeness check). */
export function palette(rows) {
  const s = new Set();
  for (const r of rows) for (const c of r) if (c) s.add(hex(c));
  return s;
}
