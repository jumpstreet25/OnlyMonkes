/**
 * KV write logging (2026-12-22). The free plan allows 1,000 KV writes a day and the dashboard only
 * counts per namespace, so nobody could say which key was burning them (545 on Dec 21; the signals
 * throttle alone can't explain 138 in FRAME_ALERTS). `withKvWriteLog(env)` wraps every KV binding so
 * each put/delete logs one line `[kv-write] <BINDING> put <key shape>`; count them in Workers Logs.
 *
 * The key SHAPE is logged, never the key: any segment with a digit, an upper-case letter or more than
 * 20 characters (wallets, hashes, dates, nonces, ids) becomes `*`, so no address ends up in a log.
 */
const SAFE_SEGMENT = /^[a-z][a-z_-]{0,19}$/;

export function kvKeyShape(key: unknown): string {
  const parts = String(key).split(":").map((p) => (SAFE_SEGMENT.test(p) ? p : "*"));
  const out: string[] = [];
  for (const p of parts) if (!(p === "*" && out[out.length - 1] === "*")) out.push(p);
  return out.join(":").slice(0, 80);
}

type Kvish = { put: (...a: any[]) => any; delete: (...a: any[]) => any; get: (...a: any[]) => any };
const isKv = (v: unknown): v is Kvish =>
  !!v && typeof v === "object" && typeof (v as Kvish).put === "function" && typeof (v as Kvish).delete === "function" && typeof (v as Kvish).get === "function";

export function withKvWriteLog<E extends object>(env: E, log: (line: string) => void = (l) => console.log(l)): E {
  const wrapped = new Map<string, unknown>();
  return new Proxy(env, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || !isKv(v)) return v;
      let w = wrapped.get(prop);
      if (!w) {
        w = new Proxy(v, {
          get(kv, op, r) {
            const f = Reflect.get(kv, op, r);
            if (typeof f !== "function") return f;
            if (op !== "put" && op !== "delete") return f.bind(kv);
            return (key: unknown, ...rest: unknown[]) => {
              try { log(`[kv-write] ${prop} ${String(op)} ${kvKeyShape(key)}`); } catch { /* logging never breaks a write */ }
              return f.call(kv, key, ...rest);
            };
          },
        });
        wrapped.set(prop, w);
      }
      return w;
    },
  });
}
