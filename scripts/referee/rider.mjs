// One helper thread that rides runs again. A run that takes too long loses its thread, never the server.
import { Worker } from "node:worker_threads";
export function createRider({ timeoutMs = 15_000, script = new URL("./ride.mjs", import.meta.url) } = {}) {
  let w = null, n = 0;
  const ride = (game, rec) => new Promise((resolve) => {
    w ??= new Worker(script); const mine = w, id = ++n;
    const end = (out, kill) => { clearTimeout(timer); mine.off("message", got); mine.off("error", died); if (kill) { mine.terminate(); if (w === mine) w = null; } resolve(out); };
    const got = (m) => { if (m.id === id) end(m.out); }, died = () => end({ error: "could not be checked" }, true);
    const timer = setTimeout(() => end({ error: "took too long to check" }, true), timeoutMs);
    mine.on("message", got); mine.on("error", died); mine.postMessage({ id, game, rec });
  });
  return { ride, stop: () => w?.terminate() };
}
