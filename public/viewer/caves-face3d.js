// MonkeCaves status face in Monke 3D (2026-12-21, owner: "MonkeCaves should show the user's Monke3D in
// the corner and update the pain/blood to 3D"). The player's cartoon monke, head and shoulders, in the
// HUD corner, alive: it blinks and breathes, glances at the last attacker, flinches away from every hit
// (squint, grunt mouth), bleeds (drips run down the face and stay), sweats and bruises as health drops,
// and gets X eyes when dead. The same five health stages as the pixel face (faceStage), same triggers
// (caves.js calls hit() where it called faceHit()). Drawing only: nothing here changes the game.
// createFace3D() returns null when this monke has no cartoon or WebGL is missing; the caller then
// keeps the pixel face.
import * as THREE from "three";
import { buildToonFor, bake, driveToon } from "/viewer/toonFor.js";
import { faceStage } from "/viewer/caves-face.js";

const HEAD = [6.04, 5.14, 5.19];
const MAX_DRIPS = 12;
const flat = (c, o = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace), transparent: o < 1, opacity: o });
const surfZ = (x, y) => HEAD[2] * Math.sqrt(Math.max(0.05, 1 - (x / HEAD[0]) ** 2 - (y / HEAD[1]) ** 2));

export async function createFace3D(canvas, n) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" }); } catch { return null; }
  renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const m = await buildToonFor(n, { lod: 0.6 }).catch(() => null);
  if (!m) { renderer.dispose(); return null; }
  for (const e of m.eyes) { e.eye.userData.keep = true; e.glint.userData.keep = true; }
  bake(m.head); bake(m.root, m.head);
  driveToon(m, null, 0, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(6, 10, 14); scene.add(key);
  const rim = new THREE.DirectionalLight(0xe91671, 0.9); rim.position.set(-10, 4, -8); scene.add(rim);
  scene.add(m.root); m.root.updateMatrixWorld(true);
  let top = 0; m.root.traverse((o) => { if (o.isMesh) top = Math.max(top, new THREE.Box3().setFromObject(o).max.y); });
  top = Math.max(top, 23.5);
  const cam = new THREE.PerspectiveCamera(26, 1, 1, 400);
  const h = (top - 9.2) * 1.08, cy = (top + 9.2) / 2 + 0.2, d = h / 2 / Math.tan(13 * Math.PI / 180);
  cam.position.set(Math.sin(0.12) * d, cy + 1.2, Math.cos(0.12) * d); cam.lookAt(0, cy, 0);

  // ── hurt effects, all parented to the head ──
  const red = flat([205, 24, 34]), dark = flat([150, 10, 22]), sweatM = flat([160, 220, 255], 0.9), bruiseM = flat([96, 36, 92], 0.62), xM = flat([20, 12, 26]);
  bruiseM.polygonOffset = true; bruiseM.polygonOffsetFactor = -2;
  const drips = [];
  const addDrip = (big, fromHit = false) => {
    if (drips.length >= MAX_DRIPS) { const o = drips.shift(); m.head.remove(o.mesh); o.mesh.geometry.dispose(); }
    const centre = Math.random() < 0.35, x = centre ? (Math.random() < 0.5 ? -0.35 : 0.35) : (Math.random() < 0.5 ? -1 : 1) * (3.2 + Math.random() * 1.6);
    const y0 = 4.2 + Math.random() * 0.6, max = (centre ? 3.6 : 5.2 + Math.random() * 2.2) * (big ? 1.15 : 1);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1, 4, 8), Math.random() < 0.5 ? red : dark);
    m.head.add(mesh);
    drips.push({ mesh, x, y0, max, age: 0, hit: fromHit });
  };
  const dropDrip = (o) => { const i = drips.indexOf(o); if (i >= 0) drips.splice(i, 1); m.head.remove(o.mesh); o.mesh.geometry.dispose(); };
  const baseline = (lvl) => (lvl >= 4 ? 4 : lvl >= 3 ? 2 : 0);   // a clean face down to 40%; blood only from 60% and below
  /** Wipes up to n drips, hit drips first, then the oldest of the rest. */
  const wash = (n) => { for (let i = 0; i < n && drips.length; i++) dropDrip(drips.find((o) => o.hit) || drips[0]); };
  const place = (o) => {
    const len = Math.max(0.3, Math.min(o.max, 2.0 * Math.pow(o.age, 0.75)));
    const ym = o.y0 - len / 2, zz = surfZ(o.x, ym) + 0.55, slope = Math.atan2(HEAD[2] * 0.5 * (ym / HEAD[1] ** 2) * HEAD[1] * 0 + ym * 0.12, 1);
    o.mesh.scale.set(1, len / 1, 1); o.mesh.position.set(o.x, ym, zz); o.mesh.rotation.x = -slope * 1.0 - 0.18;
  };
  // Marks from hits (a scratch from a 12+ hit, a swelling knock from a 20+ hit; they fade) and green sparkles when you heal.
  const marks = [], sparks = [];
  const fadeMat = (c, o) => { const mt = flat(c, o); mt.transparent = true; mt.polygonOffset = true; mt.polygonOffsetFactor = -3; return mt; };
  const addMark = (kind, side) => {
    if (marks.length >= 4) dropMark(marks[0]);
    const g = new THREE.Group(), mats = [];
    if (kind === "scratch") for (let i = -1; i <= 1; i++) { const mt = fadeMat([170, 20, 30], 0.95); mats.push(mt); const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 0.12), mt); b.position.set(0, i * 0.5, 0); g.add(b); }
    else { const mt = fadeMat([110, 40, 96], 0.7); mats.push(mt); const k = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mt); k.scale.set(1.6, 1.3, 0.12); g.add(k); }
    const x = side * (2.2 + Math.random() * 0.9), y = (kind === "scratch" ? 1.4 : 0.2) + Math.random() * 1.1;
    g.position.set(x, y, surfZ(x, y) + 0.35); g.rotation.set(0, side * 0.35, kind === "scratch" ? 0.55 * side + (Math.random() - 0.5) * 0.4 : 0);
    m.head.add(g); marks.push({ g, mats, ttl: kind === "scratch" ? 11 : 16, life: kind === "scratch" ? 11 : 16 });
  };
  const dropMark = (o) => { const i = marks.indexOf(o); if (i >= 0) marks.splice(i, 1); m.head.remove(o.g); o.g.traverse((q) => q.geometry?.dispose()); for (const mt of o.mats) mt.dispose(); };
  const sparkle = (n) => {
    for (let i = 0; i < n; i++) {
      const mt = fadeMat(i % 2 ? [120, 255, 150] : [255, 255, 200], 0.95), sp = new THREE.Mesh(new THREE.SphereGeometry(0.34 + Math.random() * 0.2, 8, 6), mt);
      const x = (Math.random() * 2 - 1) * 4.4, y = -1 + Math.random() * 4.5; sp.position.set(x, y, surfZ(x, y) + 0.6);
      m.head.add(sp); sparks.push({ sp, mt, y0: y, t: -i * 0.07, x });
    }
  };
  const sweat = [-1, 1].map((sx) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), sweatM); s.scale.set(0.8, 1.2, 0.8); s.visible = false; m.head.add(s); return { s, sx, t: Math.random() * 2 }; });
  const bruises = [-1, 1].map((sx) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), bruiseM); b.position.set(sx * 2.1, 0.8, 5.55); b.rotation.y = sx * 0.32; b.scale.set(1.75, 1.45, 0.1); b.visible = false; m.head.add(b); return b; });
  const xs = [-1, 1].map((sx) => { const g = new THREE.Group(); for (const a of [Math.PI / 4, -Math.PI / 4]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.55, 0.3), xM); bar.rotation.z = a; g.add(bar); } g.position.set(sx * 2.2, 0.9, 6.5); g.rotation.y = sx * 0.32; g.visible = false; m.head.add(g); return g; });

  const S = { bigRelief: 0, snap: 1, big: 0, relief: 0, flinch: 0, side: 0, squint: 0, shut: 0, grunt: 0, hp: 100, t: 0, last: 0, lookV: 0 };
  const eyeBase = m.eyes.map((e) => e.eye.visible);
  const api = {
    /** amount = damage, side = which way the attacker is (0 = ahead), hpNow = health after the hit. */
    hit(amount, side = 0, hpNow = S.hp) {
      const big = amount >= 20, mid = amount >= 12;
      S.side = side || (Math.random() < 0.5 ? -1 : 1);
      // a nick barely moves the head; a heavy hit snaps it hard, shuts the eyes and leaves a knock
      S.flinch = big ? 1 : mid ? 0.7 : 0.38; S.snap = big ? 1.4 : 1;
      S.squint = big ? 0.9 : mid ? 0.7 : 0.45; S.grunt = big ? 1 : mid ? 0.6 : 0.3; if (big || hpNow <= 0) S.shut = big ? 0.7 : 0.5;
      if (mid) addMark("scratch", S.side); if (big) addMark("knock", -S.side);
      // blood only once you are down to 60% or less; above that a hit leaves a mark, not a bleed
      if (hpNow <= 60) { const k = big ? 2 : 1; for (let i = 0; i < k; i++) addDrip(big, true); }
    },
    /** A pickup: 5 = likes, 10 = small pack, 25 = big pack. Washes blood and marks, a relieved face and green sparkles. */
    heal(amount = 20) {
      const big = amount >= 20, small = amount >= 8;
      wash(Math.ceil(amount / 8)); if (small && marks.length) dropMark(marks[0]); if (big) while (marks.length) dropMark(marks[0]);
      S.relief = big ? 1.5 : small ? 0.7 : 0.3; S.bigRelief = big ? 1 : 0; sparkle(big ? 8 : small ? 4 : 1);
    },
    /** st = { hp, firing, grin, look } — call once a frame with the seconds since the last. */
    step(dt, st) {
      S.t += dt;
      const prevHp = S.hp; S.hp = st.hp;
      const stage = faceStage(st.hp), dead = st.hp <= 0, hurtLvl = dead ? 4 : stage;
      if (st.hp > prevHp) {
        if (prevHp <= 0) { while (drips.length) dropDrip(drips[0]); while (marks.length) dropMark(marks[0]); }   // a fresh start: clean face
        else { api.heal(st.hp - prevHp); while (drips.length > baseline(hurtLvl) && st.hp >= 90) dropDrip(drips[0]); if (st.hp >= 90) while (marks.length) dropMark(marks[0]); }
      }
      S.relief = Math.max(0, S.relief - dt);
      for (const k of ["flinch", "squint", "grunt", "shut"]) S[k] = Math.max(0, S[k] - dt * (k === "flinch" ? 2.2 : 1.6));
      // bleeding stays: a baseline of drips by stage, and they keep running
      for (let extra = drips.filter((o) => !o.hit).length - baseline(hurtLvl); extra > 0; extra--) dropDrip(drips.find((o) => !o.hit));   // healed up a stage
      while (drips.length < baseline(hurtLvl)) addDrip(false);
      // a drip from a hit dries up after a while; the bleeding that matches your health stays
      for (const o of drips.slice()) { o.age += dt; if (o.hit && o.age > 9 && drips.length > baseline(hurtLvl)) dropDrip(o); else place(o); }
      for (const o of marks.slice()) { o.ttl -= dt; if (o.ttl <= 0) { dropMark(o); continue; } const a = Math.min(1, o.ttl / 3) * 0.9; for (const mt of o.mats) mt.opacity = a; }
      for (const q of sparks.slice()) {
        q.t += dt; if (q.t < 0) { q.sp.visible = false; continue; } q.sp.visible = true;
        const f = q.t / 0.95; if (f >= 1) { m.head.remove(q.sp); q.sp.geometry.dispose(); q.mt.dispose(); sparks.splice(sparks.indexOf(q), 1); continue; }
        q.sp.position.set(q.x + Math.sin(q.t * 7 + q.x) * 0.25, q.y0 + f * 4.2, surfZ(q.x, q.y0 + f * 4.2) + 0.6); q.mt.opacity = (1 - f) * 0.95; q.sp.scale.setScalar(1 - f * 0.5);
      }
      // sweat from stage 2, bruises from stage 3, X eyes when dead
      sweat.forEach((w, i) => { w.s.visible = hurtLvl >= 2 && !dead; w.t += dt * (0.5 + hurtLvl * 0.15); const f = (w.t + i * 0.5) % 2.2 / 2.2; w.s.position.set(w.sx * (4.1 + f * 0.5), 3.4 - f * 3.6, surfZ(w.sx * 4.4, 3.4 - f * 3.6) + 0.4); w.s.scale.set(0.8, 1.2 - f * 0.4, 0.8); });
      bruises.forEach((b, i) => { b.visible = (hurtLvl >= 4 || (hurtLvl >= 3 && i === 0)) && !dead; });
      m.eyes.forEach((e, i) => { const on = !dead && eyeBase[i]; e.eye.visible = on; e.glint.visible = on && e.glint.visible; xs[i].visible = dead && e.sx !== undefined; });
      if (dead) xs.forEach((x) => { x.visible = true; });
      // eyes: tired lids by stage, squint on a hit, shut on a big one, narrowed while shooting
      const lid = [0, 0.18, 0.3, 0.42, 0.55][hurtLvl] * (S.relief > 0 ? (S.bigRelief ? 0 : 0.5) : 1) + (st.firing ? 0.28 : 0) + S.squint * 0.45 + S.shut;
      const bl = Math.min(1, lid);
      const breath = Math.sin(S.t * (2 + hurtLvl * 0.9)) * (0.4 + hurtLvl * 0.25);
      const jaw = Math.min(1, S.grunt * 0.9 + (dead ? 0.6 : 0) + (hurtLvl >= 4 ? 0.22 : 0) + (st.grin || S.relief > 0 ? (S.bigRelief && S.relief > 0.3 ? 0.35 : 0.12) : 0));
      const look = Number(st.look) || 0; S.lookV += (look - S.lookV) * Math.min(1, dt * 6);
      const flinchRot = S.flinch * 30 * S.side;
      driveToon(m, {
        values: { jawOpen: jaw / 1.6, eyeBlinkLeft: bl / 1.3, eyeBlinkRight: bl / 1.3 },
        headRotation: { x: -S.flinch * 12 * S.snap + (hurtLvl >= 4 ? 8 : 0) + breath, y: -S.side * S.flinch * 22 * S.snap + S.lookV * 18, z: flinchRot * 0.5 + (dead ? 14 : 0) },
      }, dt, false, 16);
      // idle blink when nothing else is going on
      if (!dead && !st.firing && !S.squint && !S.shut && hurtLvl < 1 && (S.t % 4) < 0.14) driveToon(m, { values: { eyeBlinkLeft: 0.77, eyeBlinkRight: 0.77, jawOpen: 0 }, headRotation: {} }, 0.001, false, 40);
    },
    render() { const w = canvas.clientWidth || 64; if (canvas.width !== Math.round(w * renderer.getPixelRatio())) renderer.setSize(w, w, false); renderer.render(scene, cam); },
    dispose() { renderer.dispose(); },
  };
  renderer.setSize(canvas.clientWidth || 64, canvas.clientWidth || 64, false);
  return api;
}
