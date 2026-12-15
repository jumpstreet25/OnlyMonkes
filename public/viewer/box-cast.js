// Monke KO opponents: original characters (not Saga Monkes), written as code in the same pixel style as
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
    tailKind: "rat",
  },
  hare: {
    // Paper Hands: a jittery tan hare, tall ears, sweat drop, red "sold" tank with a down arrow; paper gloves.
    palette: {
      T: [198, 162, 116], t: [156, 122, 84], C: [244, 232, 210], P: [236, 150, 170], K: [26, 20, 32],
      W: [255, 255, 255], N: [214, 96, 120], B: [120, 196, 255],
    },
    head: [
      "...tt......tt...",
      "..tPTt....tPTt..",
      "..tPTt....tPTt..",
      "..tPTt....tPTt..",
      "..tPTt....tPTt..",
      "...tTTTTTTTTt...",
      "..TTTTTTTTTTTT..",
      ".TTTTTTTTTTTTTt.",
      ".TTKKTTTTTTKKTtB",
      ".TTKWTTTTTTKWTtB",
      ".TTTTTCNNCTTTTt.",
      "..TTTCCCCCCTTt..",
      "..tTTCKKKKCTTt..",
      "...tTTCWWCTTt...",
      "....tttttttt....",
    ],
    fur: [198, 162, 116],
    shirt: [204, 52, 62], // red candle
    trim: [250, 250, 250],
    emblem: [".WWW.", ".WWW.", "WWWWW", ".WWW.", "..W.."], // red candle down arrow
    shorts: [118, 118, 132],
    gloves: [246, 242, 230], // paper
    gloveLines: true,
    tailKind: "puff",
    tail: [244, 232, 210],
  },
  fox: {
    // The Rug Puller: a smug orange fox in a purple velvet jacket with gold trim; bushy tail.
    palette: {
      O: [226, 116, 42], o: [176, 80, 30], W: [248, 244, 236], K: [26, 20, 32], Y: [255, 214, 60],
    },
    head: [
      ".oo..........oo.",
      ".oKo........oKo.",
      ".oKOo......oOKo.",
      "..oOOOOOOOOOOo..",
      ".OOOOOOOOOOOOOo.",
      ".OOOOOOOOOOOOOo.",
      ".OOKKKOOOOKKKOo.",
      ".OOOKYOOOOKYOOo.",
      ".WWOOOOOOOOOOWW.",
      "..WWWWOOOOWWWW..",
      "...WWWWKKWWWW...",
      "....WWWWWWWW....",
      ".....WKKKWW.....",
      "......WWWW......",
    ],
    fur: [226, 116, 42],
    shirt: [104, 52, 156], // velvet jacket
    trim: [240, 192, 64],
    jacket: true,
    shorts: [36, 30, 44],
    gloves: [44, 170, 110],
    tailKind: "fox",
    tail: [226, 116, 42],
    tailTip: [248, 244, 236],
  },
  bulldog: {
    // Gas Fee: a toll-booth bulldog with a flat cap and a hi-vis vest; jowls and an underbite.
    palette: {
      C: [46, 50, 66], c: [30, 32, 44], Y: [255, 200, 40], T: [190, 146, 104], b: [142, 104, 72],
      W: [244, 230, 208], K: [26, 20, 32], E: [255, 255, 255], N: [60, 40, 44],
    },
    head: [
      "....CCCCCCCC....",
      "...CCCCYYCCCC...",
      "..CCCCCYYCCCCC..",
      "..CCCCCCCCCCCCcc",
      ".bTTTTTTTTTTTTb.",
      ".bTTKKTTTTKKTTb.",
      ".bTTKETTTTKETTb.",
      "bTTTTTTNNTTTTTTb",
      "bTTTWWWNNWWWTTTb",
      "bTTWWWWWWWWWWTTb",
      ".bTWWKKKKKKWWTb.",
      ".bTWKEKKKKEKWTb.",
      "..bTWWWWWWWWTb..",
      "...bbbbbbbbbb...",
    ],
    fur: [190, 146, 104],
    shirt: [255, 126, 24], // hi-vis vest
    trim: [226, 230, 236],
    vest: true,
    shorts: [40, 56, 110],
    gloves: [30, 150, 164],
  },
  puffer: {
    // Pump & Dump: a spiky yellow pufferfish in a green "to the moon" tank; tail fin.
    palette: {
      Y: [250, 204, 52], y: [206, 150, 32], s: [176, 116, 28], W: [255, 246, 226], K: [26, 20, 32],
      E: [255, 255, 255], O: [244, 112, 64], o: [196, 72, 44],
    },
    head: [
      "......s..s......",
      "..s..YYYYYY..s..",
      "...YYYYYYYYYY...",
      "s.YYYYYYYYYYYY.s",
      ".YYYYYYYYYYYYYy.",
      ".YYEEEYYYYEEEYy.",
      "sYYEEKYYYYEEKYys",
      ".YYYKKYYYYYKKYy.",
      ".YYYWWWOOWWWYYy.",
      "sYYWWWOooOWWWYys",
      ".yYWWWWOOWWWWYy.",
      "..yWWWWWWWWWWy..",
      "s..yyWWWWWWyy..s",
      ".....yyyyyy.....",
    ],
    fur: [250, 204, 52],
    shirt: [40, 168, 96], // green candle
    trim: [250, 250, 250],
    emblem: ["..W..", ".WWW.", "WWWWW", ".WWW.", ".WWW."], // to the moon arrow
    shorts: [150, 40, 160],
    gloves: [226, 50, 70],
    tailKind: "fin",
    tail: [250, 204, 52],
  },
};

/** Head rows as [r,g,b] | null, for the sprite renderer's art(). */
export function headRows(c) {
  return c.head.map((r) => [...r].map((ch) => (ch === "." ? null : c.palette[ch])));
}
/** A 16×16 portrait (head + shirt) for the HUD and title cards, same layout as a PFP. */
export function portraitRows(c) {
  const rows = headRows(c).map((r) => r.slice()).slice(-13); // tall ears are cropped like a PFP
  while (rows.length < 13) rows.unshift(new Array(16).fill(null));
  const sh = c.shirt, d = sh.map((v) => Math.round(v * 0.75));
  rows.push([...".....GGGGGG....."].map((ch) => (ch === "G" ? c.fur : null)));
  rows.push([...("...SSSSSSSSSS...")].map((ch, i) => (ch === "S" ? (i === 12 ? d : sh) : null)));
  rows.push([...("..SSSSSSSSSSSS..")].map((ch, i) => (ch === "S" ? (i >= 12 ? d : sh) : null)));
  return rows.slice(0, 16);
}
