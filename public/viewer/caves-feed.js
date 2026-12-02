// MonkeCaves Feed world (caves 5 and 7, 2026-12-02): the inside of the infinite scroll. Post
// cards for walls, a scrolling feed that never ends, trending walls, ring lights and likes.
// Same shape as caves-world.js / caves-garden.js: painters return [r, g, b] for a 32×32
// texture, rnd is caves.js's seeded random. A level with theme "feed" uses these.
//
// Walls: # post cards (avatar, grey lines, a heart)  S secret (a card with a banana sticker)
//        V the scroll (cards slide up: animated)  T trending wall (# tags, blinking)
//        Z velvet rope barrier  W likes pouring down (flows)  d swipe door
// Floors (level `floor` rows): v black-and-white vinyl checker  j blue LED tiles
// Ceiling (level `ceil` rows): o the notification ceiling (a screen of glowing bells and hearts),
//        anything else dark with LED strips

const n = (rnd, a = 0.75) => a + rnd() * (1 - a);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
// Every pattern repeats in 32 (see caves-world.js).

const AVATAR = [[255, 120, 160], [90, 170, 255], [255, 196, 60], [120, 220, 140]];
// One post card per 16-pixel row: avatar dot, two grey text lines, a little heart.
const post = (shift) => (x, y, rnd) => {
  const yy = (y + shift) & 31, u = x, v = yy % 16, i = yy >> 4;
  if (v === 0 || v === 15) return [26, 22, 38];
  if (u === 0 || u === 31) return [40, 34, 58];
  const k = n(rnd, 0.94);
  if (Math.hypot(u - 5, v - 5) < 2.6) return AVATAR[(i + (shift >> 4)) & 3];
  if (v === 4 && u > 9 && u < 26) return [150 * k, 150 * k, 166 * k];
  if (v === 7 && u > 9 && u < 21) return [120 * k, 120 * k, 136 * k];
  const hx = u - 26, hy = v - 11, heart = (Math.hypot(hx + 1, hy) < 1.3 || Math.hypot(hx - 1, hy) < 1.3 || (hy > 0 && Math.abs(hx) < 2.4 - hy));
  if (heart && hy < 3) return [255, 70, 110];
  return [236 * k, 234 * k, 244 * k];
};

const trending = (f) => (x, y, rnd) => {
  // A dark panel with glowing # tags; one row lights up at a time.
  const u = x % 16, v = y % 8, row = (y >> 3) & 3, k = n(rnd, 0.9);
  const hash = (u === 3 || u === 6) && v > 1 && v < 7 || (v === 3 || v === 5) && u > 1 && u < 8;
  const bar = v === 4 && u > 9 && u < 15;
  if (hash || bar) return row === f % 4 ? [255, 120, 220] : [150, 70, 200];
  return [22 * k, 16 * k, 40 * k];
};

// A stream of likes pouring down (W walls scroll like water).
const likeFall = (x, y, rnd) => {
  const u = x % 8, v = y % 16, k = n(rnd, 0.85), col = (x >> 3) & 3;
  const hx = u - 3.5, hy = v - 6 - col * 2, heart = Math.hypot(hx + 1, hy) < 1.3 || Math.hypot(hx - 1, hy) < 1.3 || (hy > 0 && hy < 3 && Math.abs(hx) < 2.4 - hy);
  if (heart) return col & 1 ? [255, 90, 140] : [255, 160, 200];
  return [70 * k, 30 * k, 90 * k];
};

export const FEED_WALL_PAINT = {
  "#": post(0),
  S: (x, y, rnd) => {
    const p = post(0)(x, y, rnd);
    const bx = x - 20, by = y - 22, mark = Math.abs(Math.hypot(bx, by + 4) - 4) < 0.9 && by > -2 && Math.abs(bx) < 4;
    return mark ? mix(p, [255, 200, 40], 0.75) : p;
  },
  V: post(0),
  T: trending(0),
  Z: (x, y, rnd) => {
    // Gold posts and a red velvet rope in front of a dark club wall.
    const k = n(rnd, 0.85), postX = x % 16 === 7 || x % 16 === 8;
    if (postX && y > 6) return [230 * k, 180 * k, 60 * k];
    const sag = 12 + Math.round(Math.sin((x % 16) / 16 * Math.PI) * 4);
    if (Math.abs(y - sag) < 1.5) return [200 * k, 30 * k, 60 * k];
    return [34 * k, 22 * k, 44 * k];
  },
  W: likeFall,
  d: (x, y, rnd) => {
    if (x < 2 || x > 29 || y < 2) return [60, 50, 90];
    const k = n(rnd, 0.95), arrow = y > 13 && y < 19 && Math.abs(x - 16) < 8 && Math.abs(y - 16) < 3 - Math.abs(x - 16 + 4) * 0.4 + 2;
    if (arrow && x % 4 !== 0) return [255, 255, 255];
    return [120 * k, 90 * k, 200 * k];
  },
};
// The scroll moves 4 pixels a frame, so 8 frames bring the next card up.
export const FEED_WALL_FRAMES = {
  V: [0, 4, 8, 12, 16, 20, 24, 28].map(post),
  T: [trending(0), trending(1), trending(2), trending(3)],
};

export const FEED_FLOOR_PAINT = {
  v: (x, y, rnd) => {
    const k = n(rnd, 0.92);
    return ((x >> 3) + (y >> 3)) % 2 ? [228 * k, 226 * k, 232 * k] : [30 * k, 28 * k, 36 * k];
  },
  j: (x, y, rnd) => {
    const u = x % 8, v = y % 8, k = n(rnd, 0.85);
    if (u === 0 || v === 0) return [10, 14, 30];
    const glow = 1 - Math.hypot(u - 4, v - 4) / 7;
    return [40 * k + 40 * glow, 90 * k + 80 * glow, 200 * k + 50 * glow];
  },
};

// The notification ceiling: a dark screen of glowing bells, hearts and red count badges.
export const FEED_SKY_PAINT = (x, y, rnd) => {
  const u = x % 16, v = y % 16, i = ((x >> 4) + (y >> 4)) & 1, k = 0.92 + rnd() * 0.08;
  if (Math.hypot(u - 12, v - 4) < 2) return [255, 50, 60];
  const bell = Math.hypot(u - 7, v - 7) < 4 && v < 10, heart = Math.hypot(u - 6, v - 7) < 2.4 || Math.hypot(u - 9, v - 7) < 2.4 || (v > 7 && Math.abs(u - 7.5) < 5 - (v - 7) * 1.4);
  if (i ? bell : heart) return i ? [255, 210, 80] : [255, 100, 160];
  return [30 * k, 20 * k, 60 * k];
};
export const FEED_CEIL_PAINT = (x, y, rnd) => {
  const k = n(rnd, 0.8);
  if (y % 16 === 7) return [180, 90, 255];
  return [18 * k, 14 * k, 30 * k];
};

// Club lighting: dim halls, bright rooms.
export const FEED_LIGHT = { sky: 1.08, rock: 0.74 };

// Decorations (16×16). Y phone pole and F ring light block your way; M a pile of likes doesn't.
export const FEED_DECOR_PAL = {
  k: [16, 14, 20], w: [245, 245, 250], W: [180, 180, 196], S: [62, 66, 84], r: [255, 70, 110], R: [170, 30, 70],
  y: [255, 236, 170], b: [90, 170, 255], p: [180, 90, 255],
};
export const FEED_DECOR_ROWS = {
  phonepole: [
    "......kkkk......", ".....kbbbbk.....", ".....kbwwbk.....", ".....kbbbbk.....", "......kkkk......", ".......Sk.......",
    "..kkkk.Sk.kkkk..", "..kppk.Sk.kbbk..", "..kwwkkSkkkwwk..", "..kppk.Sk.kbbk..", "..kkkk.Sk.kkkk..", ".......Sk.......",
    ".......Sk.......", "......kSSk......", ".....kkSSkk.....", "....kkkkkkkk....",
  ],
  ringlight: [
    "....kkkkkkkk....", "...kyyyyyyyyk...", "..kyykkkkkkyyk..", "..kyk......kyk..", "..kyk......kyk..", "..kyk......kyk..",
    "..kyykkkkkkyyk..", "...kyyyyyyyyk...", "....kkkkkkkk....", ".......Sk.......", ".......Sk.......", ".......Sk.......",
    "......kSSk......", ".....kS..Sk.....", "....kS....Sk....", "...kk......kk...",
  ],
  likes: [
    "................", "................", "................", "................", "................", "................",
    "....kk.kk.......", "...krrkrrk......", "...krrrrrk..kk.k", "....krrrk..krrkr", ".kk..krk...krrrr", "krrkkrk.....krrk",
    "krrrrrkk.kk..kk.", ".krrrk.krrkrk...", "..krk..krrrrrk..", "...k....krrrk...",
  ],
};
export const FEED_DECOR_LETTERS = { Y: "phonepole", F: "ringlight", M: "likes", I: "idol" };
