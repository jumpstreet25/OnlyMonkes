// StuntMonke: edit freely. Changes pushed to main go live on onlymonkes.app automatically.
// StuntMonke hats (Ashman, 2026-12-17): five hats for the Monke Shop, 1,000 Banana Cash each. A hat is a group in the
// monke's head space (head sphere ≈ 5.3 across, top of the head at y ≈ 5, face towards +z), so it sits on the cartoon monke's head
// and turns with it. Worn hat in the page's store ("hat"), owned hats in "hats".
import * as THREE from "three";
import { lam, box, canvasTex } from "/viewer/stunt-parts.js";

export const HAT_PRICE = 1000;
export const HATS = {
  pumpkin: { name: "Pumpkin Hat", emoji: "🎃" },
  christmas: { name: "Christmas Hat", emoji: "🎅" },
  turkey: { name: "Turkey Hat", emoji: "🦃" },
  helmet: { name: "Motorcycle Helmet", emoji: "🏍️" },
  patriot: { name: "Red, White & Blue Hat", emoji: "🇺🇸" },
};
const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
const ball = (r, mat, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.scale.set(sx, sy, sz); return m; };

const BUILD = {
  pumpkin() {
    const g = new THREE.Group(), orange = lam(0xf07b12), dark = lam(0xc25a05), green = lam(0x3f7d2a), brown = lam(0x5b3b1a);
    const body = ball(4.9, orange, 1.12, 0.78, 1.05); body.position.y = 5.2; g.add(body);
    const ribs = new THREE.Group(); ribs.scale.set(1.12, 0.78, 1.05); ribs.position.y = 5.2; g.add(ribs);
    for (let i = 0; i < 6; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(4.95, 0.34, 6, 28, Math.PI), dark); rib.rotation.y = (i / 6) * Math.PI; ribs.add(rib); }   // the ribs
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 2.2, 8), brown); stem.position.set(0, 8.9, 0); stem.rotation.z = 0.25; g.add(stem);
    const leaf = ball(1.4, green, 1.6, 0.25, 0.9); leaf.position.set(1.6, 8.3, 0.4); leaf.rotation.z = -0.4; g.add(leaf);
    return g;
  },
  christmas() {
    const g = new THREE.Group(), red = lam(0xd62828), white = lam(0xfafafa);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.7, 9, 18), red); cone.position.set(0, 8.7, -1.4); cone.rotation.x = -0.42; g.add(cone);
    const band = new THREE.Mesh(new THREE.TorusGeometry(5.05, 1.15, 10, 28), white); band.rotation.x = Math.PI / 2; band.scale.set(1.1, 1, 0.95); band.position.y = 4.4; g.add(band);
    const pom = ball(1.5, white); pom.position.set(0, 11.4, -5.2); g.add(pom);
    return g;
  },
  turkey() {
    const g = new THREE.Group(), brown = lam(0x8a5a2b), tan = lam(0xc99456), red = lam(0xd62828), orange = lam(0xf2a30f);
    const body = ball(3.3, brown, 1.2, 0.95, 1.25); body.position.set(0, 6.2, 0); g.add(body);
    const cols = [0xb5651d, 0xe07b00, 0xd62828, 0xf2c14e, 0x8c5a2b, 0xd62828, 0xe07b00];
    cols.forEach((c, i) => {                  // the tail fan, behind (−z)
      const a = -0.95 + (i / (cols.length - 1)) * 1.9, f = box(1.5, 6.6, 0.35, lam(c)); f.geometry.translate(0, 3.3, 0);
      f.position.set(0, 6.6, -2.4); f.rotation.set(-0.35, 0, a); g.add(f);
    });
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.0, 3, 8), tan); neck.position.set(0, 7.8, 2.4); neck.rotation.x = 0.25; g.add(neck);
    const head = ball(1.35, tan); head.position.set(0, 9.2, 3.1); g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), orange); beak.rotation.x = Math.PI / 2; beak.position.set(0, 9.05, 4.4); g.add(beak);
    const wattle = ball(0.5, red, 0.8, 1.5, 0.8); wattle.position.set(0, 8.3, 4.0); g.add(wattle);
    for (const s of [-1, 1]) { const eye = ball(0.2, basic(0x111111)); eye.position.set(s * 0.8, 9.5, 4.0); g.add(eye); }
    return g;
  },
  helmet() {
    const g = new THREE.Group(), shell = lam(0x1f6feb), white = lam(0xf5f5f5), glass = new THREE.MeshLambertMaterial({ color: 0x15202e, transparent: true, opacity: 0.85 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6.2, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), shell); dome.scale.set(1.08, 0.98, 1.06); dome.position.y = 0.4; g.add(dome);
    const stripe = box(1.6, 0.25, 12.2, white); stripe.position.set(0, 6.7, 0); g.add(stripe);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(6.0, 0.55, 8, 32), lam(0x16171b)); rim.rotation.x = Math.PI / 2; rim.scale.set(1.08, 1.06, 1); rim.position.y = -2.7; g.add(rim);
    const peak = box(9.5, 0.5, 3.2, shell); peak.position.set(0, 3.2, 6.6); peak.rotation.x = 0.3; g.add(peak);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(6.35, 6.35, 3.2, 28, 1, true, -0.95, 1.9), glass); visor.scale.set(1.08, 1, 1.06); visor.rotation.y = Math.PI / 2 + 0.0; visor.position.y = 1.9; visor.material.side = THREE.DoubleSide; g.add(visor);
    for (const s of [-1, 1]) { const strap = box(0.6, 3.4, 0.5, lam(0x16171b)); strap.position.set(s * 6.3, -4.4, 1.5); g.add(strap); }
    return g;
  },
  patriot() {
    const g = new THREE.Group();
    const stripes = canvasTex(128, 64, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#ffffff" : "#d62839"; x.fillRect(i * (w / 8), 0, w / 8 + 1, h); } }, true);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.9, 7.4, 28, 1, true), new THREE.MeshLambertMaterial({ map: stripes })); crown.position.y = 8.2; g.add(crown);
    const topTex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = "#1b3a8a"; x.fillRect(0, 0, w, h); x.fillStyle = "#ffffff"; x.font = "900 44px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("★", w / 2, h / 2 + 2); });
    const top = new THREE.Mesh(new THREE.CircleGeometry(3.7, 28), new THREE.MeshBasicMaterial({ map: topTex })); top.rotation.x = -Math.PI / 2; top.position.y = 11.9; g.add(top);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 0.5, 32), lam(0x1b3a8a)); brim.position.y = 4.7; brim.scale.z = 0.95; g.add(brim);
    const bandM = new THREE.Mesh(new THREE.CylinderGeometry(3.95, 4.0, 1.6, 28), lam(0x1b3a8a)); bandM.position.y = 5.6; g.add(bandM);
    return g;
  },
};
export function buildHat(id) { const f = BUILD[id]; return f ? f() : null; }
