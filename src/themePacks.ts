/* Theme packs: game + character vibes. Palette only (original colour schemes, no logos or marks). */
export type PackTheme = {
  id: string; name: string; desc: string; swatches: [string, string, string];
  vars: Record<string, string>; pal: [number, number, number][]; fx: string; tag: string;
};

const rgb = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const a = (h: string, al: number) => { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${al})`; };

function mk(id: string, name: string, desc: string, tag: string, fx: string,
  p: string, s: string, t: string, hot: string, warm: string, fg: string, mute: string): PackTheme {
  return {
    id, name, desc, tag, fx, swatches: [p, s, hot],
    vars: {
      "--primary": p, "--accent-purple": s, "--accent-teal": t, "--accent-aqua": p,
      "--accent-orange": warm, "--accent-red": hot,
      "--secondary-foreground": fg, "--muted-foreground": mute,
      "--border": a(p, 0.28), "--ring": p, "--glass-border-col": a(p, 0.34),
      "--aurora-1": a(p, 0.13), "--aurora-2": a(s, 0.10), "--aurora-3": a(t, 0.09), "--aurora-4": a(s, 0.07),
      "--aurora-5": a(warm, 0.10), "--aurora-6": a(hot, 0.08), "--aurora-7": a(p, 0.12),
      "--nebula-a": a(s, 0.28), "--nebula-b": a(p, 0.22), "--nebula-c": a(t, 0.14),
      "--heat-glow": a(hot, 0.28), "--struct-glow": a(s, 0.22), "--fog-warm": a(warm, 0.18),
      "--fog-cool": a(t, 0.16), "--threat-glow": a(hot, 0.22), "--tech-glow": a(p, 0.17),
    },
    pal: [rgb(p), rgb(s), rgb(t), rgb(hot), rgb(warm), rgb(t), rgb(s)],
  };
}

export const PACK_THEMES: PackTheme[] = [
  mk("neoncity", "NEON CITY", "Cyberpunk · Magenta · Yellow", "NIGHT CITY GRID", "rain",
    "#ff2bd6", "#00f0ff", "#8a2cff", "#ffe600", "#ff7a00", "#ffd0f4", "#b86aa6"),
  mk("wing", "WING SQUAD", "Space pilot · Blue · Orange", "ARWING COMMS", "warp",
    "#3aa0ff", "#ff9a1f", "#35d07f", "#ff4b3a", "#ffb43a", "#cfe6ff", "#6f9ac8"),
  mk("galactic", "GALACTIC", "Saga · Gold · Saber blue", "OUTER RIM LINK", "warp",
    "#ffd84a", "#4cc3ff", "#ff3a3a", "#ff3a3a", "#ffb200", "#fff3c2", "#b8a35a"),
  mk("arrakis", "ARRAKIS", "Desert · Sand · Spice blue", "DEEP DESERT SCAN", "sand",
    "#ff9a3c", "#3ec8ff", "#d6a35a", "#ff5a2a", "#ffc46b", "#ffe2bd", "#c19a68"),
  mk("grimdark", "GRIMDARK", "Gothic · Brass · Blood red", "AD-MECH LITANY", "embers",
    "#d9b04a", "#c1121f", "#3f8f4a", "#e0262e", "#ff8a2a", "#f1e2b4", "#a08a52"),
  mk("armor", "ARMORED", "Hero suit · Red · Gold", "J.A.R.V.I.S. LINK", "hex",
    "#ff3b30", "#ffc233", "#35d0ff", "#ff2a2a", "#ffb000", "#ffe7c2", "#c9825f"),
  mk("gotham", "DARK KNIGHT", "Vigilante · Black · Signal yellow", "CAVE OPS", "search",
    "#ffd400", "#6e7a8a", "#1f9bff", "#ff3b3b", "#ffb000", "#e8e8e8", "#8a8f99"),
];

export const PACK_IDS = PACK_THEMES.map((t) => t.id);
export const PACK_BY_ID: Record<string, PackTheme> = Object.fromEntries(PACK_THEMES.map((t) => [t.id, t]));
