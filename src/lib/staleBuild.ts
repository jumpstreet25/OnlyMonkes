/**
 * Web only: a tab left open across a deploy asks for code that no longer exists. site-router.ts answers
 * with a script that raises "om-stale-build" (builds without this file are reloaded outright).
 */
import { useSyncExternalStore } from "react";

export const STALE_EVENT = "om-stale-build";

const win = (): any => (typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : null);

/** Tell the stale-chunk script this build shows its own notice. Call once at startup. */
export function watchStaleBuild(): void {
  const w = win();
  if (w) w.__omStaleAware = 1;
}

/** Pure: the errors a missing code file produces. */
export function isStaleBuildError(message: string): boolean {
  return /Loading module .* failed|Requiring unknown module|AsyncRequireError|ChunkLoadError|dynamically imported module/i.test(message);
}

export function reloadPage(): void {
  win()?.location?.reload();
}

export function useStaleBuild(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const w = win();
      w?.addEventListener(STALE_EVENT, changed);
      return () => w?.removeEventListener(STALE_EVENT, changed);
    },
    () => !!win()?.__omStale,
    () => false,
  );
}
