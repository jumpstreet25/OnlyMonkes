/**
 * Monke KO opponents. Each one is a monke (its 16×16 art is the head) with a fixed attack pattern,
 * so a fight is learnable and the same for everyone (fair boards later).
 *
 * Pattern steps, played in order and looped:
 *   { wait: ticks }                      guard up, waiting (punches into the guard are blocked)
 *   { atk: "jab"|"hook"|"upper", side: "L"|"R", tell: ticks }
 *        tell = wind-up before the hit lands (60 ticks = 1 s). side = the side of YOUR screen it comes from.
 *   { taunt: ticks }                     arms down: free hits, each one charges Banana Power
 * phase2 replaces the pattern after the first knockdown.
 *
 * How to avoid (box-sim.js): jab: dodge either way or duck · hook from a side: duck or dodge away
 * from it · uppercut: dodge left or right only, can't be blocked. Jabs and hooks can be blocked.
 *
 * Roster plan (M3, crypto archetypes, owner 2026-12-12): Rookie Rugrat (tutorial) → Paper Hands →
 * The Rug Puller → Gas Fee → Pump & Dump → The Whale → Bear Market → AI Agent #9385.
 */
export const FOES = {
  rookie: {
    id: "rookie",
    name: "Rookie Rugrat",
    n: 1234, // the monke whose art is its head
    alt: 2500, // used instead when the player is that same monke
    hp: 60,
    gloves: "#d23a3a",
    shorts: "#3a4bd2",
    pattern: [
      { wait: 70 },
      { atk: "jab", side: "L", tell: 62 },
      { wait: 50 },
      { atk: "jab", side: "R", tell: 62 },
      { wait: 60 },
      { taunt: 70 },
      { wait: 40 },
      { atk: "hook", side: "L", tell: 66 },
      { wait: 60 },
      { atk: "hook", side: "R", tell: 66 },
      { wait: 70 },
      { atk: "upper", side: "L", tell: 72 },
      { wait: 50 },
    ],
    phase2: [
      { wait: 50 },
      { atk: "jab", side: "L", tell: 54 },
      { wait: 20 },
      { atk: "jab", side: "R", tell: 54 },
      { wait: 50 },
      { atk: "hook", side: "R", tell: 58 },
      { wait: 40 },
      { taunt: 55 },
      { wait: 30 },
      { atk: "upper", side: "R", tell: 64 },
      { wait: 40 },
      { atk: "hook", side: "L", tell: 58 },
      { wait: 50 },
    ],
  },
};
