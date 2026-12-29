// #4151, the OnlyTreasury monke (2026-12-29): the cartoon monke hanging off a bunch of banana balloons over one big
// ramp, in a few StuntMonke runs. Where he hangs and what counts as a catch are riding rules (stunt-sim.js); this file
// is only how he looks, plus the private test switch.
// While testing: /viewer/stunt?monke=1&k=<key> puts him in every run. Only the key's hash is here. Without it the game
// is unchanged. monke=2 is the real thing: the server deals each run's street and whether he is in it (worker
// stuntDeal.ts), the same for everyone's repeat asks inside two minutes, so nobody can pick or reroll him on the phone.
import * as THREE from "three";
import { S } from "/viewer/stunt-parts.js";

export const NUMBER = 4151;
const KEY_HASH = 64047408;
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export function testing(params) {
  if (!["1", "2"].includes(params.get("monke"))) return false;
  return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || hash(params.get("k") || "") === KEY_HASH;
}
export const dealTest = () => ({ nth: 1 + Math.floor(Math.random() * 2) });

/** Runs dealt by the server, asked for ahead of time so a restart never waits. No answer = a normal run without him. */
export function dealer({ gid, k }) {
  let next = null, busy = false;
  const usedKey = "stunt:dealslot";
  const ask = async () => {
    if (busy) return; busy = true;
    try {
      const r = await fetch("/api/stunt/deal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gid, k }) });
      const d = r.ok ? await r.json() : null;
      if (d?.on && Number.isInteger(d.seed) && (d.nth === null || [1, 2, 3].includes(d.nth))) next = { ...d, at: Date.now() };
    } catch { /* offline: a normal run */ }
    busy = false;
  };
  ask();
  return {
    /** The deal for the run starting now, or null. He shows up once per two-minute window, not on every quick restart. */
    take() {
      const d = next; next = null; ask();
      if (!d || Date.now() - d.at > 30 * 60_000) return null;
      if (d.nth !== null) { let used = null; try { used = localStorage.getItem(usedKey); localStorage.setItem(usedKey, String(d.slot)); } catch { /* private mode */ } if (used === String(d.slot)) return { ...d, nth: null }; }
      return d;
    },
  };
}

/** g: the whole thing, its origin at the monke's middle. */
export function buildHanger(scene, monke) {
  const g = new THREE.Group(), swing = new THREE.Group(); g.add(swing); scene.add(g); g.visible = false;
  const m = monke.root; m.position.y = -10; m.rotation.y = -0.5; swing.add(m);   // facing the rider, half to the camera
  for (const k of ["L", "R"]) { monke.arms[k].rotation.set(Math.PI - 0.15, 0, (k === "L" ? 1 : -1) * 0.12); if (monke.elbows?.[k]) monke.elbows[k].rotation.x = 0; }
  const string = new THREE.LineBasicMaterial({ color: 0xfff6d8 }), pts = [];
  const geo = new THREE.SphereGeometry(4.6, 14, 10); geo.scale(1, 1.2, 1);
  [[-7, 35, 0, 0xffd23f], [7, 36, 1, 0xffd23f], [0, 41, -2, 0xffe27a], [-3, 31, 4, 0xff8ac8], [4, 30, -4, 0x7dff9a]].forEach(([x, y, z, c]) => {
    const b = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 })); b.position.set(x, y, z); swing.add(b);
    pts.push(0, 12, 0, x, y - 5.4, z);
  });
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); swing.add(new THREE.LineSegments(lg, string));
  let t = 0, away = 0, was = null;
  return {
    g,
    /** spot: track.monke or undefined. rider: { x, y } in world units, where he holds on once grabbed. */
    update(dt, spot, rider) {
      t += dt; if (!spot) { g.visible = false; was = null; return; }
      if (was !== spot.state) { was = spot.state; away = 0; }
      g.visible = true; swing.rotation.z = Math.sin(t * 2.2) * 0.12;
      if (spot.state === "hang") g.position.set(spot.x * S, spot.y * S + Math.sin(t * 1.7) * 2, 0);
      else if (spot.state === "held") g.position.set(rider.x - 14, rider.y + 14, 0);
      else { away += dt; g.position.set(rider.x - 14 + away * 25, g.position.y + dt * (25 + away * 70), 0); g.visible = away < 3.5; }   // off he floats, in view
    },
  };
}
