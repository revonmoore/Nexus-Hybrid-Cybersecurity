/* Sound effects for the Defend the Server game. Everything is synthesised with the Web Audio API, so there are no audio files to load.
   The audio context is only created after the player clicks something, which is what browsers require.
   All sounds go through a small room reverb (so they have a tail, like recorded sounds), a low-pass that removes harsh highs, and a limiter. */
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let revIn: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let on = true;
try { on = localStorage.getItem("nexus.dg.sound") !== "off"; } catch { /* storage blocked: keep sound on */ }
const last: Record<string, number> = {};

/* A short synthetic room: noise that fades out, slightly dulled so the tail is warm and not hissy. */
function makeIR(a: AudioContext): AudioBuffer {
  const len = Math.floor(a.sampleRate * 1.9), b = a.createBuffer(2, len, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.3; d[i] = lp * Math.pow(1 - i / len, 2.8); } }
  return b;
}

function ctx(): AudioContext | null {
  if (!on) return null;
  if (!ac) {
    try {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new C(); master = ac.createGain(); master.gain.value = 0.37;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2800; lp.Q.value = 0.5;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.22;
      master.connect(lp); lp.connect(comp); comp.connect(ac.destination);
      revIn = ac.createGain(); const cv = ac.createConvolver(); cv.buffer = makeIR(ac); const ro = ac.createGain(); ro.gain.value = 0.7;
      revIn.connect(cv); cv.connect(ro); ro.connect(master);
    } catch { return null; }
  }
  if (ac.state === "suspended") void ac.resume();
  return ac;
}
const gate = (k: string, ms: number) => { const n = performance.now(); if (n - (last[k] ?? 0) < ms) return false; last[k] = n; return true; };
const send = (a: AudioContext, g: GainNode, wet: number) => { if (wet > 0 && revIn) { const s = a.createGain(); s.gain.value = wet; g.connect(s); s.connect(revIn); } };

function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const a = ctx(); if (!a || !master) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol: number, kind: BiquadFilterType, f0: number, f1: number, delay = 0, wet = 0, q = 1, att = 0.01, trem = 0) {
  const a = ctx(); if (!a || !master) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(att, dur * 0.95)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); send(a, g, wet);
  if (trem) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = trem; lg.gain.value = vol * 0.5; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur + 0.02); }
  s.start(t); s.stop(t + dur + 0.02);
}

/* A tone with its own envelope, an optional low-pass sweep (with resonance q and a wobbling cutoff fm), tremolo, vibrato and reverb send. */
type Shape = { delay?: number; attack?: number; lp0?: number; lp1?: number; q?: number; fm?: [number, number]; trem?: number; tremDepth?: number; vib?: number; vibCents?: number; detune?: number; wet?: number };
function shaped(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, o: Shape = {}) {
  const a = ctx(); if (!a || !master) return;
  const t = a.currentTime + (o.delay ?? 0), at = o.attack ?? 0.02;
  const osc = a.createOscillator(), g = a.createGain(); osc.type = type; osc.detune.value = o.detune ?? 0;
  osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + at); g.gain.setValueAtTime(vol, t + Math.max(at, dur - Math.min(0.35, dur * 0.4))); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc;
  if (o.lp0) {
    const f = a.createBiquadFilter(); f.type = "lowpass"; f.Q.value = o.q ?? 0.7; f.frequency.setValueAtTime(o.lp0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, o.lp1 ?? o.lp0), t + dur); osc.connect(f); node = f;
    if (o.fm) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = o.fm[0]; lg.gain.value = o.fm[1]; l.connect(lg); lg.connect(f.frequency); l.start(t); l.stop(t + dur + 0.02); }
  }
  node.connect(g); g.connect(master); send(a, g, o.wet ?? 0);
  if (o.trem) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = o.trem; lg.gain.value = vol * (o.tremDepth ?? 0.5); l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur + 0.02); }
  if (o.vib) { const l = a.createOscillator(), lg = a.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibCents ?? 30; l.connect(lg); lg.connect(osc.detune); l.start(t); l.stop(t + dur + 0.02); }
  osc.start(t); osc.stop(t + dur + 0.02);
}

export const dg = {
  enabled: () => on,
  setEnabled(v: boolean) { on = v; try { localStorage.setItem("nexus.dg.sound", v ? "on" : "off"); } catch { /* ignore */ } if (v) this.ping(); },
  ping() { tone(660, 990, 0.1, "triangle", 0.25); },
  start() { tone(330, 330, 0.12, "square", 0.18); tone(495, 495, 0.12, "square", 0.18, 0.13); tone(660, 880, 0.25, "square", 0.2, 0.26); },
  /* ban hammer: the end of the line. A hard crack, a heavy slam with real body, a long ring of struck steel (made from ringing noise, so it is not a bell), a deep thud, an echo of the slam, and a rumble that dies away in the room */
  ban() {
    noise(0.05, 0.85, "lowpass", 3000, 700, 0, 0.3);
    noise(0.6, 0.8, "lowpass", 2600, 120, 0, 0.5);
    shaped("sine", 120, 36, 0.9, 0.85, { attack: 0.003, wet: 0.45 });
    shaped("sine", 76, 32, 0.7, 0.6, { attack: 0.003 });
    shaped("triangle", 200, 55, 0.45, 0.55, { attack: 0.003 });
    [[210, 1.3, 2.9], [318, 1.1, 2.4], [505, 0.9, 1.8], [733, 0.65, 1.2]].forEach(([f, d, v]) => noise(d!, v!, "bandpass", f!, f! * 0.97, 0.004, 0.5, 14));
    noise(1.3, 0.32, "lowpass", 420, 60, 0.05, 0.65);
    shaped("sine", 58, 26, 1.1, 0.55, { delay: 0.22, attack: 0.01, wet: 0.6 });
    noise(0.35, 0.35, "lowpass", 1800, 150, 0.3, 0.6);
    shaped("sine", 100, 40, 0.4, 0.4, { delay: 0.3, attack: 0.005, wet: 0.5 });
  },
  /* tarpit: slow, thick, low glugs, each ending in a soft pop, as trapped gas rises through heavy asphalt. Nothing fast or watery */
  tar() {
    noise(2.6, 0.22, "lowpass", 220, 120, 0, 0.1, 1, 0.5, 1.6);
    [[0, 68, 120, 0.5], [0.62, 56, 100, 0.55], [1.2, 74, 135, 0.45], [1.85, 60, 108, 0.55]].forEach(([d, a, b, dur]) => {
      shaped("triangle", a!, b!, dur!, 0.62, { delay: d, attack: 0.12, lp0: 420, lp1: 260, q: 2, wet: 0.2 });
      shaped("sine", a! * 0.5, b! * 0.5, dur!, 0.4, { delay: d, attack: 0.12 });
      const pt = d! + dur! * 0.92;
      shaped("sine", 210, 70, 0.14, 0.5, { delay: pt, attack: 0.004, wet: 0.25 });
      noise(0.09, 0.32, "bandpass", 480, 200, pt, 0.25, 3);
    });
  },
  /* laser beam: a rising charge-up whine, a sharp zap as it fires with a heavy punch under it, then a wobbling, resonant beam with a deep rumble and a slow sweeping whoosh */
  laser() {
    shaped("sawtooth", 80, 380, 0.3, 0.3, { attack: 0.05, lp0: 300, lp1: 1200, q: 4 });
    shaped("sawtooth", 900, 140, 0.34, 0.3, { delay: 0.28, attack: 0.004, lp0: 1700, lp1: 450, q: 2, wet: 0.35 });
    shaped("sine", 85, 38, 0.5, 0.55, { delay: 0.28, attack: 0.004, wet: 0.3 });
    noise(0.06, 0.4, "lowpass", 2200, 500, 0.28, 0.25);
    shaped("sawtooth", 196, 190, 2.3, 0.26, { delay: 0.3, lp0: 850, lp1: 850, q: 3.5, fm: [3.2, 280], trem: 24, tremDepth: 0.3, detune: -9, wet: 0.35 });
    shaped("sawtooth", 198, 192, 2.3, 0.26, { delay: 0.3, lp0: 850, lp1: 850, q: 3.5, fm: [3.7, 280], trem: 27, tremDepth: 0.3, detune: 9, wet: 0.35 });
    shaped("sawtooth", 98, 95, 2.3, 0.28, { delay: 0.3, lp0: 700, lp1: 700, q: 3, wet: 0.25 });
    shaped("sine", 55, 50, 2.3, 0.38, { delay: 0.3 });
    noise(2.2, 0.2, "bandpass", 350, 900, 0.3, 0.3, 2);
    for (let i = 0; i < 9; i++) noise(0.04, 0.07, "bandpass", 900, 700, 0.35 + i * 0.24 + Math.random() * 0.1, 0.2, 2);
  },
  zap() { if (gate("zap", 70)) tone(700 + Math.random() * 300, 220, 0.07, "triangle", 0.1); },
  /* honeypot: a vortex. It does not make one sound: a low hum grows, a thin whistle climbs, the air rips, a roar swells, and it all collapses into a deep boom */
  honey() {
    shaped("triangle", 52, 118, 2.3, 0.4, { attack: 0.5, lp0: 400, lp1: 700, trem: 5, tremDepth: 0.4, vib: 3, vibCents: 40, wet: 0.3 });
    shaped("sine", 55, 120, 2.3, 0.3, { attack: 0.5, detune: 14 });
    shaped("sine", 520, 1500, 1.7, 0.1, { delay: 0.2, attack: 0.7, vib: 6, vibCents: 60, trem: 9, tremDepth: 0.4, wet: 0.35 });
    noise(0.7, 0.34, "bandpass", 700, 2100, 0.75, 0.3, 1.5, 0.15, 38);
    noise(1.6, 0.6, "lowpass", 300, 1500, 0.3, 0.45, 1, 1.3, 13);
    noise(1.5, 0.3, "bandpass", 250, 900, 0.2, 0.3, 2, 1.2, 6);
    shaped("sine", 100, 28, 1.1, 1, { delay: 2.0, attack: 0.008, wet: 0.5 });
    noise(0.5, 0.55, "lowpass", 1800, 80, 2.0, 0.5);
  },
  deny() { if (gate("deny", 160)) tone(150, 110, 0.07, "square", 0.1); },
  wallHit() { if (!gate("wh", 70)) return; noise(0.07, 0.3, "lowpass", 1100, 200); shaped("sine", 150, 70, 0.09, 0.3, { attack: 0.003 }); },
  /* bricks breaking: three hard, crisp snaps as the wall splits, then single bricks clacking and chipping down one after another, with a puff of grit */
  wallBreak() {
    noise(0.035, 0.85, "bandpass", 1900, 900, 0, 0.15, 2);
    noise(0.03, 0.8, "bandpass", 2300, 1100, 0.045, 0.15, 2.4);
    noise(0.03, 0.75, "bandpass", 1500, 800, 0.09, 0.15, 2);
    shaped("sine", 100, 50, 0.25, 0.5, { delay: 0.02, attack: 0.003, wet: 0.2 });
    noise(0.18, 0.4, "lowpass", 2200, 300, 0.03, 0.2);
    let t = 0.13, gap = 0.09, v = 0.85;
    for (let i = 0; i < 12; i++) {
      const f = 300 + Math.random() * 600;
      noise(0.022, v * 0.9, "bandpass", Math.min(2400, f * 3.2), f * 1.6, t, 0.15, 4);
      shaped("triangle", f, f * 0.65, 0.05, v * 0.5, { delay: t, attack: 0.001, wet: 0.15 });
      if (i % 3 === 0) noise(0.018, v * 0.6, "bandpass", 2000, 1400, t + 0.025, 0.1, 3);
      t += gap * (0.7 + Math.random() * 0.6); gap *= 0.9; v *= 0.9;
    }
    noise(0.55, 0.14, "bandpass", 1500, 800, 0.3, 0.25, 0.8, 0.1);
    noise(0.6, 0.16, "lowpass", 500, 90, 0.1, 0.3);
  },
  hurt() { if (!gate("hurt", 140)) return; tone(110, 45, 0.26, "square", 0.38); noise(0.14, 0.32, "lowpass", 1400, 200); },
  /* shockwave: an EMP blast. A huge boom that rolls around the room, a crack at the front, a ringing electrical tail, crackle that thins out, and the power sagging away */
  shock() {
    noise(0.08, 0.6, "lowpass", 3000, 600, 0, 0.3);
    shaped("sine", 70, 22, 1.7, 0.8, { attack: 0.003, wet: 0.45 });
    shaped("triangle", 150, 34, 1.1, 0.6, { attack: 0.003, wet: 0.35 });
    shaped("sine", 58, 24, 1.3, 0.55, { delay: 0.32, attack: 0.01, wet: 0.55 });
    noise(1.3, 0.5, "lowpass", 3000, 70, 0, 0.5);
    shaped("sine", 176, 172, 2.2, 0.14, { delay: 0.1, attack: 0.05, wet: 0.65 });
    shaped("sine", 181, 177, 2.2, 0.14, { delay: 0.1, attack: 0.05, wet: 0.65 });
    shaped("sawtooth", 620, 55, 1.8, 0.26, { delay: 0.08, lp0: 1900, lp1: 110, q: 6, trem: 15, tremDepth: 0.5, wet: 0.35 });
    for (let i = 0; i < 24; i++) noise(0.02 + Math.random() * 0.03, 0.34 * (1 - i / 30), "bandpass", 900 + Math.random() * 1300, 500, 0.06 + i * 0.07 + Math.random() * 0.03, 0.3, 2);
  },
  repair() { tone(420, 840, 0.1, "triangle", 0.28); tone(630, 1260, 0.14, "triangle", 0.24, 0.09); },
  over() { tone(420, 36, 1.4, "sawtooth", 0.4); noise(1.4, 0.75, "lowpass", 3000, 80); tone(80, 25, 1.2, "sine", 0.7); },
};
