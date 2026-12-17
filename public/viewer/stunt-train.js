// StuntMonke training (2026-12-16, Ashman: "training first, you can skip it"). Each lesson says
// what to do, checks the game's events, and some put a ramp in front of you. N skips a lesson.
const SMALL = [{ dx: 45, len: 3, h: 0.9, kind: "kick" }];
const MID = [{ dx: 50, len: 3.5, h: 1.3, kind: "kick" }, { dx: 55, len: 16, h: 1.3, kind: "hill" }];
const BIG = [{ dx: 70, len: 5.5, h: 3, kind: "kick" }, { dx: 78, len: 30, h: 3, kind: "hill" }];
const bankOf = (e, kind) => e.type === "bank" && e.kind === kind;
const landedMove = (e, ...ids) => e.type === "bank" && e.moves.some((m) => ids.includes(m));

export const LESSONS = [
  { title: "Ride", tip: "Hold → to go. Get up to 15 mph.", check: (e, r) => r.v * 2.237 >= 15 },
  { title: "Pop a wheelie", tip: "While riding, press Space (or hold ↑) to lift the front wheel. Land it to bank the points.", check: (e) => bankOf(e, "wheelie") },
  { title: "Hold the wheelie", tip: "Wheelie for 20 m. Feather the gas to stay up, tap ← (back brake) if it goes too high.", check: (e) => bankOf(e, "wheelie") && e.dist >= 20 },
  { title: "Fast wheelie", tip: "Get above 25 mph, then wheelie for 30 m. Gas holds it up at any speed.", check: (e, r) => bankOf(e, "wheelie") && e.dist >= 30 && r.v * 2.237 >= 22 },
  { title: "Stoppie", tip: "Go fast, then hold ← to lift the back wheel. Let go a little to stay balanced.", check: (e) => bankOf(e, "stoppie") && e.dist >= 3 },
  { title: "Endo", tip: "Do a stoppie and ride it all the way to a stop on the front wheel.", check: (e) => landedMove(e, "endo") },
  { title: "Burnout", tip: "Stop, then hold → and ← together for a second. Smoke!", check: (e) => bankOf(e, "burnout") },
  { title: "Your first trick", tip: "In a wheelie, hold Z for a One-Hand Wave.", check: (e) => e.type === "trick" && e.id === "wave" },
  { title: "Combo", tip: "Two different tricks in one wheelie: Z, X, C, E, or hold A+S or D+S together. Harder tricks = more BananaPoints. A+S and D+S take both hands off — no gas!", check: (e) => e.type === "bank" && e.used.length >= 2 },
  { title: "Bunny hop", tip: "Hold ↓ and press Space to hop both wheels.", check: (e) => landedMove(e, "hop") },
  { title: "Ramp!", tip: "A ramp is coming. Hit it with speed and land on both wheels.", ramps: SMALL, check: (e) => bankOf(e, "air") && !e.moves.includes("hop") },
  { title: "Air trick", tip: "Off the ramp, hold a trick key in the air (E = Superman, A+S = No-Hander). Let go before you land!", ramps: MID, check: (e) => bankOf(e, "air") && e.used.length >= 1 },
  { title: "Tailwhip", tip: "Press W right after takeoff. The bike spins round under you — it must finish before you land.", ramps: MID, check: (e) => landedMove(e, "tailwhip", "bftw") },
  { title: "Backflip", tip: "Big ramp! In the air hold ↑ to flip back. Let go when the wheels come round to the ground.", ramps: BIG, check: (e) => landedMove(e, "backflip", "bftw") },
  { title: "The Monke trick", tip: "BACKFLIP-TAILWHIP: hold ↑ to flip and press W in the same jump. Bonus lesson — N skips it.", ramps: BIG, check: (e) => landedMove(e, "bftw") },
];
