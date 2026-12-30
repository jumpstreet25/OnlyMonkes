// The real leaderboard worker (worker-actions/src/caves.ts from a master checkout) running in memory for
// caves-try.mjs, so boards, bananas and the Crown finish can be tried before anything is deployed.
// Sign-in is the only part swapped out: every request is the one test player. Nothing leaves this machine.
import path from "node:path";
import { createRequire } from "node:module";
export async function loadWorker(dir) {
  const { build } = createRequire(path.join(dir, "worker-actions/package.json"))("esbuild");
  const src = path.join(dir, "worker-actions/src");
// Any other name these files export (card drawing, token minting) is never reached here: a do-nothing function.
  const rest = (own) => `module.exports = new Proxy({ ${own} }, { get: (o, k) => (k in o ? o[k] : k === "__esModule" ? undefined : () => null) });`;
  const stub = {
    webAuth: rest('holderClaimsFromToken: async () => ({ wallet: "test-player", tier: "monke" })'),
    livekitAuth: rest(""), index: rest(""),
    shareCard: rest("monkeImageForNumber: (n) => (n >= 1 && n <= 9999 ? String(n) : null)"),
  };
  const out = await build({
    entryPoints: [path.join(src, "caves.ts")], bundle: true, write: false, format: "esm", platform: "node", logLevel: "error",
    plugins: [{ name: "stub", setup(b) {
      b.onResolve({ filter: /^\.\/(webAuth|livekitAuth|shareCard|index)$/ }, (a) => ({ path: a.path.slice(2), namespace: "stub" }));
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stub[a.path], loader: "js" }));
    } }],
  });
  const m = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString("base64")}`);
  const kv = () => { const s = new Map(); return { get: async (k) => s.get(k) ?? null, put: async (k, v) => { s.set(k, v); }, delete: async (k) => { s.delete(k); }, list: async () => ({ keys: [], list_complete: true }) }; };
  const env = { CAVES_BOARD: "on", COMMUNITY_DATA: kv(), DEVICE_INTEGRITY: kv() };
  return (url, method, body) => m.handleCaves(new Request(`http://x${url}`, { method, ...(method === "POST" ? { body } : {}) }), env, new URL(url, "http://x").pathname);
}
