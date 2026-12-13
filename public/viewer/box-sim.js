/**
 * Monke KO rules (M0/M1 skeleton, 2026-12-12). Pure and deterministic: a fight is a function of its
 * seed and the actions fed in at each tick (60 per second), so it can be replayed and checked
 * (scripts/web/check-box.mjs) and, later, scored on a fair board. No DOM, no clock, no Math.random.
 *
 * You: HP 100, stamina 12. A punch into a guard costs 1 stamina, getting hit costs 3, every avoided
 * attack gives 1 back. At 0 you're gassed: no punches until you've avoided two attacks.
 * Counters (hitting an opponent who is open after a whiff, taunting, or early in a wind-up) charge
 * Banana Power; 3 charges = one big uppercut. Avoiding an attack in its last 8 ticks is a perfect
 * dodge: slow motion and a longer opening.
 * Knockdowns: you mash taps to get up before 10; 3 knockdowns in a round is a TKO. The opponent
 * stays down on its 3rd. After the last round it goes to points.
 * Golden token (v2, 2026-12-13): three counters in a row, each into an opening you made with a perfect
 * dodge, drop a golden token once per fight. Tap it (an input, so replays keep it) before it lands
 * for full Banana Power. Getting hit, blocking or a plain dodge breaks the streak.
 * Round length is a fight setting (roundSeconds, 30–90, default 60) recorded with the replay.
 * All numbers are first guesses, to tune by feel on a Seeker.
 */
import { FOES } from "./box-foes.js";

export const BOX_VERSION = 2;
export const TICK_MS = 1000 / 60;
export const ROUND_TICKS = 60 * 60;
export const ROUNDS = 3;
export const INTRO_TICKS = 90;
export const BREAK_TICKS = 150;
export const COUNT_EVERY = 48;
export const STAM_MAX = 12;
export const POWER_MAX = 3;
export const BUFFER_TICKS = 6;
export const PERFECT_TICKS = 8;
export const TOKEN_TICKS = 150; // 2.5 s to catch the golden token
export const TOKEN_STREAK = 3;

/** Your punches: s = wind-up ticks (cancellable into a dodge), a = active, r = recovery. */
export const PUNCH = {
  jab: { s: 5, a: 3, r: 9, dmg: 3, stop: 2 },
  hook: { s: 9, a: 3, r: 15, dmg: 6, stop: 4 },
  upper: { s: 12, a: 4, r: 24, dmg: 24, stop: 7 },
};
/** Dodge / duck: the move lasts `dur` ticks and avoids attacks landing from tick `from` to `to`. */
export const EVADE = { dur: 22, from: 1, to: 15 };
/** Opponent attacks: damage to you, hit-stop, recovery after landing / after being avoided. */
export const ATTACK = {
  jab: { dmg: 8, stop: 4, landRec: 22, openRec: 40 },
  hook: { dmg: 12, stop: 5, landRec: 24, openRec: 44 },
  upper: { dmg: 20, stop: 6, landRec: 28, openRec: 52 },
  rug: { dmg: 16, stop: 6, landRec: 30, openRec: 56 }, // The Rug Puller's low two-hand yank
};
/** Attacks a block can't stop. Uppercut: dodge. Rug pull (low, both hands): dodge — ducking walks into it. */
const UNBLOCKABLE = { upper: true, rug: true };
const HURT_TICKS = 14, ME_HURT_TICKS = 18, COMBO_MAX = 3, SHELL_TICKS = 40, PERFECT_BONUS = 20, SLOW_TICKS = 24, PANIC_TICKS = 28;
const PUMP_SPEEDUP = 6, MIN_TELL = 28, FOOLED_TICKS = 10; // 28 ticks ≈ 470 ms: never faster than the late-boss floor

export function createFight({ seed = 1, foe = "rookie", roundSeconds = 60 } = {}) {
  const def = FOES[foe];
  if (!def) throw new Error(`unknown foe ${foe}`);
  const roundTicks = Math.round(Math.max(30, Math.min(90, Number(roundSeconds) || 60)) * 60);
  return {
    v: BOX_VERSION, seed: seed >>> 0, foeId: foe, tick: 0, roundTicks, token: 0, tokenUsed: false,
    phase: "intro", phaseT: 0, round: 1, clock: roundTicks, count: 0,
    stop: 0, slow: 0, events: [], queue: [], log: [], result: null,
    me: { hp: 100, st: STAM_MAX, tired: false, avoids: 0, power: 0, act: "idle", t: 0, k: null, side: null, id: 0, hit: false, buf: null, blockHeld: false, downs: 0, roundDowns: 0, mash: 0, need: 0, dmg: 0, landed: 0, counters: 0, perfects: 0, streak: 0, tokens: 0 },
    foe: { def, hp: def.hp, act: "guard", t: 0, wait: 40, step: 0, atk: null, combo: 0, downs: 0, roundDowns: 0, dmg: 0, phase2: false, pumps: 0, quick: 0, perfectOpen: false },
    autoSeq: 0,
  };
}

/** Queue an action from the recogniser (box-input.js) or the autopilot; used on the next tick. */
export function input(f, act) { f.queue.push(act); }

const ev = (f, e) => f.events.push(e);
const free = (me) => me.act === "idle";

function startPunch(f, k, side, id) {
  const me = f.me;
  me.act = "punch"; me.t = 0; me.k = k; me.side = side; me.id = id ?? 0; me.hit = false; me.rec = PUNCH[k].r;
  ev(f, { e: "swing", k, side });
}
function startEvade(f, a, side) {
  const me = f.me;
  me.act = a; me.t = 0; me.side = side ?? null; me.k = null;
  ev(f, { e: a, side });
}

function handle(f, act, fromBuffer = false) {
  const me = f.me;
  if (f.phase === "mydown") { if (act.a === "punch" || act.a === "up") { me.mash++; ev(f, { e: "mash" }); } return; }
  if (f.phase !== "fight") return;
  if (act.a === "token") {
    if (f.token > 0) { f.token = 0; me.power = POWER_MAX; me.tokens++; ev(f, { e: "token-got" }); }
    return;
  }
  if (act.a === "block") {
    me.blockHeld = !!act.on;
    if (act.on) {
      if (me.act === "punch" && act.cancel != null && act.cancel === me.id && me.t < PUNCH[me.k].s) me.act = "idle";
      if (free(me)) { me.act = "block"; me.t = 0; ev(f, { e: "guard" }); }
    } else if (me.act === "block") { me.act = "idle"; me.t = 0; }
    return;
  }
  if (act.a === "dodge" || act.a === "duck") {
    const side = act.a === "dodge" ? act.side : null;
    if (me.act === "punch" && act.cancel != null && act.cancel === me.id && me.t < PUNCH[me.k].s) { startEvade(f, act.a, side); return; }
    if (free(me)) { startEvade(f, act.a, side); return; }
    if (!fromBuffer) me.buf = { act: { a: act.a, side: act.side }, ttl: BUFFER_TICKS };
    return;
  }
  if (act.a === "punch" || act.a === "power") {
    const k = act.a === "power" ? "upper" : act.k;
    if (k === "upper" && me.power < POWER_MAX) return;
    if (me.tired && k !== "upper") { if (!fromBuffer) ev(f, { e: "gassed" }); return; }
    if (free(me)) { if (k === "upper") me.power = 0; startPunch(f, k, act.side ?? "R", act.id); return; }
    if (!fromBuffer && me.act !== "block") me.buf = { act: { ...act }, ttl: BUFFER_TICKS };
  }
}

function nextStep(f) {
  const foe = f.foe;
  const pat = foe.phase2 ? foe.def.phase2 : foe.def.pattern;
  const s = pat[foe.step % pat.length];
  foe.step++;
  foe.t = 0; foe.combo = 0; foe.perfectOpen = false;
  if (s.wait != null) { foe.act = "guard"; foe.wait = s.wait; }
  else if (s.taunt != null) { foe.act = "taunt"; foe.wait = s.taunt; ev(f, { e: "taunt" }); }
  // A feint starts like the real wind-up but pulls back at 70% (Paper Hands). Punch him while he bluffs.
  else if (s.feint != null) { foe.act = "tell"; foe.atk = { k: s.feint, side: s.side, tell: s.tell, feint: true }; ev(f, { e: "tell", k: s.feint, side: s.side }); }
  // Pump & Dump: each pump (guard up, flexing) makes his next punches 6 ticks faster; the dump leaves him wide open.
  else if (s.pump != null) { foe.act = "pump"; foe.wait = s.pump; foe.pumps++; ev(f, { e: "pump", n: foe.pumps }); }
  else if (s.dump != null) { foe.act = "open"; foe.wait = s.dump; foe.pumps = 0; ev(f, { e: "dump" }); }
  else {
    const tell = Math.max(MIN_TELL, s.tell - PUMP_SPEEDUP * foe.pumps - (foe.quick || 0));
    foe.quick = 0;
    foe.act = "tell"; foe.atk = { k: s.atk, side: s.side, tell }; ev(f, { e: "tell", k: s.atk, side: s.side });
  }
}

function avoided(me, atk) {
  const inWin = me.t >= EVADE.from && me.t <= EVADE.to;
  if (me.act === "dodge" && inWin) {
    if (atk.k === "hook") return me.side !== atk.side;
    return true;
  }
  if (me.act === "duck" && inWin) return atk.k !== "upper" && atk.k !== "rug";
  return false;
}

function foeImpact(f) {
  const me = f.me, foe = f.foe, atk = foe.atk, A = ATTACK[atk.k];
  if (avoided(me, atk)) {
    const perfect = me.t <= PERFECT_TICKS;
    me.st = Math.min(STAM_MAX, me.st + (me.tired ? 2 : 1));
    if (me.tired && ++me.avoids >= 2) { me.tired = false; me.avoids = 0; ev(f, { e: "second-wind" }); }
    foe.act = "open"; foe.t = 0; foe.wait = A.openRec + (perfect ? PERFECT_BONUS : 0);
    if (perfect) { f.slow = SLOW_TICKS; me.perfects++; }
    foe.perfectOpen = perfect;
    if (!perfect) me.streak = 0;
    ev(f, { e: "avoid", k: atk.k, perfect });
    return;
  }
  me.streak = 0;
  if (me.act === "block" && !UNBLOCKABLE[atk.k]) {
    me.hp -= 1; me.st = Math.max(0, me.st - 1);
    if (me.st === 0 && !me.tired) { me.tired = true; me.avoids = 0; ev(f, { e: "gassed" }); }
    foe.act = "guard"; foe.t = 0; foe.wait = A.landRec;
    f.stop = 2;
    ev(f, { e: "block", who: "me", k: atk.k });
    if (me.hp <= 0) knockdown(f, "me");
    return;
  }
  me.hp -= A.dmg; foe.dmg += A.dmg;
  me.st = Math.max(0, me.st - 3);
  // The Rug Puller: a landed rug pull takes all your Banana Power; any other landed hit takes one.
  if (foe.def.steal && me.power > 0) { const took = atk.k === "rug" ? me.power : 1; me.power -= took; ev(f, { e: "steal", n: took }); }
  if (me.st === 0 && !me.tired) { me.tired = true; me.avoids = 0; ev(f, { e: "gassed" }); }
  me.act = "hurt"; me.t = 0; me.buf = null;
  foe.act = "guard"; foe.t = 0; foe.wait = A.landRec;
  f.stop = A.stop;
  ev(f, { e: "hit", who: "me", k: atk.k });
  if (me.hp <= 0) knockdown(f, "me");
}

function myImpact(f) {
  const me = f.me, foe = f.foe, P = PUNCH[me.k];
  let counter = false, lands = false;
  if (foe.act === "open" || foe.act === "taunt") { lands = true; counter = true; }
  else if (foe.act === "hurt") lands = true;
  else if (foe.act === "tell" && foe.t < foe.atk.tell * 0.6) { lands = true; counter = true; }
  if (!lands) {
    if (me.k === "upper") { ev(f, { e: "block", who: "foe", k: me.k }); f.stop = 2; return; }
    // Gas Fee: punching into his guard costs double stamina.
    me.st = Math.max(0, me.st - (foe.def.fee ? 2 : 1));
    if (foe.def.fee) ev(f, { e: "fee" });
    if (me.st === 0 && !me.tired) { me.tired = true; me.avoids = 0; ev(f, { e: "gassed" }); }
    f.stop = 1;
    ev(f, { e: "block", who: "foe", k: me.k });
    return;
  }
  // A landed punch recovers in a third of the time, so jabs chain into a staggered opponent (a combo).
  me.rec = Math.round(P.r / 3);
  const dmg = me.k === "upper" ? P.dmg : counter ? P.dmg * 2 : P.dmg;
  foe.hp -= dmg; me.dmg += dmg; me.landed++;
  if (counter && me.k !== "upper") { me.counters++; if (me.power < POWER_MAX) { me.power++; ev(f, { e: "power", n: me.power }); } }
  if (counter && foe.perfectOpen && me.k !== "upper") {
    foe.perfectOpen = false;
    if (++me.streak >= TOKEN_STREAK && !f.tokenUsed) { me.streak = 0; f.tokenUsed = true; f.token = TOKEN_TICKS; ev(f, { e: "token" }); }
  }
  f.stop = P.stop;
  ev(f, { e: "hit", who: "foe", k: me.k, counter });
  if (foe.hp <= 0) { knockdown(f, "foe"); return; }
  if (foe.act === "hurt") foe.combo++; else foe.combo = 1;
  // Paper Hands folds under pressure: a full combo makes him panic (guard down) instead of covering up.
  if (foe.combo >= COMBO_MAX && foe.def.panics) { foe.act = "open"; foe.t = 0; foe.wait = PANIC_TICKS; foe.combo = 0; ev(f, { e: "panic" }); }
  else if (foe.combo >= COMBO_MAX) { foe.act = "guard"; foe.t = 0; foe.wait = SHELL_TICKS; foe.combo = 0; ev(f, { e: "shell" }); }
  else { foe.act = "hurt"; foe.t = 0; foe.wait = HURT_TICKS; }
}

function knockdown(f, who) {
  f.phase = who === "me" ? "mydown" : "foedown";
  f.phaseT = 0; f.count = 0; f.stop = Math.max(f.stop, 8);
  const me = f.me, foe = f.foe;
  me.buf = null; me.act = "idle"; me.t = 0; me.blockHeld = false;
  if (who === "me") {
    me.downs++; me.roundDowns++; me.mash = 0; me.need = 8 + 6 * me.downs; me.hp = 0;
    ev(f, { e: "down", who });
    if (me.roundDowns >= 3) finish(f, false, "TKO");
  } else {
    foe.downs++; foe.roundDowns++; foe.hp = 0; foe.act = "down";
    ev(f, { e: "down", who });
    if (foe.roundDowns >= 3) finish(f, true, "TKO");
  }
}

function finish(f, win, how) {
  f.phase = "done"; f.phaseT = 0;
  f.result = { win, how, ticks: f.tick, round: f.round, hp: Math.max(0, f.me.hp), dealt: f.me.dmg, taken: f.foe.dmg, perfects: f.me.perfects, counters: f.me.counters, tokens: f.me.tokens };
  ev(f, { e: "end", win, how });
}

function endRound(f) {
  if (f.round >= ROUNDS) {
    const mine = f.me.dmg + 15 * f.foe.downs, theirs = f.foe.dmg + 15 * f.me.downs;
    finish(f, mine > theirs, mine === theirs ? "DRAW" : "DEC");
    return;
  }
  f.phase = "break"; f.phaseT = 0;
  ev(f, { e: "bell" });
}

function startRound(f) {
  const me = f.me, foe = f.foe;
  if (f.phase === "break") {
    f.round++;
    me.hp = Math.min(100, me.hp + 20); me.st = STAM_MAX; me.tired = false;
    foe.hp = Math.min(foe.def.hp, foe.hp + Math.round(foe.def.hp * 0.1));
    me.roundDowns = 0; foe.roundDowns = 0;
  }
  f.phase = "fight"; f.phaseT = 0; f.clock = f.roundTicks;
  me.act = me.blockHeld ? "block" : "idle"; me.t = 0; me.buf = null;
  foe.act = "guard"; foe.t = 0; foe.wait = 40;
  ev(f, { e: "bell", round: f.round });
}

/** Advance one tick (1/60 s). Events for sound/feel are in f.events until the next step. */
export function step(f) {
  f.events = [];
  f.tick++;
  if (f.phase === "done") return;
  if (f.slow > 0) f.slow--;
  if (f.stop > 0) { f.stop--; return; }
  const me = f.me, foe = f.foe;
  f.phaseT++;

  for (const act of f.queue) { f.log.push([f.tick, strip(act)]); handle(f, act); }
  f.queue.length = 0;
  if (f.phase === "fight" && f.token > 0 && --f.token === 0) ev(f, { e: "token-gone" });

  if (f.phase === "intro") { if (f.phaseT >= INTRO_TICKS) startRound(f); return; }
  if (f.phase === "break") { if (f.phaseT >= BREAK_TICKS) startRound(f); return; }
  if (f.phase === "mydown" || f.phase === "foedown") { countTick(f); return; }

  // ── fight ──
  if (me.buf) { if (free(me)) { const b = me.buf.act; me.buf = null; handle(f, b, true); } else if (--me.buf.ttl <= 0) me.buf = null; }
  if (free(me) && me.blockHeld) { me.act = "block"; me.t = 0; }
  me.t++;
  if (me.act === "punch") {
    const P = PUNCH[me.k];
    if (me.t === P.s && !me.hit) { me.hit = true; myImpact(f); if (f.phase !== "fight") return; }
    if (me.t >= P.s + P.a + me.rec) { me.act = "idle"; me.t = 0; }
  } else if ((me.act === "dodge" || me.act === "duck") && me.t >= EVADE.dur) { me.act = "idle"; me.t = 0; }
  else if (me.act === "hurt" && me.t >= ME_HURT_TICKS) { me.act = "idle"; me.t = 0; }

  foe.t++;
  if (foe.act === "tell") {
    if (foe.atk.feint && foe.t >= Math.round(foe.atk.tell * 0.7)) {
      // Fell for it (dodging or ducking at the fake)? His real punch comes 10 ticks sooner.
      const fooled = me.act === "dodge" || me.act === "duck";
      foe.act = "guard"; foe.t = 0; foe.wait = fooled ? 1 : 6; foe.quick = fooled ? FOOLED_TICKS : 0;
      ev(f, { e: "feint", fooled });
    }
    else if (foe.t >= foe.atk.tell) {
      if (foe.atk.feint) { foe.act = "guard"; foe.t = 0; foe.wait = 4; ev(f, { e: "feint" }); }
      else { foeImpact(f); if (f.phase !== "fight") return; }
    }
  } else if (foe.act === "guard" || foe.act === "open" || foe.act === "taunt" || foe.act === "hurt" || foe.act === "pump") {
    if (foe.t >= foe.wait) nextStep(f);
  }

  if (--f.clock <= 0) endRound(f);
}

function countTick(f) {
  const me = f.me, foe = f.foe;
  if (f.phaseT % COUNT_EVERY !== 0) return;
  f.count++;
  ev(f, { e: "count", n: f.count });
  if (f.phase === "mydown") {
    if (me.mash >= me.need && f.count < 10) {
      me.hp = Math.max(20, 50 - 10 * (me.downs - 1));
      ev(f, { e: "up", who: "me" });
      resume(f);
    } else if (f.count >= 10) finish(f, false, "KO");
  } else {
    if (foe.downs >= 3 || f.count >= 10) { finish(f, true, "KO"); return; }
    const upAt = foe.downs === 1 ? 4 : 7;
    if (f.count >= upAt) {
      foe.hp = Math.round(foe.def.hp * (foe.downs === 1 ? 0.6 : 0.4));
      foe.phase2 = true; foe.step = 0; foe.pumps = 0;
      ev(f, { e: "up", who: "foe" });
      resume(f);
    }
  }
}

function resume(f) {
  f.phase = "fight"; f.phaseT = 0;
  f.me.act = f.me.blockHeld ? "block" : "idle"; f.me.t = 0;
  f.foe.act = "guard"; f.foe.t = 0; f.foe.wait = 50;
}

function strip(act) {
  const o = { a: act.a };
  for (const k of ["k", "side", "id", "cancel", "on"]) if (act[k] != null) o[k] = act[k];
  return o;
}

/**
 * The autopilot (CI play-tests, ?auto): reads the fight and answers like a decent player —
 * avoids each attack 6 ticks before it lands (a perfect dodge), counters openings, mashes up.
 */
export function autopilot(f) {
  const me = f.me, foe = f.foe, out = [];
  if (f.phase === "mydown") { if (f.phaseT % 3 === 0) out.push({ a: "punch", k: "jab", side: "L", id: ++f.autoSeq }); return out; }
  if (f.phase !== "fight" || f.stop > 0) return out;
  if (f.token > 0 && f.token < TOKEN_TICKS - 30) out.push({ a: "token" });
  if (foe.act === "tell" && foe.atk.tell - foe.t === 6) {
    const { k, side } = foe.atk;
    if (k === "hook") out.push({ a: "duck" });
    else out.push({ a: "dodge", side: k === "upper" ? (side === "L" ? "R" : "L") : "L" });
    return out;
  }
  if (!free(me)) return out;
  const opening = foe.act === "open" || foe.act === "taunt" || foe.act === "hurt";
  if (opening && foe.wait - foe.t > 10) {
    if (me.power >= POWER_MAX && foe.act !== "hurt") out.push({ a: "power" });
    else if (!me.tired) out.push({ a: "punch", k: f.tick % 2 ? "hook" : "jab", side: f.tick % 4 < 2 ? "L" : "R", id: ++f.autoSeq });
  }
  return out;
}

/** A short fingerprint of the fight state, for replay checks. */
export function fightHash(f) {
  const s = [f.tick, f.phase, f.round, f.clock, f.me.hp, f.me.st, f.me.power, f.me.act, f.me.t, f.me.downs, f.me.dmg,
    f.foe.hp, f.foe.act, f.foe.t, f.foe.step, f.foe.downs, f.foe.dmg, f.token, f.me.streak, f.me.tokens, f.result ? `${f.result.win}${f.result.how}${f.result.ticks}` : ""].join("|");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

/** Replay a recorded log ([tick, action] pairs) from a fresh fight; returns the finished fight. */
export function replay({ seed, foe, log, roundSeconds, maxTicks = 60 * 60 * 6 }) {
  const f = createFight({ seed, foe, roundSeconds });
  let i = 0;
  while (f.phase !== "done" && f.tick < maxTicks) {
    while (i < log.length && log[i][0] === f.tick + 1) input(f, log[i++][1]);
    step(f);
  }
  return f;
}
