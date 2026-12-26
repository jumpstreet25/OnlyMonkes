/**
 * The app's own groups (Main Chat, MonkeTrades, Genesis Chat) have their own screens and must never
 * show up as group DMs. They are told apart by ID: Genesis Chat has few members and no matching name,
 * so the size and name checks let it through (2026-12-26).
 */
import type { AppRemoteConfig } from "@/lib/remoteConfig";

export function appGroupIds(...configs: (Partial<AppRemoteConfig> | null | undefined)[]): Set<string> {
  const ids = configs.flatMap((c) => [c?.globalGroupId, c?.botChannels?.trades, c?.genesisGroupId]);
  return new Set(ids.filter((id): id is string => !!id));
}
