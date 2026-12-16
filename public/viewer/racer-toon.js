// MonkeKart test look (2026-12-15, owner: "MonkeKart first"): the modelled cartoon monke
// (monkeToon.js) in the driver's seat instead of the block monke, wearing that monke's own traits.
// Opened by ?toon=1 (onlymonkes.app/kart-test). Wave 2 1/1s are built from monkeToonWave2.js;
// one not described there yet returns null and the caller keeps the block monke.
import { buildToonFor, bake } from "/viewer/toonFor.js";

// karts are small on screen: half the segments (~¼ the triangles on the round parts)
const LOD = 0.5;

export async function toonDriver(n) {
  const m = await buildToonFor(n, { lod: LOD });
  if (!m) return null;
  // Sitting: thighs forward along +z, feet out front, hands forward on the wheel.
  m.legs.forEach((l) => { l.rotation.x = Math.PI / 2; l.position.y = 4.4; l.position.z = 2.0; });
  m.feet.forEach((f) => { f.position.y = 4.0; f.position.z = 5.2; });
  for (const k of ["L", "R"]) { m.arms[k].rotation.x = -1.05; if (m.elbows[k]) m.elbows[k].rotation.x = -0.35; }
  m.tail.visible = false; m.tip.visible = false; // the tail would poke through the seat
  m.headGroup = m.head;
  // ~140 parts (each with its ink shell) would be ~140 draw calls a monke. Merge the parts that share
  // a look: the head on its own (the driver's head turns), the rest of the body together.
  bake(m.head);
  bake(m.root, m.head);
  return m;
}

