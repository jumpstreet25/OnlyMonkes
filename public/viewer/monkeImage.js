/**
 * Saga Monke number → Arweave image, loading it, and reading its 16×16 pixel grid. No three.js here:
 * MonkeCaves (a raycaster) uses only these, and monkeModel.js (the 3D monke) re-exports them.
 */
import { solidFromPx } from "/viewer/blockShape.js";

// ── Monke number → Arweave image (same table as src/lib/monkeMeme/monkeNumbers.ts) ──
const BASE_A = "https://arweave.net/8bJFg1KcX8M_ahz3wJplqdG4-8we_Ts1pTSi5wephHE";
const BASE_B = "https://arweave.net/2x92sGwXGIDCumAN1vawXd6CitHeqyjuZ1fUWOVmfsY";
const GIFS = new Set([8986, 8987, 8988]);
const BURNED = new Set([411, 2976, 3109, 3140, 3850, 3970, 4747, 4979, 5203, 5363, 5462, 5952, 6692, 6797, 7894]);
export function imageFor(n) {
  if (!Number.isInteger(n) || n < 1 || n > 10014 || BURNED.has(n)) return null;
  return `${n >= 8989 ? BASE_B : BASE_A}/${n}.${GIFS.has(n) ? "gif" : "png"}`;
}

/**
 * The Monke 3D portrait of a Saga Monke (2026-12-21): a head-and-shoulders bust rendered with the
 * cartoon monke (scripts/web/monke3d-busts.mjs), transparent, 512px. Games, boards and share cards
 * show this; only the chats keep the NFT picture. A monke without a 3D bust (burned, a Wave 2 1/1
 * not modelled yet) 404s: use bustImg() so the NFT art stands in.
 */
export const BUST_VERSION = "v1";
export function bustFor(n) {
  return imageFor(n) ? `https://media.onlymonkes.app/monke3d/bust/${BUST_VERSION}/${n}.png` : null;
}
/** An <img> tag for the 3D bust that falls back to the NFT art if the bust isn't there. */
export function bustImg(n, attrs = "") {
  const b = bustFor(n);
  return b ? `<img src="${b}" onerror="this.onerror=null;this.src='${imageFor(n)}'" ${attrs}>` : "";
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = url;
  });
}

export function readGrid(img) {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const cell = c.width / 16;
  const px = [];
  for (let y = 0; y < 16; y++) {
    const row = [];
    for (let x = 0; x < 16; x++) {
      const d = ctx.getImageData(Math.floor((x + 0.5) * cell), Math.floor((y + 0.5) * cell), 1, 1).data;
      row.push([d[0], d[1], d[2], d[3]]);
    }
    px.push(row);
  }
  const solid = solidFromPx(px);
  return { px, solid };
}
