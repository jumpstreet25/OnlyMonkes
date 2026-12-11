// MonkeCaves on the graphics chip (2026-12-11, owner: "most use the Seeker — why is it slow").
//
// The CPU renderer in caves.js walks every column through the map (cheap) and then fills every pixel
// of floor, ceiling, wall and sky itself (the expensive half, ~7–10 ms a frame at the Seeker's 2×).
// Here the walk stays on the CPU, but each stretch of a column it would have filled becomes one small
// record ("span"); the GPU fills those pixels with the same textures, light and fog. Sprites, the
// weapon and screen effects still draw on the CPU into a see-through layer (`buf`), composited on top:
//   final = layer.rgb + world.rgb × (1 − layer.a)
// so opaque pixels cover, alpha-0 pixels add light, and a part-alpha pixel mixes (see caves.js).
//
// Drawing only: the rules never see any of this. WebGL 2 or nothing (createGL returns null and the
// game stays on the CPU renderer).

export const SPAN_FLOATS = 20;
export const T_FLOOR = 0, T_CEIL = 1, T_SKY = 2, T_WALL = 3;
const TILE = 32, ATLAS_TILES = 32, ATLAS = TILE * ATLAS_TILES; // 1024×1024, 1024 tiles

const VS = `#version 300 es
layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2;
layout(location=3) in vec4 a3; layout(location=4) in vec4 a4;
uniform vec2 uSize; uniform float uShift;
flat out vec4 v0; flat out vec4 v1; flat out vec4 v2; flat out vec4 v3; flat out vec4 v4;
void main() {
  int c = gl_VertexID;
  float cx = (c == 1 || c == 2 || c == 4) ? 1.0 : 0.0, cy = (c == 2 || c == 4 || c == 5) ? 1.0 : 0.0;
  float px = a0.x + cx + uShift, py = mix(a0.y, a0.z, cy);
  gl_Position = vec4(px / uSize.x * 2.0 - 1.0, 1.0 - py / uSize.y * 2.0, 0.0, 1.0);
  v0 = a0; v1 = a1; v2 = a2; v3 = a3; v4 = a4;
}`;

// Same arithmetic as caves.js floorSpan / ceilSpan / wallSpan / the wall column / panoAt, with exact
// texel fetches (no filtering), so the picture matches the CPU one (light is blended per pixel here
// instead of every 8 rows, a touch smoother).
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uAtlas, uLR, uLG, uLB, uPano;
uniform vec2 uSize, uPos, uDir, uPlane; uniform float uHalf, uLmax; uniform ivec2 uMap, uPanoSize;
flat in vec4 v0; flat in vec4 v1; flat in vec4 v2; flat in vec4 v3; flat in vec4 v4;
out vec4 o;
vec3 tex(float tile, int tx, int ty) { int t = int(tile); return texelFetch(uAtlas, ivec2((t % ${ATLAS_TILES}) * ${TILE} + tx, (t / ${ATLAS_TILES}) * ${TILE} + ty), 0).rgb * 255.0; }
vec3 L(ivec2 i) { return vec3(texelFetch(uLR, i, 0).r, texelFetch(uLG, i, 0).r, texelFetch(uLB, i, 0).r); }
vec3 lightAt(vec2 w, float f) {
  vec2 g = w - 0.5; ivec2 i = ivec2(floor(g)); vec2 fr = g - vec2(i);
  if (i.x < 0 || i.y < 0 || i.x >= uMap.x - 1 || i.y >= uMap.y - 1) return vec3(f);
  return (L(i) * (1.0 - fr.x) * (1.0 - fr.y) + L(i + ivec2(1, 0)) * fr.x * (1.0 - fr.y) + L(i + ivec2(0, 1)) * (1.0 - fr.x) * fr.y + L(i + ivec2(1, 1)) * fr.x * fr.y) * f;
}
float fog(float d) { return max(0.12, min(1.0, 1.25 - d * 0.085)); }
void main() {
  float y = floor(uSize.y - gl_FragCoord.y), x = v0.x; int type = int(v0.w);
  vec3 col;
  if (type <= 1) {
    vec2 r = uDir + uPlane * (2.0 * x / uSize.x - 1.0);
    float d = type == 0 ? v2.w / (y - uHalf) : v2.w / (uHalf - y);
    vec2 w = uPos + d * r;
    int tx = int(floor(w.x * 32.0)) & 31, ty = (int(floor(w.y * 32.0)) + int(v1.y)) & 31;
    col = floor(min(vec3(255.0), tex(v1.x, tx, ty) * min(vec3(uLmax), lightAt(w, fog(d)))));
  } else if (type == 2) {
    int vy = clamp(uPanoSize.y - 1 - int(floor((uHalf - y) / (uSize.y * 0.62) * float(uPanoSize.y))), 0, uPanoSize.y - 1);
    col = texelFetch(uPano, ivec2(int(v1.y), vy), 0).rgb * 255.0;
  } else {
    float v = v1.z + (y - v0.y) * v1.w;
    vec3 c = tex(v4.z >= 0.0 && y >= v4.w ? v4.z : v1.x, int(v1.y), int(trunc(v)) & 31);
    if (y >= v4.x) { float g = 1.0 + 0.55 * v4.y; col = floor(min(vec3(255.0), vec3(c.r * v2.r * g + 30.0 * v4.y, c.g * v2.g * g + 18.0 * v4.y, c.b * v2.b * 0.7 + 10.0))); }
    else col = floor(min(vec3(255.0), c * v2.rgb * clamp(1.0 - (v3.x - y) * v3.y, v3.z, v3.w)));
  }
  o = vec4(col / 255.0, 1.0);
}`;

// The CPU layer on top (premultiplied: rgb added, alpha = how much of the world it hides).
const VS_Q = `#version 300 es
uniform float uShift; uniform vec2 uSize;
out vec2 vp;
void main() {
  int c = gl_VertexID;
  vec2 q = vec2((c == 1 || c == 2 || c == 4) ? 1.0 : 0.0, (c == 2 || c == 4 || c == 5) ? 1.0 : 0.0);
  vp = q * uSize;
  gl_Position = vec4((q.x * uSize.x + uShift) / uSize.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0);
}`;
const FS_Q = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uLayer; uniform vec4 uTint; uniform int uMode;
in vec2 vp; out vec4 o;
void main() { o = uMode == 0 ? texelFetch(uLayer, ivec2(vp), 0) : uTint; }`;

function program(gl, vs, fs) {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

export function createGL() {
  const canvas = document.createElement("canvas");
  let gl = null;
  try { gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }); } catch { gl = null; }
  if (!gl) return null;
  let world, quad;
  try { world = program(gl, VS, FS); quad = program(gl, VS_Q, FS_Q); } catch (e) { console.warn("[caves-gl]", e); return null; }

  const texture = (unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const tAtlas = texture(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ATLAS, ATLAS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const tLR = texture(1), tLG = texture(2), tLB = texture(3), tPano = texture(4), tLayer = texture(5);
  gl.activeTexture(gl.TEXTURE4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  const vao = gl.createVertexArray(), vbo = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SPAN_FLOATS * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);
  const emptyVao = gl.createVertexArray();

  let tiles = new Map(), nTiles = 0; let mapKey = "", panoObj = null, layerW = 0, layerH = 0, vboCap = 0, lost = false;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; });

  const api = {
    canvas,
    spans: new Float32Array(SPAN_FLOATS * 8192), n: 0,
    get ok() { return !lost && !gl.isContextLost(); },
    resize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
    /** Atlas slot of a 32×32 texture (uploaded the first time it's seen; a full atlas starts over). */
    tile(t) {
      let i = tiles.get(t);
      if (i !== undefined) return i;
      if (nTiles >= ATLAS_TILES * ATLAS_TILES) { nTiles = 0; tiles = new Map(); }
      i = nTiles++; tiles.set(t, i);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tAtlas);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % ATLAS_TILES) * TILE, ((i / ATLAS_TILES) | 0) * TILE, TILE, TILE, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(t.buffer, t.byteOffset, TILE * TILE * 4));
      return i;
    },
    /** Room for `more` spans. */
    grow(more) {
      if ((api.n + more) * SPAN_FLOATS <= api.spans.length) return;
      const s = new Float32Array(Math.max(api.spans.length * 2, (api.n + more) * SPAN_FLOATS)); s.set(api.spans); api.spans = s;
    },
    setPano(pano, w, h) {
      if (pano === panoObj) return; panoObj = pano;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tPano);
      if (pano) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pano.buffer, pano.byteOffset, w * h * 4));
      api.panoW = w; api.panoH = h;
    },
    setLight(LR, LG, LB, mw, mh) {
      const key = `${mw}x${mh}`;
      for (const [unit, t, a] of [[1, tLR, LR], [2, tLG, LG], [3, tLB, LB]]) {
        gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        if (key !== mapKey) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, mw, mh, 0, gl.RED, gl.FLOAT, a);
        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, mw, mh, gl.RED, gl.FLOAT, a);
      }
      mapKey = key; api.mw = mw; api.mh = mh;
    },
    /** Draw this frame's spans, then the CPU layer, then the hurt tint; `shift` = screen shake (px). */
    draw({ W, H, half, pos, dir, plane, lmax, shift, layer, hurt }) {
      gl.viewport(0, 0, W, H);
      gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(world.p);
      const u = world.u;
      gl.uniform1i(u.uAtlas, 0); gl.uniform1i(u.uLR, 1); gl.uniform1i(u.uLG, 2); gl.uniform1i(u.uLB, 3); gl.uniform1i(u.uPano, 4);
      gl.uniform2f(u.uSize, W, H); gl.uniform1f(u.uShift, shift); gl.uniform1f(u.uHalf, half); gl.uniform1f(u.uLmax, lmax);
      gl.uniform2f(u.uPos, pos[0], pos[1]); gl.uniform2f(u.uDir, dir[0], dir[1]); gl.uniform2f(u.uPlane, plane[0], plane[1]);
      gl.uniform2i(u.uMap, api.mw || 1, api.mh || 1); gl.uniform2i(u.uPanoSize, api.panoW || 1, api.panoH || 1);
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const bytes = api.n * SPAN_FLOATS * 4;
      if (bytes > vboCap) { vboCap = Math.max(bytes, vboCap * 2, 1 << 16); gl.bufferData(gl.ARRAY_BUFFER, vboCap, gl.DYNAMIC_DRAW); }
      if (api.n) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, api.spans, 0, api.n * SPAN_FLOATS); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, api.n); }
      gl.bindVertexArray(emptyVao);
      gl.useProgram(quad.p);
      gl.uniform2f(quad.u.uSize, W, H); gl.uniform1f(quad.u.uShift, shift); gl.uniform1i(quad.u.uLayer, 5);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tLayer);
      if (layerW !== W || layerH !== H) { layerW = W; layerH = H; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, layer); }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, layer);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(quad.u.uMode, 0); gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (hurt) { // caves.js hurt flash: blue, green × 0.6, red + 70
        gl.blendFunc(gl.ONE, gl.CONSTANT_COLOR); gl.blendColor(1, 0.6, 0.6, 1);
        gl.uniform1i(quad.u.uMode, 1); gl.uniform4f(quad.u.uTint, 70 / 255, 0, 0, 1); gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      gl.disable(gl.BLEND); gl.bindVertexArray(null);
      api.n = 0;
    },
  };
  return api;
}
