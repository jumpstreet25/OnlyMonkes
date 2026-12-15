/**
 * Wave 2 1/1s (#8889–8988) for the modelled monke (monkeToon.js). On-chain these carry only
 * "Wave: 02", so each one is described here from its art, as data: colours, stripes, eyes and
 * blocks placed by their pixel in the 16×16 portrait (row 0 = top; columns run from the back of
 * the head, left, to the face, right). The builder is applyWave2 in monkeToonTraits.js.
 */
const G = [73, 191, 0], G2 = [66, 174, 0], R = [191, 0, 0];

export const WAVE2 = {
  // A naked monke that is a trading chart: charcoal fur striped row by row like a chart's grid,
  // a soft grey face, and solid green and red candles: the eyes, the forehead, down the neck and
  // body. Colours measured from the art (2026-12-15, owner: "think about the solid candles").
  8982: {
    // the art's colours (face #6f6f8c, rows #2e2e41 / #404059), toned down ~20% because the
    // lights brighten them
    skin: [92, 92, 116],
    stripes: { dark: [36, 36, 52], light: [52, 52, 72] },
    plainEar: true,
    noTuft: true, // the art's head is flat on top
    eyes: { color: G },
    candles: [
      { on: "head", row: 6, col: 9, w: 2, c: G },
      { on: "head", row: 7, col: 8, c: G },
      { on: "head", row: 7, col: 9, c: R },
      { on: "body", row: 12, col: 5, c: G },
      { on: "body", row: 12, col: 7, c: G },
      { on: "body", row: 13, col: 4, c: G },
      { on: "body", row: 13, col: 6, c: R },
      { on: "body", row: 14, col: 4, c: G },
      { on: "body", row: 15, col: 3, c: G2 },
    ],
  },
};

// Pixel row → height. Head: the eye row (9) sits at the eyes (head y 0.8), about 1.07 a row.
// Body: the neck row (12) at y 12.2, about 1.25 a row. Shared by the stripes and the candles.
export const headRowY = (row) => 0.8 + (9 - row) * 1.07;
export const bodyRowY = (row) => 12.2 - (row - 12) * 1.25;
export const headYRow = (y) => 9.5 - (y - 0.8) / 1.07;
export const bodyYRow = (y) => 12.5 + (12.2 - y) / 1.25;
