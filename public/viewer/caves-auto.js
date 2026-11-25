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

function goalPath() {
  // Low on health or ammo: a short detour to the nearest pickup.
  const want = player.hp < 45 ? "health" : player.ammo < 8 ? "ammo" : null;
  if (want) {
    const ps = things.filter((t) => t.kind === want);
    const p = path((x, y) => ps.some((t) => Math.floor(t.x) === x && Math.floor(t.y) === y), player.badges, 18);
    if (p) return p;
  }
  // The boss holds the exit: go to it (the fight happens when it's in sight).
  if (boss && boss.hp > 0) { const p = path(near(boss.x, boss.y, 1.5)); if (p) return p; }
  if (door) {
    const p = path(near(door.x, door.y, 1.0));
    if (p) return p;
    // A badge door is in the way: fetch whichever badge opens a route to the exit.
    for (const b of Object.keys(BADGES).map(Number)) {
      if (player.badges.has(b)) continue;
      const keys = new Set([...player.badges, b]);
      if (!path(near(door.x, door.y, 1.0), keys)) continue;
      const t = things.find((t) => t.kind === "badge" && t.b === b);
      if (t) { const p2 = path(near(t.x, t.y, 0.5)); if (p2) return p2; }
    }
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

export function makeAutopilot() {
  let route = null, routeAt = -1, tick = 0, lastX = 0, lastY = 0, stuckFor = 0, wiggle = 0;
  return function step(dt) {
    tick++;
    const p = player, face = Math.atan2(p.dy, p.dx);
    const aimAt = (x, y) => wrap(Math.atan2(y - p.y, x - p.x) - face);
    let fwd = 0, side = 0, turn = 0, fire = false;

    const foe = target();
    if (foe) {
      const err = aimAt(foe.x, foe.y), d = dhypot(foe.x - p.x, foe.y - p.y);
      turn = err; fire = Math.abs(err) < 0.07 && p.ammo > 0;
      fwd = d > 4 ? 0.6 : d < 2 ? -0.7 : 0;
      side = Math.sin(tick / 25) * 0.6; // strafe while shooting
    } else {
      if (!route || tick - routeAt > 30) { route = goalPath(); routeAt = tick; }
      if (route) {
        // Aim at the furthest path cell still in plain sight (cuts corners, avoids zigzags).
        const here = Math.floor(p.y) * MW + Math.floor(p.x);
        let k = Math.max(0, route.indexOf(here));
        let tx = null, ty = null;
        for (let j = k + 1; j < Math.min(route.length, k + 7); j++) {
          const cx = (route[j] % MW) + 0.5, cy = ((route[j] / MW) | 0) + 0.5;
          if (j > k + 1 && !lineOfSight(p.x, p.y, cx, cy)) break;
          tx = cx; ty = cy;
        }
        if (tx === null) {
          // On the last cell (or the route ended at a door): face the exit/door and push in.
          const last = route[route.length - 1], dt2 = door && boss?.hp > 0 ? null : door;
          tx = dt2 ? dt2.x : (last % MW) + 0.5; ty = dt2 ? dt2.y : ((last / MW) | 0) + 0.5;
        }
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
    return { fwd, side, turn, fire };
  };
}
