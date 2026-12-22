/**
 * Profile-card backgrounds from MonkeCaves (2026-12-22): the last cave you beat is the card's
 * look until you beat the next one. A shop World, when equipped, wins. Themes follow the caves.
 */
export interface CaveWorld { name: string; colors: [string, string, string]; motif: string }

export const CAVE_WORLDS: Record<number, CaveWorld> = {
  1: { name: "Lost Temple", colors: ["#1d4a2a", "#2f7a3e", "#0e2a18"], motif: "🌿" },
  2: { name: "Paper Hands Alley", colors: ["#2b5a34", "#6b8f3a", "#14301c"], motif: "📄" },
  3: { name: "Data Center", colors: ["#0b2740", "#1a5d8f", "#08162a"], motif: "💾" },
  4: { name: "Walled Garden", colors: ["#2a4d2f", "#8fbf5a", "#17301c"], motif: "🌸" },
  5: { name: "The Feed", colors: ["#3a1f5c", "#7a3fb0", "#1c0f33"], motif: "❤️" },
  6: { name: "Ad Factory", colors: ["#4a3a10", "#b08a1c", "#2a2008"], motif: "📢" },
  7: { name: "Notification Center", colors: ["#5c1f2a", "#c2344a", "#2e0f16"], motif: "🔔" },
  8: { name: "The Cloud", colors: ["#2a5f8f", "#8fc8f0", "#15324f"], motif: "☁️" },
  9: { name: "The Basement", colors: ["#2a2a30", "#5a5a66", "#121216"], motif: "⚙️" },
  10: { name: "Big Tech HQ", colors: ["#0a0a12", "#2a2a3a", "#050508"], motif: "🏢" },
};

/** The world for the last cave beaten (0 = none yet), or null. */
export function caveWorldFor(max: unknown): { cave: number; world: CaveWorld } | null {
  if (!Number.isInteger(max)) return null;
  const cave = Math.min(10, max as number);
  const world = CAVE_WORLDS[cave];
  return world ? { cave, world } : null;
}
