// Rides one run again on its own thread, so a run made to hang can be killed without touching the server.
import { parentPort } from "node:worker_threads";
import { GAMES } from "./games.mjs";
parentPort.on("message", ({ id, game, rec }) => {
  let out; try { out = GAMES[game].replay(rec); } catch { out = { error: "bad recording" }; }
  parentPort.postMessage({ id, out });
});
