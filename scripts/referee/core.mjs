/**
 * The fair-play referee (2026-12-30). Runs on our own server, so scoring costs no Cloudflare Worker calls, KV or D1.
 *
 *   deal()   hands a player a run: the street's seed and whether #4151 is in it, signed. Nothing is stored.
 *   submit() takes the finished run's recording. Cheap checks first (signature, same player, used once, not faster than
 *            real time, size, limits); then it waits in a line.
 *   work()   rides the next run again with the game's own rules. Only that result is ever kept. The phone's claimed
 *            score is not even read.
 *
 * What this stops: edited scores, made-up catches, picking the street, resending a run, someone else's run, speeding the
 * game up. What it can't stop: a bot that plays well in real time. Those runs are marked (games.mjs signs) and a
 * person watches the winning run before anything is given away.
 */
import { createHash, createHmac, createPublicKey, randomBytes, randomInt, timingSafeEqual, verify } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { GAMES } from "./games.mjs";

/** He is in exactly one two-minute window of every eight per player (once per 16 minutes). Same as stuntDeal.ts. */
export const ODDS = 8, SLOT_MS = 120_000, RAMPS = 3, DEAL_TTL_MS = 90 * 60_000;
export const LIMITS = { bodyChars: 400_000, waiting: 300, waitingPerPlayer: 3, runsPerHour: 30, runsPerNetHour: 120, dealsPerNetMin: 30, dealsPerPlayerMin: 12, catchesPerDay: 5, rows: 200_000, keepDays: 90 };
const DAY = 86_400_000, b64 = (b) => Buffer.from(b).toString("base64url"), sha = (s) => createHash("sha256").update(s).digest("hex");

/** One home network is one player: IPv4 as it is, IPv6 by its /64. */
export function networkOf(ip) {
  if (!ip.includes(":")) return ip;
  const [a, b = ""] = ip.toLowerCase().split("::"), head = a ? a.split(":") : [], tail = b ? b.split(":") : [];
  const full = ip.includes("::") ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/**
 * secret: this server's own key. jwtKey: the public half (base64url) of the key that signs our holder sign-ins, so a
 * holder is recognised without asking anyone. window: [from, to] in ms, or null = off. ride(game, rec): the replay.
 */
export function createReferee({ file = ":memory:", secret, jwtKey, jwtIssuer, window = null, testKeySha = null, ride, now = Date.now }) {
  if (!secret || secret.length < 32) throw new Error("referee: secret missing or too short");
  const pub = jwtKey ? createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: jwtKey }, format: "jwk" }) : null;
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, game TEXT NOT NULL, player TEXT NOT NULL, net TEXT NOT NULL, holder INTEGER NOT NULL, test INTEGER NOT NULL,
      dealt INTEGER NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, why TEXT, pts REAL, secs REAL, caught INTEGER, counts INTEGER NOT NULL DEFAULT 0, signs TEXT, same TEXT, rec BLOB);
    CREATE INDEX IF NOT EXISTS runs_state ON runs(state, at); CREATE INDEX IF NOT EXISTS runs_player ON runs(player, at); CREATE INDEX IF NOT EXISTS runs_same ON runs(same);`);
  const has = new Set(db.prepare("PRAGMA table_info(runs)").all().map((c) => c.name));   // added for MonkeKart
  for (const [c, type] of [["map", "TEXT"], ["ms", "INTEGER"]]) if (!has.has(c)) db.exec(`ALTER TABLE runs ADD COLUMN ${c} ${type}`);
  const mac = (s) => createHmac("sha256", secret).update(s).digest();
  const q = (sql) => db.prepare(sql), one = (sql, ...a) => q(sql).get(...a);

  const hits = new Map();
  /** In memory on purpose: a flood must not become disk writes. */
  function over(key, max, ms) {
    const t = now(); if (hits.size > 50_000) for (const [k, h] of hits) if (h.until <= t) hits.delete(k);
    if (hits.size > 100_000) return true;
    let h = hits.get(key); if (!h || h.until <= t) hits.set(key, (h = { n: 0, until: t + ms }));
    return ++h.n > max;
  }

  /** The wallet in a games pass (worker-actions fairPass.ts) that was live at that time, or null. No other sign-in counts. */
  function holderOf(token, at) {
    if (!pub || typeof token !== "string" || token.length > 2000) return null;
    const p = token.split("."); if (p.length !== 3) return null;
    try {
      const head = JSON.parse(Buffer.from(p[0], "base64url")), c = JSON.parse(Buffer.from(p[1], "base64url"));
      if (head.alg !== "EdDSA" || !verify(null, Buffer.from(`${p[0]}.${p[1]}`), pub, Buffer.from(p[2], "base64url"))) return null;
      return c.iss === jwtIssuer && c.aud === "om-play" && c.tier === "monke" && c.exp * 1000 > at && typeof c.sub === "string" ? c.sub : null;
    } catch { return null; }
  }
  /** Who is playing. Stored only as a keyed hash: no wallets and no addresses in the file. */
  function who({ token, gid, ip }, at = now()) {
    const wallet = holderOf(token, at), net = b64(mac(`net|${networkOf(ip)}`)).slice(0, 22);
    if (wallet) return { player: b64(mac(`w|${wallet}`)).slice(0, 22), net, holder: true };
    if (typeof gid !== "string" || !/^[A-Za-z0-9-]{12,64}$/.test(gid)) return null;
    return { player: b64(mac(`g|${gid}`)).slice(0, 22), net, holder: false };
  }
  /** Decided per player and window from the secret, so restarting never rolls him again. */
  function sighting(id, slot) {
    const m = mac(`sight|${id}|${Math.floor(slot / ODDS)}`);
    return m.readUInt32BE(0) % ODDS === slot % ODDS ? 1 + (m[4] % RAMPS) : null;
  }
  const open = (t) => !!window && t >= window[0] && t < window[1];

  function deal(body, ip) {
    const t = now(), test = !!testKeySha && typeof body?.k === "string" && body.k.length <= 64 && sha(body.k) === testKeySha;
    if (!test && !open(t)) return { on: false };
    if (!Object.hasOwn(GAMES, body?.game ?? "")) return { error: "unknown game", status: 400 };
    const p = who({ token: body.token, gid: body.gid, ip }); if (!p) return { error: "bad id", status: 400 };
    if (over(`dn|${p.net}`, LIMITS.dealsPerNetMin, 60_000) || over(`dp|${p.player}`, LIMITS.dealsPerPlayerMin, 60_000)) return { error: "slow down", status: 429 };
    const slot = Math.floor(t / SLOT_MS);
    const d = { i: b64(randomBytes(9)), g: body.game, s: randomInt(1_000_000_000), n: !GAMES[body.game].hunt ? null : test && body.every === true ? 1 /* the first big ramp: quick to try */ : sighting(`${test ? "test|" : ""}${p.holder ? p.player : p.net}`, slot), p: p.player, t, w: slot, ...(test ? { x: 1 } : {}) };
    const raw = b64(JSON.stringify(d));
    return { on: true, seed: d.s, nth: d.n, slot, deal: `${raw}.${b64(mac(`deal|${raw}`))}`, ...(test ? { test: true } : {}) };
  }
  function openDeal(s) {
    const m = typeof s === "string" && s.length < 700 ? /^([\w-]+)\.([\w-]+)$/.exec(s) : null; if (!m) return null;
    const a = mac(`deal|${m[1]}`), b = Buffer.from(m[2], "base64url");
    return a.length === b.length && timingSafeEqual(a, b) ? JSON.parse(Buffer.from(m[1], "base64url")) : null;
  }

  function submit(body, ip) {
    const t = now(), no = (error, status = 400) => ({ error, status });
    const d = openDeal(body?.deal); if (!d) return no("bad deal");
    const p = who({ token: body.token, gid: body.gid, ip }, d.t);   // the pass may end during the run
    if (!p || p.player !== d.p) return no("another player's run");
    const G = Object.hasOwn(GAMES, d.g) ? GAMES[d.g] : null; if (!G) return no("unknown game");
    if (t - d.t > DEAL_TTL_MS || t < d.t) return no("run too old");
    if (!d.x && !open(d.t)) return no("not open");
    const bad = G.check(body.rec); if (bad) return no(bad);
    if (!G.dealt(body.rec, d)) return no("not the run you were given");
    if (G.secs(body.rec) * 1000 > t - d.t + 2000) return no("faster than real time");
    if (one("SELECT 1 x FROM runs WHERE id=?", d.i)) return { ...no("already sent", 409), id: d.i };
    if (over(`rp|${p.player}`, LIMITS.runsPerHour, 3_600_000) || over(`rn|${p.net}`, LIMITS.runsPerNetHour, 3_600_000)) return no("slow down", 429);
    if (one("SELECT COUNT(*) n FROM runs WHERE state='waiting'").n >= LIMITS.waiting || one("SELECT COUNT(*) n FROM runs").n >= LIMITS.rows) return no("busy, try again", 503);
    if (one("SELECT COUNT(*) n FROM runs WHERE state='waiting' AND player=?", p.player).n >= LIMITS.waitingPerPlayer) return no("slow down", 429);
    // The same key presses on two different streets is a script, not a rider.
    const same = sha(JSON.stringify(body.rec.keys)).slice(0, 32), twin = body.rec.keys.length > 40 && one("SELECT 1 x FROM runs WHERE same=?", same);
    const signs = [...G.signs(body.rec, t - d.t), ...(twin ? ["same key presses as another run"] : [])];
    q("INSERT INTO runs (id,game,player,net,holder,test,dealt,at,state,signs,same,rec) VALUES (?,?,?,?,?,?,?,?,'waiting',?,?,?)")
      .run(d.i, d.g, p.player, p.net, +p.holder, d.x ? 1 : 0, d.t, t, signs.length ? signs.join("; ") : null, same, gzipSync(JSON.stringify(body.rec)));
    return { ok: true, id: d.i };
  }

  let busy = false;
  /** Rides the oldest waiting run. True when there was one. */
  async function work() {
    if (busy) return false;
    const r = one("SELECT * FROM runs WHERE state='waiting' ORDER BY at LIMIT 1"); if (!r) return false;
    busy = true;
    try {
      let o; try { o = await ride(r.game, JSON.parse(gunzipSync(r.rec))); } catch { o = { error: "could not be checked" }; }
      if (o.error) q("UPDATE runs SET state='refused', why=?, rec=NULL WHERE id=?").run(o.error, r.id);
      else if (GAMES[r.game].timed) {
        // Only a player's fastest race on a track counts, and only that one keeps its recording.
        const best = one("SELECT id, ms FROM runs WHERE counts=1 AND game=? AND test=? AND player=? AND map=?", r.game, r.test, r.player, o.map), wins = !best || o.ms < best.ms;
        if (wins && best) q("UPDATE runs SET counts=0, rec=NULL WHERE id=?").run(best.id);
        q("UPDATE runs SET state='checked', map=?, ms=?, secs=?, caught=0, counts=?, rec=? WHERE id=?").run(o.map, o.ms, o.secs, +wins, wins ? r.rec : null, r.id);
      } else {
        // A day's catches count up to a cap, per player and (for people who aren't signed in) per network.
        // And one per two-minute window: he was one sighting, however often the run was restarted.
        const used = (ms) => one(`SELECT COUNT(*) n FROM runs WHERE counts=1 AND test=? AND dealt>=? AND dealt<? AND ${r.holder ? "player" : "holder=0 AND net"}=?`, r.test, Math.floor(r.dealt / ms) * ms, (Math.floor(r.dealt / ms) + 1) * ms, r.holder ? r.player : r.net).n;
        const counts = o.caught && used(SLOT_MS) < 1 && used(DAY) < LIMITS.catchesPerDay ? 1 : 0;
        q("UPDATE runs SET state='checked', pts=?, secs=?, caught=?, counts=?, rec=? WHERE id=?").run(o.pts, o.secs, +o.caught, counts, o.caught ? r.rec : null, r.id);   // only catches keep their recording
      }
    } finally { busy = false; }
    return true;
  }

  const result = (id) => (typeof id === "string" && id.length < 32 && one("SELECT state, why, pts, secs, caught, counts, holder, ms FROM runs WHERE id=?", id)) || null;
  return {
    /** Which player in the pile a wallet is (owner only): the file itself holds no wallets. */
    playerOf: (wallet) => b64(mac(`w|${wallet}`)).slice(0, 22),
    deal, submit, work, result,
    /** Owner only (never routed to the internet): every catch that counts, runs with warning signs first. For a race: everyone's best time, fastest first. */
    review: (test = 0) => q("SELECT id, game, player, holder, dealt, at, pts, secs, signs FROM runs WHERE counts=1 AND ms IS NULL AND test=? ORDER BY signs IS NULL, at").all(test),
    times: (map, test = 0) => q("SELECT id, game, player, holder, at, ms, signs FROM runs WHERE counts=1 AND map=? AND test=? ORDER BY ms, at").all(map, test),
    recording: (id) => { const r = one("SELECT rec FROM runs WHERE id=?", id); return r?.rec ? JSON.parse(gunzipSync(r.rec)) : null; },
    status: () => ({ on: open(now()), waiting: one("SELECT COUNT(*) n FROM runs WHERE state='waiting'").n, checked: one("SELECT COUNT(*) n FROM runs WHERE state='checked'").n, refused: one("SELECT COUNT(*) n FROM runs WHERE state='refused'").n }),
    tidy: () => q("DELETE FROM runs WHERE at < ? AND counts=0").run(now() - LIMITS.keepDays * DAY).changes,
    close: () => db.close(),
  };
}
