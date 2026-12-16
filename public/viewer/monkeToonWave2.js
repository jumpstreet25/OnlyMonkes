/**
 * Wave 2 1/1s (#8889–8988) for the modelled monke (monkeToon.js). On-chain these carry only
 * "Wave: 02", so each one is described here from its art, as data: colours, stripes, eyes and
 * coloured pixels ("candles") painted into the fur at their pixel in the 16×16 portrait (row 0 =
 * top; columns run from the back of the head, left, to the face, right). monkeToon.js paints the
 * fur; applyWave2 in monkeToonTraits.js does the eyes.
 */
const G = [73, 191, 0], G2 = [66, 174, 0], R = [191, 0, 0];

export const WAVE2 = {
  // A naked monke that is a trading chart: charcoal fur striped row by row like a chart's grid,
  // a soft grey face, and solid green and red candles: the eyes, the forehead, down the neck and
  // body. Colours measured from the art (2026-12-15, owner: "think about the solid candles").
  8982: {
    // the art's own colours, like every other monke (face #6f6f8c, rows #2e2e41 / #404059)
    skin: [111, 111, 140],
    stripes: { dark: [46, 46, 65], light: [64, 64, 89] },
    plainEar: true,
    noTuft: true, // the art's head is flat on top
    eyes: { color: G },
    crest: true, // the OnlyMonkes spiky tuft as candle bars (in place of the tuft)
    spine: true, // one big green candle up the back to the base of the skull, bendy
    window: true, // a glass strip at eye height across the back of the head: the eyes show through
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
