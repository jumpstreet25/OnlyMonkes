/**
 * Remote config/ files from master (2026-11-28). Read from onlymonkes.app (R2 bucket
 * onlymonkes-config, published by scripts/config/publish-config.sh) first, GitHub raw only as a
 * fallback: the GitHub account was hidden from the public and every raw URL answered 404, so
 * phones silently fell back to their bundled copies (and the switch-day update banner could not
 * have been turned on).
 */
export const CONFIG_BASE = "https://onlymonkes.app/svc/config/";
export const GITHUB_CONFIG_BASE = "https://raw.githubusercontent.com/jumpstreet25/OnlyMonkes/master/config/";

/** `file` is relative to config/, e.g. "app-config.json". The caller's signal ends both tries. */
export async function fetchConfig(file: string, init?: RequestInit): Promise<Response> {
  const bust = `?t=${Date.now()}`;
  try {
    const res = await fetch(CONFIG_BASE + file + bust, init);
    if (res.ok) return res;
  } catch (e) {
    if (init?.signal?.aborted) throw e;
  }
  return fetch(GITHUB_CONFIG_BASE + file + bust, init);
}
