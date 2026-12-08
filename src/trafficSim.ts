/* Live traffic simulation engine. DEMO DATA: synthetic packets, clearly labelled in the UI.
   The detectors below are real algorithms (EWMA z-score, port-count window, failure window,
   beacon-interval variance, byte-volume window) running on this synthetic stream, so alerts,
   times-to-detect and mitigation results differ every session. */
export type Proto = "HTTPS" | "QUIC" | "DNS" | "HTTP" | "SSH" | "SMTP" | "ICMP" | "OTHER";
export const PROTOS: Proto[] = ["HTTPS", "QUIC", "DNS", "HTTP", "SSH", "SMTP", "ICMP", "OTHER"];
const MIX: Record<Proto, number> = { HTTPS: 52, QUIC: 14, DNS: 12, HTTP: 8, SSH: 3, SMTP: 4, ICMP: 2, OTHER: 5 };
const PORT: Record<Proto, number> = { HTTPS: 443, QUIC: 443, DNS: 53, HTTP: 80, SSH: 22, SMTP: 25, ICMP: 0, OTHER: 8080 };
export const NODES = [
  { name: "NEXUS Edge · New Jersey", lat: 40.7, lon: -74.2, home: true },
  { name: "San Francisco", lat: 37.8, lon: -122.4 }, { name: "São Paulo", lat: -23.5, lon: -46.6 },
  { name: "London", lat: 51.5, lon: -0.1 }, { name: "Frankfurt", lat: 50.1, lon: 8.7 },
  { name: "Lagos", lat: 6.5, lon: 3.4 }, { name: "Mumbai", lat: 19.0, lon: 72.8 },
  { name: "Singapore", lat: 1.35, lon: 103.8 }, { name: "Tokyo", lat: 35.7, lon: 139.7 }, { name: "Sydney", lat: -33.9, lon: 151.2 },
  { name: "Mexico City", lat: 19.4, lon: -99.1 }, { name: "Moscow", lat: 55.8, lon: 37.6 }, { name: "Cairo", lat: 30.0, lon: 31.2 }, { name: "Dubai", lat: 25.2, lon: 55.3 },
  { name: "Johannesburg", lat: -26.2, lon: 28.0 }, { name: "Hong Kong", lat: 22.3, lon: 114.2 }, { name: "Auckland", lat: -36.8, lon: 174.8 },
  { name: "Istanbul", lat: 41.0, lon: 29.0 }, { name: "Beijing", lat: 39.9, lon: 116.4 }, { name: "Seoul", lat: 37.6, lon: 127.0 }, { name: "Nairobi", lat: -1.3, lon: 36.8 },
  { name: "Bogotá", lat: 4.7, lon: -74.1 }, { name: "Buenos Aires", lat: -34.6, lon: -58.4 },
  { name: "Chicago", lat: 41.9, lon: -87.6 }, { name: "Miami", lat: 25.8, lon: -80.2 }, { name: "Lima", lat: -12.0, lon: -77.0 }, { name: "Santiago", lat: -33.4, lon: -70.7 },
  { name: "Madrid", lat: 40.4, lon: -3.7 }, { name: "Rome", lat: 41.9, lon: 12.5 }, { name: "Delhi", lat: 28.6, lon: 77.2 }, { name: "Bangkok", lat: 13.8, lon: 100.5 },
  { name: "Casablanca", lat: 33.6, lon: -7.6 }, { name: "Cape Town", lat: -33.9, lon: 18.4 },
  { name: "Vancouver", lat: 49.3, lon: -123.1 }, { name: "Winnipeg", lat: 49.9, lon: -97.1 }, { name: "Halifax", lat: 44.6, lon: -63.6 },
  { name: "Guatemala City", lat: 14.6, lon: -90.5 }, { name: "Panama City", lat: 9.0, lon: -79.5 },
];
const HB = [`Sensor heartbeat OK: all ${NODES.length - 1} regions reporting`, "Firewall policy synced with edge nodes", "Threat-intelligence feed refreshed", "Detection rules checked: no changes", "TLS certificate check passed on edge gateway", "Log archive rotated successfully", "DNS resolver health check passed"];
export type Flag = "ok" | "suspect" | "blocked";
export interface Pkt { id: number; t: number; src: string; dst: string; sn: number; dn: number; proto: Proto; port: number; bytes: number; flag: Flag; tag?: string }
export interface LogEv { id: number; ts: number; t: number; lvl: "info" | "warn" | "crit" | "ok"; text: string }
export type Kind = "ddos" | "scan" | "brute" | "beacon" | "exfil";
export const KINDS: { id: Kind; label: string; sev: Alert["sev"]; blurb: string }[] = [
  { id: "ddos", label: "DDoS flood", sev: "crit", blurb: "Many sources flood one target; caught by a rolling z-score on packets/s." },
  { id: "scan", label: "Port scan", sev: "med", blurb: "One source probes many ports; caught by a distinct-port window." },
  { id: "brute", label: "SSH brute force", sev: "med", blurb: "Repeated failed logins from one source; caught by a failure-rate window." },
  { id: "beacon", label: "Botnet beacon", sev: "high", blurb: "A host calls home on a steady timer; caught by low variance of call intervals." },
  { id: "exfil", label: "Data exfiltration", sev: "high", blurb: "Unusually large outbound transfer; caught by an outbound-bytes window." },
];
export interface Alert { id: number; t: number; kind: Kind; sev: "low" | "med" | "high" | "crit"; src: string; dst: string; detail: string; status: "open" | "mitigated" | "ack" | "dismissed"; srcs: string[]; mttd: number; action?: string }
interface Scen { jit: number; next: number; kind: Kind; t0: number; left: number; srcs: string[]; src: string; dn: number; sn: number; limited: boolean; timer: number; mag: number; alerted: boolean }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
const ip = () => `${Math.floor(rnd(11, 223))}.${Math.floor(rnd(0, 255))}.${Math.floor(rnd(0, 255))}.${Math.floor(rnd(1, 254))}`;
const lan = () => `10.0.${Math.floor(rnd(1, 20))}.${Math.floor(rnd(2, 250))}`;
const EDGE = "203.0.113.10";


/* Alert wording: the numbers are the detector's real measurements; the surrounding wording and the simulated
   host / destination names vary from alert to alert so the queue reads like a real analyst feed. */
const HOST_NAMES = ["web-01", "web-03", "app-04", "db-02", "files-01", "mail-02", "vpn-gw", "dev-ws-07", "hr-laptop-14", "pos-terminal-3", "cam-hub-02", "build-runner-5"];
const SERVICES = ["the public web server", "the SSH bastion", "the VPN gateway", "the mail relay", "the customer portal", "the API gateway", "the file server"];
const REMOTE = ["an unrecognised host in Eastern Europe", "a newly registered domain", "a VPS at a budget hosting provider", "an anonymising proxy", "a file-sharing service not on the allow-list", "an IP with no reverse DNS", "a host on a threat-intel watch list"];
const hostOf = (ip: string) => { let h = 0; for (let i = 0; i < ip.length; i++) h = (h * 31 + ip.charCodeAt(i)) >>> 0; return HOST_NAMES[h % HOST_NAMES.length]!; };
const oneOf = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
function phrase(kind: string, f: { src: string; n?: number; z?: number; pps?: number; base?: number; mean?: number; vari?: number; mb?: number }): string {
  const host = hostOf(f.src);
  switch (kind) {
    case "ddos": return oneOf([
      `Traffic jumped to ${Math.round(f.pps!).toLocaleString()} pkt/s, ${(f.pps! / Math.max(f.base!, 1)).toFixed(1)}x the usual ${Math.round(f.base!).toLocaleString()} (z = ${f.z!.toFixed(1)})`,
      `Request flood against ${oneOf(SERVICES)}: ${Math.round(f.pps!).toLocaleString()} pkt/s versus a ${Math.round(f.base!).toLocaleString()} baseline`,
      `Volume spike from many sources at once. ${Math.round(f.pps!).toLocaleString()} pkt/s is ${f.z!.toFixed(1)} standard deviations above normal`,
      `Sudden surge in inbound packets (${Math.round(f.pps!).toLocaleString()} pkt/s). Baseline was ${Math.round(f.base!).toLocaleString()}, so this looks like a flood`]);
    case "scan": return oneOf([
      `${f.n} different ports probed in 10 s, looks like a port sweep of the edge`,
      `One source touched ${f.n} ports in 10 s, mapping which services are open`,
      `Reconnaissance: ${f.n} distinct ports tried within 10 s, none part of normal use`,
      `Rapid port-by-port probing (${f.n} ports in 10 s) aimed at ${oneOf(SERVICES)}`]);
    case "brute": return oneOf([
      `${f.n} failed SSH logins in 10 s against ${oneOf(["root", "admin", "ubuntu", "deploy", "oracle", "pi"])}`,
      `Repeated SSH password guesses: ${f.n} failures in 10 s from one address`,
      `Possible credential stuffing on ${oneOf(["the SSH bastion", "the jump host", "the build server"])}: ${f.n} failed logins in 10 s`,
      `${f.n} authentication failures in 10 s, too fast for a person typing`]);
    case "beacon": return oneOf([
      `${host} called out ${f.n} times at a steady ${f.mean!.toFixed(2)} s rhythm (variation ${f.vari!.toFixed(1)}%), typical of malware checking in`,
      `Regular check-ins from ${host} to ${oneOf(REMOTE)}: ${f.n} calls, about every ${f.mean!.toFixed(1)} s`,
      `Timing is too even to be human. ${f.n} outbound calls, ${f.mean!.toFixed(2)} s apart with only ${f.vari!.toFixed(1)}% variation`,
      `Possible command-and-control: ${host} contacted ${oneOf(REMOTE)} ${f.n} times on a fixed timer`]);
    case "exfil": return oneOf([
      `${f.mb!.toFixed(1)} MB left ${host} in 10 s toward ${oneOf(REMOTE)}`,
      `Unusually large upload from ${host}: ${f.mb!.toFixed(1)} MB outbound in 10 s`,
      `Possible data theft. ${host} sent ${f.mb!.toFixed(1)} MB to ${oneOf(REMOTE)} in a short burst`,
      `Bulk outbound transfer of ${f.mb!.toFixed(1)} MB from an internal host (${host}), well above its normal volume`]);
  }
  return "";
}
class Sim {
  zk = 4; ddosMag = 0; beaconJitter = 0.03; idsOn = true; edgeOn = true; fwProtos = new Set<Proto>(); fwPorts = new Set<number>(); fwBlocked = 0; falsePos = 0; dropRate = 0; hits: Record<string, number> = {};
  running = true; speed = 1; auto = false; random = true; simT = 0; id = 1; base = 11000;
  pps = 0; mbps = 0; pktsTotal = 0; blockedTotal = 0; mu = 11000; var2 = 250000; lastDdos = -99;
  hist: { t: number; pps: number; mbps: number; thr: number; inb: number; outb: number }[] = [];
  log: LogEv[] = []; nextHb = 12;
  pkts: Pkt[] = []; alerts: Alert[] = []; scen: Scen[] = []; block = new Set<string>(); mttd: number[] = [];
  proto: Record<Proto, number> = { HTTPS: 0, QUIC: 0, DNS: 0, HTTP: 0, SSH: 0, SMTP: 0, ICMP: 0, OTHER: 0 };
  talk = new Map<string, { bytes: number; pkts: number; node: number }>();
  scanW = new Map<string, { t: number; p: number }[]>(); bruteW = new Map<string, number[]>();
  beaconW = new Map<string, number[]>(); exfilW = new Map<string, { t: number; b: number }[]>();
  constructor() { this.warm(); }
  warm() { for (let i = 0; i < 40; i++) this.step(0.5); }
  reset() { const r = this.running, s = this.speed, a = this.auto; Object.assign(this, new Sim()); this.running = r; this.speed = s; this.auto = a; }
  tick() { for (let i = 0; i < this.speed; i++) this.step(0.5); }
  push(p: Omit<Pkt, "id" | "t"> & { t?: number }) { const k: Pkt = { id: this.id++, ...p, t: p.t ?? this.simT }; this.pkts.push(k); if (this.pkts.length > 400) this.pkts.shift(); return k; }
  note(lvl: LogEv["lvl"], text: string) { this.log.unshift({ id: this.id++, ts: Date.now(), t: this.simT, lvl, text }); if (this.log.length > 80) this.log.pop(); }
  inject(kind: Kind) {
    const k = KINDS.find((x) => x.id === kind)!; void k;
    const dn = 0, sn = 1 + Math.floor(Math.random() * (NODES.length - 1));
    const s: Scen = { jit: this.beaconJitter, next: 3, kind, t0: this.simT, left: rnd(28, 50), srcs: [], src: ip(), dn, sn, limited: false, timer: 0, mag: this.ddosMag > 0 ? this.ddosMag : rnd(40000, 80000), alerted: false };
    if (kind === "ddos") s.srcs = Array.from({ length: 24 }, ip);
    else if (kind === "beacon" || kind === "exfil") { s.src = lan(); s.srcs = [s.src]; s.left = rnd(35, 55); }
    else s.srcs = [s.src];
    this.scen.push(s);
  }
  mitigate(id: number, mode: "block" | "limit" = "block") {
    const a = this.alerts.find((x) => x.id === id); if (!a || a.status !== "open") return;
    const sc = this.scen.find((s) => s.kind === a.kind && s.srcs.includes(a.srcs[0]!));
    if (mode === "limit" && sc) { sc.limited = true; a.status = "mitigated"; a.action = "Rate-limited"; this.note("ok", `Mitigation applied: rate-limit on ${a.src} (alert #${a.id})`); return; }
    a.srcs.forEach((s) => this.block.add(s)); a.status = "mitigated"; a.action = "Blocked " + (a.srcs.length > 1 ? a.srcs.length + " sources" : a.src); this.note("ok", `Mitigation applied: ${a.action.toLowerCase()} at the edge firewall (alert #${a.id})`);
  }
  setStatus(id: number, s: Alert["status"]) { const a = this.alerts.find((x) => x.id === id); if (a) { a.status = s; a.action = s === "ack" ? "Acknowledged" : "Dismissed as false positive"; this.note("info", `Alert #${a.id} ${s === "ack" ? "acknowledged by analyst" : "marked as false positive"}`); } }
  unblock(ipx: string) { this.block.delete(ipx); }
  raise(kind: Kind, src: string, srcs: string[], dst: string, detail: string, sc?: Scen) {
    const meta = KINDS.find((k) => k.id === kind)!; const m = sc ? this.simT - sc.t0 : 0;
    const a: Alert = { id: this.id++, t: this.simT, kind, sev: meta.sev, src, dst, detail, status: "open", srcs, mttd: m };
    this.alerts.unshift(a); if (this.alerts.length > 60) this.alerts.pop(); this.note(meta.sev === "crit" || meta.sev === "high" ? "crit" : "warn", `ALERT #${a.id} ${meta.label} detected from ${src === "many" ? "multiple sources" : src}`); if (sc) { sc.alerted = true; this.mttd.push(m); }
  }
  step(dt: number) {
    this.simT += dt;
    this.base = Math.min(15000, Math.max(7000, this.base + rnd(-380, 380)));
    const normal = this.base * (1 + 0.22 * Math.sin(this.simT / 40)) * (1 + rnd(-0.05, 0.05));
    let boost = 0, dropped = 0;
    for (const s of this.scen) if (s.kind === "ddos") {
      const age = this.simT - s.t0; let b = s.mag * Math.min(1, age / 5);
      const blockedAll = s.srcs.every((x) => this.block.has(x));
      if (blockedAll) { dropped += b; b = 0; } else if (s.limited) { dropped += b * 0.65; b *= 0.35; }
      boost += b;
    }
    let fwShare = 0; if (this.edgeOn) { const tot0 = Object.values(MIX).reduce((a, b) => a + b, 0); for (const p of this.fwProtos) fwShare += MIX[p] / tot0; }
    const fwDrop = normal * fwShare; dropped += fwDrop; this.fwBlocked += fwDrop * dt; for (const p of this.fwProtos) if (this.edgeOn) this.hits[p] = (this.hits[p] ?? 0) + normal * (MIX[p] / 100) * dt;
    this.dropRate = dropped;
    this.pps = normal + boost; this.blockedTotal += dropped * dt; this.pktsTotal += this.pps * dt;
    this.mbps = (normal * 820 + boost * 140) * 8 / 1e6;
    const thr = Math.min(100, Math.max(0, (this.pps - this.mu) / Math.max(this.mu, 1) * 55) + this.alerts.filter((a) => a.status === "open").length * 8);
    const exf = this.scen.filter((q) => q.kind === "exfil" && !q.srcs.every((x) => this.block.has(x))).length * 38; this.hist.push({ t: this.simT, pps: this.pps, mbps: this.mbps, thr, inb: this.mbps * 0.68, outb: this.mbps * 0.32 + exf }); if (this.hist.length > 120) this.hist.shift();
    const tot = Object.values(MIX).reduce((a, b) => a + b, 0);
    for (const p of PROTOS) { const w = (MIX[p] + rnd(-1.2, 1.2)) / tot; this.proto[p] += normal * dt * Math.max(0, w) * 0.9; if (p === "HTTP") this.proto[p] += boost * dt; }
    // sampled normal packets
    for (let i = 0; i < 12; i++) {
      const pr = this.weightedProto(); const sn = Math.floor(rnd(1, NODES.length)); const out = Math.random() < 0.35;
      const bytes = Math.round(Math.exp(rnd(4.5, 7.8))); const src = out ? EDGE : ip(), dst = out ? ip() : EDGE;
      const k = this.push({ t: this.simT - dt + ((i + 1) / 12) * dt, src, dst, sn: out ? 0 : sn, dn: out ? sn : 0, proto: pr, port: PORT[pr] || 0, bytes, flag: this.edgeOn && (this.fwProtos.has(pr) || this.fwPorts.has(PORT[pr] || 0)) ? "blocked" : "ok" });
      const key = out ? dst : src; const e = this.talk.get(key) ?? { bytes: 0, pkts: 0, node: out ? k.dn : k.sn };
      e.bytes += bytes * (normal * dt / 12); e.pkts += normal * dt / 12; this.talk.set(key, e);
    }
    if (this.talk.size > 60) { const arr = [...this.talk.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 25); this.talk = new Map(arr); }
    // scenarios
    if (this.random && Math.random() < dt / 38) this.inject(pick(KINDS).id);
    for (const s of this.scen) this.runScen(s, dt);
    for (const sc of this.scen) if (sc.left <= 0 && sc.alerted) this.note("info", `Traffic normalised: ${KINDS.find((k) => k.id === sc.kind)!.label.toLowerCase()} activity has stopped`);
    this.scen = this.scen.filter((s) => s.left > 0);
    if (this.simT >= this.nextHb) { this.nextHb = this.simT + rnd(7, 15); this.note("info", pick(HB)); }
    this.detect(normal);
    for (const a of this.alerts) if (this.auto && a.status === "open" && this.simT - a.t > 2.5) this.mitigate(a.id);
  }
  weightedProto(): Proto { let r = Math.random() * 100; for (const p of PROTOS) { r -= MIX[p]; if (r <= 0) return p; } return "HTTPS"; }
  runScen(s: Scen, dt: number) {
    s.left -= dt; const blocked = s.srcs.every((x) => this.block.has(x)); if (blocked && s.kind !== "ddos") s.left = Math.min(s.left, 1.5);
    if (s.kind === "ddos" && blocked) s.left = Math.min(s.left, 6);
    const fl: Flag = blocked ? "blocked" : "suspect";
    if (s.kind === "ddos") { for (let i = 0; i < 4; i++) { const sr = pick(s.srcs); this.push({ src: sr, dst: EDGE, sn: Math.floor(rnd(1, NODES.length)), dn: 0, proto: "HTTP", port: 80, bytes: 140, flag: this.block.has(sr) ? "blocked" : "suspect", tag: "flood" }); } }
    if (s.kind === "scan") { for (let i = 0; i < 4; i++) { const port = Math.floor(rnd(20, 9000)); this.push({ src: s.src, dst: EDGE, sn: s.sn, dn: 0, proto: "OTHER", port, bytes: 60, flag: fl, tag: "probe" }); if (!blocked) { const w = this.scanW.get(s.src) ?? []; w.push({ t: this.simT, p: port }); this.scanW.set(s.src, w); } } }
    if (s.kind === "brute") { for (let i = 0; i < 2; i++) { this.push({ src: s.src, dst: EDGE, sn: s.sn, dn: 0, proto: "SSH", port: 22, bytes: 310, flag: fl, tag: "auth-fail" }); if (!blocked) { const w = this.bruteW.get(s.src) ?? []; w.push(this.simT); this.bruteW.set(s.src, w); } } }
    if (s.kind === "beacon") { s.timer += dt; if (s.timer >= s.next) { s.timer -= s.next; s.next = 3 * (1 + rnd(-s.jit, s.jit)); const t = this.simT; this.push({ src: s.src, dst: ip(), sn: 0, dn: s.sn, proto: "HTTPS", port: 443, bytes: 180, flag: fl, tag: "beacon" }); if (!blocked) { const w = this.beaconW.get(s.src) ?? []; w.push(t); this.beaconW.set(s.src, w); } } }
    if (s.kind === "exfil") { for (let i = 0; i < 2; i++) { const b = Math.round(rnd(300000, 700000)); this.push({ src: s.src, dst: ip(), sn: 0, dn: s.sn, proto: "HTTPS", port: 443, bytes: b, flag: fl, tag: "bulk-out" }); if (!blocked) { const w = this.exfilW.get(s.src) ?? []; w.push({ t: this.simT, b }); this.exfilW.set(s.src, w); } } }
  }
  open(kind: Kind, src: string) { return this.alerts.some((a) => a.kind === kind && a.src === src && this.simT - a.t < 40); }
  detect(normal: number) {
    if (!this.idsOn) return;
    const sc = (kind: Kind, src: string) => this.scen.find((s) => s.kind === kind && (s.src === src || s.srcs.includes(src)));
    // DDoS: rolling baseline z-score
    const z = (this.pps - this.mu) / Math.max(Math.sqrt(this.var2), 0.06 * this.mu);
    if (z > this.zk && this.simT - this.lastDdos > 15 && !this.alerts.some((a) => a.kind === "ddos" && a.status === "open")) {
      this.lastDdos = this.simT; const s = this.scen.find((x) => x.kind === "ddos"); if (!s) this.falsePos++;
      this.raise("ddos", s?.srcs[0] ?? "many", s?.srcs ?? [], EDGE, phrase("ddos", { src: "many", pps: this.pps, base: this.mu, z }), s);
    } else if (z < Math.min(3, this.zk)) { const d = normal - this.mu; this.mu += 0.04 * d; this.var2 += 0.04 * (d * d - this.var2); }
    for (const [src, w] of this.scanW) { while (w.length && this.simT - w[0]!.t > 10) w.shift(); const n = new Set(w.map((x) => x.p)).size;
      if (n >= 12 && !this.open("scan", src)) this.raise("scan", src, [src], EDGE, phrase("scan", { src, n }), sc("scan", src)); }
    for (const [src, w] of this.bruteW) { while (w.length && this.simT - w[0]! > 10) w.shift();
      if (w.length >= 8 && !this.open("brute", src)) this.raise("brute", src, [src], EDGE, phrase("brute", { src, n: w.length }), sc("brute", src)); }
    for (const [src, w] of this.beaconW) { if (w.length > 12) w.shift();
      if (w.length >= 7) { const iv = w.slice(1).map((x, i) => x - w[i]!); const m = iv.reduce((a, b) => a + b, 0) / iv.length; const sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length);
        if (m > 1 && sd / m < 0.08 && !this.open("beacon", src)) this.raise("beacon", src, [src], "external", phrase("beacon", { src, n: w.length, mean: m, vari: sd / m * 100 }), sc("beacon", src)); } }
    for (const [src, w] of this.exfilW) { while (w.length && this.simT - w[0]!.t > 10) w.shift(); const b = w.reduce((a, x) => a + x.b, 0);
      if (b > 5e6 && !this.open("exfil", src)) this.raise("exfil", src, [src], "external", phrase("exfil", { src, mb: b / 1e6 }), sc("exfil", src)); }
  }
  get thresholdPps() { return this.mu + this.zk * Math.max(Math.sqrt(this.var2), 0.06 * this.mu); }
  get avgMttd() { return this.mttd.length ? this.mttd.reduce((a, b) => a + b, 0) / this.mttd.length : 0; }
  get openCount() { return this.alerts.filter((a) => a.status === "open").length; }
  get score() { return this.hist.length ? Math.round(this.hist[this.hist.length - 1]!.thr) : 0; }
}

export const sim = new Sim();
import { useEffect, useState } from "react";
const ls = new Set<() => void>(); let timer: number | undefined;
export function useSim() {
  const [, f] = useState(0);
  useEffect(() => {
    const l = () => f((x) => x + 1); ls.add(l);
    if (timer === undefined) timer = window.setInterval(() => { if (sim.running) sim.tick(); ls.forEach((fn) => fn()); }, 500);
    return () => { ls.delete(l); if (!ls.size && timer !== undefined) { clearInterval(timer); timer = undefined; } };
  }, []);
  return sim;
}
export const refresh = () => ls.forEach((fn) => fn());
