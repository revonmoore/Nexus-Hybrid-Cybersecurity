/* Bit Fighter audio: a theme track for each level, a fire sound and an "online" jingle for each weapon, pickup and level-clear sounds.
   Everything is synthesised with the Web Audio API (no audio files). The context is created when the player presses Launch. */
let ac: AudioContext | null = null;
let sfx: GainNode | null = null, mus: GainNode | null = null, echo: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = false, musicOn = true;
const gateT: Record<string, number> = {};
const gate = (k: string, ms: number) => { const n = performance.now(); if (n - (gateT[k] ?? 0) < ms) return false; gateT[k] = n; return true; };
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

function ctx(): AudioContext | null {
  if (!ac) {
    try {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new C();
      const master = ac.createGain(); master.gain.value = 0.8;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 5200; lp.Q.value = 0.4;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
      master.connect(lp); lp.connect(comp); comp.connect(ac.destination);
      sfx = ac.createGain(); sfx.gain.value = 1.5; sfx.connect(master);
      mus = ac.createGain(); mus.gain.value = 0.6; mus.connect(master);
      const dl = ac.createDelay(1); dl.delayTime.value = 0.28; const fb = ac.createGain(); fb.gain.value = 0.32; const dlp = ac.createBiquadFilter(); dlp.type = "lowpass"; dlp.frequency.value = 2200;
      echo = ac.createGain(); echo.gain.value = 0.5; echo.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(mus);
    } catch { ac = null; return null; }
  }
  if (ac.state === "suspended") void ac.resume();
  return ac;
}
const on = () => !muted && !!ctx() && !!sfx;

function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0, bus: GainNode | null = sfx, lp = 0, send = 0) {
  const a = ac; if (!a || !bus) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.012, dur * 0.4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n: AudioNode = o;
  if (lp) { const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, lp * 0.35), t + dur); o.connect(f); n = f; }
  n.connect(g); g.connect(bus);
  if (send && echo) { const s = a.createGain(); s.gain.value = send; g.connect(s); s.connect(echo); }
  o.start(t); o.stop(t + dur + 0.03);
}
function noise(dur: number, vol: number, kind: BiquadFilterType, f0: number, f1: number, delay = 0, bus: GainNode | null = sfx) {
  const a = ac; if (!a || !bus) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = kind; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.01, dur * 0.4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.03);
}
/* the same helpers aimed at an exact audio time, for the music scheduler */
function tAt(t: number, f0: number, f1: number, dur: number, type: OscillatorType, vol: number, lp = 0, send = 0) {
  const a = ac; if (!a || !mus) return;
  const o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n: AudioNode = o; if (lp) { const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(Math.max(150, lp * 0.4), t + dur); o.connect(f); n = f; }
  n.connect(g); g.connect(mus); if (send && echo) { const s = a.createGain(); s.gain.value = send; g.connect(s); s.connect(echo); }
  o.start(t); o.stop(t + dur + 0.03);
}
function nAt(t: number, dur: number, vol: number, kind: BiquadFilterType, f: number) {
  const a = ac; if (!a || !mus) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(); s.buffer = noiseBuf; s.loop = true; fl.type = kind; fl.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(mus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
}

/* ---- level themes ---- (patterns are 16 steps per bar, numbers are semitones above the chord root, null is a rest) */
type Theme = { bpm: number; root: number; prog: number[]; bass: (number | null)[]; bw: OscillatorType; lead: (number | null)[]; lw: OscillatorType; lo: number; lcut: number; kick: number[]; snare: number[]; hat: number[]; arp?: boolean };
const N = null;
const THEMES: Theme[] = [
  /* 1 WORM OUTBREAK: bouncy chiptune in A minor */
  { bpm: 128, root: 45, prog: [0, 0, -4, -2], bass: [0, N, 0, N, 12, N, 0, N, 0, N, 0, N, 12, N, 7, N], bw: "triangle", lead: [12, N, 15, N, 19, N, 15, N, 12, N, 15, N, 17, N, 15, 12], lw: "square", lo: 24, lcut: 3200, kick: [0, 8, 10], snare: [4, 12], hat: [2, 6, 10, 14] },
  /* 2 TROJAN HORSE: a steady march in D minor with a brassy line */
  { bpm: 104, root: 38, prog: [0, 0, 3, -2], bass: [0, N, N, N, 0, N, N, N, 0, N, N, N, 7, N, 0, N], bw: "triangle", lead: [19, N, N, 17, N, N, 15, N, 17, N, 19, N, 22, N, N, N], lw: "sawtooth", lo: 12, lcut: 1700, kick: [0, 8], snare: [4, 12, 14], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  /* 3 RANSOM ZONE: tense and driving in E phrygian */
  { bpm: 140, root: 40, prog: [0, 0, 1, 0], bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 12, 0, 0, 12], bw: "sawtooth", lead: [24, N, N, N, 25, N, N, N, 24, N, N, N, 22, N, 24, N], lw: "square", lo: 12, lcut: 2300, kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14, 15] },
  /* 4 BOTNET CITY: a groove in F# minor with a plucked line */
  { bpm: 116, root: 42, prog: [0, 3, -2, 0], bass: [0, N, N, 0, N, N, 7, N, 0, N, 3, N, N, 5, N, 7], bw: "sawtooth", lead: [12, N, 19, N, 16, N, 19, N, 12, N, 19, N, 21, N, 19, 16], lw: "square", lo: 24, lcut: 2600, kick: [0, 3, 8, 11], snare: [4, 12], hat: [2, 6, 10, 14, 15] },
  /* 5 ROOTKIT CORE: fast and epic in C# minor */
  { bpm: 148, root: 37, prog: [0, 0, 1, -1], bass: [0, 0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 12, 0, 13, 0], bw: "sawtooth", lead: [24, 27, 31, 27, 24, 27, 31, 34, 24, 27, 31, 27, 36, 34, 31, 27], lw: "sawtooth", lo: 12, lcut: 3400, kick: [0, 4, 8, 12, 14], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], arp: true },
  /* 6 PHISHING TIDE: a shimmering arpeggio in G minor */
  { bpm: 122, root: 43, prog: [0, 3, -2, -4], bass: [0, N, N, 0, N, 0, N, N, 7, N, N, 7, N, 5, N, N], bw: "triangle", lead: [19, N, 22, N, 26, N, 22, N, 19, N, 24, N, 22, N, 19, N], lw: "square", lo: 12, lcut: 2800, kick: [0, 6, 8], snare: [4, 12], hat: [2, 6, 10, 14] },
  /* 7 DATA CENTER: a tense, driving pulse in B minor */
  { bpm: 136, root: 47, prog: [0, 0, 5, -2], bass: [0, 0, N, 0, 0, N, 12, N, 0, 0, N, 0, 7, N, 5, N], bw: "sawtooth", lead: [N, 24, N, 23, N, 24, N, 26, N, 24, N, 23, N, 19, N, N], lw: "sawtooth", lo: 12, lcut: 2400, kick: [0, 4, 8, 12], snare: [4, 12, 15], hat: [0, 2, 4, 6, 8, 10, 12, 14, 15] },
  /* 8 DARKNET: the fastest, biggest theme in D# minor */
  { bpm: 156, root: 39, prog: [0, -2, -4, -1], bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 15, 0, 13, 0], bw: "sawtooth", lead: [24, 27, 31, 34, 36, 34, 31, 27, 24, 27, 31, 36, 39, 36, 34, 31], lw: "sawtooth", lo: 12, lcut: 3800, kick: [0, 3, 4, 8, 11, 12], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], arp: true },
];
let th = 0, step = 0, nextT = 0, lastBoss = false;
function playStep(T: Theme, s: number, t: number, boss: boolean) {
  const bar = Math.floor(s / 16) % T.prog.length, i = s % 16, rt = T.root + T.prog[bar]!;
  const b = T.bass[i]; if (b !== null && b !== undefined) { const f = hz(rt + b); tAt(t, f, f * 0.99, 60 / T.bpm / 4 * (T.bass.filter((q) => q !== null).length > 8 ? 1.6 : 3.2), T.bw, boss ? 0.2 : 0.16, 520); }
  const l = T.lead[i]; if (l !== null && l !== undefined) { const f = hz(rt + l + T.lo - 12); tAt(t, f, f, 60 / T.bpm / 4 * 2.2, T.lw, boss ? 0.075 : 0.055, T.lcut, 0.22); if (boss) tAt(t, f * 2, f * 2, 60 / T.bpm / 4, "triangle", 0.03, 3000, 0.15); }
  if (T.kick.includes(i)) tAt(t, 150, 44, 0.14, "sine", 0.34);
  if (T.snare.includes(i)) { nAt(t, 0.12, 0.12, "bandpass", 1900); tAt(t, 210, 130, 0.07, "triangle", 0.1); }
  if (T.hat.includes(i) || (boss && i % 2 === 1)) nAt(t, 0.035, boss ? 0.045 : 0.032, "highpass", 7500);
  if (T.arp && i % 4 === 2 && !boss) tAt(t, hz(rt + 36), hz(rt + 36), 0.1, "triangle", 0.025, 3000, 0.2);
}

export const bfa = {
  set(mute: boolean, music: boolean) { muted = mute; musicOn = music; },
  /* call from a click so the browser allows audio */
  unlock() { ctx(); },
  out(): GainNode | null { return ac ? sfx : null; },
  ready() { return !!ac; },
  /* call every frame while the game is running: schedules the level theme a little ahead of time */
  tick(level: number, boss: boolean, push = 0) {
    if (muted || !musicOn || !ctx()) return;
    const a = ac!, lv = Math.max(0, Math.min(7, level)), T = THEMES[lv]!;
    if (lv !== th) { th = lv; step = 0; nextT = a.currentTime + 0.05; }
    if (boss !== lastBoss) lastBoss = boss;
    if (nextT < a.currentTime - 0.25) nextT = a.currentTime + 0.05;
    const sd = 60 / T.bpm / 4 / (boss ? 1.06 : 1) / (1 + Math.min(10, push) * 0.025);
    while (nextT < a.currentTime + 0.18) { playStep(T, step, nextT, boss); nextT += sd; step++; }
  },
  restart() { step = 0; if (ac) nextT = ac.currentTime + 0.05; },
  /* weapon fire sounds: one distinct, soft sound per weapon */
  fire(w: string) {
    if (!on()) return;
    switch (w) {
      case "BROADCAST": if (!gate("fb", 70)) return; noise(0.1, 0.06, "bandpass", 1400, 500); for (const d of [-8, 0, 8]) tone(300 + d * 4, 150, 0.12, "sawtooth", 0.025, 0, sfx, 1400); break;
      case "PULSE": if (!gate("fp", 40)) return; tone(Math.random() < 0.5 ? 980 : 1180, 900, 0.035, "square", 0.02, 0, sfx, 3500); break;
      case "MASK": if (!gate("fm", 80)) return; tone(160, 520, 0.14, "sawtooth", 0.035, 0, sfx, 1800); tone(80, 60, 0.12, "sine", 0.07); break;
      case "GATEWAY": if (!gate("fg", 70)) return; tone(520, 900, 0.08, "triangle", 0.045); tone(780, 1200, 0.07, "triangle", 0.03, 0.07); break;
      case "ROUTER": if (!gate("fr", 70)) return; tone(1100, 480, 0.12, "sine", 0.05, 0, sfx, 0, 0.3); tone(550, 240, 0.1, "triangle", 0.03, 0.05); break;
      default: if (!gate("fn", 60)) return; tone(720, 430, 0.06, "triangle", 0.04); tone(180, 120, 0.05, "sine", 0.05);
    }
  },
  /* weapon online jingles */
  equip(w: string) {
    if (!on()) return;
    switch (w) {
      case "BROADCAST": [60, 64, 67, 72].forEach((m, i) => tone(hz(m + 12), hz(m + 12), 0.28, "triangle", 0.07, i * 0.05, sfx, 0, 0.2)); noise(0.18, 0.05, "bandpass", 2400, 900); break;
      case "PULSE": [72, 79, 72, 79].forEach((m, i) => tone(hz(m), hz(m), 0.08, "square", 0.035, i * 0.07, sfx, 3200)); break;
      case "MASK": tone(200, 880, 0.35, "sawtooth", 0.05, 0, sfx, 2400, 0.2); tone(hz(88), hz(88), 0.25, "sine", 0.05, 0.28, sfx, 0, 0.3); break;
      case "GATEWAY": [76, 79, 83].forEach((m, i) => tone(hz(m), hz(m), 0.09, "sine", 0.08, i * 0.1, sfx, 0, 0.3)); break;
      case "ROUTER": tone(1300, 600, 0.12, "sine", 0.07, 0, sfx, 0, 0.3); tone(1000, 450, 0.12, "sine", 0.07, 0.13, sfx, 0, 0.3); tone(hz(84), hz(84), 0.2, "triangle", 0.06, 0.27, sfx, 0, 0.3); break;
      default: tone(hz(52), hz(52), 0.14, "triangle", 0.08); tone(hz(59), hz(59), 0.2, "triangle", 0.08, 0.1);
    }
  },
  /* collecting a bit: a soft high note for a 1, a lower one for a 0 */
  bit(one: boolean) { if (!on() || !gate("bit", 40)) return; tone(one ? hz(79) : hz(72), one ? hz(79) : hz(72), 0.1, "triangle", 0.07, 0, sfx, 0, 0.15); },
  power(kind: string) {
    if (!on()) return;
    if (kind === "pow") { tone(hz(67), hz(79), 0.16, "square", 0.04, 0, sfx, 2800); tone(hz(79), hz(84), 0.14, "triangle", 0.05, 0.1); }
    else if (kind === "shield") { tone(hz(60), hz(72), 0.3, "sine", 0.09, 0, sfx, 0, 0.3); noise(0.25, 0.03, "bandpass", 1500, 3000); }
    else { tone(hz(48), hz(36), 0.3, "sawtooth", 0.05, 0, sfx, 900); tone(hz(76), hz(76), 0.12, "triangle", 0.05, 0.12); }
  },
  /* level clear: an ascending run in the level's own key, then a held chord */
  clear(level: number) {
    if (!on()) return;
    const T = THEMES[Math.max(0, Math.min(7, level))]!, r = T.root + 24;
    [0, 3, 7, 12, 15, 19].forEach((m, i) => tone(hz(r + m), hz(r + m), 0.2, "triangle", 0.07, i * 0.09, sfx, 0, 0.25));
    [0, 7, 12].forEach((m) => tone(hz(r + 12 + m), hz(r + 12 + m), 0.9, "sine", 0.05, 0.6, sfx, 0, 0.3));
  },
  win() { if (!on()) return; [0, 4, 7, 12, 16, 19, 24].forEach((m, i) => tone(hz(60 + m), hz(60 + m), 0.3, "triangle", 0.07, i * 0.11, sfx, 0, 0.3)); },
  over() { if (!on()) return; tone(hz(57), hz(40), 0.9, "sawtooth", 0.07, 0, sfx, 1200); tone(hz(45), hz(30), 1, "sine", 0.1); },
};
