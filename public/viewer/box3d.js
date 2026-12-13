/**
 * Monke KO in 3D (trial, 2026-12-13, owner: "create a 3D version for the games too"). Opened with
 * ?view=3d. Only the drawing changes: the same rules (box-sim.js), controls, sounds, HUD and
 * replays run underneath, and this module only turns each frame's fight state and the 2D poses
 * (box.js foePose / mePose) into a three.js scene.
 * - You: your own Saga Monke as the 3D block monke (monkeModel.js, the Monke3D / Avatar Room
 *   model), seen from behind, with block gloves.
 * - Opponent: his 16-wide pixel head (box-cast.js) built as blocks, front = the art, on a block
 *   body in his own colours.
 * - Rendered small and scaled up with crisp pixels, so it stays in the same pixel-art look.
 * Loaded on demand (three.js only downloads when someone opens the 3D view).
 */
import * as THREE from "three";
import { buildMonke } from "/viewer/monkeModel.js";

const DEG = Math.PI / 180;
const col = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);

// Voxels → one mesh: every visible face of every cell, coloured per cell (hidden faces skipped).
function voxelMesh(cells, mat) {
  const has = new Set(cells.map((c) => `${c.x},${c.y},${c.z}`));
  const F = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]]],
    [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]],
  ];
  const pos = [], nor = [], cl = [];
  for (const c of cells) {
    const k = col(c.c);
    for (const [n, q] of F) {
      if (has.has(`${c.x + n[0]},${c.y + n[1]},${c.z + n[2]}`)) continue;
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(c.x + q[i][0], c.y + q[i][1], c.z + q[i][2]); nor.push(...n); cl.push(k.r, k.g, k.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(cl, 3));
  return new THREE.Mesh(g, mat);
}
const box = (w, h, d, c, mat) => voxelMesh(boxCells(w, h, d, c), mat);
function boxCells(w, h, d, c) { const out = []; for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) out.push({ x, y, z, c }); return out; }
function centred(mesh, w, h, d) { mesh.geometry.translate(-w / 2, -h / 2, -d / 2); return mesh; }

// The opponent's head: his pixel rows as blocks. Front = the art; behind it the head's outline
// in his darker fur (no eyes or teeth on the back or sides).
function foeHead(cast, mat) {
  const rows = cast.head, H = rows.length, D = 8, cells = [];
  const back = cast.palette.g || cast.palette.t || cast.fur;
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    if (ch === ".") return;
    const front = cast.palette[ch] || cast.fur;
    for (let z = 0; z < D; z++) cells.push({ x, y: H - 1 - y, z, c: z === D - 1 ? front : z >= D - 2 && ch !== "K" && ch !== "W" ? front : back });
  }));
  const m = voxelMesh(cells, mat);
  m.geometry.translate(-8, 0, -D / 2);
  return m;
}

/** A glove: a padded block with a cuff. */
function glove(c, mat) {
  const g = new THREE.Group();
  g.add(centred(box(5, 5, 5, c, mat), 5, 5, 5));
  const cuff = centred(box(3, 3, 2, [235, 235, 235], mat), 3, 3, 2); cuff.position.z = 3.2; g.add(cuff);
  return g;
}

export function createRing3D(canvas, { meGrid, cast, C }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.background = col(hexRgb(C.bgTop));
  scene.fog = new THREE.Fog(scene.background, 90, 160);
  scene.add(new THREE.AmbientLight(0xffffff, 1.7));
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(10, 40, 40); scene.add(key);
  const rim = new THREE.DirectionalLight(0xe91671, 0.9); rim.position.set(-30, 20, -40); scene.add(rim);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const foeMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  // Ring: mat, posts, three ropes on the far side and down both sides; the crowd on a backdrop.
  const ring = new THREE.Group(); scene.add(ring);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshLambertMaterial({ color: col(hexRgb(C.mat)) }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = -30; ring.add(floor);
  for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(110, 0.4), new THREE.MeshBasicMaterial({ color: col(hexRgb(C.matLine)) })); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.02, 20 - i * 11); ring.add(l); }
  for (const [x, z] of [[-44, -70], [44, -70], [-44, 18], [44, 18]]) { const p = centred(box(2, 30, 2, hexRgb(C.post), mat), 2, 30, 2); p.position.set(x, 15, z); ring.add(p); }
  C.ropes.forEach((rc, i) => {
    const y = 12 + i * 7, c = hexRgb(rc);
    const back = new THREE.Mesh(new THREE.BoxGeometry(88, 0.8, 0.8), new THREE.MeshLambertMaterial({ color: col(c) })); back.position.set(0, y, -70); ring.add(back);
    for (const x of [-44, 44]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 88), new THREE.MeshLambertMaterial({ color: col(c) })); s.position.set(x, y, -26); ring.add(s); }
  });
  const crowdTex = (() => {
    const cv = document.createElement("canvas"); cv.width = 160; cv.height = 48;
    const g = cv.getContext("2d"); g.fillStyle = C.bgTop; g.fillRect(0, 0, 160, 48);
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let y = 2; y < 48; y += 4) for (let x = 1; x < 160; x += 4) if (rnd() > 0.25) { g.fillStyle = `hsl(${Math.floor(rnd() * 360)},${30 + Math.floor(rnd() * 30)}%,${22 + Math.floor(rnd() * 18)}%)`; g.fillRect(x, y, 3, 3); }
    const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const crowd = new THREE.Mesh(new THREE.PlaneGeometry(220, 66), new THREE.MeshBasicMaterial({ map: crowdTex, fog: false }));
  crowd.position.set(0, 38, -110); scene.add(crowd);

  // Opponent: legs, shorts, shirt, head, two gloves. Origin = top of his shorts.
  const foe = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  foe.add(body); body.add(head);
  const fur = cast.fur, shirt = cast.shirt || fur, shorts = cast.shorts || [60, 60, 200];
  for (const x of [-4, 4]) { const l = centred(box(4, 9, 4, fur, foeMat), 4, 9, 4); l.position.set(x, -10.5, 0); foe.add(l); }
  const sh = centred(box(15, 6, 8, shorts, foeMat), 15, 6, 8); sh.position.y = -3; foe.add(sh);
  const torso = centred(box(14, 12, 8, shirt, foeMat), 14, 12, 8); torso.position.y = 6; body.add(torso);
  head.add(foeHead(cast, foeMat)); head.position.y = 11.5;
  const gL = glove(cast.gloves || [210, 58, 58], foeMat), gR = glove(cast.gloves || [210, 58, 58], foeMat);
  foe.add(gL, gR);
  foe.position.set(0, 15, -40);
  scene.add(foe);

  // You: the 3D block monke from behind.
  const meRoot = new THREE.Group(); scene.add(meRoot);
  const monke = buildMonke(meGrid);
  monke.root.rotation.y = Math.PI; monke.root.scale.setScalar(0.95);
  meRoot.add(monke.root);
  const mL = glove(hexRgb(C.glove), mat), mR = glove(hexRgb(C.glove), mat);
  meRoot.add(mL, mR);
  const ME_BASE = new THREE.Vector3(0, 7, 10);

  const cam = new THREE.PerspectiveCamera(52, 9 / 16, 0.5, 400);
  const look = new THREE.Vector3();

  /**
   * One frame. foeP / meP: the 2D poses (box.js); st: fight bits the poses don't carry.
   * Units: one block = one art pixel; the 2D pose numbers are in the same pixel units.
   */
  function render({ W, H, land, foeP, foeDown, meP, meDown, punch, flashFoe, shake, frame }) {
    renderer.setSize(W * 2, H * 2, false);
    cam.aspect = W / H; cam.fov = land ? 40 : 58; cam.updateProjectionMatrix();

    // Opponent: a lunge (pose scale > 1) brings him toward you; lean rolls, crouch drops him.
    if (foeDown) {
      foe.position.set(0, 3, -44); foe.rotation.set(-Math.PI / 2 * 0.9, 0, 0.15);
      gL.position.set(-10, 6, 2); gR.position.set(10, 6, 2);
    } else {
      const p = foeP, lunge = (p.s - 1) * 70;
      foe.rotation.set(0, 0, -p.lean * 1.2 * DEG);
      foe.position.set(p.x * 0.7, 15 - p.y * 0.4 - p.crouch * 0.6, -40 + lunge);
      body.position.y = -p.crouch * 0.4;
      head.position.set(p.hdx * 0.5, 11.5 - p.hdy * 0.4, 0);
      for (const [g, q] of [[gL, p.L], [gR, p.R]]) g.position.set(q.x * 0.6, -q.y * 0.5 - 2, 5 + (q.s - 1.15) * 26);
    }
    foeMat.emissive.setScalar(flashFoe ? 0.45 : 0);

    // You: dodge slides and rolls, duck drops, punches reach out toward him.
    const m = meP;
    meRoot.position.set(ME_BASE.x + m.x * 0.55, ME_BASE.y - m.crouch * 0.55 - (meDown ? 8 : 0), ME_BASE.z);
    meRoot.rotation.set(meDown ? -0.5 : 0, 0, -m.lean * 1.4 * DEG);
    monke.headGroup.rotation.set(0, m.hdx * 2 * DEG, 0);
    for (const [g, q, side] of [[mL, m.L, "L"], [mR, m.R, "R"]]) {
      const reach = punch && punch.side === side ? punch.k : 0;
      g.position.set(q.x * 0.55 * (1 - reach * 0.6), 4 - (q.y + 28) * 0.35 + reach * 10, -6 - reach * 26);
    }

    // Camera behind your shoulders, a little shake on big hits.
    const sx = shake ? (frame % 2 ? 1 : -1) * shake * 0.4 : 0;
    cam.position.set(sx, land ? 19 : 25, land ? 50 : 44);
    look.set(0, land ? 15 : 15, -40);
    cam.lookAt(look);
    renderer.render(scene, cam);
  }
  return { render, canvas };
}
function hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
