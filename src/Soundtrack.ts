/* Nexus Soundtrack: original instrumental pieces written as code.
   Each piece is composed from a chord progression, a few instrument "layers" and a seeded random number generator, then
   rendered once in the browser (OfflineAudioContext) and played from memory. No audio files and no network are involved. */

export type TrackInfo = { key: string; title: string; mood: string };

type Chord = { r: number; c: number[] };                       // bass note + chord tones (MIDI numbers)
type Layers = {
  pad?: number; bass?: "sus" | "8th" | "16th"; arp?: "up16" | "8th" | "slow"; lead?: boolean; bell?: boolean; keys?: boolean;
  kick?: "four" | "half" | "soft"; snare?: "24" | "lofi"; hat?: "8th" | "off" | "16soft" | "swing"; roll?: boolean; arpGain?: number;
};
type Cfg = {
  key: string; title: string; mood: string; bpm: number; bars: number; seed: number;
  prog: Chord[]; scale: number[];                              // scale: pitch classes used for bells
  level: number; padLp: number; arpWave: OscillatorType; leadWave: OscillatorType; swing: number; reverb: number; delay: number; vinyl: number;
  layers: (bar: number) => Layers;
};

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const CFGS: Cfg[] = [
  { // 1. Driving synthwave in A minor
    key: "theme", title: "Nexus Theme", mood: "Driving synthwave, A minor", bpm: 104, bars: 32, seed: 11,
    prog: [{ r: 33, c: [57, 60, 64] }, { r: 29, c: [57, 60, 65] }, { r: 36, c: [55, 60, 64] }, { r: 31, c: [55, 59, 62] }],
    scale: [9, 11, 0, 2, 4, 7], level: 0.82, padLp: 1400, arpWave: "square", leadWave: "sawtooth", swing: 0, reverb: 0.25, delay: 0.3, vinyl: 0,
    layers: (b) => b < 4 ? { pad: 1, arp: "slow" } : b < 8 ? { pad: 1, bass: "8th", arp: "up16", kick: "four", hat: "off" }
      : b < 16 ? { pad: 1, bass: "8th", arp: "up16", kick: "four", snare: "24", hat: "8th" }
      : b < 28 ? { pad: 1, bass: "16th", arp: "up16", lead: true, kick: "four", snare: "24", hat: "8th", roll: b % 8 === 7 }
      : { pad: 1, bass: "sus", arp: "slow", lead: b < 30 },
  },
  { // 2. Dark downtempo in D minor
    key: "watch", title: "Night Watch", mood: "Dark ambient downtempo, D minor", bpm: 72, bars: 24, seed: 23,
    prog: [{ r: 26, c: [50, 53, 57] }, { r: 22, c: [50, 53, 58] }, { r: 29, c: [53, 57, 60] }, { r: 24, c: [52, 55, 60] }],
    scale: [2, 5, 7, 9, 0], level: 0.62, padLp: 800, arpWave: "triangle", leadWave: "triangle", swing: 0, reverb: 0.45, delay: 0.35, vinyl: 0.5,
    layers: (b) => b < 4 ? { pad: 1.1 } : b < 8 ? { pad: 1, bass: "sus", bell: true } : b < 20 ? { pad: 1, bass: "sus", bell: true, kick: "soft", hat: "16soft", arp: "slow" } : { pad: 1, bass: "sus", bell: b < 22 },
  },
  { // 3. Fast pulse in E minor
    key: "storm", title: "Packet Storm", mood: "Fast electronic pulse, E minor", bpm: 138, bars: 36, seed: 37,
    prog: [{ r: 28, c: [52, 55, 59] }, { r: 24, c: [52, 55, 60] }, { r: 31, c: [55, 59, 62] }, { r: 26, c: [54, 57, 62] }],
    scale: [4, 7, 9, 11, 2], level: 0.78, padLp: 2200, arpWave: "sawtooth", leadWave: "square", swing: 0, reverb: 0.15, delay: 0.25, vinyl: 0,
    layers: (b) => b < 4 ? { kick: "four", hat: "off", arp: "8th" } : b < 16 ? { pad: 0.7, bass: "16th", arp: "up16", kick: "four", snare: "24", hat: "8th", roll: b % 8 === 7 }
      : b < 24 ? { pad: 1, bass: "16th", arp: "up16", lead: true, kick: "four", snare: "24", hat: "16soft", roll: b % 8 === 7 }
      : b < 32 ? { pad: 1, bass: "16th", arp: "up16", lead: b % 2 === 0, kick: "four", snare: "24", hat: "8th", roll: b % 4 === 3 } : { pad: 0.8, bass: "sus", arp: "slow" },
  },
  { // 4. Gentle bells in C major / A minor
    key: "lantern", title: "The Last Lantern", mood: "Gentle bells and strings, C major", bpm: 60, bars: 24, seed: 41,
    prog: [{ r: 36, c: [55, 60, 64] }, { r: 33, c: [57, 60, 64] }, { r: 29, c: [57, 60, 65] }, { r: 31, c: [55, 59, 62] }],
    scale: [0, 2, 4, 7, 9], level: 0.68, padLp: 1100, arpWave: "triangle", leadWave: "triangle", swing: 0, reverb: 0.55, delay: 0.3, vinyl: 0,
    layers: (b) => b < 4 ? { pad: 0.8, bell: true } : b < 20 ? { pad: 1, bass: "sus", bell: true, arp: "slow" } : { pad: 0.8, bell: b < 22 },
  },
  { // 5. Warm lo-fi in G major
    key: "harbor", title: "Safe Harbor", mood: "Warm lo-fi keys, G major", bpm: 82, bars: 24, seed: 53,
    prog: [{ r: 31, c: [59, 62, 66, 69] }, { r: 28, c: [59, 62, 67, 71] }, { r: 36, c: [59, 64, 67, 71] }, { r: 26, c: [60, 66, 69, 74] }],
    scale: [7, 9, 11, 2, 4], level: 0.6, padLp: 700, arpWave: "triangle", leadWave: "triangle", swing: 0.12, reverb: 0.3, delay: 0.25, vinyl: 0.7,
    layers: (b) => b < 4 ? { keys: true, hat: "swing" } : b < 20 ? { keys: true, bass: "sus", kick: "half", snare: "lofi", hat: "swing", bell: b >= 8 } : { keys: true, bass: "sus", bell: b < 22 },
  },
];

export const TRACKS: TrackInfo[] = CFGS.map(({ key, title, mood }) => ({ key, title, mood }));

function makeImpulse(ctx: BaseAudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, len, ctx.sampleRate), r = rng(7);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  return buf;
}

function engine(ctx: BaseAudioContext, cfg: Cfg, dest: AudioNode) {
  const beat = 60 / cfg.bpm, barLen = beat * 4;
  const rand = rng(cfg.seed);

  // master chain: sum -> gentle compressor -> out; two send effects (echo, reverb)
  const master = ctx.createGain(); master.gain.value = 0.85 * cfg.level;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.2;
  master.connect(comp); comp.connect(dest);
  const verb = ctx.createConvolver(); verb.buffer = makeImpulse(ctx, 2.4);
  const verbIn = ctx.createGain(); verbIn.gain.value = cfg.reverb; const verbOut = ctx.createGain(); verbOut.gain.value = 0.8;
  verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(master);
  const echo = ctx.createDelay(2); echo.delayTime.value = beat * 0.75; const fb = ctx.createGain(); fb.gain.value = 0.34;
  const echoIn = ctx.createGain(); echoIn.gain.value = cfg.delay; const echoLp = ctx.createBiquadFilter(); echoLp.type = "lowpass"; echoLp.frequency.value = 2600;
  echoIn.connect(echo); echo.connect(echoLp); echoLp.connect(fb); fb.connect(echo); echoLp.connect(master); echoLp.connect(verbIn);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1; }

  type Sends = { dry?: number; verb?: number; echo?: number };
  // one shared send bus per level, so a voice costs one connection instead of extra gain nodes (keeps rendering fast)
  const buses = new Map<string, GainNode>();
  const bus = (kind: "dry" | "verb" | "echo", level: number) => {
    const id = kind + level; let g = buses.get(id);
    if (!g) { g = ctx.createGain(); g.gain.value = level; g.connect(kind === "dry" ? master : kind === "verb" ? verbIn : echoIn); buses.set(id, g); }
    return g;
  };
  const out = (node: AudioNode, s: Sends) => { const d = s.dry ?? 1; if (d > 0) node.connect(bus("dry", d)); if (s.verb) node.connect(bus("verb", s.verb)); if (s.echo) node.connect(bus("echo", s.echo)); };

  // sustained tone with attack/release (pads, bass drones)
  const hold = (t: number, dur: number, f: number, type: OscillatorType, gain: number, a: number, r: number, lp: number, s: Sends, detune = 0) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
    const flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = lp; flt.Q.value = 0.4;
    const g = ctx.createGain(); const aa = Math.min(a, dur * 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + aa); g.gain.setValueAtTime(gain, t + Math.max(aa, dur)); g.gain.linearRampToValueAtTime(0.0001, t + dur + r);
    o.connect(flt); flt.connect(g); out(g, s); o.start(t); o.stop(t + dur + r + 0.05);
  };
  // plucked tone with an exponential decay (bass, arps, keys, bells)
  const pluck = (t: number, dur: number, f: number, type: OscillatorType, gain: number, lp: number, s: Sends, lpEnd = lp * 0.4) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.setValueAtTime(lp, t); flt.frequency.exponentialRampToValueAtTime(Math.max(200, lpEnd), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(flt); flt.connect(g); out(g, s); o.start(t); o.stop(t + dur + 0.05);
  };
  const bell = (t: number, f: number, gain: number, s: Sends) => {
    [[1, 1], [2.756, 0.35], [5.4, 0.12]].forEach(([m, w]) => { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f * m!;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * w!, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4 / m!);
      o.connect(g); out(g, s); o.start(t); o.stop(t + 2.6); });
  };
  const noise = (t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, s: Sends, hold = false) => {
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(hold ? 0 : gain, t); if (hold) { g.gain.linearRampToValueAtTime(gain, t + 1); g.gain.setValueAtTime(gain, t + dur - 1); g.gain.linearRampToValueAtTime(0, t + dur); } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); out(g, s); n.start(t, rand() * 1.5); n.stop(t + dur + 0.02);
  };
  const kick = (t: number, gain: number) => { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38); o.connect(g); out(g, {}); o.start(t); o.stop(t + 0.4); };
  const snare = (t: number, gain: number, soft: boolean) => { noise(t, soft ? 0.14 : 0.2, "bandpass", soft ? 1400 : 2000, 0.7, gain, { verb: 0.25 });
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.setValueAtTime(soft ? 170 : 200, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain * 0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.connect(g); out(g, {}); o.start(t); o.stop(t + 0.14); };
  const hat = (t: number, gain: number, open = false) => noise(t, open ? 0.22 : 0.045, "highpass", 7500, 0.5, gain, {});

  const vinyl = (t: number, dur: number) => { if (cfg.vinyl > 0) noise(t, dur, "bandpass", 3200, 0.5, 0.012 * cfg.vinyl, { dry: 1 }, true); };

  const arpPattern = [0, 1, 2, 3, 1, 2, 3, 2, 0, 1, 2, 3, 2, 1, 3, 2];        // chord-tone steps; 3 = octave above the root
  const bar = (b: number, t0: number) => {
    const L = cfg.layers(b), ch = cfg.prog[b % cfg.prog.length]!;
    const tones = [...ch.c, ch.c[0]! + 12];
    // pad
    if (L.pad) ch.c.forEach((m, i) => { [-7, 7].forEach((d) => hold(t0, barLen, hz(m), "sawtooth", 0.022 * L.pad! / (ch.c.length / 3), beat * 1.6, beat * 2, cfg.padLp, { verb: 0.5 }, d + i)); });
    // bass
    if (L.bass === "sus") { hold(t0, barLen * 0.96, hz(ch.r), "sine", 0.26, 0.05, 0.25, 500, {}); hold(t0, barLen * 0.96, hz(ch.r + 12), "triangle", 0.05, 0.05, 0.25, 600, {}); }
    if (L.bass === "8th") for (let i = 0; i < 8; i++) pluck(t0 + i * beat / 2, beat * 0.45, hz(ch.r + (i % 4 === 3 ? 12 : 0)), "sawtooth", 0.2, 900, {}, 250);
    if (L.bass === "16th") for (let i = 0; i < 16; i++) { const oct = [0, 0, 12, 0, 0, 12, 0, 7][i % 8]!; pluck(t0 + i * beat / 4, beat * 0.24, hz(ch.r + oct), "sawtooth", 0.17, 800, {}, 220); }
    // arpeggio
    if (L.arp === "up16") for (let i = 0; i < 16; i++) pluck(t0 + i * beat / 4, beat * 0.4, hz(tones[arpPattern[i]! % tones.length]! + 12), cfg.arpWave, 0.05 * (L.arpGain ?? 1) * (i % 4 === 0 ? 1.25 : 1), 2600, { verb: 0.25, echo: 0.5 }, 700);
    if (L.arp === "8th") for (let i = 0; i < 8; i++) pluck(t0 + i * beat / 2, beat * 0.45, hz(tones[[0, 2, 1, 3, 0, 2, 3, 1][i]!]! + 12), cfg.arpWave, 0.06, 2600, { verb: 0.2, echo: 0.4 }, 700);
    if (L.arp === "slow") for (let i = 0; i < 4; i++) pluck(t0 + i * beat, beat * 1.6, hz(tones[[0, 1, 2, 1][i]!]! + 12), cfg.arpWave, 0.05, 2000, { verb: 0.6, echo: 0.5 }, 600);
    // lead melody: chord tones on strong beats, a scale step in between
    if (L.lead) [0, 1, 1.5, 2.5, 3].forEach((pos, i) => {
      if (rand() < (i === 0 ? 0.95 : 0.6)) { const m = tones[Math.floor(rand() * 3)]! + 12 + (rand() < 0.3 ? 12 : 0); pluck(t0 + pos * beat, beat * (pos % 1 ? 0.45 : 0.9), hz(m), cfg.leadWave, 0.07, 3200, { verb: 0.3, echo: 0.55 }, 900); } });
    // bells: pentatonic notes on a chord-aware grid
    if (L.bell) [0, 1.5, 2, 3.5].forEach((pos, i) => { if (rand() < (i === 0 ? 0.9 : 0.5)) { const pc = cfg.scale[Math.floor(rand() * cfg.scale.length)]!; bell(t0 + pos * beat, hz(72 + ((pc - 72 % 12 + 120) % 12) + (rand() < 0.4 ? 12 : 0)), 0.05, { verb: 0.9, echo: 0.4 }); } });
    // electric-piano chords
    if (L.keys) [0, 1.5 + cfg.swing, 2.5].forEach((pos, i) => { if (i === 0 || rand() < 0.8) ch.c.forEach((m, k) => { pluck(t0 + pos * beat + k * 0.012, beat * 1.3, hz(m), "triangle", 0.05, 1800, { verb: 0.35 }, 500); pluck(t0 + pos * beat + k * 0.012, beat * 0.6, hz(m + 12), "sine", 0.02, 3000, { verb: 0.35 }); }); });
    // drums
    for (let i = 0; i < 4; i++) {
      const bt = t0 + i * beat;
      if (L.kick === "four" || (L.kick === "soft" && i % 2 === 0) || (L.kick === "half" && (i === 0 || i === 2))) kick(bt + (L.kick === "half" && i === 2 ? beat * 0.5 : 0), L.kick === "soft" ? 0.5 : L.kick === "half" ? 0.7 : 0.85);
      if (L.snare && (i === 1 || i === 3)) snare(bt, L.snare === "lofi" ? 0.2 : 0.34, L.snare === "lofi");
    }
    if (L.roll) for (let i = 0; i < 8; i++) snare(t0 + 3 * beat + i * beat / 8, 0.08 + i * 0.03, false);
    if (L.hat === "8th") for (let i = 0; i < 8; i++) hat(t0 + i * beat / 2, i % 2 ? 0.05 : 0.08);
    if (L.hat === "off") for (let i = 0; i < 4; i++) hat(t0 + i * beat + beat / 2, 0.08, true);
    if (L.hat === "16soft") for (let i = 0; i < 16; i++) hat(t0 + i * beat / 4, i % 4 === 0 ? 0.04 : 0.022 + rand() * 0.01);
    if (L.hat === "swing") for (let i = 0; i < 8; i++) hat(t0 + i * beat / 2 + (i % 2 ? cfg.swing * beat : 0), i % 2 ? 0.035 : 0.055);
  };
  return { bar, vinyl, barLen, master };
}

/** Plays one piece live: the notes of each bar are scheduled just before they are needed, so playback starts at once. */
export type Player = { play(key: string): void; pause(): void; resume(): void; stop(): void; readonly current: string | null };
export function createPlayer(onEnd: () => void): Player {
  let ctx: AudioContext | null = null, timer: ReturnType<typeof setInterval> | null = null, cur: string | null = null, out: GainNode | null = null;
  const teardown = (fade: boolean) => {
    if (timer) { clearInterval(timer); timer = null; }
    const c = ctx, o = out; ctx = null; out = null; cur = null;
    if (!c) return;
    if (fade && o) { try { o.gain.setTargetAtTime(0, c.currentTime, 0.08); } catch { /* ignore */ } setTimeout(() => { void c.close().catch(() => {}); }, 450); }
    else void c.close().catch(() => {});
  };
  return {
    get current() { return cur; },
    play(key) {
      const cfg = CFGS.find((c) => c.key === key); if (!cfg) return;
      teardown(true);
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return;
      const c = new AC(); ctx = c; cur = key; void c.resume();
      const o = c.createGain(); o.gain.value = 0; o.connect(c.destination); out = o; o.gain.setTargetAtTime(1, c.currentTime, 0.25);
      const e = engine(c, cfg, o);
      const t0 = c.currentTime + 0.15, total = cfg.bars * e.barLen;
      e.vinyl(t0, total);
      let next = 0;
      const tick = () => {
        if (ctx !== c) return;
        while (next < cfg.bars && t0 + next * e.barLen - c.currentTime < 2.5) { e.bar(next, t0 + next * e.barLen); next++; }
        if (next >= cfg.bars && c.currentTime > t0 + total + 1.2) { teardown(false); onEnd(); }
      };
      tick(); timer = setInterval(tick, 150);
    },
    pause() { void ctx?.suspend(); },
    resume() { void ctx?.resume(); },
    stop() { teardown(true); },
  };
}

/** Renders a whole piece off-line (used for checking levels; the player itself does not need it). */
export async function renderTrack(key: string): Promise<AudioBuffer> {
  const cfg = CFGS.find((c) => c.key === key); if (!cfg) throw new Error("unknown track");
  const barLen = (60 / cfg.bpm) * 4, SR = 22050, total = cfg.bars * barLen + 2;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  const e = engine(ctx, cfg, ctx.destination); e.vinyl(0, total);
  for (let b = 0; b < cfg.bars; b++) e.bar(b, b * barLen);
  return ctx.startRendering();
}
