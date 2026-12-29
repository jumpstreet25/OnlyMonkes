// Solana Cup scenery (2026-12-29, owner: each track is a year of Solana). Drawing only: the road, ramps and
// bounce pads come from racer-sim.js ERAS. Uses its own random stream, and the daily tracks never call it.
// "cup-2024" Monke Mania: Saga Monkes airdropped to Saga owners (January 2024), crates coming down on
// parachutes, bounce pads for MonkeBounce, and the community wall.
import * as THREE from "three";

const WALL = "/viewer/kart-monke-wall.png"; // scripts/racer/gen-monke-wall.py: 12 x 4 portraits, 32 px each
const SIGNS = [
  ["8,505 MONKES", "FREE TO SAGA OWNERS · JAN 2024", "#14F195"],
  ["THE FIRST 8,505", "TOOK A CHANCE ON A PHONE", "#ffd23f"],
  ["100 ONE-OF-ONES", "APRIL 2024", "#ff7ad9"],
  ["KRTV + NIFTEENFT", "CREATORS OF SAGA MONKES", "#ffd23f"],
  ["TECH NOIR", "1,026 MONKES · DEC 2025", "#8fe3ff"],
  ["MONKEBOUNCE", "BY SAGA MONKES", "#14F195"],
  ["ONLYMONKES", "SINCE FEB 23, 2026", "#ffd23f"],
];

export function buildEra(id, ctx) {
  return id === "cup-2024" ? monkeMania(ctx) : null;
}

function monkeMania({ scene, T, canvasTex, groundY, offTrack, heightAt, hazardXZ, rng, high, inTunnel, ROAD_W, SHOULDER, BOUNCE_R, halo, haloTex }) {
  const R = rng(T.seed ^ 0x2024), N = T.N, edge = ROAD_W / 2 + SHOULDER;
  const at = (i, side) => { const k = ((i % N) + N) % N, p = T.pts[k], n = T.nor[k]; return [p[0] + n[0] * side, p[1] + n[1] * side]; };
  const yaw = (i) => -Math.atan2(T.tan[i][1], T.tan[i][0]);
  const used = [];
  /** The straightest free roadside spot near `want` of the lap, `half` points either way. */
  function spot(want, half) {
    let best = -1, bs = Infinity;
    for (let d = -75; d <= 75; d += 3) {
      const i = (Math.round(want * N) + d + N) % N; let s = Math.abs(d) * 0.002, ok = !used.some((u) => Math.min(Math.abs(u[0] - i), N - Math.abs(u[0] - i)) < u[1] + half + 4);
      for (let k = -half; k <= half && ok; k++) { const q = (i + k + N) % N; s += Math.abs(T.curv[q]); if (inTunnel(T, q, 4)) ok = false; }
      if (ok && s < bs) { bs = s; best = i; }
    }
    if (best >= 0) used.push([best, half]);
    return best;
  }
  const sheet = new THREE.TextureLoader().load(WALL);
  sheet.colorSpace = THREE.SRGBColorSpace; sheet.magFilter = THREE.NearestFilter; sheet.generateMipmaps = false; sheet.minFilter = THREE.LinearFilter;
  const steel = new THREE.MeshLambertMaterial({ color: 0x1b1530 });

  // ── The community wall: a long bend-free stretch lined with portraits, both sides ──
  const wallAt = [], posts = []; // posts: [x, z, top], each down to the ground
  for (const f of [0.12, 0.62]) {
    const c = spot(f, 16); if (c < 0) continue; wallAt.push(c);
    for (const sg of [-1, 1]) {
      const pos = [], uv = [], idx = []; const cols = 12, rows = 2, H = 9, span = 32;
      for (let k = 0; k < cols; k++) for (let r = 0; r < rows; r++) {
        const a = at(c - 16 + Math.round((k * span) / cols), sg * (edge + 4)), b = at(c - 16 + Math.round(((k + 1) * span) / cols), sg * (edge + 4));
        const ya = T.y[(c - 16 + Math.round((k * span) / cols) + N) % N] + 1 + r * H, yb = T.y[(c - 16 + Math.round(((k + 1) * span) / cols) + N) % N] + 1 + r * H, v = pos.length / 3;
        pos.push(a[0], ya, a[1], b[0], yb, b[1], b[0], yb + H - 0.5, b[1], a[0], ya + H - 0.5, a[1]);
        const row = (sg < 0 ? 0 : 2) + r, u0 = k / 12, u1 = (k + 1) / 12, v0 = 1 - (row + 1) / 4, v1 = 1 - row / 4, flip = sg > 0;
        uv.push(flip ? u1 : u0, v0, flip ? u0 : u1, v0, flip ? u0 : u1, v1, flip ? u1 : u0, v1);
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: sheet, side: THREE.DoubleSide })));
      for (let k = -16; k <= 16; k += 8) { const [x, z] = at(c + k, sg * (edge + 4.8)); posts.push([x, z, T.y[(c + k + N) % N] + 1 + rows * H]); }
    }
  }

  // ── The story, on signs over the road (roadside boards fell outside a phone held upright) ──
  SIGNS.forEach(([big, small, col], k) => {
    const i = spot((k + 0.55) / SIGNS.length, 4); if (i < 0) return;
    const [x, z] = at(i, 0);
    const tex = canvasTex(512, 192, (g, w, h) => {
      g.fillStyle = "#120a26"; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = col;
      let px = 62; do { g.font = `italic 900 ${px}px ui-monospace, monospace`; px -= 2; } while (g.measureText(big).width > w - 56);
      g.fillText(big, w / 2, 78);
      g.fillStyle = "#ffffff"; px = 30; do { g.font = `800 ${px}px ui-monospace, monospace`; px -= 1; } while (g.measureText(small).width > w - 56);
      g.fillText(small, w / 2, 138);
    }, false);
    const b = new THREE.Group(); b.position.set(x, T.y[i] + 10, z); b.rotation.y = yaw(i) - Math.PI / 2;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(38, 14.25), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(0, 13, 0.45); b.add(face);
    const back = new THREE.Mesh(new THREE.BoxGeometry(39.5, 15.4, 0.7), steel); back.position.y = 13; b.add(back);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(edge * 2 + 5, 1, 1), steel); beam.position.set(0, 13, -0.8); b.add(beam);
    for (const s of [-1, 1]) { const [px2, pz2] = at(i, s * (edge + 2)); posts.push([px2, pz2, T.y[i] + 24]); }
    scene.add(b);
  });

  {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, posts.length), m = new THREE.Matrix4();
    posts.forEach(([x, z, y1], k) => { const y0 = Math.min(groundY(x, z) - 2, y1 - 4); im.setMatrixAt(k, m.makeScale(1, y1 - y0, 1).setPosition(x, (y0 + y1) / 2, z)); });
    im.frustumCulled = false; scene.add(im);
  }

  // ── The airdrop: crates of Monkes under parachutes, landing beside the road ──
  const crateTex = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = "#b07a3c"; g.fillRect(0, 0, w, h); g.fillStyle = "#8a5a2a"; for (const y of [16, 32, 48]) g.fillRect(0, y, w, 2);
    g.fillStyle = "#5b3a1a"; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
    g.fillStyle = "#14F195"; g.fillRect(12, 20, 40, 24); g.fillStyle = "#120a26"; g.font = "900 17px ui-monospace, monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("MONKE", w / 2, 33, 38);
  }, false);
  const want = high ? 30 : 16, drops = [];
  for (let t = 0; t < 900 && drops.length < want; t++) {
    const i = Math.floor(R() * N), sg = R() < 0.5 ? -1 : 1, off = edge + 14 + R() * 34, [x, z] = at(i, sg * off);
    if (inTunnel(T, i, 10) || !offTrack(x, z, edge + 9)) continue;
    drops.push({ x, z, g: groundY(x, z), top: 95 + R() * 50, sp: 9 + R() * 6, ph: R() * 40, r: R() * 6.28, s: 0.9 + R() * 0.5 });
  }
  const boxG = new THREE.BoxGeometry(5, 5, 5), chuteG = new THREE.SphereGeometry(6.5, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2); chuteG.scale(1, 0.75, 1); chuteG.translate(0, 9, 0);
  const lineG = new THREE.ConeGeometry(6.2, 8.5, 5, 1, true); lineG.rotateX(Math.PI); lineG.translate(0, 5, 0);
  const boxes = new THREE.InstancedMesh(boxG, new THREE.MeshLambertMaterial({ map: crateTex }), drops.length);
  const chutes = new THREE.InstancedMesh(chuteG, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true }), drops.length);
  const lines = new THREE.InstancedMesh(lineG, new THREE.MeshBasicMaterial({ color: 0xf4f0ff, wireframe: true, transparent: true, opacity: 0.45 }), drops.length);
  const cols = [0x9945ff, 0x14f195, 0xffd23f, 0xff7ad9].map((c) => new THREE.Color(c));
  drops.forEach((d, k) => chutes.setColorAt(k, cols[k % cols.length]));
  for (const m of [boxes, chutes, lines]) { m.frustumCulled = false; scene.add(m); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), HOLD = 7;
  function dropCrates(t) {
    drops.forEach((d, k) => {
      const fall = d.top / d.sp, u = (t + d.ph) % (fall + HOLD), down = u >= fall, y = down ? 0 : d.top - u * d.sp, sw = down ? 0 : Math.sin(t * 1.3 + d.r) * 0.16;
      const x = d.x + (down ? 0 : Math.sin(t * 0.6 + d.r) * 3), fold = down ? Math.max(0, 1 - (u - fall) * 1.6) : 1, end = Math.min(1, Math.max(0, (fall + HOLD - u) * 1.5));
      q.setFromEuler(e.set(sw, d.r, sw));
      m4.compose(v.set(x, d.g + 2.2 * d.s + y, d.z), q, sc.setScalar(d.s * Math.max(0.001, end))); boxes.setMatrixAt(k, m4);
      m4.compose(v, q, sc.set(d.s * Math.max(0.001, fold), d.s * Math.max(0.001, fold), d.s * Math.max(0.001, fold))); chutes.setMatrixAt(k, m4); lines.setMatrixAt(k, m4);
    });
    boxes.instanceMatrix.needsUpdate = chutes.instanceMatrix.needsUpdate = lines.instanceMatrix.needsUpdate = true;
  }

  // ── Bounce pads ──
  const padTex = canvasTex(128, 128, (g, w) => {
    const c = w / 2; for (const [r, col] of [[62, "#0b2a1f"], [56, "#14F195"], [42, "#0b2a1f"], [36, "#9945FF"], [20, "#ffd23f"]]) { g.fillStyle = col; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill(); }
    g.fillStyle = "#120a26"; g.beginPath(); g.moveTo(c, c - 13); g.lineTo(c + 12, c + 5); g.lineTo(c - 12, c + 5); g.fill(); g.fillRect(c - 4, c + 4, 8, 9);
  }, false);
  const top = new THREE.MeshBasicMaterial({ map: padTex }), rim = new THREE.MeshLambertMaterial({ color: 0x5b2ba8 }), pads = new Map();
  for (const b of T.bounces || []) {
    const [x, z] = hazardXZ(T, b), y = heightAt(T, b.i, x, z), g = new THREE.Group();
    g.position.set(x, y + 0.1, z); g.rotation.y = yaw(b.i);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(BOUNCE_R, BOUNCE_R + 0.5, 0.9, 24), [rim, top, rim]); disc.position.y = 0.35; g.add(disc);
    const glow = halo(new THREE.Mesh(new THREE.PlaneGeometry(BOUNCE_R * 3.4, BOUNCE_R * 3.4), new THREE.MeshBasicMaterial({ map: haloTex, color: 0x14f195, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.12; g.add(glow);
    scene.add(g); pads.set(b.i, { g, hit: 9 });
  }

  let t = 0;
  dropCrates(0);
  const signAt = used.filter((u) => u[1] === 4).map((u) => u[0]);
  return {
    name: "2024 · MONKE MANIA",
    wallAt, signAt,
    bounce(i) { const p = pads.get(i); if (p) p.hit = 0; },
    tick(dt) {
      t += dt; dropCrates(t);
      for (const p of pads.values()) if (p.hit < 1) { p.hit += dt; p.g.scale.y = 1 + Math.sin(p.hit * 26) * Math.exp(-p.hit * 6) * 1.6; } else p.g.scale.y = 1;
    },
  };
}
