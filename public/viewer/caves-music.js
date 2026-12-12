// MonkeCaves music (2026-12-11, owner: "music per theme"). Everything is synthesized here: oscillators,
// filters and a noise buffer, nothing to license or download. One loop per cave theme (key, tempo,
// chords, sounds), played by a small step sequencer that schedules notes ~0.2 s ahead on the audio
// clock (steady even when a frame is slow). Two layers: "explore" (pad, slow bass, light percussion,
// a short tune now and then) and "fight" (drums, driving bass, arpeggio) that fades in with
// setIntensity(0…1) — caves.js raises it when foes are close or you're getting hit.
//
// Sound only: never touches the rules or replays.

const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MODES = {
  minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10],
};
// chords: scale degree of each bar's root (4 bars). tune: 16 steps of scale degrees (null = rest),
// played over bars 3–4 of every 8. hats: 16-step pattern while exploring (1 = tick).
export const THEMES = {
  jungle:  { root: 50, mode: "dorian",   bpm: 102, chords: [0, 6, 5, 6], lead: "marimba", bass: "round", tune: [4, null, 3, 4, 6, null, 4, null, 3, null, 2, 3, 0, null, null, null], hats: [1,0,0,1, 0,0,1,0, 1,0,0,1, 0,1,0,0] },
  tech:    { root: 45, mode: "minor",    bpm: 120, chords: [0, 5, 2, 6], lead: "square",  bass: "saw",   tune: [0, 2, 4, 7, null, 6, 4, null, 2, 4, 3, null, 2, null, 0, null], hats: [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,1] },
  garden:  { root: 48, mode: "lydian",   bpm: 92,  chords: [0, 3, 5, 4], lead: "bell",    bass: "round", tune: [7, null, 6, 4, null, null, 3, 4, 2, null, null, 0, 1, null, null, null], hats: [1,0,0,0, 0,0,1,0, 0,0,1,0, 0,0,0,0] },
  hq:      { root: 40, mode: "phrygian", bpm: 126, chords: [0, 1, 0, 6], lead: "square",  bass: "saw",   tune: [0, null, 1, null, 0, null, 4, 3, null, 1, null, 0, -1, null, 0, null], hats: [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,1,1,0] },
  feed:    { root: 42, mode: "minor",    bpm: 116, chords: [0, 3, 5, 4], lead: "bell",    bass: "saw",   tune: [4, 4, null, 2, 4, null, 7, null, 6, null, 4, null, 2, 3, 2, null], hats: [0,0,1,0, 0,1,1,0, 0,0,1,0, 0,1,1,0] },
  factory: { root: 43, mode: "minor",    bpm: 110, chords: [0, 0, 5, 6], lead: "square",  bass: "saw",   tune: [0, null, 0, 3, null, 2, null, 0, 6, null, null, 4, null, 3, 2, null], hats: [1,0,1,1, 1,0,1,1, 1,0,1,1, 1,0,1,0] },
  cloud:   { root: 46, mode: "major",    bpm: 96,  chords: [0, 4, 5, 3], lead: "bell",    bass: "round", tune: [4, null, 5, 4, 2, null, null, 4, 3, null, 2, null, 0, null, null, null], hats: [0,0,1,0, 0,0,0,0, 0,0,1,0, 0,0,0,1] },
};

export function createMusic(ac, out) {
  const master = ac.createGain(); master.gain.value = 0;
  // A gentle low-pass that opens up in a fight, and a soft limiter so layers never clip.
  const tone = ac.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 2400; tone.Q.value = 0.4;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  tone.connect(comp).connect(master).connect(out || ac.destination);
  const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  let th = THEMES.jungle, name = "jungle", step = 0, nextT = 0, timer = 0, on = false, vol = 0.5, inten = 0, want = 0, padNodes = [];

  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const deg = (d, oct = 0) => { const m = MODES[th.mode], n = m.length, o = Math.floor(d / n), i = ((d % n) + n) % n; return th.root + m[i] + 12 * (o + oct); };
  function voice(t, midi, type, dur, peak, cutoff = 0, detune = 0) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = NOTE(midi); o.detune.value = detune;
    let last = o;
    if (cutoff) { const f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.35), t + dur); o.connect(f); last = f; }
    last.connect(g).connect(tone); env(g, t, 0.006, peak, dur); o.start(t); o.stop(t + dur + 0.05);
  }
  function lead(t, midi, dur, peak) {
    if (th.lead === "marimba") { voice(t, midi, "triangle", dur * 0.9, peak); voice(t, midi + 24, "sine", 0.06, peak * 0.4); }
    else if (th.lead === "bell") { voice(t, midi, "sine", dur * 1.6, peak); voice(t, midi + 19, "sine", dur * 0.7, peak * 0.25); }
    else voice(t, midi, "square", dur, peak * 0.55, 2600);
  }
  function bassNote(t, midi, dur, peak) { if (th.bass === "saw") voice(t, midi, "sawtooth", dur, peak * 0.8, 900); else voice(t, midi, "triangle", dur, peak * 1.2); }
  function hit(t, kind, peak) {
    if (kind === "kick") { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); o.connect(g).connect(tone); env(g, t, 0.003, peak, 0.18); o.start(t); o.stop(t + 0.25); return; }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise;
    f.type = kind === "hat" ? "highpass" : "bandpass"; f.frequency.value = kind === "hat" ? 7000 : 1800; f.Q.value = kind === "hat" ? 0.7 : 0.9;
    s.connect(f).connect(g).connect(tone); env(g, t, 0.002, peak, kind === "hat" ? 0.04 : 0.13); s.start(t, Math.random() * 0.5); s.stop(t + 0.2);
  }
  // A soft held chord under everything (two detuned saws, filtered low), one per bar.
  function pad(t, chordRoot, dur) {
    for (const p of padNodes) try { p.stop(t + 0.3); } catch { /* already stopped */ }
    padNodes = [];
    for (const d of [0, 2, 4]) for (const det of [-7, 7]) {
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = "sawtooth"; o.frequency.value = NOTE(deg(chordRoot + d, d === 0 ? 0 : 0)); o.detune.value = det;
      f.type = "lowpass"; f.frequency.value = 700; o.connect(f).connect(g).connect(tone);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.018, t + 0.4); g.gain.setValueAtTime(0.018, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
      o.start(t); o.stop(t + dur + 0.3); padNodes.push(o);
    }
  }
  function playStep(t) {
    const spb = 60 / th.bpm, s16 = spb / 4, bar = Math.floor(step / 16), s = step % 16, ch = th.chords[bar % 4];
    const fight = inten, calm = 1 - inten * 0.6;
    if (s === 0) pad(t, ch, s16 * 16);
    // Bass: half notes exploring, driving eighths in a fight.
    if (s % 8 === 0) bassNote(t, deg(ch, -1), s16 * 7, 0.16 * calm);
    if (fight > 0.15 && s % 2 === 0 && s % 8 !== 0) bassNote(t, deg(ch + (s % 4 === 2 ? 0 : 4), -1), s16 * 1.6, 0.12 * fight);
    // Percussion: light ticks always, the kit fades in with the fight.
    if (th.hats[s]) hit(t, "hat", 0.05 * calm + 0.03 * fight);
    if (fight > 0.15) {
      if (s % 4 === 0) hit(t, "kick", 0.5 * fight);
      if (s === 4 || s === 12) hit(t, "snare", 0.22 * fight);
      if (s % 2 === 1) hit(t, "hat", 0.035 * fight);
      // Arpeggio up the chord in sixteenths.
      const a = [0, 2, 4, 7][s % 4]; lead(t, deg(ch + a, 1), s16 * 0.9, 0.05 * fight);
    }
    // The theme's tune over bars 3–4 of every 8 (quieter when the fight is loud).
    const b8 = bar % 8;
    if ((b8 === 2 || b8 === 3) && s % 2 === 0) {
      const d = th.tune[(b8 - 2) * 8 + s / 2];
      if (d !== null && d !== undefined) lead(t, deg(d, 1), s16 * 2.2, 0.085 * calm);
    }
  }
  function pump() {
    if (!on) return;
    inten += (want - inten) * 0.08;
    tone.frequency.setTargetAtTime(1800 + 3200 * inten, ac.currentTime, 0.4);
    const spb = 60 / th.bpm, s16 = spb / 4;
    if (nextT < ac.currentTime) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.22) { playStep(nextT); nextT += s16; step++; }
  }
  return {
    get theme() { return name; },
    setTheme(t) { const nt = THEMES[t] || THEMES.jungle; if (nt === th) return; th = nt; name = THEMES[t] ? t : "jungle"; step = 0; },
    setIntensity(x) { want = Math.max(0, Math.min(1, x)); },
    setVolume(v) { vol = v; if (on) master.gain.setTargetAtTime(vol, ac.currentTime, 0.3); },
    start() { if (on) return; on = true; nextT = ac.currentTime + 0.1; master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(vol, ac.currentTime, 0.5); timer = setInterval(pump, 40); },
    stop() { if (!on) return; on = false; clearInterval(timer); master.gain.cancelScheduledValues(ac.currentTime); master.gain.setTargetAtTime(0, ac.currentTime, 0.15); for (const p of padNodes) try { p.stop(ac.currentTime + 0.4); } catch { /* stopped */ } padNodes = []; },
    get playing() { return on; },
    /** Offline preview (tests / an OfflineAudioContext): schedule everything up to `until` seconds, with
     *  intensity from fn(t). */
    renderTo(until, fn) { master.gain.value = vol; nextT = 0.05; while (nextT < until) { inten = fn(nextT); want = inten; playStep(nextT); nextT += 15 / th.bpm; step++; } },
  };
}
