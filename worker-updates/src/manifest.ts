/** Pure helpers for the expo-updates v1 manifest response (tested in worker-updates/test). */

/** What the publish script stores: the exact manifest JSON text and its RSA-SHA256 signature (base64). */
export type StoredManifest = { body: string; signature: string; keyid?: string };

const RUNTIME_RE = /^[0-9]{1,3}(\.[0-9]{1,3}){0,2}$/;
const CHANNEL_RE = /^[a-z0-9][a-z0-9.-]{0,31}$/;
const SIG_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function parseManifestRequest(h: Headers): { runtime: string; channel: string } | { error: string } {
  const platform = h.get("expo-platform") ?? "";
  if (platform !== "android") return { error: "unsupported platform" };
  const runtime = h.get("expo-runtime-version") ?? "";
  if (!RUNTIME_RE.test(runtime)) return { error: "bad runtime version" };
  const channel = (h.get("expo-channel-name") ?? "production").toLowerCase();
  if (!CHANNEL_RE.test(channel)) return { error: "bad channel" };
  return { runtime, channel };
}

/**
 * multipart/mixed body with one "manifest" part. The part body is the stored text untouched —
 * the phone checks the signature over exactly these bytes.
 */
export function manifestResponseParts(stored: StoredManifest, boundary = `om-${crypto.randomUUID()}`): { body: string; contentType: string } {
  if (!SIG_RE.test(stored.signature)) throw new Error("stored signature is not base64");
  const keyid = /^[a-z0-9-]{1,32}$/.test(stored.keyid ?? "") ? stored.keyid : "main";
  const body =
    `--${boundary}\r\n` +
    `content-disposition: form-data; name="manifest"\r\n` +
    `content-type: application/json; charset=utf-8\r\n` +
    `expo-signature: sig="${stored.signature}", keyid="${keyid}"\r\n` +
    `\r\n` +
    `${stored.body}\r\n` +
    `--${boundary}--\r\n`;
  return { body, contentType: `multipart/mixed; boundary=${boundary}` };
}
