// Monke KO opponents: original characters (not Saga Monkes), hand-drawn in the same pixel style as
// your fighter — one cell = one pixel of a 16-wide head, flat colours, one shadow step.
// Heads are rows of palette letters ("." = empty). Pure (no DOM).

export const CAST = {
  rugrat: {
    // Rookie Rugrat: a scrappy grey rat in a rookie's green tank top; pink ears, buck teeth, tail.
    palette: {
      G: [138, 136, 150], g: [104, 100, 118], L: [214, 204, 206], P: [240, 138, 168], p: [196, 92, 124],
      K: [26, 20, 32], W: [250, 250, 250],
    },
    head: [
      ".gg..........gg.",
      "gPPg........gPPg",
      "gPpgGGGGGGGGgpPg",
      ".ggGGGGGGGGGGgg.",
      "..GGGGGGGGGGGGg.",
      ".GGKKGGGGGGKKGg.",
      ".GGKWGGGGGGKWGg.",
      ".GGGGGLLLLGGGGg.",
      "..GGGLLPPLLGGg..",
      "..gGGLLLLLLGGg..",
      "...gGGLWWLGGg...",
      "....ggLWWLgg....",
      ".....gggggg.....",
    ],
    fur: [138, 136, 150],
    shirt: [46, 168, 92], // rookie green tank top
    trim: [240, 240, 240],
    shorts: [58, 75, 210],
    gloves: [210, 58, 58],
    tail: [240, 138, 168],
  },
};

/** Head rows as [r,g,b] | null, for the sprite renderer's art(). */
export function headRows(c) {
  return c.head.map((r) => [...r].map((ch) => (ch === "." ? null : c.palette[ch])));
}
/** A 16×16 portrait (head + shirt) for the HUD and title cards, same layout as a PFP. */
export function portraitRows(c) {
  const rows = headRows(c).map((r) => r.slice());
  while (rows.length < 13) rows.unshift(new Array(16).fill(null));
  const sh = c.shirt, d = sh.map((v) => Math.round(v * 0.75));
  rows.push([...".....GGGGGG....."].map((ch) => (ch === "G" ? c.fur : null)));
  rows.push([...("...SSSSSSSSSS...")].map((ch, i) => (ch === "S" ? (i === 12 ? d : sh) : null)));
  rows.push([...("..SSSSSSSSSSSS..")].map((ch, i) => (ch === "S" ? (i >= 12 ? d : sh) : null)));
  return rows.slice(0, 16);
}
