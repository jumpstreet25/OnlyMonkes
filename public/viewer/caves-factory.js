// MonkeCaves Ad Factory world (caves 6 and 9, 2026-12-02): where Big Tech stamps out the ads.
// Riveted steel, flashing billboards, stamping presses, hazard stripes and a smoggy sky.
// Same shape as caves-world.js / caves-garden.js: painters return [r, g, b] for a 32×32
// texture, rnd is caves.js's seeded random. A level with theme "factory" uses these.
//
// Walls: # riveted steel plates  S secret (a plate with a banana sticker)
//        V billboard (WOW / !!! flashing: animated)  T stamping press (the ram goes up and down)
//        Z hazard stripes  W molten ad slurry pouring (flows)  d roller shutter
// Floors (level `floor` rows): q steel grating  h oily concrete with a yellow line
//        a conveyor belt (runs)
// Ceiling (level `ceil` rows): o smog (orange sky through the roof), anything else girders

const n = (rnd, a = 0.75) => a + rnd() * (1 - a);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const TAU = Math.PI * 2 / 32;

const steel = (x, y, rnd) => {
  const u = x % 16, v = y % 16, k = n(rnd, 0.85);
  if (u === 0 || v === 0) return [36, 38, 44];
  if ((u === 2 || u === 13) && (v === 2 || v === 13)) return [190, 194, 204];
  const rust = rnd() < 0.05 ? 0.25 : 0;
  return mix([104 * k, 110 * k, 120 * k], [140, 70, 30], rust);
};

// 3×5 pixel letters for the billboard.
// Words that read the same mirrored (the renderer flips a texture on some wall faces).
const GLYPH = { O: "111101101101111", W: "101101111111101", "!": "010010010000010" };
const billboard = (word) => (x, y, rnd) => {
  if (y < 3 || y > 28 || x < 1 || x > 30) return [50, 50, 58];
  const k = n(rnd, 0.9), ci = Math.floor((x - 4) / 8), gx = (x - 4) % 8, gy = y - 12;
  const ch = word[ci], g = ch && GLYPH[ch];
  if (g && gx >= 1 && gx <= 6 && gy >= 0 && gy < 10) {
    const px = Math.floor((gx - 1) / 2), py = Math.floor(gy / 2);
    if (g[py * 3 + px] === "1") return word === "WOW" ? [255, 240, 80] : [255, 255, 255];
  }
  return word === "WOW" ? [220 * k, 40 * k, 60 * k] : [40 * k, 90 * k, 220 * k];
};

const press = (f) => (x, y, rnd) => {
  // A heavy ram in a steel frame; frame f lowers it.
  const k = n(rnd, 0.85), ram = 4 + f * 4;
  if (x < 3 || x > 28) return y % 8 < 4 === (x < 3) ? [230, 190, 30] : [30, 30, 30];
  if (y < ram) return x % 4 === 0 ? [60, 62, 70] : [130 * k, 134 * k, 144 * k];
  if (y < ram + 6) return [80 * k, 84 * k, 92 * k];
  if (y > 26) return [200 * k, 60 * k, 40 * k];
  return [24 * k, 22 * k, 26 * k];
};

export const FACTORY_WALL_PAINT = {
  "#": steel,
  S: (x, y, rnd) => {
    const p = steel(x, y, rnd);
    const bx = x - 22, by = y - 10, mark = Math.abs(Math.hypot(bx, by + 4) - 4) < 0.9 && by > -2 && Math.abs(bx) < 4;
    return mark ? mix(p, [255, 210, 40], 0.75) : p;
  },
  V: billboard("WOW"),
  T: press(0),
  Z: (x, y) => (((x + y) >> 3) % 2 ? [235, 190, 30] : [24, 24, 28]),
  W: (x, y, rnd) => {
    const k = n(rnd, 0.8), streak = (x * 5) % 8 < 2 || ((x * 3 + y) % 16 === 0);
    return streak ? [255, 220, 120] : [240 * k, 110 * k, 30 * k];
  },
  d: (x, y, rnd) => {
    if (x < 2 || x > 29) return [40, 42, 48];
    const k = n(rnd, 0.9);
    return y % 4 === 0 ? [60, 62, 70] : [150 * k, 154 * k, 162 * k];
  },
};
export const FACTORY_WALL_FRAMES = {
  V: [billboard("WOW"), billboard("WOW"), billboard("!!!"), billboard("!!!")],
  T: [press(0), press(1), press(2), press(3), press(2), press(1)],
};

export const FACTORY_FLOOR_PAINT = {
  q: (x, y, rnd) => {
    const k = n(rnd, 0.85);
    if (x % 4 === 0 || y % 4 === 0) return [70 * k, 74 * k, 80 * k];
    return [18, 18, 22];
  },
  h: (x, y, rnd) => {
    const k = n(rnd, 0.82), oil = Math.sin(x * TAU) + Math.sin(y * TAU * 2 + 1) > 1.4;
    if (x % 32 === 14 || x % 32 === 15) return [220 * k, 180 * k, 30 * k];
    return oil ? [36 * k, 34 * k, 40 * k] : [96 * k, 92 * k, 88 * k];
  },
  a: (x, y, rnd) => {
    const k = n(rnd, 0.85);
    if (y % 8 === 0) return [16, 16, 18];
    return x % 16 < 2 ? [90 * k, 92 * k, 96 * k] : [44 * k, 44 * k, 48 * k];
  },
};

// Smog: a dirty orange sky with drifting soot.
export const FACTORY_SKY_PAINT = (x, y, rnd) => {
  const k = 0.9 + rnd() * 0.1, cloud = Math.sin(x * TAU) + Math.sin(y * TAU * 2 + 2) * 0.7 + Math.sin((x - y) * TAU) * 0.5;
  return cloud > 1.1 ? [120 * k, 90 * k, 80 * k] : [230 * k, 130 * k, 60 * k];
};
export const FACTORY_CEIL_PAINT = (x, y, rnd) => {
  const k = n(rnd, 0.8), u = x % 16, v = y % 16;
  if (u === 7 || u === 8 || v === 7 || v === 8) return [70 * k, 66 * k, 60 * k];
  if (Math.abs(u - v) < 1 || Math.abs(u + v - 15) < 1) return [56 * k, 52 * k, 48 * k];
  return [20 * k, 18 * k, 18 * k];
};

// Hot and dim: work lamps do the lighting.
export const FACTORY_LIGHT = { sky: 1.05, rock: 0.7 };

// Decorations (16×16). Y oil drum and F work lamp block your way; M traffic cones don't.
export const FACTORY_DECOR_PAL = {
  k: [16, 14, 20], w: [245, 245, 250], S: [62, 66, 84], s: [120, 124, 134], r: [220, 50, 60], R: [140, 30, 40],
  y: [255, 230, 120], o: [255, 140, 40], O: [190, 90, 20],
};
export const FACTORY_DECOR_ROWS = {
  drum: [
    "................", "................", "....kkkkkkkk....", "...krrrrrrrrk...", "...kRRRRRRRRk...", "...krrrrrrrrk...",
    "...krrwwwwrrk...", "...krrwrrwrrk...", "...krrwwwwrrk...", "...kRRRRRRRRk...", "...krrrrrrrrk...", "...krrrrrrrrk...",
    "...kRRRRRRRRk...", "...krrrrrrrrk...", "....kkkkkkkk....", "................",
  ],
  worklamp: [
    "....kkkkkkkk....", "...kSkSkSkSSk...", "...kSyyyyyySk...", "...kyyyyyyyyk...", "...kSyyyyyySk...", "....kkkkkkkk....",
    ".......Sk.......", ".......Sk.......", ".......Sk.......", ".......Sk.......", ".......Sk.......", ".......Sk.......",
    ".......Sk.......", "......kssk......", ".....kssssk.....", "....kkkkkkkk....",
  ],
  cones: [
    "................", "................", "................", "................", "................", "................",
    ".......k........", "......kok.......", "......kwk....k..", ".....kooOk..kok.", ".....kwwwk..kwk.", "....kooooOkkoook",
    "....kooooOkkwwwk", "...kkkkkkkkkkkkk", "................", "................",
  ],
};
export const FACTORY_DECOR_LETTERS = { Y: "drum", F: "worklamp", M: "cones", I: "idol" };
