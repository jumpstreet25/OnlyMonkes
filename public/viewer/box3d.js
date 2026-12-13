/**
 * Monke KO in 3D (trial, 2026-12-13, owner: "create a 3D version for the games too"). Opened with
 * ?view=3d. Only the drawing changes: the same rules (box-sim.js), controls, sounds, HUD and
 * replays run underneath, and this module only turns each frame's fight state and the 2D poses
 * (box.js foePose / mePose) into a three.js scene.
 * - Both boxers are built from the same data as the 2D sprites, so they match the 2D game:
 *   you = your monke's back-of-head art (ears, hat, hair, accessories), your outfit's back and its
 *   trait detail, trunks, shoes and glove colours (box-outfits.js fighterLook); the opponent = his
 *   pixel head (front = the art), shirt front with trim / emblem, trunks, shoes, tail, gloves.
 * - Rendered small and scaled up with crisp pixels, so it stays in the same pixel-art look.
 * Loaded on demand (three.js only downloads when someone opens the 3D view).
 */
import * as THREE from "three";
import { drawOutfitBack } from "/viewer/box-outfits.js";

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

/** Cells from a 2D paint grid (rows of colours or null), extruded D deep; face = the z the grid sits on. */
function paintCells(grid, D, colourAt) {
  const H = grid.length, cells = [];
  grid.forEach((r, y) => r.forEach((c, x) => { if (c) for (let z = 0; z < D; z++) cells.push({ x, y: H - 1 - y, z, c: colourAt(c, z, x, y) }); }));
  return cells;
}
/** A w×h paint grid filled with c, with dot / rect / pattern like the 2D sprite painter. */
function painter(w, h, c) {
  const g = Array.from({ length: h }, () => Array(w).fill(c));
  const sp = {
    g,
    dot(x, y, m) { x = Math.round(x); y = Math.round(y); if (m && y >= 0 && y < h && x >= 0 && x < w) g[y][x] = m; return sp; },
    rect(x, y, rw, rh, m) { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) sp.dot(x + i, y + j, m); return sp; },
    pattern(rows, x, y, map) { rows.forEach((r, j) => [...r].forEach((ch, i) => { if (map[ch]) sp.dot(x + i, y + j, map[ch]); })); return sp; },
    part() { return sp; },
  };
  return sp;
}
/** A limb: a unit block stretched between two points each frame. */
function limb(c, thick, mat) {
  const m = centred(box(1, 1, 1, c, mat), 1, 1, 1);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  // from / to in the parent's space; the parent must already be placed (lookAt uses world space).
  m.span = (from, to) => {
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.scale.set(thick, thick, Math.max(0.1, from.distanceTo(to)));
    m.parent.localToWorld(b.copy(to)); m.lookAt(b);
  };
  return m;
}

/** A glove: a padded block with a cuff. */
function glove(c, mat) {
  const g = new THREE.Group();
  g.add(centred(box(5, 5, 5, c, mat), 5, 5, 5));
  const cuff = centred(box(3, 3, 2, [235, 235, 235], mat), 3, 3, 2); cuff.position.z = 3.2; g.add(cuff);
  return g;
}

const isEye = (c) => c && ((c[0] < 40 && c[1] < 40 && c[2] < 50) || (c[0] > 245 && c[1] > 245 && c[2] > 245));

// ── Block style: one cube per art pixel ──
function blockKit(foeMat) {
  return {
    flash: [foeMat],
    box: (w, h, d, c, m) => centred(box(w, h, d, c, m), w, h, d),
    /** grid → blocks D deep; at(c, z, x, y, D) colours each cell; x centred on cx, y from 0 up. */
    paint(grid, D, { at }, m, cx) {
      const mesh = voxelMesh(paintCells(grid, D, (c, z, x, y) => at(c, z, x, y, D)), m);
      mesh.geometry.translate(-cx, 0, -D / 2);
      return mesh;
    },
    glove,
    limb,
  };
}

// ── Smooth style: rounded toon-shaded parts with a dark outline; flat art becomes a smoothed,
//    bevelled "cookie" (the art upscaled with EPX, its outline traced and rounded) ──
function smoothKit() {
  const flash = [];
  const grad = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const INK = new THREE.MeshBasicMaterial({ color: 0x150c1f, side: THREE.BackSide });
  const toon = (c, map = null) => { const m = new THREE.MeshToonMaterial({ color: map ? 0xffffff : col(c), map, gradientMap: grad }); flash.push(m); return m; };
  const OUT = 0.45;
  function outlined(geo, mats) {
    const mesh = new THREE.Mesh(geo, mats);
    geo.computeBoundingBox();
    const b = geo.boundingBox, size = new THREE.Vector3(), mid = new THREE.Vector3();
    b.getSize(size); b.getCenter(mid);
    const ink = new THREE.Mesh(geo, INK);
    ink.scale.set(1 + (2 * OUT) / Math.max(size.x, 0.5), 1 + (2 * OUT) / Math.max(size.y, 0.5), 1 + (2 * OUT) / Math.max(size.z, 0.5));
    ink.position.copy(mid).multiply(new THREE.Vector3(1 - ink.scale.x, 1 - ink.scale.y, 1 - ink.scale.z));
    mesh.add(ink);
    return mesh;
  }
  /** A rounded pill w×h×d. */
  function pill(w, h, d) {
    const r = Math.min(w, d) / 2, len = Math.max(0, h - 2 * r);
    const g = new THREE.CapsuleGeometry(r, len, 6, 14);
    g.scale(w / (2 * r), len ? 1 : h / (2 * r), d / (2 * r));
    return g;
  }
  const key = (c) => (c ? c.join(",") : "");
  /** EPX / Scale2x: doubles pixel art, rounding its diagonals. */
  function epx(g) {
    const H = g.length, W = g[0].length, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : g[y][x]);
    const out = Array.from({ length: H * 2 }, () => Array(W * 2).fill(null));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const P0 = g[y][x], A = at(x, y - 1), B = at(x + 1, y), Cc = at(x - 1, y), D = at(x, y + 1);
      const eq = (u, v) => key(u) === key(v);
      out[2 * y][2 * x] = eq(Cc, A) && !eq(Cc, D) && !eq(A, B) ? A : P0;
      out[2 * y][2 * x + 1] = eq(A, B) && !eq(A, Cc) && !eq(B, D) ? B : P0;
      out[2 * y + 1][2 * x] = eq(D, Cc) && !eq(D, B) && !eq(Cc, A) ? Cc : P0;
      out[2 * y + 1][2 * x + 1] = eq(B, D) && !eq(B, A) && !eq(D, Cc) ? D : P0;
    }
    return out;
  }
  /** Outer outlines of the solid cells (y down), as closed point loops. */
  function trace(g) {
    const H = g.length, W = g[0].length, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !!g[y][x];
    const next = new Map(), add = (a, b) => { const k = a.join(); (next.get(k) || next.set(k, []).get(k)).push(b); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) {
      if (!on(x, y - 1)) add([x, y], [x + 1, y]);
      if (!on(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
      if (!on(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
      if (!on(x - 1, y)) add([x, y + 1], [x, y]);
    }
    const loops = [];
    for (const [k0, list] of next) while (list.length) {
      const start = k0.split(",").map(Number), loop = [start];
      let p = list.pop();
      while (p.join() !== k0) { loop.push(p); const l = next.get(p.join()); if (!l?.length) break; p = l.pop(); }
      loops.push(loop);
    }
    const area = (l) => l.reduce((s2, p, i) => { const q = l[(i + 1) % l.length]; return s2 + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    const withA = loops.map((l) => ({ l, a: area(l) })).filter((x) => Math.abs(x.a) > 2);
    if (!withA.length) return [];
    const big = withA.reduce((a, b) => (Math.abs(b.a) > Math.abs(a.a) ? b : a));
    return withA.filter((x) => Math.sign(x.a) === Math.sign(big.a)).map((x) => x.l);
  }
  function chaikin(pts, n) {
    for (let k = 0; k < n; k++) {
      const out = [];
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]); });
      pts = out;
    }
    return pts;
  }
  function corners(l) {
    return l.filter((p, i) => { const a = l[(i - 1 + l.length) % l.length], b = l[(i + 1) % l.length]; return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0]); });
  }
  return {
    flash,
    box: (w, h, d, c, m) => outlined(pill(w, h, d), toon(c)),
    paint(grid, D, { side }, m, cx) {
      const H = grid.length, W = grid[0].length;
      const up = epx(epx(epx(grid))), S = 8; // 8× art, its stair-steps rounded by EPX, kept crisp
      const cv = document.createElement("canvas"); cv.width = W * S * 2; cv.height = H * S * 2;
      const small = document.createElement("canvas"); small.width = W * S; small.height = H * S;
      const sx = small.getContext("2d");
      up.forEach((r, y) => r.forEach((c, x) => { if (c) { sx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; sx.fillRect(x, y, 1, 1); } }));
      const g2 = cv.getContext("2d"); g2.imageSmoothingEnabled = false;
      g2.fillStyle = `rgb(${side[0]},${side[1]},${side[2]})`; g2.fillRect(0, 0, cv.width, cv.height);
      g2.drawImage(small, 0, 0, cv.width, cv.height);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      tex.repeat.set(1 / W, 1 / H); tex.anisotropy = 4;
      const shapes = trace(up).map((l) => new THREE.Shape(chaikin(corners(l), 2).map(([x, y]) => new THREE.Vector2(x / S, H - y / S))));
      const bt = Math.min(1.2, D / 4), depth = Math.max(0.5, D - 2 * bt);
      const geo = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.5, bevelSegments: 3, curveSegments: 2 });
      geo.translate(-cx, 0, -depth / 2);
      const capM = toon(null, tex), sideM = toon(side);
      return outlined(geo, [capM, sideM]);
    },
    glove(c, m) {
      const g = new THREE.Group();
      const ball = new THREE.SphereGeometry(3.4, 18, 14); ball.scale(1, 0.95, 1.1);
      g.add(outlined(ball, toon(c)));
      const cuff = new THREE.CylinderGeometry(1.5, 1.7, 1.4, 14); cuff.rotateX(Math.PI / 2);
      const cm = outlined(cuff, toon([235, 235, 235])); cm.position.z = 3.6; g.add(cm);
      return g;
    },
    limb(c, thick, m) {
      const geo = new THREE.CapsuleGeometry(thick / 2, 1, 4, 10); geo.rotateX(Math.PI / 2);
      const mesh = outlined(geo, toon(c));
      const b = new THREE.Vector3();
      mesh.span = (from, to) => {
        mesh.position.copy(from).add(to).multiplyScalar(0.5);
        mesh.scale.set(1, 1, Math.max(0.1, from.distanceTo(to)) / (1 + thick));
        mesh.parent.localToWorld(b.copy(to)); mesh.lookAt(b);
      };
      return mesh;
    },
  };
}

export function createRing3D(canvas, { meLook, meBack, cast, C, style = "blocks" }) {
  const smooth = style === "smooth";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: smooth, alpha: false });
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
  const P = smooth ? smoothKit() : blockKit(foeMat);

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
  // Same parts, sizes and colours as the 2D sprite (box.js buildFoe), one unit = one sprite pixel.
  // P draws each part in the chosen style (blocks, or smooth toon shapes with outlines).
  const foe = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  foe.add(body); body.add(head);
  const fur = cast.fur, shirt = cast.shirt || fur, shorts = cast.shorts || [60, 60, 200], trim = cast.trim || [240, 240, 240];
  const furD = cast.palette.g || cast.palette.t || fur, SHOE = [44, 38, 52];
  for (const x of [-4, 4]) {
    const l = P.box(4, 10, 5, fur, foeMat); l.position.set(x, -10, 0); foe.add(l);
    const s2 = P.box(6, 3, 7, SHOE, foeMat); s2.position.set(x, -15.5, 1); foe.add(s2);
  }
  const sh = P.box(16, 6, 10, shorts, foeMat); sh.position.y = -3; foe.add(sh);
  const band = P.box(16, 1, 10, [236, 236, 244], foeMat); band.position.y = -0.5; band.scale.set(1.02, 1, 1.02); foe.add(band);
  // shirt: the 2D front (tank top / vest / jacket + emblem) on the front, plain shirt behind
  const TW = 16, TH = 15, sp = painter(TW, TH, shirt), cx = TW / 2;
  if (cast.jacket) {
    for (let i = 0; i < 6; i++) { const w2 = Math.max(0, 3 - Math.floor(i / 2)); sp.rect(cx - w2, i, w2 * 2, 1, [244, 240, 236]); sp.dot(cx - w2 - 1, i, trim).dot(cx + w2, i, trim); }
    sp.rect(1, TH - 1, 14, 1, trim); sp.dot(cx - 4, 8, trim).dot(cx - 4, 10, trim);
  } else if (cast.vest) {
    sp.rect(cx - 4, 0, 8, 3, fur).rect(cx - 3, 3, 6, 1, fur);
    sp.rect(1, Math.round(TH * 0.38), 14, 1, trim).rect(1, Math.round(TH * 0.68), 14, 1, trim);
  } else {
    sp.rect(1, TH - 1, 14, 1, trim).rect(cx - 3, 0, 6, 2, fur).rect(cx - 2, 2, 4, 1, fur);
    sp.dot(cx - 4, 0, trim).dot(cx - 3, 2, trim).dot(cx - 2, 3, trim).dot(cx - 1, 3, trim).dot(cx, 3, trim).dot(cx + 1, 3, trim).dot(cx + 2, 2, trim).dot(cx + 3, 0, trim);
  }
  if (cast.emblem) sp.pattern(cast.emblem, cx - 2, 5, { W: trim });
  body.add(P.paint(sp.g, 9, { side: shirt, at: (c, z, x, y, D) => (z === D - 1 ? c : y === TH - 1 ? trim : shirt) }, foeMat, TW / 2));
  // head: his pixel rows; front = the art, behind it his darker fur
  const foeRows = cast.head.map((r) => [...r].map((ch) => (ch === "." ? null : cast.palette[ch] || fur)));
  head.add(P.paint(foeRows, 8, { side: furD, at: (c, z, x, y, D) => (z >= D - 2 && !isEye(c) ? c : z === D - 1 ? c : furD) }, foeMat, 8));
  head.position.y = TH;
  // tail behind him on his left (your right), like the 2D one
  const TAILS = {
    rat: [[6, -4, -5], [9, -3, -6], [12, -2, -6], [14, 1, -6], [15, 4, -5], [15, 7, -5], [14, 9, -4]],
    fox: [[6, -2, -6], [9, -1, -7], [12, 1, -7], [14, 4, -7], [15, 7, -6]],
    fin: [[6, -3, -6], [9, -2, -7], [12, -1, -7], [14, 2, -7], [15, -4, -7]],
    puff: [[0, -2, -6]],
  };
  const tailCells = TAILS[cast.tailKind] || [];
  const tw = cast.tailKind === "fox" ? 4 : cast.tailKind === "puff" ? 5 : 2;
  tailCells.forEach(([x, y, z], i) => {
    const last = i === tailCells.length - 1;
    const c = cast.tailKind === "fox" && last && cast.tailTip ? cast.tailTip : cast.tail || furD;
    const t = P.box(tw, tw, tw, c, foeMat); t.position.set(x, y, z); foe.add(t);
  });
  const gL = P.glove(cast.gloves || [210, 58, 58], foeMat), gR = P.glove(cast.gloves || [210, 58, 58], foeMat);
  gL.rotation.y = gR.rotation.y = Math.PI; // cuffs toward him, the padded side at you
  foe.add(gL, gR);
  const foeShoulder = { L: new THREE.Vector3(-8.5, TH - 3, 0), R: new THREE.Vector3(8.5, TH - 3, 0) };
  const foeArm = { L: P.limb(fur, 3, foeMat), R: P.limb(fur, 3, foeMat) };
  for (const k of ["L", "R"]) { const sb = P.box(4, 4, 5, shirt, foeMat); sb.position.copy(foeShoulder[k]); body.add(sb); body.add(foeArm[k]); }
  foe.position.set(0, 15, -40);
  scene.add(foe);

  // You, from behind. Built from the same look as the 2D boxer (box-outfits.js fighterLook + the
  // back-of-head art): your monke's fur, outfit and its back detail, trunks, shoes and glove colour.
  const meRoot = new THREE.Group(); scene.add(meRoot);
  const L = meLook, o = L.outfit, bare = o.body === "fur";
  const main = bare ? L.fur : o.main, upper = o.sleeve === "none" ? L.fur : main, lower = o.sleeve === "long" ? main : L.fur;
  const meBody = new THREE.Group(), meHead = new THREE.Group();
  meRoot.add(meBody); meBody.add(meHead);
  for (const x of [-2, 2]) {
    const l = P.box(2, 4, 3, L.fur, mat); l.position.set(x, -5, 0); meRoot.add(l);
    const s2 = P.box(3, 2, 4, L.shoes, mat); s2.position.set(x, -8, 0.5); meRoot.add(s2);
  }
  const ms = P.box(9, 3, 6, L.shorts, mat); ms.position.y = -1.5; meRoot.add(ms);
  const mp = painter(9, 7, main);
  drawOutfitBack(mp, L, { main, accent: o.accent || null, chain: o.chain || null, fur: L.fur }, 0, 0, 9, 7);
  meBody.add(P.paint(mp.g, 6, { side: main, at: (c, z, x, y, D) => (z === D - 1 ? c : main) }, mat, 4.5));
  if (o.hood) { const hd = P.box(7, 2, 3, main, mat); hd.position.set(0, 8, 2); meBody.add(hd); }
  // head: the 2D back-of-head art (fur, ears, hat, hair, accessories); you see its back
  let lo = 16, hi = -1, bottom = 0;
  meBack.forEach((r, y) => r.forEach((c, x) => { if (c) { lo = Math.min(lo, x); hi = Math.max(hi, x); bottom = y; } }));
  meHead.add(P.paint(meBack.slice(0, bottom + 1), 8, { side: L.furDark || L.fur, at: (c) => c }, mat, (lo + hi + 1) / 2));
  meHead.position.y = 6;
  const meShoulder = { L: new THREE.Vector3(-3.5, 6, 0), R: new THREE.Vector3(3.5, 6, 0) };
  const meArm = { L: P.limb(lower, 2, mat), R: P.limb(lower, 2, mat) };
  for (const k of ["L", "R"]) { const sb = P.box(3, 3, 3, upper, mat); sb.position.copy(meShoulder[k]); meBody.add(sb); meBody.add(meArm[k]); }
  const mL = P.glove(L.gloves, mat), mR = P.glove(L.gloves, mat);
  meBody.add(mL, mR);
  const ME_BASE = new THREE.Vector3(0, 6, 14);
  meRoot.scale.setScalar(0.62); // smaller than him, like the 2D game, so his whole upper body stays in view

  const cam = new THREE.PerspectiveCamera(52, 9 / 16, 0.5, 400);
  const look = new THREE.Vector3();

  /**
   * One frame. foeP / meP: the 2D poses (box.js); st: fight bits the poses don't carry.
   * Units: one block = one art pixel; the 2D pose numbers are in the same pixel units.
   */
  function render({ W, H, land, foeP, foeDown, meP, meDown, punch, flashFoe, shake, frame }) {
    if (smooth) {
      const k = Math.min(2, devicePixelRatio || 1);
      renderer.setSize(Math.round(canvas.clientWidth * k) || W * 2, Math.round(canvas.clientHeight * k) || H * 2, false);
    } else renderer.setSize(W * 2, H * 2, false);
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
      head.position.set(p.hdx * 0.5, TH - p.hdy * 0.4, 0);
      for (const [g, q] of [[gL, p.L], [gR, p.R]]) g.position.set(q.x * 0.6, -q.y * 0.5 - 2, 5 + (q.s - 1.15) * 26);
    }
    foe.updateMatrixWorld(true);
    for (const [k, g] of [["L", gL], ["R", gR]]) foeArm[k].span(body.worldToLocal(foeShoulder[k].clone().applyMatrix4(body.matrixWorld)), body.worldToLocal(g.getWorldPosition(new THREE.Vector3())));
    for (const fm of P.flash) fm.emissive.setScalar(flashFoe ? 0.45 : 0);

    // You: dodge slides and rolls, duck drops, punches reach out toward him.
    const m = meP;
    meRoot.position.set(ME_BASE.x + m.x * 0.35, ME_BASE.y - m.crouch * 0.55 - (meDown ? 8 : 0), ME_BASE.z);
    meRoot.rotation.set(meDown ? -0.5 : 0, 0, -m.lean * 1.4 * DEG);
    meHead.position.x = m.hdx * 0.3;
    for (const [g, q, side] of [[mL, m.L, "L"], [mR, m.R, "R"]]) {
      const reach = punch && punch.side === side ? punch.k : 0;
      g.position.set(q.x * 0.45 * (1 - reach * 0.6), 6 - (q.y + 28) * 0.3 + reach * 8, -5 - reach * 24);
    }
    meRoot.updateMatrixWorld(true);
    for (const [k, g] of [["L", mL], ["R", mR]]) meArm[k].span(meShoulder[k], g.position);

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
