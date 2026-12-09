'use strict';
/* Nexus sensor: measures the REAL network of the machine it runs on and writes to MySQL.
   Start:  npm run sensor      Stop: Ctrl+C
   Measures: throughput (netstat -e / /proc/net/dev), connections + owning process, listening ports,
   ping latency/loss to gateway, DNS servers and 1.1.1.1, ARP neighbours. Nothing here is simulated.
   Commands run with execFile (no shell). Read-only: the sensor never changes the system. */
const os = require('node:os');
const { execFile } = require('node:child_process');
const P = require('./sensor-parse.cjs');
const WIN = process.platform === 'win32';
const sh = (cmd, args, t = 8000) => new Promise((r) => execFile(cmd, args, { timeout: t, windowsHide: true, maxBuffer: 8 << 20 }, (e, out) => r(e && !out ? '' : String(out || ''))));
const fs = require('node:fs');

let prev = null;           // previous cumulative bytes {rx,tx,t}
let targets = [];          // [{host,label,deviceId}]
let hostDevice = null;
let knownNeighbours = new Set(), firstScan = true;
// levels: L3+ = needs a look; L1/L2 = routine facts so the lower levels carry real data (auto-resolved after 24 h)
const TEMP_PORT = 49152;                 // ports at or above this are the OS's temporary (ephemeral) range
const TEMP_EVERY = 10 * 60 * 1000, OK_EVERY = 30 * 60 * 1000;
const tempBuf = { n: 0, procs: new Map() }; let lastTempFlush = Date.now(), lastOk = 0;
const lastUp = new Map();
const Q = require('./noc-queue.cjs');
const TICKET_CATS = new Set(['connectivity', 'suspicious-port', 'new-device']);
// threat level = how far the issue reaches: 1 one user/device, 2 local zone (LAN), 3 city/town (MAN), 4 region (WAN), 5 global (GAN)
const scopeLevel = (label) => (label === 'gateway' ? 2 : /^dns/.test(label) ? 3 : /^internet/.test(label) ? 4 : 2);                // device_id -> was answering ping on the previous cycle

async function bytes() {
  if (WIN) return P.parseNetstatE(await sh('netstat', ['-e']));
  try { return P.parseProcNetDev(fs.readFileSync('/proc/net/dev', 'utf8')); } catch { return null; }
}
async function sockets() {
  if (WIN) return P.parseNetstatWin(await sh('netstat', ['-ano']));
  return P.parseSsLinux(await sh('ss', ['-tunap']));
}
async function procNames() { return WIN ? P.parseTasklist(await sh('tasklist', ['/FO', 'CSV', '/NH'])) : P.parsePs(await sh('ps', ['-eo', 'pid,comm'])); }
async function discover() {
  let gateway = null, dns = [];
  if (WIN) { const r = P.parseIpconfig(await sh('ipconfig', ['/all'])); gateway = r.gateway; dns = r.dns; }
  else { gateway = P.parseRouteLinux(await sh('ip', ['route'])); try { dns = P.parseResolv(fs.readFileSync('/etc/resolv.conf', 'utf8')); } catch {} }
  return { gateway, dns };
}
async function ping(host) { return P.parsePing(WIN ? await sh('ping', ['-n', '1', '-w', '1500', host], 5000) : await sh('ping', ['-c', '1', '-W', '2', host], 5000)); }
async function arp() { return P.parseArp(WIN ? await sh('arp', ['-a']) : await sh('ip', ['neigh'])); }

async function ensureDevice(pool, hostname, ip, type, mac) {
  const [r] = await pool.execute("INSERT INTO monitored_devices (hostname, ip_address, mac_address, hardware_type, status, source, monitoring_enabled) VALUES (?,?,?,?, 'Unknown','api', TRUE) ON DUPLICATE KEY UPDATE ip_address=VALUES(ip_address), mac_address=COALESCE(VALUES(mac_address), mac_address)", [hostname.slice(0, 120), ip, mac || null, type]);
  const [[row]] = await pool.execute('SELECT device_id FROM monitored_devices WHERE hostname=?', [hostname.slice(0, 120)]);
  return row.device_id;
}
async function event(pool, level, category, message, deviceId) {
  // de-duplicate: same message open in the last 30 minutes is not repeated
  const [[d]] = await pool.execute("SELECT COUNT(*) AS n FROM noc_events WHERE message=? AND status<>'resolved' AND created_at > DATE_SUB(NOW(), INTERVAL 30 MINUTE)", [message.slice(0, 300)]);
  if (d.n) return;
  const [ins] = await pool.execute("INSERT INTO noc_events (device_id, level, category, message, source) VALUES (?,?,?,?, 'sensor')", [deviceId || null, level, category, message.slice(0, 300)]);
  // problems someone has to act on get a ticket automatically (once per open problem); routine facts do not
  if (TICKET_CATS.has(category)) {
    const [[t]] = await pool.execute("SELECT COUNT(*) AS n FROM noc_tickets tk JOIN noc_events ev ON ev.event_id=tk.event_id WHERE ev.message=? AND tk.status NOT IN ('resolved','closed')", [message.slice(0, 300)]);
    if (!t.n) await Q.enqueue(pool, { queue: 'triage', type: 'event.triage', payload: { event_id: ins.insertId }, priority: level });
  }
}

async function cycle(pool) {
  const t = Date.now();
  const [b, socks, names, d] = await Promise.all([bytes(), sockets(), procNames(), discover()]);
  let rxBps = 0, txBps = 0;
  if (b && prev && t > prev.t) { const dt = (t - prev.t) / 1000; rxBps = Math.max(0, Math.round(((b.rx - prev.rx) / dt) * 8)); txBps = Math.max(0, Math.round(((b.tx - prev.tx) / dt) * 8)); }
  if (b) prev = { ...b, t };

  // targets: gateway, DNS servers, internet reference
  const want = [];
  if (d.gateway) want.push({ host: d.gateway, label: 'gateway', type: 'Router' });
  d.dns.slice(0, 2).forEach((h, i) => want.push({ host: h, label: 'dns' + (i + 1), type: 'Server' }));
  want.push({ host: '1.1.1.1', label: 'internet-1.1.1.1', type: 'Other' });
  const [extra] = await pool.query('SELECT host, label FROM noc_targets WHERE enabled=TRUE LIMIT 20');
  extra.forEach((e) => P.validHost(e.host) && want.push({ host: e.host, label: e.label || e.host, type: 'Server' }));
  const results = await Promise.all(want.map(async (w) => ({ w, r: await ping(w.host) })));
  for (const { w, r } of results) {
    const id = await ensureDevice(pool, `${w.label}`, w.host, w.type);
    await pool.execute("INSERT INTO network_metrics (device_id, availability, latency_ms, source) VALUES (?,?,?, 'icmp')", [id, r.ok, r.ms]);
    await pool.execute("UPDATE monitored_devices SET status=? WHERE device_id=?", [r.ok ? 'Online' : 'Offline', id]);
    if (r.ok && lastUp.get(id) === false) await event(pool, scopeLevel(w.label), 'recovered', `${w.label} (${w.host}) is answering ping again`, id);
    lastUp.set(id, !!r.ok);
    if (!r.ok) await event(pool, scopeLevel(w.label), 'connectivity', `${w.label} (${w.host}) is not answering ping`, id);
    else if (r.ms > 250) await event(pool, scopeLevel(w.label), 'latency', `${w.label} (${w.host}) latency ${r.ms} ms`, id);
  }

  // this host
  if (!hostDevice) hostDevice = await ensureDevice(pool, os.hostname(), Object.values(os.networkInterfaces()).flat().find((i) => i && !i.internal && i.family === 'IPv4')?.address || '127.0.0.1', 'Workstation');
  const load = Math.min(100, Math.round((os.loadavg()[0] / os.cpus().length) * 100)), mem = Math.round((1 - os.freemem() / os.totalmem()) * 100);
  await pool.execute("INSERT INTO network_metrics (device_id, availability, bandwidth_in_bps, bandwidth_out_bps, cpu_percent, memory_percent, source) VALUES (?,TRUE,?,?,?,?, 'api')", [hostDevice, rxBps, txBps, WIN ? null : load, mem]);
  await pool.execute("UPDATE monitored_devices SET status='Online' WHERE device_id=?", [hostDevice]);

  // sockets
  const est = socks.filter((s) => s.state === 'ESTABLISHED'), lis = socks.filter((s) => s.state === 'LISTENING' || (s.proto === 'UDP' && s.remote.host === '*'));
  const remotes = new Set(est.map((s) => s.remote.host)), pub = [...remotes].filter((h) => !P.isPrivate(h));
  await pool.execute('INSERT INTO noc_traffic_samples (rx_bps, tx_bps, established, listening, time_wait, remote_hosts, public_remote, cpu_percent, mem_percent) VALUES (?,?,?,?,?,?,?,?,?)',
    [rxBps, txBps, est.length, lis.length, socks.filter((s) => s.state === 'TIME_WAIT').length, remotes.size, pub.length, WIN ? null : load, mem]);

  await pool.query('DELETE FROM noc_connections');
  const rows = est.slice(0, 300).map((s) => { const priv = P.isPrivate(s.remote.host); const risky = P.RISKY_PORTS.has(s.remote.port) || P.RISKY_PORTS.has(s.local.port);
    return [s.proto, s.local.host, s.local.port, s.remote.host, s.remote.port, s.state, s.pid, (names.get(s.pid) || s.name || '').slice(0, 80), priv, risky]; });
  if (rows.length) await pool.query('INSERT INTO noc_connections (proto, local_addr, local_port, remote_addr, remote_port, state, pid, process, is_private, risky) VALUES ?', [rows]);
  for (const r of rows) if (r[9]) await event(pool, 1, 'suspicious-port', `Connection to remote ${r[3]}:${r[4]} from ${r[7] || 'pid ' + r[6]} uses a port associated with malware/backdoors`, hostDevice);

  // listeners: a NEW listener is flagged until someone approves it in the Security tab
  for (const s of lis) {
    const exposed = !['127.0.0.1', '::1'].includes(s.local.host);
    const [res] = await pool.execute('INSERT INTO noc_listeners (proto, bind_addr, port, process) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE last_seen=NOW(), process=VALUES(process)', [s.proto, s.local.host.slice(0, 45), s.local.port, (names.get(s.pid) || s.name || '').slice(0, 80)]);
    if (res.affectedRows === 1 && !firstScan && exposed) {
      const proc = names.get(s.pid) || s.name || 'unknown process';
      if (s.local.port >= TEMP_PORT) { tempBuf.n++; tempBuf.procs.set(proc, (tempBuf.procs.get(proc) || 0) + 1); }   // temporary port: grouped below, not one event each
      else await event(pool, 1, 'new-listener', `New ${s.proto} listener on ${s.local.host}:${s.local.port} (${proc}) reachable from the network`, hostDevice);
    }
  }
  if (tempBuf.n && Date.now() - lastTempFlush >= TEMP_EVERY) {
    const top = [...tempBuf.procs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, c]) => `${p} x${c}`).join(', ');
    await event(pool, 1, 'temporary-listeners', `${tempBuf.n} new temporary listeners on ports ${TEMP_PORT}+ in the last ${Math.round((Date.now() - lastTempFlush) / 60000)} min (${top}). Normal for apps that open short-lived ports.`, hostDevice);
    tempBuf.n = 0; tempBuf.procs.clear(); lastTempFlush = Date.now();
  } else if (!tempBuf.n) lastTempFlush = Date.now();
  // neighbours on the LAN
  const neigh = await arp();
  for (const n of neigh) {
    if (!knownNeighbours.has(n.mac)) {
      knownNeighbours.add(n.mac);
      await ensureDevice(pool, 'lan-' + n.ip.replace(/\./g, '-'), n.ip, 'Other', n.mac);
      if (!firstScan) await event(pool, 2, 'new-device', `New device on the local network: ${n.ip} (${n.mac})`, null);
    }
  }
  firstScan = false;
  if (results.every((x) => x.r.ok) && Date.now() - lastOk >= OK_EVERY) { lastOk = Date.now(); await event(pool, 1, 'sensor-ok', `Sensor cycle healthy: ${results.length} targets answering, ${est.length} connections, ${lis.length} listening ports`, hostDevice); }
  await pool.query("UPDATE noc_events SET status='resolved' WHERE source='sensor' AND category IN ('sensor-ok','recovered','temporary-listeners','listener-approved') AND status='open' AND created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)");
  await pool.query("DELETE FROM noc_traffic_samples WHERE sampled_at < DATE_SUB(NOW(), INTERVAL 7 DAY)");
  return { rxBps, txBps, est: est.length, lis: lis.length, targets: results.map((x) => `${x.w.label}:${x.r.ok ? x.r.ms + 'ms' : 'DOWN'}`) };
}

async function main() {
  const pool = require('./db.cjs');
  const every = Math.max(5, Number(process.env.SENSOR_INTERVAL_SEC) || 10) * 1000;
  console.log(`Nexus sensor started on ${os.hostname()} (${process.platform}), interval ${every / 1000}s. Ctrl+C to stop.`);
  let stop = false; process.on('SIGINT', () => { stop = true; });
  while (!stop) {
    try { const r = await cycle(pool); console.log(new Date().toLocaleTimeString(), `down ${(r.rxBps / 1e6).toFixed(2)} Mbps  up ${(r.txBps / 1e6).toFixed(2)} Mbps  conns ${r.est}  listeners ${r.lis}  ${r.targets.join(' ')}`); }
    catch (e) { console.error('cycle failed:', e.code || e.message); }
    await new Promise((r) => setTimeout(r, every));
  }
  await pool.end(); process.exit(0);
}
if (require.main === module) main();
module.exports = { cycle };
