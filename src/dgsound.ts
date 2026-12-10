/* Sound effects for the Defend the Server game. Everything is synthesised with the Web Audio API, so there are no audio files to load.
   The audio context is only created after the player clicks something, which is what browsers require. */
let ac: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let on = true;
try { on = localStorage.getItem("nexus.dg.sound") !== "off"; } catch { /* storage blocked: keep sound on */ }
const last: Record<string, number> = {};

function ctx(): AudioContext | null {
  if (!on) return null;
  if (!ac) {
    try {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new C(); master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
    } catch { return null; }
  }
  if (ac.state === "suspended") void ac.resume();
  return ac;
}
const gate = (k: string, ms: number) => { const n = performance.now(); if (n - (last[k] ?? 0) < ms) return false; last[k] = n; return true; };

function tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const a = ctx(); if (!a || !master) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol: number, kind: BiquadFilterType, f0: number, f1: number, delay = 0) {
  const a = ctx(); if (!a || !master) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = kind; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
}

export const dg = {
  enabled: () => on,
  setEnabled(v: boolean) { on = v; try { localStorage.setItem("nexus.dg.sound", v ? "on" : "off"); } catch { /* ignore */ } if (v) this.ping(); },
  ping() { tone(660, 990, 0.1, "triangle", 0.25); },
  start() { tone(330, 330, 0.12, "square", 0.18); tone(495, 495, 0.12, "square", 0.18, 0.13); tone(660, 880, 0.25, "square", 0.2, 0.26); },
  /* ban hammer: a quick swing, then a heavy hit with a deep thud, a sharp crack and a short metallic ring */
  ban() {
    noise(0.07, 0.16, "bandpass", 500, 2600);
    tone(220, 42, 0.32, "sine", 0.8, 0.06);
    tone(95, 36, 0.38, "triangle", 0.42, 0.06);
    noise(0.05, 0.5, "highpass", 2600, 1400, 0.06);
    [520, 1435, 2810].forEach((f, i) => tone(f, f * 0.97, 0.24 - i * 0.06, "triangle", 0.2 - i * 0.045, 0.06));
    noise(0.2, 0.25, "lowpass", 900, 140, 0.07);
  },
  tar() { [0, 0.09, 0.2, 0.31].forEach((d, i) => tone(150 - i * 14, 70, 0.22, "sine", 0.38, d)); noise(0.55, 0.22, "lowpass", 500, 120); },
  laser() { tone(2200, 140, 0.4, "sawtooth", 0.26); tone(95, 95, 1.3, "square", 0.1, 0.05); noise(0.5, 0.3, "bandpass", 4000, 400); tone(60, 40, 0.5, "sine", 0.4); },
  zap() { if (gate("zap", 55)) tone(1400 + Math.random() * 600, 300, 0.07, "sawtooth", 0.12); },
  honey() { tone(880, 880, 0.55, "sine", 0.28); tone(1320, 1320, 0.45, "sine", 0.16, 0.02); tone(660, 660, 0.6, "triangle", 0.18, 0.12); },
  deny() { if (gate("deny", 160)) tone(150, 110, 0.07, "square", 0.1); },
  wallHit() { if (!gate("wh", 70)) return; noise(0.07, 0.3, "lowpass", 900, 200); tone(240, 90, 0.07, "square", 0.14); },
  wallBreak() { noise(0.9, 0.7, "lowpass", 2200, 150); tone(120, 35, 0.6, "sine", 0.6); noise(0.18, 0.5, "highpass", 3500, 1500); tone(70, 30, 0.8, "sawtooth", 0.2, 0.05); },
  hurt() { if (!gate("hurt", 140)) return; tone(110, 45, 0.26, "square", 0.38); noise(0.14, 0.32, "lowpass", 1400, 200); },
  shock() { noise(0.8, 0.55, "lowpass", 5000, 120); tone(70, 28, 0.9, "sine", 0.7); tone(900, 100, 0.5, "sawtooth", 0.15); },
  repair() { tone(420, 840, 0.1, "triangle", 0.28); tone(630, 1260, 0.14, "triangle", 0.24, 0.09); },
  over() { tone(420, 36, 1.4, "sawtooth", 0.4); noise(1.4, 0.75, "lowpass", 3000, 80); tone(80, 25, 1.2, "sine", 0.7); },
};
