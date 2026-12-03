'use strict';
/* NOC engine: one process that (1) runs the queue worker and (2) feeds demo telemetry for source='demo' devices.
   Start:  npm run noc          Stop: Ctrl+C
   Telemetry here is SIMULATED (rows are written with source='demo'). Real devices post to /api/ingest/metrics. */
const pool = require('./db.cjs');
const q = require('./noc-queue.cjs');
const workerId = 'worker-' + process.pid;
const rnd = (a, b) => a + Math.random() * (b - a);
const state = new Map(); // device_id -> {cpu, mem, lat, down, until}
let running = true, tick = 0;

async function simulate() {
  const [devs] = await pool.query("SELECT d.device_id, d.hardware_type, COALESCE(x.criticality,3) crit FROM monitored_devices d LEFT JOIN noc_device_ext x ON x.device_id=d.device_id WHERE d.source='demo' AND d.monitoring_enabled=TRUE AND d.status<>'Maintenance'");
  for (const d of devs) {
    let s = state.get(d.device_id);
    if (!s) { s = { cpu: rnd(10, 45), mem: rnd(30, 65), lat: rnd(1, 12), down: false, until: 0 }; state.set(d.device_id, s); }
    const now = Date.now();
    if (s.down && now > s.until) { s.down = false; await pool.execute("UPDATE monitored_devices SET status='Online' WHERE device_id=?", [d.device_id]); }
    if (!s.down && Math.random() < 0.0025) { s.down = true; s.until = now + rnd(25000, 60000); await pool.execute("UPDATE monitored_devices SET status='Offline' WHERE device_id=?", [d.device_id]); }
    s.cpu = Math.min(99, Math.max(2, s.cpu + rnd(-6, 6) + (Math.random() < 0.0025 ? 40 : 0)));
    s.mem = Math.min(97, Math.max(10, s.mem + rnd(-1.5, 1.6)));
    s.lat = Math.max(0.3, s.lat + rnd(-1.5, 1.6));
    const bw = Math.floor(rnd(2e6, 9e8));
    await pool.execute("INSERT INTO network_metrics(device_id,availability,latency_ms,bandwidth_in_bps,bandwidth_out_bps,cpu_percent,memory_percent,source) VALUES(?,?,?,?,?,?,?,'demo')",
      [d.device_id, s.down ? 0 : 1, s.down ? null : s.lat.toFixed(2), s.down ? 0 : bw, s.down ? 0 : Math.floor(bw * rnd(0.3, 0.9)), s.down ? null : s.cpu.toFixed(2), s.down ? null : s.mem.toFixed(2)]);
    const [[dup]] = await pool.execute("SELECT COUNT(*) n FROM noc_events WHERE device_id=? AND category='performance' AND status='open'", [d.device_id]);
    if (!s.down && s.cpu > 92 && Math.random() < 0.5 && dup.n === 0) {
      const [e] = await pool.execute("INSERT INTO noc_events(device_id,site_id,level,category,message,source) SELECT ?, site_id, ?, 'performance', ?, 'demo' FROM noc_device_ext WHERE device_id=?", [d.device_id, 3, `CPU at ${s.cpu.toFixed(0)}%`, d.device_id]);
      if (e.insertId) await q.enqueue(pool, { queue: 'triage', type: 'event.triage', payload: { event_id: e.insertId }, priority: 3 });
    }
  }
  if (Math.random() < 0.25) { // background security-style events at mixed levels
    const kinds = [[1, 'info', 'Routine configuration backup completed'], [1, 'info', 'Certificate renewed automatically'], [2, 'security', 'Blocked port scan from external host'], [2, 'security', 'Repeated failed SSH logins from one source'], [3, 'security', 'Suspicious outbound volume from internal host'], [4, 'security', 'Possible DDoS flood against edge'], [5, 'security', 'Botnet command-and-control beacon confirmed']];
    const w = [30, 22, 18, 14, 9, 5, 2]; let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0; while (r > w[i]) { r -= w[i]; i++; }
    const [lv, cat, msg] = kinds[i];
    const [[dv]] = await pool.query("SELECT d.device_id, x.site_id FROM monitored_devices d JOIN noc_device_ext x ON x.device_id=d.device_id WHERE d.source='demo' ORDER BY RAND() LIMIT 1");
    if (dv) { const [e] = await pool.execute("INSERT INTO noc_events(device_id,site_id,level,category,message,source) VALUES(?,?,?,?,?,'demo')", [dv.device_id, dv.site_id, lv, cat, msg]); await q.enqueue(pool, { queue: 'triage', type: 'event.triage', payload: { event_id: e.insertId }, priority: lv }); }
  }
}
async function schedule() {
  await q.enqueue(pool, { queue: 'maintenance', type: 'ticket.sla_check', priority: 2, maxAttempts: 2 });
  const [devs] = await pool.query("SELECT device_id FROM monitored_devices WHERE monitoring_enabled=TRUE ORDER BY RAND() LIMIT 4");
  for (const d of devs) await q.enqueue(pool, { queue: 'probes', type: 'device.probe', payload: { device_id: d.device_id }, priority: 2, maxAttempts: 2 });
}
async function loop() {
  console.log(`NOC engine started (${workerId}). Ctrl+C to stop.`);
  while (running) {
    try {
      tick++;
      if (tick % 3 === 1) await simulate();               // every ~3 s
      if (tick % 15 === 5) await schedule();              // every ~15 s
      if (tick % 30 === 0) { const n = await q.releaseStale(pool); if (n) console.log('released stale jobs:', n); }
      for (let i = 0; i < 20; i++) { const r = await q.runOne(pool, workerId); if (!r) break; if (r.result !== 'done') console.log(`job #${r.job_id} ${r.type} -> ${r.result}: ${r.error}`); }
    } catch (e) { console.error('engine error:', e.message); }
    await new Promise((r) => setTimeout(r, 1000));
  }
  await pool.end();
}
process.on('SIGINT', () => { running = false; });
loop();
