// The owner's review pile, read on the server itself:  bun review.mjs [test]          every catch that counts
//                                                      bun review.mjs recording <id>  one run's recording, to watch it
//                                                      bun review.mjs player <wallet>  that holder's name in the list
//                                                      bun review.mjs times <track> [test]  best race of each player, fastest first
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
const [what, id] = process.argv.slice(2), db = new DatabaseSync(process.env.FAIR_DB, { readOnly: true });
if (what === "player") console.log(createHmac("sha256", process.env.FAIR_SECRET).update(`w|${id}`).digest("base64url").slice(0, 22));
else if (what === "times") for (const r of db.prepare("SELECT id, player, holder, at, ms, signs FROM runs WHERE counts=1 AND map=? AND test=? ORDER BY ms, at").all(id ?? "", process.argv[4] === "test" ? 1 : 0))
  console.log((r.ms / 1000).toFixed(3).padStart(8), r.id, r.holder ? "holder" : "guest ", r.player, new Date(r.at).toISOString().slice(0, 16), r.signs ? `⚠ ${r.signs}` : "");
else if (what === "recording") { const r = db.prepare("SELECT rec FROM runs WHERE id=?").get(id ?? ""); console.log(r?.rec ? gunzipSync(r.rec).toString() : "not found"); }
else for (const r of db.prepare("SELECT id, player, holder, at, pts, secs, signs FROM runs WHERE counts=1 AND ms IS NULL AND test=? ORDER BY signs IS NULL, at").all(what === "test" ? 1 : 0))
  console.log(new Date(r.at).toISOString().slice(0, 16), r.id, r.holder ? "holder" : "guest ", r.player, `${Math.round(r.secs)}s`, `${Math.round(r.pts)} pts`, r.signs ? `⚠ ${r.signs}` : "");
