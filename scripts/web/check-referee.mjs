#!/usr/bin/env node
// Tries to cheat the fair-play referee (scripts/referee) in every way we could think of, over real HTTP.
//   node scripts/web/check-referee.mjs
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createReferee, ODDS, SLOT_MS, LIMITS, networkOf } from "../referee/core.mjs";
import { GAMES } from "../referee/games.mjs";
import { createRider } from "../referee/rider.mjs";
import { startServer } from "../referee/server.mjs";
import { makeTrack, createRun, step, remount, DT } from "../../public/viewer/stunt-sim.js";
import { recorder } from "../../public/viewer/stunt-replay.js";
import { buildTrack, createRun as kartRun, launch, step as kartStep, autopilot, DT as KDT } from "../../public/viewer/racer-sim.js";
import { recorder as kartRecorder } from "../../public/viewer/racer-replay.js";

let bad = 0; const ok = (c, what) => { console.log(`${c ? "ok  " : "FAIL"} ${what}`); if (!c) bad++; };
const { publicKey, privateKey } = generateKeyPairSync("ed25519"), jwtKey = publicKey.export({ format: "jwk" }).x, ISS = "iss";
const b = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
let clock = Date.parse("2027-01-10T12:00:00Z");
const token = (sub, over = {}, key = privateKey) => { const s = `${b({ alg: "EdDSA" })}.${b({ iss: ISS, aud: "om-play", tier: "monke", sub, exp: clock / 1000 + 36000, ...over })}`; return `${s}.${sign(null, Buffer.from(s), key).toString("base64url")}`; };
const secret = "s".repeat(40), W = [clock - 864e5, clock + 864e5 * 30];
const make = (o = {}) => createReferee({ secret, jwtKey, jwtIssuer: ISS, window: W, now: () => clock, ride: async (g, r) => GAMES[g].replay(r), ...o });
/** Rides a dealt street like a player. aim: jump for #4151. */
function play(d, secs = 40, up = { ride: "banana" }) {
  const t = makeTrack("boulevard", d.seed); if (d.nth) t.hunt = { nth: d.nth };
  const r = createRun(t, up), rec = recorder({ map: "boulevard", seed: d.seed, hunt: d.nth ? { nth: d.nth } : null, upgrades: up });
  for (let i = 0; i < secs / DT && r.mode !== "crashed" && !r.caught; i++) step(r, rec.hold({ gas: 1, back: r.air && r.air.spin < 0.2 ? 0.3 : 0 }));
  return { rec: JSON.parse(JSON.stringify(rec.rec)), r };
}
const gid = "player-aaaa-0001", A = { game: "stunt", gid }, IP = "1.2.3.4";
const fresh = (ref, who = A, ip = IP) => { const d = ref.deal(who, ip), p = play(d, 8); clock += 9000; return { ...who, deal: d.deal, rec: p.rec, p, d }; };

{ // an honest run
  const ref = make(), x = fresh(ref), s = ref.submit(x, IP); await ref.work(); const o = ref.result(s.id);
  ok(s.ok && o.state === "checked" && o.pts === x.p.r.pts, `an honest run is accepted and scored by the referee (${o.pts} points)`);
  ok(ref.submit(x, IP).error === "already sent", "the same run sent twice counts once");
  const y = fresh(ref); y.pts = 999999; y.caught = true; const z = ref.submit(y, IP); await ref.work();
  ok(ref.result(z.id).pts === y.p.r.pts && !ref.result(z.id).caught, "a made-up score and catch are ignored");
  const c = fresh(ref); ok(ref.submit({ ...c, gid: "player-bbbb-0002" }, IP).error === "another player's run", "someone else's run is refused");
  ok(ref.submit({ ...c, rec: { ...c.rec, seed: 5 } }, IP).error === "not the run you were given", "a street of your own choosing is refused");
  ok(ref.submit({ ...c, rec: { ...c.rec, hunt: { nth: c.d.nth === 1 ? 2 : 1 } } }, IP).error === "not the run you were given", "putting #4151 into a run is refused");
  const [raw, sig] = c.deal.split("."), forged = JSON.parse(Buffer.from(raw, "base64url")); forged.n = 1;
  ok(ref.submit({ ...c, deal: `${b(forged)}.${sig}` }, IP).error === "bad deal", "an edited deal is refused");
  const q = ref.deal(A, IP), fast = play(q, 30); clock += 5000; ok(ref.submit({ ...A, deal: q.deal, rec: fast.rec }, IP).error === "faster than real time", "a run faster than real time is refused");
  const old = fresh(ref); clock += 2 * 3600e3; ok(ref.submit(old, IP).error === "run too old", "an old deal is refused");
}
{ // sightings
  const ref = make(); let seen = 0, same = true; const slots = 64;
  for (let i = 0; i < slots; i++) { const n = ref.deal(A, IP).nth; same &&= ref.deal(A, IP).nth === n && ref.deal({ ...A, gid: "another-id-00099" }, IP).nth === n; if (n) seen++; clock += SLOT_MS; }
  ok(seen >= slots / ODDS - 1 && seen <= slots / ODDS + 1, `#4151 shows up in ${seen} of ${slots} windows, once per 16 minutes`);
  ok(same, "restarting, or a new id on the same network, never rolls him again");
  ok(networkOf("2001:db8:1:2::9") === networkOf("2001:db8:1:2:ffff::1"), "one home network is one player on IPv6");
}
{ // sign-in
  const ref = make(), other = generateKeyPairSync("ed25519").privateKey, holder = (t) => { const d = ref.deal({ game: "stunt", gid, token: t }, IP); return JSON.parse(Buffer.from(d.deal.split(".")[0], "base64url")).p; }, guest = holder(undefined);
  ok(holder(token("wallet1")) !== guest && holder(token("wallet1")) !== holder(token("wallet2")), "a holder is recognised from the signed sign-in alone");
  ok([token("wallet1", {}, other), token("wallet1", { exp: 1 }), token("wallet1", { tier: "genesis" }), token("wallet1", { aud: "xmtp" }), token("wallet1", { aud: "om-trading" }), token("wallet1", { iss: "x" }), "a.b.c", 5].every((t) => holder(t) === guest), "forged, expired, non-monke, other sign-ins and junk are not holders");
  const T = token("wallet1", { exp: clock / 1000 + 5 }), w = { ...A, token: T }, x = fresh(ref, w), sent = ref.submit(x, "9.9.9.9"); await ref.work();   // on mobile data by now, pass ended mid-run
  ok(sent.ok && ref.result(sent.id).holder === 1, "a pass that ends during the run still counts, from any network");
  ok(ref.submit({ ...fresh(ref, { ...A, token: token("wallet1") }), token: undefined }, IP).error === "another player's run" && ref.submit({ ...fresh(ref), token: token("wallet1") }, IP).error === "another player's run", "a run can't move between a holder and a guest");
  ok(holder(token("wallet1")) === ref.playerOf("wallet1"), "the owner can look up which player a wallet is");
}
{ // catches: real ones, kept for review, capped per day
  /** A rider who holds a no-crash trick on the big ramps, which is what reaches him. */
  const hunter = (d) => {
    const up = { ride: "banana" }, t = makeTrack("boulevard", d.seed); t.hunt = { nth: d.nth };
    let r = createRun(t, up), wait = 0; const rec = recorder({ map: "boulevard", seed: d.seed, hunt: { nth: d.nth }, upgrades: up });
    for (let i = 0; i < 150 / DT && !r.caught; i++) {
      step(r, rec.hold({ gas: 1, tricks: r.air && !r.air.hop && r.air.t < 0.45 && t.ramps.some((p) => p.h >= 3 && p.kind === "kick" && r.air.cx > p.x && r.air.cx - p.x < 90) ? { feetend: 1 } : {} }));
      if (r.mode === "crashed") { if (r.crash.deadly) break; if (++wait > 170) { rec.mark("mount", up); r = remount(r, up); wait = 0; } }
    }
    return { rec: JSON.parse(JSON.stringify(rec.rec)), r };
  };
  const day = Date.parse("2027-01-10T00:01:00Z"); clock = day;
  const ref = make(); let sent = 0, caught = 0, counted = 0, wrong = 0;
  while (caught <= LIMITS.catchesPerDay && clock < day + 23 * 3600e3) {
    const d = ref.deal(A, IP); if (!d.nth) { clock += SLOT_MS; continue; }
    const p = hunter(d); clock += SLOT_MS + 40_000; const s = ref.submit({ ...A, deal: d.deal, rec: p.rec }, IP); if (!s.ok) { console.log("  not taken:", s.error); break; }
    await ref.work(); const o = ref.result(s.id); sent++; wrong += !!o.caught !== !!p.r.caught; caught += o.caught; counted += o.counts;
  }
  ok(caught > LIMITS.catchesPerDay && !wrong, `real catches are confirmed by the replay (${caught} in ${sent} runs, ${wrong} disagreements)`);
  ok(counted === LIMITS.catchesPerDay, `at most ${LIMITS.catchesPerDay} catches a day count (${counted} of ${caught})`);
  { // restarting in the same window: he is one sighting, on the server too
    const r2 = make(); let d; for (clock = day; !(d = r2.deal(A, IP)).nth; clock += SLOT_MS); clock = Math.floor(clock / SLOT_MS) * SLOT_MS + 1000;
    const deals = [r2.deal(A, IP), r2.deal(A, IP)], runs = deals.map(hunter); clock += SLOT_MS + 40_000;
    const out = []; for (let i = 0; i < 2; i++) { const s = r2.submit({ ...A, deal: deals[i].deal, rec: runs[i].rec }, IP); await r2.work(); out.push(r2.result(s.id)); }
    ok(out.every((o) => o.caught) && out[0].counts === 1 && out[1].counts === 0, "two catches in one window count once");
    let q; while (!(q = r2.deal(A, IP)).nth) clock += SLOT_MS;
    const plain = play({ ...q, nth: null }, 5); clock += 9000; ok(r2.submit({ ...A, deal: q.deal, rec: plain.rec }, IP).ok, "a restart without him is an honest run");
  }
  const list = ref.review(); ok(list.length === counted && list.every((x) => GAMES.stunt.replay(ref.recording(x.id)).caught), "every counted catch is kept for the owner to watch");
}
{ // junk
  const ref = make(), d = ref.deal(A, IP), base = play(d, 3).rec; clock += 60_000; let crash = 0, taken = 0;
  const junk = [null, 5, [], {}, { ...base, map: "__proto__" }, { ...base, map: "constructor" }, { ...base, up: { ride: "toString" } }, { ...base, up: null }, { ...base, keys: [1] }, { ...base, keys: [] }, { ...base, keys: [-5, 1] }, { ...base, keys: [1e9, 1] }, { ...base, keys: [1.5, 1] },
    { ...base, keys: [NaN, 1] }, { ...base, keys: ["9", 1] }, { ...base, marks: [[5]] }, { ...base, marks: [null] }, { ...base, marks: [[9e9, "mount", {}]] }, { ...base, marks: [[1, "win", {}]] }, { ...base, up: { motor: 1e9 } }, { ...base, hunt: { nth: 99 } }, { ...base, keys: Array(70000).fill(1) }];
  for (const rec of junk) try { if (ref.submit({ ...A, deal: d.deal, rec }, IP).ok) taken++; } catch (e) { crash++; console.log("  threw:", e.message); }
  ok(!crash && !taken, `${junk.length} broken recordings are refused without an error`);
  ok(ref.submit(null, IP).error && ref.submit({ deal: {} }, IP).error && ref.deal(null, IP).error, "junk requests are refused");
  const off = make({ window: null }); ok(off.deal(A, IP).on === false, "outside the campaign it deals nothing");
  const t = make({ window: null, testKeySha: createHash("sha256").update("k1").digest("hex") }), td = t.deal({ ...A, k: "k1" }, IP); ok(td.test && t.deal({ ...A, k: "k2" }, IP).on === false, "the test key works only with the right key");
  ok([1, 2, 3, 4].every(() => t.deal({ ...A, k: "k1", every: true }, IP).nth === 1), "the test key can ask for him in every run, over the first big ramp");
  const live = make(); let n = 0; for (let i = 0; i < 9; i++) { n += !!live.deal({ ...A, every: true }, IP).nth; clock += SLOT_MS; } ok(n <= 2, "nobody else can");
}
{ // limits
  const ref = make(); let n = 0; for (let i = 0; i < 40; i++) if (ref.deal({ ...A, gid: `flood-player-${i}` }, IP).on) n++; ok(n === LIMITS.dealsPerNetMin, `one network gets ${n} deals a minute`);
  clock += 61_000; let kept = 0; for (let i = 0; i < 10; i++) { const x = fresh(ref); if (ref.submit(x, IP).ok) kept++; } ok(kept === LIMITS.waitingPerPlayer, `one player can only have ${kept} runs waiting`);
}
{ // scripts are marked, never refused
  const mk = (keys) => GAMES.stunt.signs({ keys }); let s = 3; const r = () => (s = (s * 7919 + 13) % 997) / 997;
  ok(mk(Array.from({ length: 400 }, (_, i) => (i % 2 ? i % 16 : 4))).length > 0, "a robot's steady clock is marked for review");
  ok(mk(Array.from({ length: 200 }, (_, i) => (i % 2 ? i % 16 : 8 + Math.floor(r() * 90)))).length === 0, "ordinary riding is not marked");
}
{ // a run built to hang only loses its own thread
  const slow = "data:text/javascript," + encodeURIComponent("import { parentPort } from 'node:worker_threads'; parentPort.on('message', () => { for (;;); });");
  const R = createRider({ timeoutMs: 400, script: new URL(slow) }), o = await R.ride("stunt", {}); ok(o.error === "took too long to check", "a run that never ends is dropped"); await R.stop();
  const G = createRider(), p = play({ seed: 9, nth: null }, 5), a = await G.ride("stunt", p.rec); ok(a.pts === p.r.pts, "the helper thread gives the same result"); await G.stop();
}
{ // over HTTP
  const s = startServer({ FAIR_SECRET: secret, FAIR_WINDOW: "2020-01-01/2099-01-01" }, 0); await new Promise((r) => s.server.once("listening", r)); const base = `http://127.0.0.1:${s.server.address().port}`;
  const post = (path, body) => fetch(base + path, { method: "POST", body, headers: { Origin: "https://onlymonkes.app" } });
  const d = await (await post("/fair/deal", JSON.stringify(A))).json(), p = play(d, 1.5), r = await post("/fair/run", JSON.stringify({ ...A, deal: d.deal, rec: p.rec })), j = await r.json(); let o;
  for (let i = 0; i < 60 && o?.state !== "checked"; i++) { await new Promise((q) => setTimeout(q, 50)); o = await (await fetch(`${base}/fair/run?id=${j.id}`)).json(); }
  ok(j.ok && o.state === "checked" && r.headers.get("access-control-allow-origin") === "https://onlymonkes.app", "dealt, sent and checked over HTTP");
  ok((await post("/fair/run", "{")).status === 400 && (await fetch(`${base}/fair/review`)).status === 404 && (await fetch(`${base}/fair/run?id=x`)).status === 404, "bad requests are refused and the review pile isn't on the internet");
  const big = await post("/fair/run", "x".repeat(LIMITS.bodyChars + 10)).then((x) => x.status, () => 413); ok(big === 413, "an oversized upload is cut off"); await s.stop();
}
/** A whole kart race: skill = how well the driver takes the bends. */
const T24 = buildTrack("cup-2024");
function drive(skill = 1, boost = 0.8, grid = 200) {
  const r = kartRun(T24), rec = kartRecorder("cup-2024"); let ms = null;
  for (let i = 0; i < grid; i++) kartStep(r, rec.idle());
  launch(r, rec.boost(boost));
  for (let i = 0; i < 60_000 && ms === null; i++) for (const e of kartStep(r, rec.hold(autopilot(r, 9, skill)))) if (e.type === "finish") ms = e.ms;
  return { rec: JSON.parse(JSON.stringify(rec.rec)), ms };
}
{ // MonkeKart
  const ref = make(), who = { game: "kart", gid }, slow = drive(0.8), fast = drive(1), secs = (x) => GAMES.kart.secs(x.rec) * 1000;
  const race = async (x, extra = 500, over = {}) => { const d = ref.deal(who, IP); clock += secs(x) + extra; const s = ref.submit({ ...who, deal: d.deal, rec: x.rec, ...over }, IP); await ref.work(); return { d, s, o: s.ok ? ref.result(s.id) : null }; };
  const a = await race(slow); ok(a.d.nth === null && a.o.state === "checked" && a.o.ms === slow.ms && a.o.counts === 1, `a kart race gets its real time (${a.o.ms / 1000} s)`);
  const c = await race(fast); ok(c.o.ms === fast.ms && fast.ms < slow.ms && c.o.counts === 1 && ref.result(a.s.id).counts === 0, "a faster race replaces the player's best");
  const e = await race(slow); ok(e.o.counts === 0 && ref.recording(e.s.id) === null && ref.recording(a.s.id) === null && ref.recording(c.s.id), "only the best race keeps its recording");
  const board = ref.times("cup-2024"); ok(board.length === 1 && board[0].ms === fast.ms && !board[0].signs && ref.review().length === 0, "the race list is separate from the #4151 pile");
  clock += 3_600_000; const again = await race(fast), top = ref.times("cup-2024"); ok(again.o.counts === 0 && top.length === 1 && top[0].id === c.s.id, "sending the same race again gains nothing");
  const thief = { game: "kart", gid: "player-bbbb-0002" }, td = ref.deal(thief, IP); clock += secs(fast) + 500; const ts = ref.submit({ ...thief, deal: td.deal, rec: fast.rec }, IP); await ref.work(); ok(/same key presses/.test(ref.times("cup-2024").find((x) => x.id === ts.id)?.signs), "someone else's race sent as your own is marked for review");
  const lie = await race(slow, 500, { ms: 1000, laps: [1, 1, 1] }); ok(lie.o.ms === slow.ms, "a time sent along with a race is never read");
  const early = ref.deal(who, IP); clock += secs(fast) - 5000; ok(ref.submit({ ...who, deal: early.deal, rec: fast.rec }, IP).error === "faster than real time", "a kart race can't be faster than the clock");
  ok(GAMES.kart.signs(fast.rec, secs(fast) + 1000).length === 0 && GAMES.kart.signs(fast.rec, secs(fast) * 1.5).length === 1, "slow motion is marked for review");
  const R = fast.rec, n = R.keys.length, bads = [{ ...R, course: "2026-12-30" }, { ...R, course: "__proto__" }, { ...R, grid: 9999 }, { ...R, grid: -1 }, { ...R, boost: [0, 500] }, { ...R, boost: [5000, 100] }, { ...R, boost: 7 }, { ...R, keys: [] }, { ...R, keys: [1, 255] }, { ...R, keys: [1, 4096] }, { ...R, keys: [1.5, 100] }, { ...R, keys: Array(200_002).fill(1) }, { ...R, keys: [90_000, 356] }, null];
  ok(bads.every((x) => typeof GAMES.kart.check(x) === "string"), "malformed races are refused before any driving");
  ok(GAMES.kart.replay({ ...R, keys: R.keys.slice(0, n - 40) }).error === "didn't finish" && GAMES.kart.replay({ ...R, keys: [...R.keys, 500, 356] }).error === "goes on after the finish" && GAMES.kart.replay({ ...R, rv: 1 }).error === "old game version", "a cut, padded or old race has no time");
  const st = ref.deal(A, IP); clock += 200_000; ok(ref.submit({ ...A, deal: st.deal, rec: fast.rec }, IP).error === "bad recording", "a kart race can't use a StuntMonke deal");
  const h = createHash("sha256"); for (const [s, q, g] of [[1, 1, 252], [0.7, 0, 0], [0.9, 0.5, 120]]) { const x = drive(s, q, g), o = GAMES.kart.replay(x.rec); if (o.ms !== x.ms) ok(false, `replay ${o.ms ?? o.error} but drove ${x.ms}`); h.update(JSON.stringify(o)); }
  const got = h.digest("hex").slice(0, 16); ok(got === "ccf3e786831b8155", `kart times are identical on every engine (${got})`);
}
{ // a file from before MonkeKart keeps working
  const { DatabaseSync } = await import("node:sqlite"), fs = await import("node:fs"), os = await import("node:os"), file = `${fs.mkdtempSync(os.tmpdir() + "/ref-")}/old.db`, old = new DatabaseSync(file);
  old.exec("CREATE TABLE runs (id TEXT PRIMARY KEY, game TEXT NOT NULL, player TEXT NOT NULL, net TEXT NOT NULL, holder INTEGER NOT NULL, test INTEGER NOT NULL, dealt INTEGER NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, why TEXT, pts REAL, secs REAL, caught INTEGER, counts INTEGER NOT NULL DEFAULT 0, signs TEXT, same TEXT, rec BLOB); INSERT INTO runs (id,game,player,net,holder,test,dealt,at,state,pts,counts) VALUES ('old1','stunt','p','n',0,0,1,1,'checked',5,1)"); old.close();
  const ref = make({ file }); ok(ref.result("old1").pts === 5 && ref.review().length === 1 && ref.times("cup-2024").length === 0, "the runs already stored survive the update"); ref.close(); make({ file }).close();
}
{ // the same bits everywhere: these results were made on Chrome's engine and must never change without a version bump
  const h = createHash("sha256"); for (let i = 0; i < 12; i++) { const o = GAMES.stunt.replay(play({ seed: 70 + i, nth: 1 + (i % 3) }, 40).rec); h.update(JSON.stringify(o)); }
  const got = h.digest("hex").slice(0, 16); ok(got === "bc55f88d5ec88860", `results are identical on every engine (${got})`);
}
console.log(bad ? `\n${bad} referee checks failed` : "\nall referee checks passed"); process.exit(bad ? 1 : 0);
