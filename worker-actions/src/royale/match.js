// Jungle Royale: MonkeCaves versus.
// The match server (worker-actions/src/royale/) runs a copy of this file: change
// both together and bump ROYALE_VERSION (old pages are told to reload).
export const ROYALE_VERSION = 3;
// The match itself (fighters, shots, kills,
// respawns, pickups, bots) with no DOM, so the page runs it offline today and the
// match server can run the same code later. Every weapon plays the same (damage,
// fire rate, shot speed); only the looks differ, as in the caves.

export const VS = {
  HP: 100, DMG: 12, COOL: 0.32, SHOT_SPEED: 9, SHOT_LIFE: 1.4, HIT_R: 0.42,
  MOVE: 3.2, R: 0.22, AMMO_START: 50, AMMO_MAX: 150,
  // Banana Clips (MonkeCaves dApp shop): more ammo you can carry, same damage. Index = clip level 0-3.
  CLIP_BONUS: [0, 30, 60, 100],
  RESPAWN: 2.5, SHIELD: 1.5, PICKUP_BACK: 20, KILLS_TO_WIN: 10, TIME: 300, SEATS: 4,
};

// OnlyTreasury's Saga Monkes, playing as bots when there aren't enough holders.
// Skill 0..1 sets reaction time, aim wobble and how well they keep moving.
// v2 (2026-11-14, owner: "way too good with movement based on what a touchscreen phone can
// accomplish"): skills capped at 0.7 and the brain plays like one thumb + one aim drag.
// v3 (2026-11-23, owner: "they play like Call of Duty bots, very hard on phone, keyboard and
// still hard on a controller"): aim like a thumb — a miss that starts wide and settles over
// about a second, worse while you strafe; short bursts with gaps; no leading; a hit from out of
// view makes them turn toward where it came from after a moment instead of locking on at once;
// and they don't strafe hard while shooting. Only one bot at a time shoots at a holder, and
// from behind a holder's back they wait half a second longer.
export const ROSTER = [
  { n: 1308, skill: 0.45 },
  { n: 2737, skill: 0.6 },
  { n: 4151, skill: 0.35 },
  { n: 4457, skill: 0.55 },
  { n: 6986, skill: 0.5 },
  { n: 8340, skill: 0.7 },
];

const FLOOR = new Set([".", "R", "h", "H", "q", "Q", "M", "b", "I"]);

// Deterministic random per match (the server and a replay see the same bots).
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

export function createMatch(arena, { seed = 1 } = {}) {
  const rows = arena.rows, MW = Math.max(...rows.map((r) => r.length)), MH = rows.length;
  const rnd = rng(seed);
  const solidCell = new Uint8Array(MW * MH);
  const spawns = [], pickups = [];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const c = rows[y][x] || "#";
    solidCell[y * MW + x] = FLOOR.has(c) ? 0 : 1;
    if (c === "R") spawns.push({ x: x + 0.5, y: y + 0.5 });
    if (c === "h" || c === "H" || c === "q" || c === "Q") pickups.push({ kind: c === "h" || c === "H" ? "health" : "ammo", big: c === "H" || c === "Q", x: x + 0.5, y: y + 0.5, back: 0 });
  }
  const solid = (x, y) => x < 0 || y < 0 || x >= MW || y >= MH || solidCell[Math.floor(y) * MW + Math.floor(x)] === 1;
  const sight = (ax, ay, bx, by) => {
    const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 0.2);
    for (let i = 1; i < n; i++) if (solid(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
    return true;
  };

  // Walking distance to a cell, for bots finding their way (cached per goal).
  const flows = new Map();
  function flowTo(gx, gy) {
    const key = gy * MW + gx;
    let f = flows.get(key);
    if (f) return f;
    f = new Int16Array(MW * MH).fill(-1);
    f[key] = 0;
    const q = [key];
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      for (const j of [i + 1, i - 1, i + MW, i - MW]) if (j >= 0 && j < MW * MH && f[j] < 0 && !solidCell[j]) { f[j] = f[i] + 1; q.push(j); }
    }
    if (flows.size > 64) flows.clear();
    flows.set(key, f);
    return f;
  }
  // Which way to walk from (x, y) towards a goal cell: the neighbouring cell closest to it.
  function stepToward(x, y, gx, gy) {
    const f = flowTo(gx, gy), cx = Math.floor(x), cy = Math.floor(y), here = f[cy * MW + cx];
    if (here <= 0) return here === 0 ? [gx + 0.5 - x, gy + 0.5 - y] : null;
    let best = null, bd = here;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx, ny = cy + dy, v = f[ny * MW + nx];
      if (v < 0 || v >= bd) continue;
      if (dx && dy && (solidCell[cy * MW + nx] || solidCell[ny * MW + cx])) continue; // no corner cutting
      bd = v; best = [nx + 0.5 - x, ny + 0.5 - y];
    }
    return best;
  }

  const m = {
    MW, MH, rows, solid, sight, spawns, pickups,
    fighters: [], shots: [], events: [], time: 0, over: false, winner: null,
  };

  function spawnPoint() {
    const live = m.fighters.filter((f) => !f.dead);
    let best = spawns[0], bd = -1;
    for (const s of spawns) {
      const d = live.length ? Math.min(...live.map((f) => Math.hypot(f.x - s.x, f.y - s.y))) : rnd() * 10;
      if (d > bd) { bd = d; best = s; }
    }
    return best;
  }
  function place(f) {
    const s = spawnPoint();
    // Face the middle of the arena.
    Object.assign(f, { x: s.x, y: s.y, a: Math.atan2(MH / 2 - s.y, MW / 2 - s.x), hp: VS.HP, ammo: VS.AMMO_START, dead: 0, shield: VS.SHIELD, cool: 0.5 });
  }

  m.addFighter = (opts) => {
    const f = { id: opts.id, n: opts.n, name: opts.name ?? `#${opts.n}`, bot: !!opts.bot, skill: opts.skill ?? 0.6, kills: 0, deaths: 0, joinedAt: m.time, brain: opts.bot ? newBrain() : null, budget: 0, clip: opts.bot ? 0 : Math.max(0, Math.min(3, opts.clip | 0)) };
    place(f);
    m.fighters.push(f);
    return f;
  };
  const newBrain = () => ({ goal: null, seenFor: 0, strafe: 1, strafeT: 0, target: null, lastSeen: null, stuckT: 0, lastX: 0, lastY: 0, think: 0, wantA: 0, aimErr: 0, errT: 0, burst: 0, rest: 0, heard: null, heardT: 0 });
  // A holder joining a running match takes a bot's seat (the bot's score goes with it).
  m.replaceBot = (opts) => {
    let i = m.fighters.findIndex((f) => f.bot && f.n === opts.n); // never two of the same monke
    if (i < 0) i = m.fighters.findIndex((f) => f.bot);
    if (i < 0) return null;
    m.fighters.splice(i, 1);
    m.shots = m.shots.filter((s) => m.fighters.some((f) => f.id === s.by));
    return m.addFighter(opts);
  };
  // A holder who leaves mid-match: a bot plays out their seat.
  m.botify = (id) => {
    const f = m.fighters.find((x) => x.id === id);
    if (f && !f.bot) { f.bot = true; f.skill = 0.6; f.brain = newBrain(); }
  };
  // Fill empty seats with roster bots nobody is already playing as.
  m.fillBots = (seats = VS.SEATS) => {
    const taken = new Set(m.fighters.map((f) => f.n));
    const pool = [...ROSTER];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    for (const r of pool) {
      if (m.fighters.length >= seats) break;
      if (taken.has(r.n)) continue;
      m.addFighter({ id: `bot-${r.n}`, n: r.n, name: `#${r.n}`, bot: true, skill: r.skill });
    }
  };

  function fire(f, ax, ay) {
    if (f.dead || f.cool > 0 || f.ammo <= 0) return false;
    f.cool = VS.COOL; f.ammo--;
    const d = Math.hypot(ax, ay) || 1;
    m.shots.push({ by: f.id, x: f.x + ax / d * 0.3, y: f.y + ay / d * 0.3, vx: ax / d * VS.SHOT_SPEED, vy: ay / d * VS.SHOT_SPEED, life: VS.SHOT_LIFE });
    m.events.push({ t: "shot", by: f.id });
    return true;
  }

  function move(f, mx, my) {
    const R = VS.R;
    if (!solid(f.x + mx + Math.sign(mx) * R, f.y)) f.x += mx;
    if (!solid(f.x, f.y + my + Math.sign(my) * R)) f.y += my;
  }

  // ── Bots ──
  function botThink(f, dt) {
    const b = f.brain, s = f.skill;
    // Touchscreen-human limits: slow to react, aim drifts, turning is a thumb drag.
    const reaction = 1.05 - 0.35 * s, turnRate = 1.6 + 0.8 * s;
    // Aim miss: wide when it first sees you, settles toward a floor; a strafing target opens it up.
    const errStart = 0.5 - 0.2 * s, errFloor = 0.19 + (1 - s) * 0.12;
    b.think -= dt;
    // Who can I see? Nearest live enemy in view (≈150° cone, or anyone within 3 tiles).
    if (b.think <= 0) {
      b.think = 0.15;
      let best = null, bd = 1e9;
      for (const o of m.fighters) {
        if (o === f || o.dead) continue;
        const dx = o.x - f.x, dy = o.y - f.y, d = Math.hypot(dx, dy);
        if (d > 16) continue;
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - f.a), Math.cos(Math.atan2(dy, dx) - f.a)));
        if ((off < 1.05 || d < 2.5) && d < bd && sight(f.x, f.y, o.x, o.y)) { best = o; bd = d; }
      }
      if (best !== b.target) { b.seenFor = 0; b.aimErr = (rnd() < 0.5 ? -1 : 1) * errStart * (0.6 + 0.4 * rnd()); }
      b.target = best;
      if (best) b.lastSeen = { x: best.x, y: best.y };
    }
    const t = b.target && !b.target.dead ? b.target : null;
    let fwd = 0, side = 0;
    if (t) {
      b.seenFor += dt;
      const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy);
      // No leading. The miss settles over time, and grows with the target's sideways speed.
      const across = Math.abs((-(t.vx || 0) * dy + (t.vy || 0) * dx) / (d || 1));
      b.aimErr *= Math.exp(-dt * (1.1 + 0.9 * s));
      if ((b.errT -= dt) <= 0) { b.errT = 0.3 + rnd() * 0.25; b.aimErr += (rnd() - 0.5) * 2 * errFloor + Math.sign(rnd() - 0.5) * across * 0.035; }
      b.wantA = Math.atan2(dy, dx) + b.aimErr;
      // Keep a fighting distance and strafe, switching sides now and then.
      // On a phone you can't strafe hard and aim at once: they drift sideways a little,
      // switch rarely, and mostly stand and shoot once they're on target.
      if ((b.strafeT -= dt) <= 0) { b.strafe = rnd() < 0.35 ? 0 : rnd() < 0.5 ? -1 : 1; b.strafeT = 1.4 + rnd() * 1.8; }
      const err = Math.abs(Math.atan2(Math.sin(b.wantA - f.a), Math.cos(b.wantA - f.a)));
      const onTarget = err < 0.25;
      fwd = d > 7 ? 1 : d < 3 ? -0.5 : 0;
      // Taking turns on a player: while another bot is shooting at the same holder, this one
      // holds fire (no two bots at once, the classic "everyone shoots you" feeling).
      const queued = !t.bot && m.fighters.some((o) => o !== f && o.bot && !o.dead && o.brain.target === t && o.brain.firedAt > m.time - 0.9);
      // Behind a holder's back it waits a little longer before opening up (a fair chance to turn).
      const back = !t.bot && Math.abs(Math.atan2(Math.sin(Math.atan2(-dy, -dx) - t.a), Math.cos(Math.atan2(-dy, -dx) - t.a))) > 1.05 ? 0.5 : 0;
      const shooting = b.seenFor > reaction + back && err < 0.14 && d < 12 && !queued;
      side = b.strafe * (shooting ? 0.12 : 0.35 + 0.3 * s);
      if (onTarget) fwd *= 0.5;
      // Short bursts with a gap, like lifting a thumb to fix the aim.
      if (b.rest > 0) b.rest -= dt;
      else if (shooting && fire(f, Math.cos(f.a), Math.sin(f.a)) && (b.firedAt = m.time) && ++b.burst >= 3 + Math.floor(rnd() * 3)) { b.burst = 0; b.rest = 0.35 + rnd() * 0.45 - 0.15 * s; }
    } else {
      // No one in sight: patch up, restock, chase the last sighting, or roam.
      const want = (kind) => {
        let best = null, bd = 1e9;
        for (const p of pickups) if (p.kind === kind && p.back <= 0) { const d = Math.hypot(p.x - f.x, p.y - f.y); if (d < bd) { bd = d; best = p; } }
        return best;
      };
      // Hit from out of view: a beat later, turn toward where it came from.
      if (b.heard && (b.heardT -= dt) <= 0) { b.wantA = Math.atan2(b.heard.y - f.y, b.heard.x - f.x); if (b.heardT < -0.8) b.heard = null; }
      let goal = f.hp < 50 ? want("health") : null;
      if (!goal && f.ammo < 15) goal = want("ammo");
      if (!goal && b.lastSeen) goal = b.lastSeen;
      if (!goal) {
        if (!b.goal || Math.hypot(b.goal.x - f.x, b.goal.y - f.y) < 1) {
          const opts = [...spawns, ...pickups];
          b.goal = opts[Math.floor(rnd() * opts.length)];
        }
        goal = b.goal;
      }
      if (b.lastSeen && Math.hypot(b.lastSeen.x - f.x, b.lastSeen.y - f.y) < 1) b.lastSeen = null;
      const st = b.heard && b.heardT <= 0 ? null : stepToward(f.x, f.y, Math.floor(goal.x), Math.floor(goal.y));
      if (st) { b.wantA = Math.atan2(st[1], st[0]); fwd = 1; }
      // Stuck (pinned on a corner or another monke): pick somewhere else.
      if ((b.stuckT += dt) > 1) {
        if (Math.hypot(f.x - b.lastX, f.y - b.lastY) < 0.3) { b.goal = null; b.lastSeen = null; side = rnd() < 0.5 ? -1 : 1; }
        b.stuckT = 0; b.lastX = f.x; b.lastY = f.y;
      }
    }
    // Turn at a human-ish rate, then walk relative to where it faces.
    const da = Math.atan2(Math.sin(b.wantA - f.a), Math.cos(b.wantA - f.a));
    f.a += Math.max(-turnRate * dt, Math.min(turnRate * dt, da));
    // Walking forward only once roughly facing the way (no moonwalking round corners).
    if (!t && Math.abs(da) > 0.9) fwd *= 0.2;
    const len = Math.hypot(fwd, side) || 1, sp = VS.MOVE * dt * (t ? 0.7 : 0.8 + 0.1 * s) / Math.max(1, len);
    const cx = Math.cos(f.a), cy = Math.sin(f.a);
    move(f, (cx * fwd - cy * side) * sp, (cy * fwd + cx * side) * sp);
  }

  // ── One tick. human: { [id]: { x, y, a, fire } } — offline the page moves its own
  // player; the server version will move humans from their inputs instead. ──
  m.step = (dt, human = {}) => {
    m.events.length = 0;
    if (m.over) return m.events;
    m.time += dt;
    for (const f of m.fighters) {
      const px = f.x, py = f.y;
      f.cool -= dt; f.shield = Math.max(0, f.shield - dt);
      if (f.dead) {
        if ((f.dead -= dt) <= 0) { place(f); m.events.push({ t: "spawn", id: f.id }); }
        continue;
      }
      if (f.bot) botThink(f, dt);
      else {
        // Humans move themselves (their screen shouldn't wait for the server), but
        // never faster than the walk speed allows, into a wall or through one.
        f.budget = Math.min(1.2, f.budget + VS.MOVE * dt * 1.3);
        const h = human[f.id];
        if (h) {
          const x = +h.x, y = +h.y, d = Math.hypot(x - f.x, y - f.y);
          if (Number.isFinite(x) && Number.isFinite(y) && d <= f.budget + 0.02 && !solid(x, y) && sight(f.x, f.y, x, y)) { f.x = x; f.y = y; f.budget -= d; }
          else if (d > 0.001) { f.fix = true; }
          if (Number.isFinite(+h.a)) f.a = +h.a;
          const aim = Number.isFinite(+h.aim) ? +h.aim : f.a;
          if (h.fire) fire(f, Math.cos(aim), Math.sin(aim));
        }
      }
      f.vx = (f.x - px) / dt; f.vy = (f.y - py) / dt;
      for (const p of pickups) {
        if (p.back > 0 || Math.hypot(p.x - f.x, p.y - f.y) > 0.5) continue;
        if (p.kind === "health") { if (f.hp >= VS.HP) continue; f.hp = Math.min(VS.HP, f.hp + (p.big ? 50 : 25)); }
        else { const cap = VS.AMMO_MAX + VS.CLIP_BONUS[f.clip | 0]; if (f.ammo >= cap) continue; f.ammo = Math.min(cap, f.ammo + (p.big ? 40 : 15)); }
        p.back = VS.PICKUP_BACK;
        m.events.push({ t: "pickup", id: f.id, kind: p.kind });
      }
    }
    for (const p of pickups) if (p.back > 0) p.back -= dt;
    for (let i = m.shots.length - 1; i >= 0; i--) {
      const s = m.shots[i];
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      let gone = s.life <= 0 || solid(s.x, s.y);
      for (const f of m.fighters) {
        if (gone || f.dead || f.id === s.by || Math.hypot(f.x - s.x, f.y - s.y) > VS.HIT_R) continue;
        gone = true;
        if (f.shield > 0) continue; // just respawned
        f.hp -= VS.DMG;
        if (f.brain && !f.brain.target && !f.brain.heard) { f.brain.heard = { x: s.x - s.vx * 0.3, y: s.y - s.vy * 0.3 }; f.brain.heardT = 0.45 - 0.15 * f.skill; }
        m.events.push({ t: "hit", id: f.id, by: s.by, fx: s.x - s.vx * 0.1, fy: s.y - s.vy * 0.1 });
        if (f.hp <= 0) {
          f.hp = 0; f.dead = VS.RESPAWN; f.deaths++;
          const k = m.fighters.find((o) => o.id === s.by);
          if (k) k.kills++;
          m.events.push({ t: "kill", id: f.id, by: s.by });
          if (k && k.kills >= VS.KILLS_TO_WIN) end();
        }
      }
      if (gone) m.shots.splice(i, 1);
    }
    if (!m.over && m.time >= VS.TIME) end();
    return m.events;
  };

  // What every screen needs 20 times a second (numbers only, rounded).
  const r2 = (v) => Math.round(v * 100) / 100;
  m.snapshot = () => ({
    tm: r2(m.time),
    f: m.fighters.map((f) => [f.id, r2(f.x), r2(f.y), r2(f.a), Math.max(0, Math.round(f.hp)), f.dead > 0 ? 1 : 0, f.shield > 0 ? 1 : 0, f.kills, f.deaths]),
    s: m.shots.map((s) => [r2(s.x), r2(s.y), r2(s.vx), r2(s.vy), s.by]),
    p: pickups.map((p) => (p.back > 0 ? 0 : 1)).join(""),
  });
  m.standings = () => [...m.fighters].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.joinedAt - b.joinedAt);
  function end() {
    m.over = true;
    m.winner = m.standings()[0]?.id ?? null;
    m.events.push({ t: "over", winner: m.winner });
  }
  return m;
}

// Bananas for a finished match (paid by the server to phones only, once online):
// 25 for a win, 2 a kill, half when everyone else was a bot, 100 a day at most.
export const BANANAS = { WIN: 25, KILL: 2, BOTS_ONLY: 0.5, DAILY_MAX: 100 };
export function matchBananas(m, id) {
  const f = m.fighters.find((x) => x.id === id);
  if (!f) return 0;
  const raw = (m.winner === id ? BANANAS.WIN : 0) + f.kills * BANANAS.KILL;
  const humans = m.fighters.filter((x) => !x.bot).length;
  return Math.round(raw * (humans > 1 ? 1 : BANANAS.BOTS_ONLY));
}
