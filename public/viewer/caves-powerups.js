// MonkeCaves power-ups (v16, 2026-12-12, owner: "power-ups in secrets and harder caves").
// One in a secret closet of every cave; caves 6–10 also hide a second closet one and put one out on
// the main route. Part of the rules (caves-sim.js reads it): any change here bumps CAVES_VERSION.
// Spots are [x, y, kind] map cells, keyed by level name so a cave keeps its spots if caves move.
export const POWERUPS = {
  rush: { name: "BANANA RUSH", desc: "Double fire rate · faster feet", ms: 10000, c: [255, 210, 63] },
  shield: { name: "DIAMOND HANDS", desc: "Nothing can hurt you", ms: 8000, c: [120, 220, 255] },
  strength: { name: "APE STRENGTH", desc: "Triple damage", ms: 10000, c: [255, 90, 70] },
  vision: { name: "MOON VISION", desc: "Every foe and secret on the map", ms: 0, c: [200, 140, 255] }, // ms 0: the rest of the cave
};
// Banana Rush: shots every 0.16 s instead of 0.32, walking 1.25× (at most 2.5 s saved a cave, well
// inside the 20% slack of the worker's MIN_MS floors).
export const RUSH_COOL = 0.16, RUSH_SPEED = 1.25, STRENGTH_HIT = 3;
// Picked by scripts on the level maps (2026-12-12): the far corner of a secret closet (one behind a
// sliding wall S or an eye-sealed wall U), or the free cell nearest 55% of the way along the
// shortest route from the start to the exit.
export const POWERUP_SPOTS = {
  "LOST TEMPLE": [[15, 1, "rush"]],
  "PAPER HANDS ALLEY": [[10, 10, "shield"]],
  "DATA CENTER": [[54, 20, "strength"]],
  "WALLED GARDEN": [[42, 32, "vision"]],
  "THE FEED": [[3, 48, "rush"]],
  "AD FACTORY": [[26, 4, "shield"], [3, 49, "strength"], [43, 40, "rush"]],
  "NOTIFICATION CENTER": [[58, 11, "strength"], [42, 34, "vision"], [43, 30, "shield"]],
  "THE CLOUD": [[44, 5, "rush"], [2, 47, "shield"], [44, 38, "strength"]],
  "THE BASEMENT": [[5, 18, "vision"], [26, 56, "strength"], [37, 50, "shield"]],
  "BIG TECH HQ": [[40, 5, "shield"], [12, 24, "strength"], [21, 24, "rush"]],
};
