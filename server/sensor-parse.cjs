'use strict';
/* Pure parsers for OS command output (no side effects, unit-tested in scripts/sensor-selftest.cjs). */
const net = require('node:net');
const RISKY_PORTS = new Set([23, 69, 1337, 4444, 5555, 6667, 9001, 9050, 12345, 31337]);

const isPrivate = (ip) => {
  if (net.isIPv4(ip)) { const p = ip.split('.').map(Number); return p[0] === 10 || p[0] === 127 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254) || p[0] === 0 || p[0] >= 224; }
  if (net.isIPv6(ip)) { const l = ip.toLowerCase(); return l === '::1' || l === '::' || l.startsWith('fe80') || l.startsWith('fc') || l.startsWith('fd'); }
  return true;
};
function splitAddr(s) { const i = s.lastIndexOf(':'); if (i < 0) return null; let host = s.slice(0, i); const ps = s.slice(i + 1); const port = ps === '*' ? 0 : Number(ps); if (!Number.isInteger(port)) return null; host = host.replace(/^\[|\]$/g, '').replace(/%.*$/, ''); return { host, port }; }

/* Windows: netstat -ano   |  Linux: ss -tunap (pid in users:(("name",pid=123,...)) ) */
function parseNetstatWin(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'TCP' && t.length >= 5) { const l = splitAddr(t[1]), r = splitAddr(t[2]); if (l && r) out.push({ proto: 'TCP', local: l, remote: r, state: t[3], pid: Number(t[4]) || null }); }
    else if (t[0] === 'UDP' && t.length >= 4) { const l = splitAddr(t[1]), r = splitAddr(t[2]); if (l) out.push({ proto: 'UDP', local: l, remote: r || { host: '*', port: 0 }, state: '', pid: Number(t[3]) || null }); }
  }
  return out;
}
function parseSsLinux(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim().split(/\s+/); if (t.length < 6 || !/^(tcp|udp)$/i.test(t[0])) continue;
    const l = splitAddr(t[4]), r = splitAddr(t[5]); if (!l || !r) continue;
    const m = /"([^"]+)",pid=(\d+)/.exec(line); const st = t[1] === 'ESTAB' ? 'ESTABLISHED' : t[1] === 'LISTEN' ? 'LISTENING' : t[1] === 'TIME-WAIT' ? 'TIME_WAIT' : t[1];
    out.push({ proto: t[0].toUpperCase(), local: l, remote: r, state: /^(tcp)$/i.test(t[0]) ? st : '', pid: m ? Number(m[2]) : null, name: m ? m[1] : '' });
  }
  return out;
}
/* netstat -e (Windows) -> cumulative bytes */
function parseNetstatE(text) { const m = /Bytes\s+(\d+)\s+(\d+)/i.exec(String(text)); return m ? { rx: Number(m[1]), tx: Number(m[2]) } : null; }
/* /proc/net/dev (Linux) -> cumulative bytes excluding loopback */
function parseProcNetDev(text) { let rx = 0, tx = 0, any = false; for (const line of String(text).split('\n')) { const m = /^\s*([^:\s]+):\s*(\d+)(?:\s+\d+){7}\s+(\d+)/.exec(line); if (m && m[1] !== 'lo') { rx += Number(m[2]); tx += Number(m[3]); any = true; } } return any ? { rx, tx } : null; }
/* ping output -> { ok, ms } */
function parsePing(text) {
  const s = String(text);
  let m = /time[=<]\s*([\d.]+)\s*ms/i.exec(s); if (m) return { ok: true, ms: /time</i.test(s) && !/time=/i.test(s) ? 0.5 : Number(m[1]) };
  return { ok: false, ms: null };
}
/* ipconfig /all (English) -> { gateway, dns[] } */
function parseIpconfig(text) {
  const lines = String(text).split(/\r?\n/); let gateway = null; const dns = [];
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    if (/Default Gateway/i.test(L)) { const m = /:\s*([0-9a-f.:]+)\s*$/i.exec(L); if (m && net.isIPv4(m[1]) && !gateway) gateway = m[1]; else if (!m || !m[1]) { const n = (lines[i + 1] || '').trim(); if (net.isIPv4(n) && !gateway) gateway = n; } }
    if (/DNS Servers/i.test(L)) { const m = /:\s*(\S+)\s*$/.exec(L); if (m && net.isIPv4(m[1])) dns.push(m[1]); let j = i + 1; while (j < lines.length && /^\s{20,}\S/.test(lines[j]) && net.isIPv4(lines[j].trim())) { dns.push(lines[j].trim()); j++; } }
  }
  return { gateway, dns: [...new Set(dns)] };
}
/* linux: ip route -> default gateway ; /etc/resolv.conf -> dns */
function parseRouteLinux(text) { const m = /default via (\d+\.\d+\.\d+\.\d+)/.exec(String(text)); return m ? m[1] : null; }
function parseResolv(text) { return [...String(text).matchAll(/^nameserver\s+(\d+\.\d+\.\d+\.\d+)/gm)].map((m) => m[1]); }
/* arp -a (Windows) and `ip neigh` (Linux) -> [{ip, mac}] */
function parseArp(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    let m = /^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2})\s+(\w+)/i.exec(line);
    if (!m) m = /^(\d+\.\d+\.\d+\.\d+)\s+dev\s+\S+\s+lladdr\s+([0-9a-f:]{17})\s+(\w+)/i.exec(line);
    if (m) { const mac = m[2].toLowerCase().replace(/-/g, ':'); if (/^(ff:ff:ff:ff:ff:ff|01:00:5e)/.test(mac)) continue; if (/^(22[4-9]|23\d)\./.test(m[1]) || m[1].endsWith('.255')) continue; if (/invalid|incomplete|failed/i.test(m[3])) continue; out.push({ ip: m[1], mac }); }
  }
  return out;
}
/* tasklist /FO CSV /NH  -> Map pid->name ; `ps -eo pid,comm` -> same */
function parseTasklist(text) { const m = new Map(); for (const line of String(text).split(/\r?\n/)) { const r = /^"([^"]+)","(\d+)"/.exec(line); if (r) m.set(Number(r[2]), r[1]); } return m; }
function parsePs(text) { const m = new Map(); for (const line of String(text).split('\n')) { const r = /^\s*(\d+)\s+(\S.*)$/.exec(line); if (r) m.set(Number(r[1]), r[2].trim()); } return m; }
const validHost = (h) => typeof h === 'string' && h.length <= 120 && (net.isIP(h) > 0 || /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(h));

module.exports = { RISKY_PORTS, isPrivate, splitAddr, parseNetstatWin, parseSsLinux, parseNetstatE, parseProcNetDev, parsePing, parseIpconfig, parseRouteLinux, parseResolv, parseArp, parseTasklist, parsePs, validHost };
