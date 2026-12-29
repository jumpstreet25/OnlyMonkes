// MonkeCaves autopilot for the play-tests (2026-11-25). Debug pages only: caves.html?debug=1&auto.
// It plays through the same input path as a player — [fwd, side, turn, flags], recorded like any
// run — so the CI can clear a cave headless and then replay that run tick for tick.
//
// Each tick: shoot the nearest enemy in sight; otherwise walk the shortest grid path to the goal
// (the exit, or the boss while it holds the exit; a badge first when a badge door is in the way;
// a health/ammo detour when low). Doors open by walking into them, as for a player.
import {
  map, things, player, door, boss, MW, MH, DOOR_CHARS, DOOR_BADGE, BADGES, STEP,
  solidAt, floorH, lineOfSight, isFoe, dhypot,
} from "/viewer/caves-sim.js";

const TURN_MAX = 2.6 * 1.3; // rad/s, the fastest a gamepad turns
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function passable(x, y, fromX, fromY, keys) {
  if (x < 0 || y < 0 || x >= MW || y >= MH) return false;
  const c = map[y][x];
  if (DOOR_CHARS.has(c)) { const need = DOOR_BADGE[c]; return !need || keys.has(need); }
  if (c !== ".") return false;
  if (solidAt(x + 0.5, y + 0.5)) return false;
  return floorH(x + 0.5, y + 0.5) - floorH(fromX + 0.5, fromY + 0.5) <= STEP + 1e-9;
}

// Shortest path (4-way BFS) from the player's cell to any cell where goal(x, y) is true.
function path(goal, keys = player.badges, limit = 1e9) {
  const sx = Math.floor(player.x), sy = Math.floor(player.y), start = sy * MW + sx;
  const prev = new Map([[start, -1]]), dist = new Map([[start, 0]]), q = [start];
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % MW, y = (i / MW) | 0;
    if (goal(x, y)) { const out = []; for (let k = i; k !== -1; k = prev.get(k)) out.push(k); return out.reverse(); }
    if (dist.get(i) >= limit) continue;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + ox, ny = y + oy, j = ny * MW + nx;
      if (!prev.has(j) && passable(nx, ny, x, y, keys)) { prev.set(j, i); dist.set(j, dist.get(i) + 1); q.push(j); }
    }
  }
  return null;
}

const near = (tx, ty, r) => (x, y) => dhypot(x + 0.5 - tx, y + 0.5 - ty) <= r;
// Close to the target AND able to see it (the boss one cell behind a wall isn't "reached").
const facing = (tx, ty, r) => (x, y) => dhypot(x + 0.5 - tx, y + 0.5 - ty) <= r && lineOfSight(x + 0.5, y + 0.5, tx, ty);
const go = (p, x, y) => (p ? { p, x, y } : null);
const finishing = () => boss && boss.hp > 0 && boss.hp <= (boss.max || boss.hp) * 0.6;

function goalPath() {
  // Supplies: a short detour when lowish, any distance when it's urgent, and stock up before the boss.
  const bossUp = boss && boss.hp > 0;
  // Finishing the boss: no detours once it's below 60% (backing off into a corridor lost the fight).
  if (finishing() && player.ammo > 0) { const p = path(facing(boss.x, boss.y, 4)); if (p) return go(p, boss.x, boss.y); }
  const needs = [
    ["health", player.hp < 35 || (bossUp && player.hp < 80) ? 1e9 : player.hp < 70 ? 25 : 0],
    ["ammo", player.ammo < 10 || (bossUp && player.ammo < 70) ? 1e9 : player.ammo < 30 ? 25 : 0],
  ].sort((a, b) => b[1] - a[1]);
  for (const [kind, reach] of needs) {
    if (!reach) continue;
    const ps = things.filter((t) => t.kind === kind);
    const p = path((x, y) => ps.some((t) => Math.floor(t.x) === x && Math.floor(t.y) === y), player.badges, reach);
    if (p) { const last = p[p.length - 1], t = ps.find((t) => Math.floor(t.x) === last % MW && Math.floor(t.y) === ((last / MW) | 0)); return go(p, t.x, t.y); }
  }
  // The boss holds the exit: go to it (the fight happens when it's in sight). Otherwise the exit.
  const at = bossUp ? boss : door, goal = bossUp ? facing(boss.x, boss.y, 4) : door ? near(door.x, door.y, 1.0) : null;
  if (goal) {
    const p = path(goal);
    if (p) return go(p, at.x, at.y);
    // Out of reach: badge doors in the way (caves 2–5 chain two). Fetch the nearest missing
    // badge that can be reached now; repeat until the goal opens up.
    let best = null;
    for (const t of things) {
      if (t.kind !== "badge" || player.badges.has(t.b)) continue;
      const p2 = path(near(t.x, t.y, 0.5));
      if (p2 && (!best || p2.length < best.p.length)) best = go(p2, t.x, t.y);
    }
    if (best) return best;
  }
  return null;
}

function target() {
  let best = null, bd = 10;
  for (const t of things) {
    if (!isFoe(t) || t.hp <= 0 || t.dieAt) continue;
    const d = dhypot(t.x - player.x, t.y - player.y);
    if (d < bd && lineOfSight(player.x, player.y, t.x, t.y)) { best = t; bd = d; }
  }
  return best;
}

// phase: start the strafe/wiggle clock elsewhere, so repeated runs differ (difficulty samples).
export function makeAutopilot({ phase = 0 } = {}) {
  let route = null, routeAt = -1, tick = phase, lastX = 0, lastY = 0, stuckFor = 0, wiggle = 0;
  const step = function (dt) {
    tick++;
    const p = player, face = Math.atan2(p.dy, p.dx);
    const aimAt = (x, y) => wrap(Math.atan2(y - p.y, x - p.x) - face);
    let fwd = 0, side = 0, turn = 0, fire = false;

    // Out of ammo: no fight to have; walk (goalPath detours to ammo when low).
    const foe = p.ammo > 0 ? target() : null;
    if (foe) {
      const err = aimAt(foe.x, foe.y), d = dhypot(foe.x - p.x, foe.y - p.y);
      // Aim assist (the phones' setting) bends a shot within ~6° onto the enemy.
      turn = err; fire = Math.abs(err) < 0.09 && p.ammo > 0 && d < 11;
      // Low on health it backs off, but only from what is close: backing away from a far one it could
      // just about see left it dithering at a corner for the rest of the run.
      fwd = p.hp < 35 && d < 6 && !finishing() ? -0.8 : d > 5 ? 0.5 : d < 2.5 ? -0.7 : 0;
      side = Math.sin(tick / 25) * 0.6; // strafe while shooting
      // The boss: keep out of cable reach (5–7 tiles) and strafe hard across its spit spreads.
      if (foe === boss) { fwd = d < 5 ? -0.9 : d > 7 ? 0.5 : 0; side = Math.sin(tick / 18) > 0 ? 1 : -1; }
    } else {
      if (!route || tick - routeAt > 30) { route = goalPath(); routeAt = tick; }
      if (route) {
        // Aim at the furthest path cell still in plain sight (cuts corners, avoids zigzags).
        // Never across a step too high to climb, nor off a ledge that isn't on the route, checked a
        // body-width either side of the line: a sight line ignores floor heights, and cutting a corner
        // over a ledge walks into its face or falls off it (caves 1–2 since v12 are full of them).
        const here = Math.floor(p.y) * MW + Math.floor(p.x), cells = route.p, on = new Set(cells);
        const overRoute = (cx, cy) => {
          const len = dhypot(cx - p.x, cy - p.y) || 1, n = Math.ceil(len * 4), ox = -(cy - p.y) / len * 0.3, oy = (cx - p.x) / len * 0.3;
          for (const o of [0, 1, -1]) {
            let h = floorH(p.x + ox * o, p.y + oy * o);
            for (let t = 1; t <= n; t++) {
              const x = p.x + (cx - p.x) * t / n + ox * o, y = p.y + (cy - p.y) * t / n + oy * o, h2 = floorH(x, y);
              if (h2 - h > STEP + 1e-9 || (h - h2 > STEP + 1e-9 && !on.has(Math.floor(y) * MW + Math.floor(x)))) return false;
              h = h2;
            }
          }
          return true;
        };
        let k = Math.max(0, cells.indexOf(here));
        let tx = null, ty = null;
        for (let j = k + 1; j < Math.min(cells.length, k + 7); j++) {
          const cx = (cells[j] % MW) + 0.5, cy = ((cells[j] / MW) | 0) + 0.5;
          if (j > k + 1 && (!lineOfSight(p.x, p.y, cx, cy) || !overRoute(cx, cy))) break;
          tx = cx; ty = cy;
        }
        // On the last cell: step onto the item / into the exit itself.
        if (tx === null) { tx = route.x; ty = route.y; }
        const err = aimAt(tx, ty);
        turn = err; fwd = Math.abs(err) < 0.5 ? 1 : 0.15;
      } else { turn = 0.04; fwd = 0.3; } // no route (yet): look around
    }

    // Stuck (on a corner, a decor block, a closing door): back off and sidestep for a moment.
    if (Math.abs(fwd) > 0.2 && dhypot(p.x - lastX, p.y - lastY) < 0.004) stuckFor++; else stuckFor = 0;
    lastX = p.x; lastY = p.y;
    if (stuckFor > 40) { wiggle = 35; stuckFor = 0; route = null; }
    if (wiggle > 0) { wiggle--; fwd = wiggle > 20 ? -0.6 : 0.8; side = (tick >> 6) & 1 ? 1 : -1; }

    turn = Math.max(-TURN_MAX * dt, Math.min(TURN_MAX * dt, turn));
    step.info = { foe: foe ? [foe.kind, +foe.x.toFixed(1), +foe.y.toFixed(1)] : null, route: route ? [route.p.length, +route.x.toFixed(1), +route.y.toFixed(1)] : null, wiggle, fire };
    return { fwd, side, turn, fire };
  };
  return step;
}
