// MonkeCaves game rules — everything a cave run does each tick, with no drawing, sound or
// page code (2026-11-23). The page (caves.js) draws it; the board worker runs the same file
// (worker-actions/src/cavesSim/, a copy) to re-play a submitted run and check its time.
// Rules: only + − × ÷, Math.sqrt/floor/round/abs/min/max/sign and our own sin/cos/atan2
// below — engines differ in the last bits of Math.sin/hypot, and a replay must give the
// same result on every phone and on the server. Any change here bumps CAVES_VERSION.
import { FOES, FOE_LETTERS } from "./caves-foes.js";
import { DECOR_LETTERS, DECOR_BLOCKS } from "./caves-world.js";
import { GARDEN_DECOR_LETTERS } from "./caves-garden.js";
import { HQ_DECOR_LETTERS } from "./caves-hq.js";
import { TECH_DECOR_LETTERS } from "./caves-tech.js";
import { FEED_DECOR_LETTERS } from "./caves-feed.js";
import { FACTORY_DECOR_LETTERS } from "./caves-factory.js";
import { POWERUPS, POWERUP_SPOTS, RUSH_COOL, RUSH_SPEED, STRENGTH_HIT } from "./caves-powerups.js";
export { POWERUPS };

export const CAVES_VERSION = 17; // 17: caves 2–3 eased (health in the pit; the ad auction lost an ad and its Eye), cave 10's Banana Phone eased (22 hp, a shot every 1.3 s out of its case), cave 9 eased (an ad fewer by the elevator, big health at its door), HARD mode (caves 1 and 4–8 play as in 16 on normal); 16: power-ups (Banana Rush, Diamond Hands, Ape Strength, Moon Vision) in secret closets of every cave and on the route in caves 6–10, fresh boards; 15: checkpoints (die after a badge → carry on from it; no board time); 14: every secret has its own closet (4 were open from the start), no banana-marked secret walls, cave 2 canyon has steps back up, sky only outside, real falling (drawing); 13: doors stay open, enemies are bodies (no sinking into walls), at most 3 melee enemies attack at once (the rest hold), likes piles heal, controller aim assist, caves 1 and 7 rebalanced; 12: caves 1–2 rebuilt, secrets rebuilt in every cave, monke eyes (shoot to open); 11: caves 5–9 added (Big Tech HQ is cave 10) with three new enemies; caves 1–4 unchanged; 10: smarter enemies (memory, alerts, flanking, dodging); 9: heights in caves 2–5; 8: floor heights (cave 1); 7: rules moved here with fixed math (2026-11-23)
export const TICK = 1 / 60, TICK_MS = 1000 / 60;
export const AMMO_START = 50, AMMO_MAX = 150;
// Banana Clips (MonkeCaves dApp shop, 2026-12-19): more ammo carried, nothing else. Index = clip level 0-3.
// Level 0 is the game as it always was, so old replays and boards are untouched (no version bump).
export const CLIP_BONUS = [0, 25, 50, 100];
export const ammoMax = () => AMMO_MAX + (CLIP_BONUS[player.clip | 0] || 0);
export const BADGES = { 1: { name: "BLUE", c: [60, 140, 255] }, 2: { name: "PINK", c: [233, 22, 113] }, 3: { name: "GOLD", c: [255, 210, 63] } };
export const DOOR_BADGE = { 7: 1, 8: 2, 9: 3 };
export const BLOCKING_DECOR = new Set([...DECOR_BLOCKS, "cabinet", "pylon", "topiary", "lamppost", "plant", "pylon_hq", "phonepole", "ringlight", "drum", "worklamp"]);
const DECOR_BY_THEME = { garden: GARDEN_DECOR_LETTERS, hq: HQ_DECOR_LETTERS, tech: TECH_DECOR_LETTERS, cloud: TECH_DECOR_LETTERS, feed: FEED_DECOR_LETTERS, factory: FACTORY_DECOR_LETTERS };

// ── Same-everywhere math ──
const PI = Math.PI, HALF_PI = PI / 2, TWO_PI = PI * 2;
function sinCore(x) { const x2 = x * x; return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000)))))))); }
function cosCore(x) { const x2 = x * x; return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320 + x2 * (-1 / 3628800 + x2 * (1 / 479001600 + x2 * (-1 / 87178291200))))))); }
export function dsin(x) {
  x -= Math.floor(x / TWO_PI) * TWO_PI; // 0 … 2π
  const q = Math.floor(x / HALF_PI), r = x - q * HALF_PI - PI / 4; // r in −π/4 … π/4 around the quadrant's middle
  const s = sinCore(r), c = cosCore(r), k = 0.7071067811865476; // sin(r ± π/4) from sin r and cos r
  switch (q & 3) { case 0: return k * (s + c); case 1: return k * (c - s); case 2: return -k * (s + c); default: return k * (s - c); }
}
export const dcos = (x) => dsin(x + HALF_PI);
function atanCore(z) { // |z| ≤ 1
  if (z > 0.4142135623730951) return PI / 4 + atanCore((z - 1) / (z + 1));
  if (z < -0.4142135623730951) return -PI / 4 + atanCore((z + 1) / (1 - z));
  const z2 = z * z; let t = 0;
  for (let n = 23; n >= 1; n -= 2) t = 1 / n - z2 * t;
  return z * t;
}
export function datan2(y, x) {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(x) >= Math.abs(y)) { const a = atanCore(y / x); return x > 0 ? a : y >= 0 ? a + PI : a - PI; }
  const a = atanCore(x / y); return y > 0 ? HALF_PI - a : -HALF_PI - a;
}
export const dhypot = (x, y) => Math.sqrt(x * x + y * y);

// Hooks the page fills in (sound, the message line, rumble, clock for the face's glance).
// Effect hooks (impact sparks, death bits, the hurt indicator) only draw; they never change the game.
export const fx = { sfx() {}, say() {}, rumble() {}, now: () => 0, impact() {}, death() {}, hurt() {}, blast() {}, meet() {} };

// ── State of the current cave ──
export let cave = 0, MW = 0, MH = 0, secrets = 0, secretsFound = 0, boss = null, door = null, arena = false;
export let simMs = 0, t0 = 0, gseed = 1, blockers = new Set(), doors = new Map(), totals = { foes: 0, items: 0 };
export const map = [], things = [], shots = [], spits = [];
export const player = { clip: 0, x: 1.5, y: 1.5, dx: 1, dy: 0, px: 0, py: 0.66, hp: 100, bananas: 0, ammo: AMMO_START, kills: 0, hurt: 0, slime: 0, cool: 0, kick: 0, flash: 0, popup: 0, popupX: 0 };
export const grnd = () => ((gseed = (gseed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
/** The run clock starts on the first move, turn or shot (0 until then). */
export const setT0 = (v) => { t0 = v; };
export const runTime = () => (t0 ? simMs - t0 : 0);

// Doors (d, and badge doors 7 8 9) slide sideways along the middle of their cell.
// open: 0 shut … 1 open. Since v13 (owner 2026-12-04) a door stays open once opened, by you or an
// enemy (the 4 s auto-close was Wolfenstein/Doom's, and only cost players time).
export const DOOR_CHARS = new Set(["d", "7", "8", "9"]);
export const doorAt = (x, y) => doors.get(Math.floor(y) * MW + Math.floor(x));
export const wallAt = (x, y) => {
  const r = map[Math.floor(y)]; const c = r ? r[Math.floor(x)] : "#";
  if (c === "." || c === undefined) return null;
  if (DOOR_CHARS.has(c)) { const d = doorAt(x, y); if (d && d.open > 0.85) return null; }
  return c;
};
// Walls plus the decorations you can't walk through (trees, torches).
// Floor heights (2026-11-23): each open cell has a floor height in wall heights (the ceiling is
// at 1, walls are 1 tall from 0). Level rows use letters, i = 0, one letter = 1/8: a = −1 … l = +3/8.
// Walkers step up at most STEP; dropping down is always allowed. Bats fly over.
export const STEP = 0.25;
export let fh = new Float32Array(1);
export const heightOf = (ch) => (ch && ch !== "." ? (ch.charCodeAt(0) - 105) / 8 : 0);
export const floorH = (x, y) => fh[Math.floor(y) * MW + Math.floor(x)] || 0;
export const tooHigh = (fx0, fy0, x, y) => floorH(x, y) - floorH(fx0, fy0) > STEP + 1e-9;
export const solidAt = (x, y) => wallAt(x, y) || (blockers.has(Math.floor(y) * MW + Math.floor(x)) ? "Y" : null);
export function openDoor(d) { if (d.want !== 1) { d.want = 1; fx.sfx("door"); } d.wait = 4; d.stay = true; }
export function tickDoors(dt) {
  for (const d of doors.values()) {
    d.open = Math.max(0, Math.min(1, d.open + (d.want ? 2 : -2) * dt));
    if (d.want && !d.stay && d.open >= 1) {
      // Don't shut on anyone standing in the doorway.
      const busy = Math.floor(player.x) === d.x && Math.floor(player.y) === d.y || things.some((t) => isFoe(t) && t.hp > 0 && Math.floor(t.x) === d.x && Math.floor(t.y) === d.y);
      if (busy) d.wait = 1; else if ((d.wait -= dt) <= 0) { d.want = 0; fx.sfx("door"); }
    }
  }
}
export const KEEPER_LOCK = 6;
export const isFoe = (t) => t.kind === "jeet" || t.kind === "goblin" || t.kind === "bear" || t.kind === "phone" || !!FOES[t.kind];
// Every cave hits a little harder than the one before (one difficulty for everyone): +15% a cave
// up to cave 5; caves 6–10 get harder through what's in them, not bigger hits (Big Tech HQ, now
// cave 10, hits exactly as hard as it did as cave 5).
export const dmg = (n) => Math.round(n * (1 + 0.15 * Math.min(cave, 4)) * (hard ? HARD_HIT : 1));

// ── HARD mode (v17, 2026-12-29, owner): a cave you've beaten, again, with elites in it. ──
// One enemy in four wears a crown: twice the health, one new attack of its own kind, and it always
// drops health when it falls. Every hit lands 5% harder. Ammo, guns and the bear are as on normal (the Banana Phone gets a crown of its own), and
// normal runs never touch this code's random numbers, so they play exactly as they would without it.
export let hard = false;
export const HARD_HIT = 1.05, ELITE_HP = 2, HARD_BOSS_HP = 1.2, BURST_EVERY = 8;
export const eliteShare = () => (cave >= 8 ? 0.12 : 0.25); // caves 9–10 are packed already: one in eight there
const ELITE_KINDS = new Set(["jeet", "goblin", "cookie", "bat", "ad", "keeper", "eye", "video", "hub"]); // Like Bombs stay as they are: they must pop when shot
function crownElites() {
  let q = 4243 + cave * 977;
  const roll = () => ((q = (q * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const t of things) {
    if (!ELITE_KINDS.has(t.kind) || dhypot(t.x - player.x, t.y - player.y) < 9 || roll() >= eliteShare()) continue;
    t.elite = true; t.hp *= ELITE_HP; t.trick = 1.5;
  }
  // The Banana Phone wears a crown too: more health, and out of its case it bursts (phoneAI).
  if (boss?.kind === "phone") { boss.crown = true; boss.hp = boss.max = Math.round(boss.hp * HARD_BOSS_HP); boss.burst = 4; }
}
// The elites' own attacks that sit on top of the normal behaviour (the rest are in foeAI and the tick:
// ads fire pairs, videos a fan of five, Eyes a second beam where you'll be, hubs hatch faster, goblins
// hit as they steal, cookies break in two).
function eliteTrick(e, dx, dy, d, dt) {
  e.trick -= dt;
  if (e.kind === "jeet") { // slings slime from a distance
    if (e.los && d > 1.5 && d < 8 && e.trick <= 0) { e.trick = 3.2; fx.sfx("spit"); spits.push({ x: e.x, y: e.y, vx: dx / d * 4.2, vy: dy / d * 4.2, life: 3, dmg: dmg(6) }); }
  } else if (e.kind === "bat" || e.kind === "keeper") { // dives / charges: a short rush, straight, so a sidestep beats it
    const reach = e.kind === "bat" ? 5 : 6;
    if (e.los && d > 1.4 && d < reach && e.trick <= 0) { e.trick = e.kind === "bat" ? 3.5 : 4.5; e.rushT = 0.45; e.rushX = dx / d; e.rushY = dy / d; fx.sfx("ping"); }
    if (e.rushT > 0) { e.rushT -= dt; if (d > 0.6) move(e, e.rushX * 4 * dt, e.rushY * 4 * dt); }
  }
}
// Walking into a secret wall slides it open.
export function bump(x, y) {
  const w = wallAt(x, y), need = DOOR_BADGE[w];
  if (need) {
    if (player.badges.has(need)) { const d = doorAt(x, y); if (d) { d.stay = true; openDoor(d); } }
    else if (simMs - player.lockedAt > 1800) {
      player.lockedAt = simMs; fx.sfx("hurt");
      fx.say(`${BADGES[need].name} BADGE NEEDED`, "Find it somewhere in this cave.", 1500);
    }
    return;
  }
  if (w === "d") { const d = doorAt(x, y); if (d) openDoor(d); return; }
  if (w !== "S") return;
  map[Math.floor(y)][Math.floor(x)] = "."; secretsFound++; fx.sfx("secret");
  fx.say("SECRET!", `${secretsFound}/${secrets} found`, 1200);
}
// Monke eyes (v12, 2026-12-04): a glowing eye carved into a wall (O). Shoot it and every sealed wall
// (U) within EYE_REACH cells slides open; the eye goes dark (o). One secret per eye.
export const EYE_REACH = 10;
function shootEye(x, y) {
  map[y][x] = "o";
  for (let j = Math.max(0, y - EYE_REACH); j <= Math.min(MH - 1, y + EYE_REACH); j++)
    for (let i = Math.max(0, x - EYE_REACH); i <= Math.min(MW - 1, x + EYE_REACH); i++) if (map[j][i] === "U") map[j][i] = ".";
  flowCell = -1; secretsFound++; fx.sfx("secret");
  fx.say("SECRET!", `${secretsFound}/${secrets} found · something rumbled open`, 1600);
}
export function lineOfSight(ax, ay, bx, by) {
  const d = dhypot(bx - ax, by - ay), steps = Math.ceil(d / 0.15);
  for (let i = 1; i < steps; i++) { const t = i / steps; if (wallAt(ax + (bx - ax) * t, ay + (by - ay) * t)) return false; }
  return true;
}


// Every hit on the player goes through here: the face glances toward the attacker
// (DOOM's status face does the same) and pulls an "ouch" on a big hit.
export function hurtPlayer(amount, from, flash = 0.3) {
  const p = player;
  if (p.pu === "shield") { fx.sfx("clink"); return; } // Diamond Hands: nothing gets through
  p.hp -= amount; p.hurt = flash; fx.sfx("hurt"); fx.hurt(amount, from); fx.rumble(amount >= 20 ? 260 : 120, amount >= 20 ? 0.9 : 0.45);
  if (amount >= 20) p.ouch = 0.6;
  if (from) {
    const a = datan2(from.y - p.y, from.x - p.x) - datan2(p.dy, p.dx), d = datan2(dsin(a), dcos(a));
    p.look = Math.abs(d) < 0.35 ? 0 : d > 0 ? 1 : -1; p.lookUntil = fx.now() + 900;
  }
}

export function turn(a) {
  const c = dcos(a), s = dsin(a), p = player;
  [p.dx, p.dy] = [p.dx * c - p.dy * s, p.dx * s + p.dy * c];
  [p.px, p.py] = [p.px * c - p.py * s, p.px * s + p.py * c];
}

// Walk with wall sliding; bumping a door, badge door or secret wall uses it.
export function movePlayer(fwd, side, dt) {
  const p = player;
  const len = dhypot(fwd, side); if (len > 1) { fwd /= len; side /= len; }
  const speed = 3.2 * dt * (p.pu === "rush" ? RUSH_SPEED : 1), R = 0.22;
  const mx = (p.dx * fwd - p.dy * side) * speed, my = (p.dy * fwd + p.dx * side) * speed;
  const ex = p.x + mx + Math.sign(mx) * R, ey = p.y + my + Math.sign(my) * R, ox = p.x, oy = p.y;
  if (!solidAt(ex, p.y) && !tooHigh(p.x, p.y, ex, p.y)) p.x += mx; else if (mx) bump(ex, p.y);
  if (!solidAt(p.x, ey) && !tooHigh(p.x, p.y, p.x, ey)) p.y += my; else if (my) bump(p.x, ey);
  p.vx = dt ? (p.x - ox) / dt : 0; p.vy = dt ? (p.y - oy) / dt : 0;
}

export function simLoad(lv, ix, { keepStats = false, royale = false, hard: hardRun = false } = {}) {
  const LEVEL = lv.rows, theme = lv.theme;
  cave = ix; hard = !!hardRun && !royale && !lv.arena; arena = !!lv.arena; simMs = 0; t0 = 0; gseed = 9001 + (lv.rng ?? ix) * 7919; flowCell = -1; // lv.rng: Big Tech HQ keeps the seed it had as cave 5
  MW = Math.max(...LEVEL.map((r) => r.length)); MH = LEVEL.length;
  const decorOf = DECOR_BY_THEME[theme] || DECOR_LETTERS;
  fh = new Float32Array(MW * MH);
  if (lv.height) for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) fh[y * MW + x] = heightOf(lv.height[y]?.[x]);
  blockers = new Set();
  map.length = 0; things.length = 0; shots.length = 0; spits.length = 0; door = null; boss = null; secrets = 0; secretsFound = 0;
  const carry = keepStats ? { hp: player.hp, bananas: player.bananas, ammo: player.ammo, kills: player.kills } : null;
  for (let y = 0; y < MH; y++) {
    const row = [];
    for (let x = 0; x < MW; x++) {
      let c = (LEVEL[y][x] || "#");
      if (x === 0 || y === 0 || x === MW - 1 || y === MH - 1) c = c === "D" ? "D" : "#";
      const cx = x + 0.5, cy = y + 0.5;
      if (c === "P") { player.x = cx; player.y = cy; c = "."; }
      else if (royale && "RhHqQ".includes(c)) { if (c === "R") { player.x = cx; player.y = cy; } c = "."; } // the match owns spawns and pickups
      else if (c === "J") { things.push({ kind: "jeet", x: cx, y: cy, hp: 3, cool: 0, seen: false, phase: grnd() * 6 }); c = "."; }
      else if (c === "G") { things.push({ kind: "goblin", x: cx, y: cy, hp: 2, cool: 0, seen: false, phase: grnd() * 6 }); c = "."; }
      else if (FOE_LETTERS[c]) { const kind = FOE_LETTERS[c]; things.push({ kind, x: cx, y: cy, hp: FOES[kind].hp, cool: grnd(), seen: false, phase: grnd() * 6, face: grnd() * 6.3 }); c = "."; }
      else if (c === "X") {
        boss = lv.boss === "phone"
          ? { kind: "phone", x: cx, y: cy, hp: lv.bossHp || 22, max: lv.bossHp || 22, armour: lv.bossArmour || 8, cool: 1, spit: 1.5, tax: 6, call: 4, minions: !!lv.bossMinions, seen: false, phase: 0 }
          : { kind: "bear", x: cx, y: cy, hp: 18, max: 18, cool: 0, seen: false, phase: 0 };
        things.push(boss); c = ".";
      }
      else if (c === "S" || c === "O") secrets++;
      else if (c === "I") { things.push({ kind: "idol", x: cx, y: cy }); c = "."; }
      else if (decorOf[c]) { const d = decorOf[c]; things.push({ kind: "decor", d, x: cx, y: cy }); if (BLOCKING_DECOR.has(d)) blockers.add(y * MW + x); c = "."; }
      else if (c === "b") { things.push({ kind: "banana", x: cx, y: cy }); c = "."; }
      else if (c === "h" || c === "H") { things.push({ kind: "health", x: cx, y: cy, big: c === "H" }); c = "."; }
      else if (c === "q" || c === "Q") { things.push({ kind: "ammo", x: cx, y: cy, big: c === "Q" }); c = "."; }
      else if (BADGES[c]) { things.push({ kind: "badge", x: cx, y: cy, b: +c }); c = "."; }
      else if (c === "D") door = { x: cx, y: cy };
      row.push(c);
    }
    map.push(row);
  }
  Object.assign(player, { dx: 1, dy: 0, px: 0, py: 0.66, hp: 100, bananas: 0, ammo: AMMO_START, kills: 0, hurt: 0, slime: 0, cool: 0, kick: 0, flash: 0, badges: new Set(), lockedAt: 0, look: 0, lookUntil: 0, ouch: 0, grin: 0, pu: null, puUntil: 0, vision: false }, carry || {});
  if (lv.face != null) {
    const a = lv.face * Math.PI / 180;
    Object.assign(player, { dx: dcos(a), dy: dsin(a), px: -dsin(a) * 0.66, py: dcos(a) * 0.66 });
  }
  doors = new Map();
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (DOOR_CHARS.has(map[y][x])) {
    // A door between walls left and right runs along x (its slab sits at y + 0.5).
    const solid = (c) => c && c !== "." && !DOOR_CHARS.has(c);
    doors.set(y * MW + x, { x, y, alongX: solid(map[y][x - 1]) && solid(map[y][x + 1]), open: 0, want: 0, wait: 0, stay: false });
  }
  if (!royale && !arena) for (const [x, y, pu] of POWERUP_SPOTS[lv.name] || []) things.push({ kind: "power", x: x + 0.5, y: y + 0.5, pu });
  if (hard) crownElites();
  totals = { foes: things.filter(isFoe).length, items: things.filter((t) => t.kind === "banana" || t.kind === "idol").length };
  player.items = 0;
}

// One game tick of a cave run (not Jungle Royale). inp = [forward ×256, strafe ×256, turn ×16384,
// flags 1 fire | 2 aim assist]. Returns "dead", "clear" or null.
export function simTick(inp, dt = TICK) { simPre(dt); return simPlay(inp, dt); }
// Clock + doors: the part of a tick Jungle Royale shares with cave runs.
export function simPre(dt = TICK) { simMs += TICK_MS; tickDoors(dt); }
export function simPlay(inp, dt = TICK) {
  const p = player;
  // move
  let fwd = inp[0] / 256, side = inp[1] / 256;
  const turned = inp[2] / 16384, firing = !!(inp[3] & 1), assist = !!(inp[3] & 2);
  if (!t0 && (fwd || side || turned || firing)) t0 = simMs;
  if (turned) turn(turned);
  movePlayer(fwd, side, dt);

  // throw
  p.cool -= dt; p.kick = Math.max(0, p.kick - dt * 5); p.hurt = Math.max(0, p.hurt - dt);
  if (p.pu && simMs >= p.puUntil) { p.pu = null; fx.sfx("powerOff"); }
  // Every weapon plays the same: 1 damage, one shot per 0.32 s, speed 9, 1 ammo per shot.
  p.flash = Math.max(0, p.flash - dt);
  if (firing && p.cool <= 0 && p.ammo <= 0) {
    p.cool = 0.45; fx.sfx("empty");
    if (simMs - (p.emptySaid || 0) > 2500) { p.emptySaid = simMs; fx.say("OUT OF AMMO", "Find Seeker batteries", 1200); }
  }
  if (firing && p.cool <= 0 && p.ammo > 0) {
    p.cool = p.pu === "rush" ? RUSH_COOL : 0.32; p.kick = 1; p.flash = 0.06; p.ammo--;
    // Phones: aim assist bends the shot onto an enemy within ~6° of the crosshair
    // (DOOM's auto-aim checks a few degrees either side the same way).
    let vx = p.dx, vy = p.dy;
    if (assist) {
      const t = assistTarget(0.105, 14);
      if (t) { const d = dhypot(t.x - p.x, t.y - p.y); vx = (t.x - p.x) / d; vy = (t.y - p.y) / d; }
    }
    shots.push({ x: p.x + vx * 0.3, y: p.y + vy * 0.3, vx: vx * 9, vy: vy * 9, life: 1.4, z: floorH(p.x, p.y), ...(p.pu === "strength" ? { pow: STRENGTH_HIT } : {}) });
    fx.sfx("throw");
    // Gunfire carries through open floor and open doors (a shut door muffles it),
    // like DOOM's sound flood, and wakes whatever hears it.
    const heard = hearing(Math.floor(p.x), Math.floor(p.y), 16);
    for (const e of things) if (isFoe(e) && e.hp > 0 && heard.has(Math.floor(e.y) * MW + Math.floor(e.x))) { e.seen = true; spot(e); }
  }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    const hitWall = wallAt(s.x, s.y);
    let dead = s.life <= 0 || !!hitWall, onFoe = false;
    if (hitWall === "O" && s.life > 0) shootEye(Math.floor(s.x), Math.floor(s.y));
    for (const e of things) {
      if (dead || !isFoe(e) || e.hp <= 0) continue;
      if (dhypot(e.x - s.x, e.y - s.y) < (e.kind === "bear" ? 0.8 : FOES[e.kind]?.r ?? 0.42)) {
        dead = true; onFoe = true; e.seen = true;
        // The Gatekeeper's padlock shield stops anything that hits it from the front, until
        // KEEPER_LOCK hits break the padlock (flanking is quicker, but shooting it works).
        if (e.kind === "keeper" && !e.broken && dcos(e.face) * s.vx + dsin(e.face) * s.vy < -0.5 * dhypot(s.vx, s.vy)) {
          e.lock = (e.lock || 0) + 1; e.flash = 0.06;
          if (e.lock >= KEEPER_LOCK) { e.broken = true; fx.sfx("crack"); } else fx.sfx("clink");
          continue;
        }
        e.hp -= s.pow || 1; e.flash = 0.12; // Ape Strength shots hit 3×
        if (e.kind === "phone" && e.armour > 0 && --e.armour === 0) {
          fx.sfx("crack"); fx.say("CASE CRACKED", "SALE! UPGRADE NOW", 1300);
        }
        if (e.hp <= 0 && e.kind === "phone") {
          for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const bx = e.x + dcos(a) * 0.9, by = e.y + dsin(a) * 0.9; if (!wallAt(bx, by)) things.push({ kind: "banana", x: bx, y: by }); }
          fx.say("PERMISSIONLESS", "The Banana Phone is down. The exit is open.", 2000);
        }
        if (e.hp <= 0) killFoe(e); else fx.sfx("hit");
      }
    }
    if (dead) { if (s.life > 0) fx.impact(s, onFoe); shots.splice(i, 1); }
  }

  // enemies
  // Attack limit (v13, owner 2026-12-04: "enemies rush you instead of holding a strategic place"):
  // only the MAX_ATTACKERS nearest awake melee enemies come at you; the rest hold near where they woke.
  const attackers = new Set();
  {
    const awake = [];
    for (const e of things) if (MELEE.has(e.kind) && e.seen && e.hp > 0 && !e.dieAt) awake.push([dhypot(p.x - e.x, p.y - e.y), awake.length, e]);
    awake.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let k = 0; k < Math.min(MAX_ATTACKERS, awake.length); k++) attackers.add(awake[k][2]);
  }
  for (const e of things) {
    if (!isFoe(e) || e.hp <= 0) continue;
    e.flash = Math.max(0, (e.flash || 0) - dt); e.cool -= dt; e.phase += dt * 8;
    const dx = p.x - e.x, dy = p.y - e.y, d = dhypot(dx, dy);
    e.los = d < 16 && lineOfSight(e.x, e.y, p.x, p.y);
    if (!e.seen && d < 9 && e.los) { e.seen = true; if (e.kind === "bat") fx.sfx("ping"); alertNear(e); }
    if (!e.seen) continue;
    if (e.los && d < 12) fx.meet(e.kind);
    if (e.los || e.lastAt === undefined) spot(e); // woken by a hit or a summons: it knows where you are now
    e.dodgeT = Math.max(0, (e.dodgeT || 0) - dt); e.dodgeCool = Math.max(0, (e.dodgeCool || 0) - dt);
    // Out of sight and out of earshot: walk to where it last saw you, look around, give up.
    if (!e.los && d > 1.5 && flowAt(e.x, e.y) > HEAR_STEPS && e.kind !== "eye" && e.kind !== "hub" && e.kind !== "phone") {
      const since = simMs - (e.lastAt ?? simMs);
      if (since > GIVE_UP_MS) { e.seen = false; e.lastAt = undefined; continue; }
      if (since > TRACK_MS) { searchMove(e, dt); continue; }
    }
    if (e.postX === undefined) { e.postX = e.x; e.postY = e.y; }
    if (e.elite) { if (e.los && d < 12) fx.meet("elite"); eliteTrick(e, dx, dy, d, dt); }
    if (MELEE.has(e.kind) && !attackers.has(e)) { holdMove(e, dx, dy, d, dt); continue; }
    if (e.kind === "phone") { phoneAI(e, dx, dy, d, dt); continue; }
    if (FOES[e.kind]) { foeAI(e, dx, dy, d, dt); continue; }
    // Paper hands: a jeet down to its last hit runs away instead of fighting.
    const flee = e.kind === "jeet" && e.hp === 1 && !e.elite;
    // The bear charges in bursts: slow, then a rush every few seconds.
    const rush = e.kind === "bear" && dsin(simMs / 700) > 0.6;
    const sp = (e.kind === "goblin" ? 2.3 : e.kind === "bear" ? (rush ? 3.4 : 0.9) : 1.5) * dt * (flee ? -1.3 : 1);
    if (e.kind === "jeet" && !flee && dodge(e, dx, dy, d, Math.abs(sp), 0.6)) continue;
    if (d > (e.kind === "bear" ? 1.1 : 0.6) || flee) {
      const [ux, uy] = chase(e, dx, dy, d);
      if (ux && roomX(e, e.x + ux * sp, ux * sp) && !tooHigh(e.x, e.y, e.x + ux * sp * 1.5, e.y)) e.x += ux * sp;
      if (uy && roomY(e, e.y + uy * sp, uy * sp) && !tooHigh(e.x, e.y, e.x, e.y + uy * sp * 1.5)) e.y += uy * sp;
    }
    if (d < (e.kind === "bear" ? 1.3 : 0.75) && e.cool <= 0 && !flee) {
      if (e.kind === "jeet") { hurtPlayer(dmg(10), e); e.cool = 0.7; }
      else if (e.kind === "bear") { hurtPlayer(dmg(22), e, 0.5); e.cool = 1.2; fx.sfx("roar"); }
      else {
        // The rug pull: grabs bananas and vanishes somewhere else in the cave.
        const took = Math.min(p.bananas, 4); p.bananas -= took; e.cool = 1.5; fx.sfx("steal"); if (e.elite) hurtPlayer(dmg(8), e);
        for (let k = 0; k < 40; k++) {
          const nx = 1.5 + Math.floor(grnd() * (MW - 2)), ny = 1.5 + Math.floor(grnd() * (MH - 2));
          if (!wallAt(nx, ny) && dhypot(nx - p.x, ny - p.y) > 6) { e.x = nx; e.y = ny; e.seen = false; break; }
        }
      }
    }
  }

  // pickups
  for (let i = things.length - 1; i >= 0; i--) {
    const t = things[i];
    // A pile of likes (The Feed) is a little health since v13: it looked like a pickup and did nothing.
    const likes = t.kind === "decor" && t.d === "likes";
    if (t.kind !== "banana" && t.kind !== "health" && t.kind !== "badge" && t.kind !== "ammo" && t.kind !== "idol" && t.kind !== "power" && !likes) continue;
    if (dhypot(t.x - p.x, t.y - p.y) < 0.5) {
      if (t.kind === "power") {
        // One timed power at a time (a new one replaces it); Moon Vision lasts the rest of the cave.
        const P = POWERUPS[t.pu]; things.splice(i, 1); p.grin = 1.5; fx.sfx("power");
        if (P.ms) { p.pu = t.pu; p.puUntil = simMs + P.ms; } else p.vision = true;
        fx.say(P.name, P.desc, 1500);
        continue;
      }
      if (t.kind === "badge") {
        p.badges.add(t.b); p.grin = 1.5; things.splice(i, 1); fx.sfx("badge");
        fx.say(`${BADGES[t.b].name} BADGE`, `Opens the ${BADGES[t.b].name.toLowerCase()} doors.`, 1500);
        continue;
      }
      // Health and ammo stay on the floor when you're already full.
      if (t.kind === "banana") { p.bananas += 5; if (!t.dropped) p.items++; }
      else if (t.kind === "idol") { p.bananas += 25; p.items++; p.grin = 1.5; fx.say("MONKE IDOL", "+25 bananas", 1100); }
      else if (t.kind === "ammo") { const cap = ammoMax(); if (p.ammo >= cap) continue; p.ammo = Math.min(cap, p.ammo + (t.big ? 40 : 10)); }
      else if (likes) { if (p.hp >= 100) continue; p.hp = Math.min(100, p.hp + 5); fx.say("+5 LIKES", "", 600); }
      else if (p.hp < 100) p.hp = Math.min(100, p.hp + (t.big ? 25 : 10)); else continue;
      things.splice(i, 1); fx.sfx("pick");
    }
  }
  // Banana Phone slime
  p.slime = Math.max(0, p.slime - dt); p.popup = Math.max(0, p.popup - dt); p.ouch = Math.max(0, p.ouch - dt); p.grin = Math.max(0, p.grin - dt);
  for (let i = spits.length - 1; i >= 0; i--) {
    const s = spits[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (dhypot(s.x - p.x, s.y - p.y) < 0.35) { hurtPlayer(s.dmg ?? dmg(8), { x: s.x - s.vx, y: s.y - s.vy, shot: s.spr || "slime" }, 0.25); if (!s.spr) p.slime = 1.4; spits.splice(i, 1); continue; }
    if (s.life <= 0 || wallAt(s.x, s.y)) spits.splice(i, 1);
  }
  // drop corpses after a moment
  for (let i = things.length - 1; i >= 0; i--) if (things[i].dieAt && simMs - things[i].dieAt > 700) things.splice(i, 1);


  if (p.hp <= 0) { p.hp = 0; return "dead"; }
  if (door && dhypot(door.x - p.x, door.y - p.y) < 1.05) {
    // Daily Cave (lv.arena): the exit opens once every enemy is down.
    const left = arena ? things.filter((t) => isFoe(t) && t.hp > 0 && !t.dieAt).length : 0;
    if (left && simMs > (p.lockedSaidUntil || 0)) { fx.say("CLEAR THE ARENA", `${left} left`, 1400); p.lockedSaidUntil = simMs + 1400; }
    if (!left && (!boss || boss.hp <= 0)) return "clear";
    if (boss && simMs > (p.lockedSaidUntil || 0)) { fx.say("LOCKED", boss.kind === "phone" ? "The Banana Phone holds the exit. Take it down." : "The bear holds the exit. Take it down.", 1600); p.lockedSaidUntil = simMs + 1600; }
  }
  return null;
}

// A foe the player killed (a shot, or a Like Bomb's pop): counts, drops something, and
// the caves 5–9 enemies do their last trick.
export function killFoe(e) {
  if (!e.summoned) player.kills++;
  e.dieAt = simMs || 1; fx.sfx("die"); fx.death(e);
  const r = grnd();
  if (r < 0.4) things.push({ kind: "ammo", x: e.x, y: e.y }); else if (r < 0.7) things.push({ kind: "banana", x: e.x, y: e.y, dropped: true });
  if (e.elite) {
    things.push({ kind: "health", x: e.x, y: e.y });
    if (e.kind === "cookie") for (const k of [-1, 1]) if (!solidAt(e.x + k * 0.35, e.y)) things.push({ kind: "cookie", x: e.x + k * 0.35, y: e.y, hp: 1, cool: 0.8, seen: true, phase: grnd() * 6, face: 0, summoned: true });
  }
  if (e.kind === "video") adBreak(e);
  else if (e.kind === "heart") heartPop(e, true);
}

// Open cells within `depth` steps of (sx, sy) through floor and open doors.
export function hearing(sx, sy, depth) {
  const start = sy * MW + sx, dist = new Map([[start, 0]]), q = [start];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], v = dist.get(i) + 1;
    if (v > depth) continue;
    for (const j of [i + 1, i - 1, i + MW, i - MW]) {
      if (dist.has(j)) continue;
      const c = map[(j / MW) | 0][j % MW];
      if (c === "." || (DOOR_CHARS.has(c) && (doors.get(j)?.open ?? 0) > 0.5)) { dist.set(j, v); q.push(j); }
    }
  }
  return dist;
}

// The nearest live enemy within `cone` radians of the crosshair, in sight, within `range`.
export function assistTarget(cone, range) {
  const p = player, face = datan2(p.dy, p.dx);
  let best = null, bestD = range;
  for (const e of things) {
    if (!isFoe(e) || e.hp <= 0 || e.dieAt) continue;
    const d = dhypot(e.x - p.x, e.y - p.y);
    if (d >= bestD) continue;
    const a = datan2(e.y - p.y, e.x - p.x) - face;
    if (Math.abs(datan2(dsin(a), dcos(a))) > cone + 0.25 / Math.max(1, d)) continue;
    if (!lineOfSight(p.x, p.y, e.x, e.y)) continue;
    best = e; bestD = d;
  }
  return best;
}


// Chasing around walls: a distance-to-player field over the open floor, rebuilt
// when the player changes cell. An awake enemy that can't see you walks downhill on it.
let flow = new Int16Array(1), flowCell = -1;
export function buildFlow() {
  const sx = Math.floor(player.x), sy = Math.floor(player.y), cell = sy * MW + sx;
  if (cell === flowCell && flow.length === MW * MH) return;
  flowCell = cell; flow = new Int16Array(MW * MH).fill(32767); flow[cell] = 0;
  const q = [cell];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], v = flow[i] + 1;
    if (v > 40) continue;
    for (const j of [i + 1, i - 1, i + MW, i - MW]) { const c = map[(j / MW) | 0][j % MW]; if (flow[j] > v && (c === "." || c === "d") && fh[i] - fh[j] <= STEP + 1e-9) { flow[j] = v; q.push(j); } }
  }
}
export const flowAt = (x, y) => { buildFlow(); return flow[Math.floor(y) * MW + Math.floor(x)]; };
const FLANKERS = new Set(["cookie", "jeet", "goblin"]);
export function chase(e, dx, dy, d) {
  const los = e.los ?? lineOfSight(e.x, e.y, player.x, player.y);
  // Straight at you when it can see you and the step ahead isn't a wall or too high a ledge.
  if ((d < 1.5 || los) && !tooHigh(e.x, e.y, e.x + dx / d * 0.5, e.y + dy / d * 0.5)) {
    let ux = dx / d, uy = dy / d;
    if (FLANKERS.has(e.kind) && d > 1 && d < 5) {
      if (e.flank === undefined) e.flank = grnd() < 0.34 ? -1 : grnd() < 0.5 ? 0 : 1;
      const k = Math.min(1.2, (d - 0.8) * 0.45) * e.flank, tx = dx - dy / d * k, ty = dy + dx / d * k, n = dhypot(tx, ty) || 1;
      ux = tx / n; uy = ty / n;
    }
    const [sx, sy] = apart(e), n2 = dhypot(ux + sx * 2, uy + sy * 2) || 1;
    return [(ux + sx * 2) / n2, (uy + sy * 2) / n2];
  }
  buildFlow();
  const cx = Math.floor(e.x), cy = Math.floor(e.y);
  let best = flow[cy * MW + cx], tx = null, ty = null;
  for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = flow[(cy + oy) * MW + cx + ox]; if (v < best) { best = v; tx = cx + ox + 0.5; ty = cy + oy + 0.5; } }
  if (tx === null) return [dx / d, dy / d];
  const nd = doors.get(Math.floor(ty) * MW + Math.floor(tx));
  if (nd && map[nd.y][nd.x] === "d" && nd.open < 1) openDoor(nd);
  const vx = tx - e.x, vy = ty - e.y, n = dhypot(vx, vy) || 1;
  return [vx / n, vy / n];
}

// ── Awareness (v10): enemies remember where they last saw you. Within HEAR_STEPS walking cells
// they still hear you (the chase map); further off they track you TRACK_MS, then walk to the
// last place they saw you and give up after GIVE_UP_MS. The one that spots you calls the others
// within earshot. Melee foes fan out to your sides and keep a little room between them.
const HEAR_STEPS = 10, TRACK_MS = 3000, GIVE_UP_MS = 12000, ALERT_STEPS = 8;
export function spot(e) { e.lastX = player.x; e.lastY = player.y; e.lastAt = simMs; }
export function alertNear(e) {
  const heard = hearing(Math.floor(e.x), Math.floor(e.y), ALERT_STEPS);
  for (const o of things) if (o !== e && isFoe(o) && o.hp > 0 && !o.seen && heard.has(Math.floor(o.y) * MW + Math.floor(o.x))) { o.seen = true; spot(o); }
}
function searchMove(e, dt) {
  const vx = e.lastX - e.x, vy = e.lastY - e.y, n = dhypot(vx, vy);
  if (n < 0.5) { e.lastAt = Math.min(e.lastAt, simMs - GIVE_UP_MS + 1500); return; } // got there: look around a moment
  const sp = (FOES[e.kind]?.speed ?? (e.kind === "goblin" ? 2.3 : e.kind === "bear" ? 0.9 : 1.5)) * 0.7 * dt;
  move(e, vx / n * sp, vy / n * sp);
}
// Melee enemies wait their turn (see the attack limit in the tick): walk back to the spot where they
// woke if they've wandered from it, else stand guard there facing you.
// Ranged enemies (ads, videos, eyes, hubs) and the bosses already keep their own distance.
// Like Bombs aren't in it: they're meant to rush you and be shot early (waiting, they bunched up
// and arrived together — The Basement's clears fell from 3/4 to 1/4 in the play-test samples).
export const MELEE = new Set(["cookie", "bat", "jeet", "goblin", "keeper"]);
export const MAX_ATTACKERS = 3;
export const HATCHED_MAX = 6;
function holdMove(e, dx, dy, d, dt) {
  const sp = (FOES[e.kind]?.speed ?? (e.kind === "goblin" ? 2.3 : 1.5)) * 0.5 * dt;
  if (e.kind === "keeper") { const want = datan2(dy, dx); let diff = want - e.face; diff = datan2(dsin(diff), dcos(diff)); e.face += Math.max(-FOES.keeper.turn * dt, Math.min(FOES.keeper.turn * dt, diff)); }
  // Stands guard: an easy target that isn't biting you (sidestepping made fights drag on).
  const px = e.postX - e.x, py = e.postY - e.y, pd = dhypot(px, py);
  if (pd > 3) move(e, px / pd * sp, py / pd * sp);
}
// Push apart from foes that are too close (keeps a crowd from stacking into one sprite).
function apart(e) {
  let sx = 0, sy = 0;
  for (const o of things) {
    if (o === e || !o.seen || o.hp <= 0 || !isFoe(o)) continue;
    const ox = e.x - o.x, oy = e.y - o.y; if (ox > 0.7 || ox < -0.7 || oy > 0.7 || oy < -0.7) continue;
    const q = dhypot(ox, oy); if (q < 0.7 && q > 1e-6) { sx += ox / q * (0.7 - q); sy += oy / q * (0.7 - q); }
  }
  return [sx, sy];
}
// Jeets and ads side-step when you aim at them right after a shot.
function dodge(e, dx, dy, d, sp, chance = 1) {
  const p = player;
  if (!e.dodgeT && !e.dodgeCool && p.cool > 0.12 && d < 9 && (p.dx * -dx + p.dy * -dy) / d > 0.994 && grnd() < chance) {
    e.dodgeT = 0.35; e.dodgeDir = grnd() < 0.5 ? -1 : 1; e.dodgeCool = 1.8;
  }
  if (!e.dodgeT) return false;
  move(e, -dy / d * e.dodgeDir * sp * 1.8, dx / d * e.dodgeDir * sp * 1.8);
  return true;
}

// Enemies are bodies, not points (v13): the leading edge, a body-width either side, must be clear,
// so an enemy stops a body short of a wall instead of sinking half into it ("stuck in the walls").
const BODY = 0.28;
export const roomX = (e, x, mx) => { const ex = x + Math.sign(mx) * BODY; return !solidAt(ex, e.y - BODY * 0.8) && !solidAt(ex, e.y + BODY * 0.8); };
export const roomY = (e, y, my) => { const ey = y + Math.sign(my) * BODY; return !solidAt(e.x - BODY * 0.8, ey) && !solidAt(e.x + BODY * 0.8, ey); };
// The Big Tech crowd (caves-foes.js).
export function move(e, mx, my) {
  const fly = e.kind === "bat";
  if (mx && roomX(e, e.x + mx, mx) && (fly || !tooHigh(e.x, e.y, e.x + mx * 2, e.y))) e.x += mx;
  if (my && roomY(e, e.y + my, my) && (fly || !tooHigh(e.x, e.y, e.x, e.y + my * 2))) e.y += my;
}
export function bite(e, f) { hurtPlayer(dmg(f.hit), e); e.cool = f.cool; }
export function foeAI(e, dx, dy, d, dt) {
  const f = FOES[e.kind], sp = f.speed * dt, [ux, uy] = e.kind === "eye" || e.kind === "hub" ? [dx / d, dy / d] : chase(e, dx, dy, d);
  if (e.kind === "cookie") {
    // Swarms straight at you and nibbles.
    if (d > 0.45) move(e, ux * sp, uy * sp);
    else if (e.cool <= 0) { bite(e, f); fx.sfx("munch"); }
  } else if (e.kind === "bat") {
    // Zigzags in, faster once it's close.
    const zig = dsin(e.phase * 0.55) * 1.2, k = d < 3 ? 1.6 : 1;
    if (d > 0.55) move(e, (ux - uy * zig) * sp * k, (uy + ux * zig) * sp * k);
    else if (e.cool <= 0) bite(e, f);
  } else if (e.kind === "ad") {
    // Hangs back at range and fires X's; drifts in close enough to pop over your screen.
    const sees = lineOfSight(e.x, e.y, player.x, player.y);
    const want = d > 6 ? 1 : d < 3.5 ? -0.6 : 0, side = dsin(e.phase * 0.25);
    if (!dodge(e, dx, dy, d, sp)) move(e, (ux * want - uy * side) * sp, (uy * want + ux * side) * sp);
    if (sees && d < f.range && e.cool <= 0) { e.cool = f.cool; fx.sfx("pop"); for (const a of e.elite ? [-0.13, 0.13] : [0]) { const c = dcos(a), s2 = dsin(a); spits.push({ x: e.x, y: e.y, vx: a ? (ux * c - uy * s2) * 4.5 : ux * 4.5, vy: a ? (uy * c + ux * s2) * 4.5 : uy * 4.5, life: 3, dmg: dmg(f.hit), spr: "xshot" }); } }
    if (d < 1.8 && player.popup <= 0) { player.popup = 1.2; player.popupX = grnd(); fx.sfx("pop"); }
  } else if (e.kind === "keeper") {
    // Turns slowly to keep its shield on you; walk around it and hit it from behind.
    const want = datan2(dy, dx); let diff = want - e.face;
    diff = datan2(dsin(diff), dcos(diff));
    e.face += Math.max(-f.turn * dt, Math.min(f.turn * dt, diff));
    // After a bite it stands still a moment (room to get round it).
    if (d > 0.8 && Math.abs(diff) < 0.6 && e.cool < f.cool - 0.6) move(e, dcos(e.face) * sp, dsin(e.face) * sp);
    if (d < 1 && e.cool <= 0) bite(e, f);
  } else if (e.kind === "eye") {
    if (d < f.range && e.cool <= 0 && lineOfSight(e.x, e.y, player.x, player.y)) {
      // Aims where you're heading: half the lead a perfect shot would take.
      const t = d / 3.2 * 0.5, ax = dx + (player.vx || 0) * t, ay = dy + (player.vy || 0) * t, an = dhypot(ax, ay) || 1;
      e.cool = f.cool; fx.sfx("beam"); spits.push({ x: e.x, y: e.y, vx: ax / an * 3.2, vy: ay / an * 3.2, life: 5, dmg: dmg(f.hit), spr: "beam" });
      if (e.elite) { const bx = dx + (player.vx || 0) * t * 2, by = dy + (player.vy || 0) * t * 2, bn = dhypot(bx, by) || 1; spits.push({ x: e.x, y: e.y, vx: bx / bn * 4, vy: by / bn * 4, life: 4, dmg: dmg(f.hit), spr: "beam" }); }
    }
  } else if (e.kind === "video") {
    // Hangs back further than an ad and fires a fan of ▶ with gaps to step into.
    const sees = e.los, want = d > 7.5 ? 1 : d < 4.5 ? -0.7 : 0, side = dsin(e.phase * 0.2);
    move(e, (ux * want - uy * side) * sp, (uy * want + ux * side) * sp);
    if (sees && d < f.range && e.cool <= 0) {
      e.cool = f.cool; fx.sfx("play");
      const fan = e.elite ? f.fan + 2 : f.fan;
      for (let k = 0; k < fan; k++) {
        const a = (k - (fan - 1) / 2) * 0.24, c = dcos(a), s2 = dsin(a), vx = (dx / d * c - dy / d * s2) * 4.2, vy = (dy / d * c + dx / d * s2) * 4.2;
        spits.push({ x: e.x, y: e.y, vx, vy, life: 3, dmg: dmg(f.hit), spr: "play" });
      }
    }
  } else if (e.kind === "hub") {
    // Hatches a bat every few seconds while it can see you (or you're close), two of its own at a time.
    if ((e.los || d < 7) && d < f.range && e.cool <= 0) {
      e.cool = e.elite ? f.cool * 0.65 : f.cool;
      let alive = 0;
      for (const t of things) if (t.parent === e && t.hp > 0 && !t.dieAt) alive++;
      // v13: at most HATCHED_MAX hatched bats alive in the whole cave (nine hubs used to bury you).
      let hatched = 0;
      for (const t of things) if (t.kind === "bat" && t.summoned && t.hp > 0 && !t.dieAt) hatched++;
      if (alive < f.brood && hatched < HATCHED_MAX) {
        const a = grnd() * TWO_PI, bx = e.x + dcos(a) * 0.8, by = e.y + dsin(a) * 0.8;
        if (!solidAt(bx, by)) { things.push({ kind: "bat", x: bx, y: by, hp: FOES.bat.hp, cool: 1, seen: true, phase: grnd() * 6, face: a, summoned: true, parent: e }); fx.sfx("ping"); e.flash = 0.15; }
      }
    }
  } else if (e.kind === "heart") {
    // Rushes in; close up it lights its fuse, slows down, and pops.
    if (!e.lit && d < f.arm) { e.lit = simMs || 1; fx.sfx("fuse"); }
    if (e.lit) {
      if (d > 0.4) move(e, ux * sp * 0.4, uy * sp * 0.4);
      if (simMs - e.lit >= f.fuse * 1000) { e.hp = 0; e.dieAt = simMs || 1; totals.foes--; heartPop(e, false); }
    } else if (d > 0.4) move(e, ux * sp, uy * sp);
  }
}

// Two pop-up ads where the Autoplay Video died: one hit skips each (they don't count as kills).
function adBreak(e) {
  for (const k of [-1, 1]) {
    const bx = e.x + k * 0.6, by = e.y + k * 0.35;
    if (solidAt(bx, by)) continue;
    things.push({ kind: "ad", x: bx, y: by, hp: 1, cool: 1.5, seen: true, phase: grnd() * 6, face: 0, summoned: true });
  }
  fx.say("AD BREAK", "Skip ad: one hit each", 900);
}
// A Like Bomb going off: hurts you if you're close, and every other enemy in the blast
// (shot down = your kill; popped on its own = nobody's, and it leaves the kill count).
function heartPop(e, shot) {
  const f = FOES.heart, p = player;
  fx.sfx("boom"); fx.blast(e, f.blast);
  const pd = dhypot(p.x - e.x, p.y - e.y);
  if (pd < f.blast && lineOfSight(e.x, e.y, p.x, p.y)) hurtPlayer(dmg(pd < f.blast * 0.6 ? f.hit : f.hit / 2), e, 0.4);
  for (const o of things) {
    if (o === e || !isFoe(o) || o.hp <= 0 || o.dieAt || o.kind === "phone") continue;
    if (dhypot(o.x - e.x, o.y - e.y) >= f.blast || !lineOfSight(e.x, e.y, o.x, o.y)) continue;
    o.hp -= 2; o.flash = 0.12; o.seen = true;
    if (o.hp <= 0) { if (shot) killFoe(o); else { o.dieAt = simMs || 1; if (!o.summoned) totals.foes--; fx.sfx("die"); fx.death(o); } }
  }
}

// The Banana Phone keeps its distance, side-steps, slings propaganda slime,
// whips you with its cable up close and taxes 30% of your bananas now and then.
export function phoneAI(e, dx, dy, d, dt) {
  const p = player, bare = e.armour <= 0, ux = dx / d, uy = dy / d;
  const want = d > 4.5 ? 1 : d < 2.6 ? -1 : 0;
  const strafe = dsin(simMs / (bare ? 380 : 620));
  const sp = (bare ? 2.6 : 1.7) * dt;
  const mx = (ux * want - uy * strafe) * sp, my = (uy * want + ux * strafe) * sp;
  if (!wallAt(e.x + mx * 2, e.y) && !tooHigh(e.x, e.y, e.x + mx * 2, e.y)) e.x += mx;
  if (!wallAt(e.x, e.y + my * 2) && !tooHigh(e.x, e.y, e.x, e.y + my * 2)) e.y += my;
  const sees = lineOfSight(e.x, e.y, p.x, p.y);
  e.spit -= dt; e.tax -= dt;
  if (sees && e.spit <= 0) {
    // Out of its case: two blobs either side with a gap to stand in (the finale's phone used to fire
    // three, which a thumb couldn't dodge with the bats also coming).
    e.spit = bare ? (e.minions ? 1.3 : 0.85) : 1.4; fx.sfx("spit");
    const spread = bare ? (e.minions ? [-0.16, 0.16] : [-0.18, 0, 0.18]) : [0];
    for (const a of spread) { const c = dcos(a), s2 = dsin(a); spits.push({ x: e.x, y: e.y, vx: (ux * c - uy * s2) * 5, vy: (uy * c + ux * s2) * 5, life: 3 }); }
  }
  // HARD: every few seconds a ring of slow slime, wide enough gaps to step through.
  if (e.crown && bare && sees && (e.burst -= dt) <= 0) {
    e.burst = BURST_EVERY; e.flash = 0.2; fx.sfx("tax"); fx.say("FORCED UPDATE", "Step between the blobs", 900);
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TWO_PI, c = dcos(a), s2 = dsin(a); spits.push({ x: e.x, y: e.y, vx: (ux * c - uy * s2) * 3, vy: (uy * c + ux * s2) * 3, life: 4 }); }
  }
  if (d < 1.2 && e.cool <= 0) { hurtPlayer(dmg(14), e, 0.4); e.cool = 1.2; }
  // Out of its case it pings for help: notification bats, never more than 2 alive.
  if (e.minions && bare && sees && (e.call -= dt) <= 0) {
    e.call = 12;
    const alive = things.filter((t) => t.kind === "bat" && t.hp > 0 && t.summoned).length;
    for (let k = alive; k < 2; k++) {
      const a = grnd() * Math.PI * 2, bx = e.x + dcos(a) * 1.2, by = e.y + dsin(a) * 1.2;
      if (!wallAt(bx, by)) things.push({ kind: "bat", x: bx, y: by, hp: FOES.bat.hp, cool: 1, seen: true, phase: grnd() * 6, face: a, summoned: true });
    }
    fx.say("NEW NOTIFICATIONS", "The Banana Phone pinged for backup", 1200);
  }
  if (sees && e.tax <= 0) {
    e.tax = 9; const took = Math.floor(p.bananas * 0.3);
    if (took > 0) { p.bananas -= took; fx.sfx("tax"); fx.say("30% TAX", `The Banana Phone took ${took} bananas`, 1300); }
  }
}


// ── Replays: [count, fwd, side, turn, flags] rows of identical ticks, base64 Int16; a
// [x×1000, y×1000, hp] checkpoint every SUM_EVERY ticks. ──
export const REPLAY_FORMAT = 1, SUM_EVERY = 60;
const clamp16 = (x) => Math.max(-32768, Math.min(32767, x));
export const stateSum = () => [Math.round(player.x * 1000), Math.round(player.y * 1000), Math.round(player.hp)];
export function unb64(str) { const bin = atob(str), u8 = new Uint8Array(bin.length & ~1); for (let i = 0; i < u8.length; i++) u8[i] = bin.charCodeAt(i); return new Int16Array(u8.buffer); }
export function replayReader(r) {
  const rows = unb64(r.data), sums = unb64(r.sums || "");
  let row = 0, left = rows[0] || 0, tick = 0, drift = 0;
  return {
    next() {
      if (tick >= r.ticks) return null;
      while (left <= 0) { row += 5; if (row + 4 >= rows.length) return null; left = rows[row]; }
      left--; tick++;
      return [rows[row + 1], rows[row + 2], rows[row + 3], rows[row + 4]];
    },
    // Right after next(), at the same point in the tick the recorder took its checkpoint.
    check() {
      if (tick % SUM_EVERY || drift) return;
      const k = (tick / SUM_EVERY - 1) * 3, now = stateSum();
      if (k + 2 < sums.length && (sums[k] !== clamp16(now[0]) || sums[k + 1] !== clamp16(now[1]) || sums[k + 2] !== now[2])) drift = tick;
    },
    get tick() { return tick; },
    get drift() { return drift; },
  };
}
/** What a carried-over run may bring into a cave (a replay's carry is untrusted on the server). */
export function cleanCarry(c) {
  if (!c || typeof c !== "object") return null;
  const n = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  return { hp: n(c.hp, 1, 100), bananas: n(c.bananas, 0, 1e6), ammo: n(c.ammo, 0, AMMO_MAX + CLIP_BONUS[CLIP_BONUS.length - 1]), kills: n(c.kills, 0, 1e4) };
}
/** Re-play a whole run of cave lv (index ix). Ends at the clear, a death, or the last input. */
export function simulateRun(lv, ix, r, maxTicks = 60 * 60 * 30) {
  const carry = cleanCarry(r.carry);
  if (carry) Object.assign(player, carry);
  simLoad(lv, ix, { keepStats: !!carry, hard: !!r.hard });
  const rd = replayReader(r);
  for (let i = 0; i < maxTicks; i++) {
    const inp = rd.next();
    if (!inp) return { end: "inputs", ticks: rd.tick, drift: rd.drift };
    rd.check();
    const out = simTick(inp);
    if (out) return { end: out, ticks: rd.tick, drift: rd.drift, timeMs: Math.round(runTime()), kills: player.kills, secrets: secretsFound };
  }
  return { end: "long", ticks: rd.tick, drift: rd.drift };
}
