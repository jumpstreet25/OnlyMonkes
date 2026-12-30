// #4151, the OnlyTreasury monke (2026-12-29): the cartoon monke hanging off a bunch of banana balloons over one big
// ramp, in a few StuntMonke runs. Where he hangs and what counts as a catch are riding rules (stunt-sim.js); this file
// is only how he looks, plus the private test switch.
// While testing: /viewer/stunt?monke=1&k=<key> puts him in every run. Only the key's hash is here. Without it the game
// is unchanged. monke=2 is the real thing: he is there as often as in the campaign. Either way the run is dealt and
// checked by the referee (fair.js), so nobody can pick, reroll or make him up on the phone.
import * as THREE from "three";
import { S } from "/viewer/stunt-parts.js";

export const NUMBER = 4151;
const KEY_HASH = 64047408;
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export function testing(params) {
  if (!["1", "2"].includes(params.get("monke"))) return false;
  return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || hash(params.get("k") || "") === KEY_HASH;
}
export const dealTest = () => ({ nth: 1 });

/** How the run went with him, for the crash card: { kind, title, text }, or null when he wasn't in it. */
export function result(run, track) {
  const mk = track.monke;
  if (run.caught) return { kind: "caught", title: `YOU CAUGHT #${NUMBER}!`, text: "Grabbed, tricked and landed." };
  if (!track.hunt) return null;
  if (mk?.state === "gone") return { kind: "gone", title: `#${NUMBER} GOT AWAY`, text: run.slipped === "trick" ? "You had him! Do a trick on that same jump next time." : "You had him! Land the jump next time." };
  const left = mk ? Math.round(mk.x - run.x) : null;
  if (left !== null && left < 3) return { kind: "gone", title: `YOU MISSED #${NUMBER}`, text: "Hit his ramp at full speed and touch him in the air." };
  return { kind: "far", title: `YOU DIDN'T REACH #${NUMBER}`, text: left ? `He was ${left} m further on.` : "He hangs over a big ramp further down the street." };
}
/** The line on screen while riding, or "": from when his ramp comes into range until he is caught or gone. */
export function tip(run, track) {
  const mk = track.monke; if (!mk || run.mode === "crashed") return "";
  if (mk.state === "held") return "GOT HIM! Trick, then land it";
  const left = Math.round(mk.x - (run.air ? run.air.cx : run.x));
  return mk.state === "hang" && left > 0 ? `🍌 #${NUMBER} in ${left} m${left < 90 ? " · full speed!" : ""}` : "";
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
