import { useEffect, useState } from "react";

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
let rubN: { g: GainNode } | null = null;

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
  setEnabled(v: boolean) { on = v; try { localStorage.setItem("nexus.dg.sound", v ? "on" : "off"); } catch { /* ignore */ } if (v) this.ping(); else if (rubN) rubN.g.gain.value = 0; try { window.dispatchEvent(new Event("nexus-dg-sound")); } catch { /* ignore */ } },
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

/* Firewall Siege sounds. Each of the six controls has its own note so the player can hear which one fired. The protected server is glass:
   every hit that gets through adds more cracks, and when it fails it smashes and the shards tinkle down. */
const NOTE = [392, 466, 523, 622, 698, 784];
export const sg = {
  zap(i: number, boss: boolean) {
    const f = NOTE[i] ?? 440;
    tone(f, f * 1.5, 0.1, "triangle", 0.22);
    tone(f * 2, f * 2.5, 0.07, "sine", 0.1, 0.03);
    noise(0.05, 0.2, "bandpass", 1500, 900, 0, 0.1, 2);
    if (boss) { shaped("sine", 110, 55, 0.35, 0.5, { attack: 0.004, wet: 0.25 }); noise(0.25, 0.3, "lowpass", 1800, 200, 0, 0.2); }
  },
  miss() { if (gate("sgmiss", 160)) { tone(170, 110, 0.09, "square", 0.1); tone(130, 90, 0.09, "square", 0.08, 0.06); } },
  probe() { if (gate("sgprobe", 220)) tone(240, 200, 0.05, "sine", 0.1); },
  streak() { tone(784, 784, 0.08, "triangle", 0.18); tone(988, 988, 0.08, "triangle", 0.18, 0.07); tone(1175, 1175, 0.16, "triangle", 0.2, 0.14); },
  breach() {
    if (!gate("sgbreach", 120)) return;
    shaped("sine", 140, 45, 0.4, 0.55, { attack: 0.004, wet: 0.2 });
    tone(220, 150, 0.22, "sawtooth", 0.16);
    noise(0.22, 0.35, "lowpass", 1800, 200);
  },
  /* glass cracking: sharp ticks as the crack runs, a faint ping, and a low knock. sev 0..1 is how damaged the glass already is: more damage, more and longer cracks */
  crack(sev: number) {
    if (!gate("sgcrack", 140)) return;
    noise(0.03, 0.7, "bandpass", 2200, 1500, 0, 0.15, 5);
    shaped("sine", 90, 50, 0.2, 0.5, { attack: 0.003, wet: 0.2 });
    const n = 3 + Math.round(sev * 7);
    for (let i = 0; i < n; i++) {
      const t = 0.04 + i * (0.035 + Math.random() * 0.03);
      noise(0.018 + Math.random() * 0.012, 0.5, "bandpass", 1600 + Math.random() * 900, 1200, t, 0.15, 6);
      if (i % 2 === 0) shaped("sine", 1500 + Math.random() * 900, 1300, 0.07, 0.1, { delay: t, attack: 0.001, wet: 0.2 });
    }
  },
  /* glass breaking: a last crack, then the smash, a heavy knock, and a shower of shards that thins out as they fall */
  shatter() {
    for (let i = 0; i < 4; i++) noise(0.02, 0.6, "bandpass", 1500 + Math.random() * 600, 1200, i * 0.045, 0.15, 5);
    const s = 0.2;
    noise(0.07, 0.8, "bandpass", 1800, 900, s, 0.2, 1.2);
    noise(0.55, 0.5, "bandpass", 1400, 600, s, 0.35, 0.8, 0.005);
    shaped("sine", 85, 30, 0.7, 0.8, { delay: s, attack: 0.004, wet: 0.35 });
    noise(0.6, 0.45, "lowpass", 1500, 100, s, 0.3);
    for (let i = 0; i < 44; i++) {
      const t = s + 0.04 + i * 0.034 + Math.random() * 0.04, v = 0.2 * Math.pow(1 - i / 52, 1.5);
      const f = 800 + Math.random() * 1000;
      shaped(i % 3 === 0 ? "triangle" : "sine", f, f * 0.85, 0.05 + Math.random() * 0.08, v, { delay: t, attack: 0.001, wet: 0.3 });
      noise(0.015, v * 2.2, "bandpass", 900 + Math.random() * 900, 700, t, 0.15, 4);
    }
    shaped("sine", 62, 24, 1.2, 0.5, { delay: s + 0.3, attack: 0.02, wet: 0.5 });
  },
  /* rubbing: while attackers press against the firewall, a continuous scrape that wobbles like something dragged along a metal wall. n is how many are pressing (0 stops it) */
  rub(n: number) {
    const a = ctx();
    if (!a || !master) { if (rubN) rubN.g.gain.value = 0; return; }
    if (!rubN) {
      if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const s = a.createBufferSource(), f = a.createBiquadFilter(), tr = a.createGain(), g = a.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = "bandpass"; f.Q.value = 3.5; f.frequency.value = 850; tr.gain.value = 0.55; g.gain.value = 0;
      const l1 = a.createOscillator(), l1g = a.createGain(); l1.frequency.value = 5.3; l1g.gain.value = 320; l1.connect(l1g); l1g.connect(f.frequency);
      const l2 = a.createOscillator(), l2g = a.createGain(); l2.frequency.value = 11.7; l2g.gain.value = 0.35; l2.connect(l2g); l2g.connect(tr.gain);
      const l3 = a.createOscillator(), l3g = a.createGain(); l3.frequency.value = 2.1; l3g.gain.value = 180; l3.connect(l3g); l3g.connect(f.frequency);
      s.connect(f); f.connect(tr); tr.connect(g); g.connect(master); send(a, g, 0.08);
      s.start(); l1.start(); l2.start(); l3.start(); rubN = { g };
    }
    rubN.g.gain.setTargetAtTime(n > 0 ? Math.min(0.26, 0.1 + 0.035 * n) : 0, a.currentTime, 0.07);
  },
  wave() { tone(392, 392, 0.14, "triangle", 0.2); tone(523, 523, 0.14, "triangle", 0.2, 0.13); tone(659, 880, 0.3, "triangle", 0.22, 0.26); },
  surge() { for (let i = 0; i < 4; i++) tone(i % 2 ? 330 : 440, i % 2 ? 330 : 440, 0.13, "sawtooth", 0.12, i * 0.15); },
  boss() { shaped("sawtooth", 82, 78, 1.4, 0.3, { lp0: 600, lp1: 400, q: 3, wet: 0.3 }); shaped("sine", 55, 50, 1.4, 0.45, { attack: 0.05 }); noise(1.2, 0.18, "bandpass", 300, 800, 0, 0.3, 2, 0.4); },
  bossDown() { shaped("sine", 100, 35, 0.9, 0.7, { attack: 0.004, wet: 0.4 }); noise(0.5, 0.45, "lowpass", 2200, 150, 0, 0.3); tone(523, 523, 0.14, "triangle", 0.22, 0.15); tone(659, 659, 0.14, "triangle", 0.22, 0.28); tone(784, 1047, 0.4, "triangle", 0.25, 0.41); },
};

/* One shared on/off setting for every game: this keeps each Sound button in step with the others on the page. */
export function useSound(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(on);
  useEffect(() => { const f = () => setV(on); window.addEventListener("nexus-dg-sound", f); return () => window.removeEventListener("nexus-dg-sound", f); }, []);
  return [v, setV];
}

/* Live Gauntlet: attacks run through four gates. Walls clang when they stop something, the vault alarms when something gets through. */
export const ag = {
  block() { if (!gate("agblock", 45)) return; noise(0.05, 0.55, "bandpass", 1400, 700, 0, 0.12, 3); shaped("sine", 180, 90, 0.11, 0.55, { attack: 0.002, wet: 0.12 }); tone(520 + Math.random() * 120, 300, 0.07, "triangle", 0.1); },
  breach() { if (!gate("agbreach", 250)) return; shaped("sawtooth", 330, 110, 0.5, 0.28, { lp0: 1200, lp1: 200, q: 3, wet: 0.2 }); shaped("sine", 90, 40, 0.5, 0.5, { attack: 0.004 }); tone(440, 440, 0.12, "square", 0.1); tone(330, 330, 0.12, "square", 0.1, 0.16); },
  send(k: string) {
    if (k === "sql") { noise(0.25, 0.55, "bandpass", 400, 1800, 0, 0.15, 2, 0.15); tone(700, 220, 0.18, "square", 0.2, 0.2); }
    else if (k === "xss") shaped("triangle", 520, 480, 0.5, 0.35, { vib: 9, vibCents: 160, wet: 0.15 });
    else if (k === "flood") for (let i = 0; i < 9; i++) shaped("sawtooth", 150, 120, 0.06, 0.3, { delay: i * 0.07, attack: 0.004, lp0: 900, lp1: 500 });
    else shaped("triangle", 700, 250, 0.45, 0.3, { wet: 0.2 });
  },
  gate(onNow: boolean) {
    if (onNow) { shaped("sawtooth", 90, 260, 0.35, 0.18, { lp0: 400, lp1: 1500, q: 2, wet: 0.15 }); shaped("sine", 110, 60, 0.18, 0.4, { delay: 0.3, attack: 0.003 }); }
    else { shaped("sawtooth", 260, 60, 0.4, 0.16, { lp0: 1400, lp1: 200, q: 2 }); noise(0.2, 0.15, "lowpass", 900, 150, 0.05); }
  },
};

/* Hands-on network: launch sounds for each attack, firewall ticks, alarms, and the server powering down. */
export const pg = {
  launch(k: string) {
    if (k === "dos") { shaped("sawtooth", 70, 150, 0.9, 0.22, { lp0: 300, lp1: 900, q: 2, wet: 0.2, attack: 0.5 }); noise(0.9, 0.25, "lowpass", 250, 1000, 0, 0.2, 1, 0.5); }
    else if (k === "scan") for (let i = 0; i < 3; i++) shaped("sine", 1000, 900, 0.2, 0.3, { delay: i * 0.28, attack: 0.004, wet: 0.45 });
    else if (k === "sqli") { noise(0.1, 0.5, "bandpass", 1100, 500, 0, 0.1, 2); tone(700, 180, 0.2, "square", 0.25, 0.02); }
    else if (k === "xss") shaped("triangle", 560, 500, 0.45, 0.2, { vib: 8, vibCents: 180, wet: 0.15 });
    else if (k === "bot") for (let i = 0; i < 3; i++) { shaped("sine", 90, 55, 0.16, 0.5, { delay: i * 0.5, attack: 0.004 }); shaped("sine", 90, 55, 0.16, 0.4, { delay: i * 0.5 + 0.18, attack: 0.004 }); }
    else for (let i = 0; i < 4; i++) tone(i % 2 ? 330 : 440, i % 2 ? 330 : 440, 0.15, "sawtooth", 0.25, i * 0.18);
  },
  block(kind: string) { if (!gate("pgblock" + (kind === "dos" ? "d" : ""), kind === "dos" ? 260 : 70)) return; noise(0.04, kind === "dos" ? 0.15 : 0.3, "bandpass", 1300, 800, 0, 0.1, 3); shaped("sine", 170, 90, 0.09, kind === "dos" ? 0.18 : 0.3, { attack: 0.002 }); },
  ban() { if (!gate("pgban", 200)) return; shaped("sine", 120, 45, 0.35, 0.5, { attack: 0.003, wet: 0.2 }); noise(0.18, 0.3, "lowpass", 1500, 200, 0, 0.2); tone(300, 200, 0.08, "square", 0.08); },
  detect() { for (let i = 0; i < 4; i++) tone(i % 2 ? 392 : 523, i % 2 ? 392 : 523, 0.14, "triangle", 0.32, i * 0.17); },
  leak() { shaped("sawtooth", 600, 100, 0.45, 0.25, { lp0: 1800, lp1: 200, q: 2, wet: 0.15 }); for (let i = 0; i < 4; i++) noise(0.05, 0.25, "bandpass", 1500, 600, 0.05 + i * 0.09, 0.1, 3); },
  inject() { shaped("square", 320, 300, 0.3, 0.16, { trem: 18, tremDepth: 0.6, lp0: 1500, lp1: 700 }); },
  openPort() { shaped("sine", 880, 880, 0.22, 0.2, { wet: 0.35 }); shaped("sine", 660, 660, 0.3, 0.2, { delay: 0.18, wet: 0.35 }); },
  down() { shaped("sawtooth", 300, 30, 1.0, 0.28, { lp0: 1500, lp1: 100, q: 2, wet: 0.3 }); shaped("sine", 80, 28, 1.0, 0.6, { attack: 0.004, wet: 0.3 }); noise(0.8, 0.2, "lowpass", 1200, 100, 0, 0.3); },
  reboot() { tone(330, 330, 0.12, "triangle", 0.2); tone(440, 440, 0.12, "triangle", 0.2, 0.13); tone(660, 880, 0.3, "triangle", 0.22, 0.26); },
  reset() { tone(500, 380, 0.07, "triangle", 0.15); },
  def(onNow: boolean) { ag.gate(onNow); },
};

/* Fortress (the block-building game): soft clicks while you steer, a thud when a piece lands, a clang when the right control stops an attack. */
export const ft = {
  move() { if (gate("ftmove", 40)) tone(260, 240, 0.03, "square", 0.05); },
  rotate() { tone(420, 540, 0.05, "triangle", 0.12); },
  lock() { shaped("sine", 140, 70, 0.12, 0.4, { attack: 0.002 }); noise(0.05, 0.2, "lowpass", 900, 200); },
  slam() { shaped("sine", 110, 45, 0.2, 0.55, { attack: 0.002, wet: 0.15 }); noise(0.1, 0.3, "lowpass", 1200, 150); },
  warn() { if (!gate("ftwarn", 300)) return; tone(520, 520, 0.08, "square", 0.09); tone(390, 390, 0.08, "square", 0.09, 0.1); },
  stop() { ag.block(); tone(700, 950, 0.09, "triangle", 0.16, 0.02); },
  hit() { if (!gate("fthit", 60)) return; noise(0.12, 0.4, "bandpass", 900, 300); shaped("sine", 150, 60, 0.15, 0.4, { attack: 0.002 }); },
  crumble() { noise(0.35, 0.4, "lowpass", 1800, 150, 0, 0.2); for (let i = 0; i < 5; i++) noise(0.03, 0.3, "bandpass", 700 + Math.random() * 900, 500, 0.03 + i * 0.05, 0.1, 3); shaped("sine", 90, 40, 0.25, 0.5, { attack: 0.003 }); },
};

/* Attack lab: one distinct launch sound per attack type, so each one can be told apart by ear. */
export const da = {
  launch(id: string) {
    if (!gate("dalaunch", 150)) return;
    switch (id) {
      case "syn": // handshake knocks that rise and never finish
        for (let i = 0; i < 6; i++) shaped("sine", 420 + i * 60, 520 + i * 60, 0.07, 0.3, { delay: i * 0.09, attack: 0.004, wet: 0.1 });
        break;
      case "udp": // a burst of random packets
        for (let i = 0; i < 14; i++) noise(0.04, 0.32, "bandpass", 1200 + Math.random() * 1400, 900, i * 0.045, 0.05, 2);
        break;
      case "icmp": // sonar pings
        for (let i = 0; i < 3; i++) shaped("sine", 760, 740, 0.28, 0.3, { delay: i * 0.3, attack: 0.004, wet: 0.45 });
        break;
      case "dns": // a small query that comes back huge
        tone(520, 560, 0.08, "triangle", 0.2); shaped("sawtooth", 160, 420, 0.9, 0.22, { delay: 0.12, attack: 0.25, lp0: 500, lp1: 1800, q: 2, wet: 0.5 });
        break;
      case "ntp": // clock tick, then a big boom
        tone(900, 880, 0.04, "square", 0.12); tone(700, 680, 0.04, "square", 0.12, 0.18); shaped("sine", 110, 40, 0.8, 0.55, { delay: 0.36, attack: 0.006, wet: 0.35 }); noise(0.5, 0.25, "lowpass", 900, 120, 0.36, 0.3);
        break;
      case "get": // rapid page requests
        for (let i = 0; i < 9; i++) shaped("triangle", 360 + Math.random() * 320, 300, 0.05, 0.25, { delay: i * 0.055, attack: 0.003 });
        break;
      case "slow": // a slow creeping drone
        shaped("sawtooth", 70, 130, 1.5, 0.22, { attack: 0.6, lp0: 260, lp1: 520, q: 2, trem: 3, tremDepth: 0.6, wet: 0.25 });
        break;
      case "post": // heavy grinding work
        shaped("sawtooth", 120, 90, 0.9, 0.24, { lp0: 700, lp1: 300, q: 3, trem: 13, tremDepth: 0.7 }); shaped("sine", 85, 45, 0.18, 0.5, { attack: 0.004 }); shaped("sine", 85, 45, 0.18, 0.5, { delay: 0.45, attack: 0.004 });
        break;
      case "bot": // a horde stomping in
        for (let g = 0; g < 3; g++) for (let i = 0; i < 4; i++) shaped("triangle", 130 + Math.random() * 170, 70, 0.16, 0.3, { delay: g * 0.3 + Math.random() * 0.14, attack: 0.004, wet: 0.15 });
        noise(1.0, 0.22, "lowpass", 300, 800, 0, 0.25, 1, 0.5);
        break;
      default: tone(440, 440, 0.1, "triangle", 0.2);
    }
  },
};

/* Botnet lab: infecting a machine, the quiet call-home blips, the detector catching a rhythm, and the attacker adding randomness to hide. */
export const bn = {
  infect() { // a glitchy digital crackle that falls away, like code being injected
    if (!gate("bninf", 120)) return;
    noise(0.28, 0.4, "bandpass", 3200, 500, 0, 0.1, 3, 0.004);
    for (let i = 0; i < 4; i++) shaped("square", 900 - i * 170, 300 - i * 40, 0.06, 0.18, { delay: i * 0.055, attack: 0.003, lp0: 2200, lp1: 600 });
    shaped("sawtooth", 110, 55, 0.3, 0.3, { delay: 0.1, lp0: 600, lp1: 150, q: 2, wet: 0.15 });
  },
  beacon(i = 0) { // a soft two-note blip with a little echo: the infected machine phoning home
    if (!gate("bnbeacon", 70)) return;
    const f = 520 + (i % 5) * 55;
    shaped("sine", f, f * 1.5, 0.07, 0.2, { attack: 0.004, wet: 0.35 });
    shaped("triangle", f * 1.5, f * 1.5, 0.09, 0.12, { delay: 0.07, attack: 0.004, wet: 0.35 });
  },
  caught() { // the detector locks on: three rising pings, then a low confirmation thunk
    if (!gate("bncaught", 300)) return;
    for (let i = 0; i < 3; i++) shaped("sine", 700 + i * 220, 720 + i * 220, 0.09, 0.28, { delay: i * 0.1, attack: 0.003, wet: 0.2 });
    shaped("sine", 150, 70, 0.3, 0.5, { delay: 0.34, attack: 0.004 }); tone(880, 880, 0.18, "triangle", 0.16, 0.34);
  },
  evade() { // the attacker adds randomness: a few jittery blips at random pitches
    if (!gate("bnevade", 220)) return;
    for (let i = 0; i < 5; i++) shaped("triangle", 300 + Math.random() * 900, 300 + Math.random() * 900, 0.05, 0.16, { delay: i * (0.04 + Math.random() * 0.05), attack: 0.003, wet: 0.2 });
  },
  hidden() { // the pattern is gone: a short falling whoosh as the signal vanishes into the noise
    if (!gate("bnhide", 600)) return;
    noise(0.45, 0.22, "bandpass", 2400, 300, 0, 0.3, 2, 0.1); shaped("sine", 600, 200, 0.4, 0.18, { wet: 0.3 });
  },
  reset() { if (!gate("bnreset", 200)) return; shaped("sine", 500, 200, 0.25, 0.25, { attack: 0.004, wet: 0.15 }); },
};
