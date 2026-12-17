// Chill lowfi background music for StuntMonke (Ashman, 2026-12-17). All made live with WebAudio, so there are
// no files to download: soft electric-piano chords, a mellow bass, a swung boom-bap beat and vinyl crackle.
// start() must be called from a tap or key press (browsers block audio before that).
const CHORDS = [   // Fmaj7 · Em7 · Dm7 · Cmaj7 (MIDI notes), one bar each
  [53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59],
];
const BASS = [41, 40, 38, 36];
const BPM = 76, STEP = 60 / BPM / 4;           // sixteenth note
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createMusic() {
  let sirenO = null, sirenG = null, ctx = null, master = null, timer = null, nextT = 0, step = 0, on = false, vol = 0.9;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;   // the warm, dusty top end
    master.connect(lp); lp.connect(ctx.destination);
    // vinyl crackle: sparse clicks in a looped noise buffer
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : 0) + (Math.random() * 2 - 1) * 0.004;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const cg = ctx.createGain(); cg.gain.value = 0.5; src.connect(cg); cg.connect(master); src.start();
  }
  function tone(t, f, dur, type, gain, detune = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
  }
  function noiseHit(t, dur, freq, gain) {
    const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t);
  }
  function schedule(i, t) {
    const bar = Math.floor(i / 16) % 4, s = i % 16, swing = s % 2 ? STEP * 0.22 : 0, at = t + swing;
    if (s === 0) { for (const m of CHORDS[bar]) { tone(at, hz(m), STEP * 15, "triangle", 0.05, -6); tone(at, hz(m + 12), STEP * 12, "sine", 0.025, 7); } }
    if (s === 0 || s === 10) tone(at, hz(BASS[bar]), STEP * (s ? 5 : 8), "sine", 0.2);
    if (s === 0 || s === 7 || s === 10) kick(at);
    if (s === 4 || s === 12) noiseHit(at, 0.16, 1900, 0.12);
    if (s % 2 === 0) noiseHit(at, 0.04, 7200, s % 4 === 0 ? 0.03 : 0.018);
    if (s === 14 && bar % 2) tone(at, hz(CHORDS[bar][3] + 12), STEP * 3, "sine", 0.035);   // a little bell
  }
  function tick() {
    if (!ctx) return;
    while (nextT < ctx.currentTime + 0.4) { schedule(step, nextT); nextT += STEP; step++; }
  }
  return {
    get on() { return on; },
    start() {
      if (on) return;
      try { if (!ctx) build(); ctx.resume?.(); } catch { return; }
      on = true; nextT = ctx.currentTime + 0.1;
      master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(vol * 0.5, ctx.currentTime + 1.5);
      timer = setInterval(tick, 120); tick();
    },
    // Police siren: a two-tone wail that gets louder as the patrol car closes in (level 0..1). Plays even with the music off.
    siren(level) {
      if (level <= 0 && !sirenG) return;
      try { if (!ctx) build(); ctx.resume?.(); } catch { return; }
      if (!sirenG) {
        sirenO = ctx.createOscillator(); sirenO.type = "sawtooth"; sirenG = ctx.createGain(); sirenG.gain.value = 0;
        const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1800;
        sirenO.connect(f); f.connect(sirenG); sirenG.connect(ctx.destination); sirenO.start();
      }
      const t = ctx.currentTime;
      sirenO.frequency.setTargetAtTime(Math.sin(t * 5.2) > 0 ? 960 : 720, t, 0.05);
      sirenG.gain.setTargetAtTime(Math.max(0, level) * 0.045, t, 0.15);
    },
    stop() {
      if (!on) return;
      on = false; clearInterval(timer);
      if (ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4); }
    },
  };
}
