'use strict';
const express = require('express');
const q = require('./noc-queue.cjs');

module.exports = function createNocRoutes({ pool, requireAuth, writeRoles, audit }) {
  const router = express.Router();
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const clean = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const id = (v) => (/^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const bad = (res, m, c = 400) => res.status(c).json({ error: m });
  const TICKET_STATUS = ['new', 'triaged', 'in_progress', 'resolved', 'closed'];
  const EVENT_STATUS = ['open', 'acknowledged', 'resolved'];
  // Optional auth: reads are public for infrastructure status (same as /api/devices); tickets, queues and errors need a signed-in user.
  const authed = (req, res) => new Promise((resolve) => requireAuth(req, res, (e) => resolve(!e && !!req.user)));

  // Network Operations is administrator-only: every route here needs a signed-in SuperAdmin.
  // (Analysts and other roles are refused, and signed-out visitors get 401 from requireAuth.)
  router.use(requireAuth, (req, res, next) => (req.user && req.user.role === 'SuperAdmin' ? next() : bad(res, 'Administrator access required', 403)));

  /* One call returns everything the NOC screen needs. Restricted sections are null unless signed in. */
  router.get('/snapshot', requireAuth, wrap(async (req, res) => {
    const [sites] = await pool.query('SELECT site_id, code, name, city, country, latitude, longitude, is_hq FROM noc_sites ORDER BY site_id');
    const [devices] = await pool.query(`
      SELECT d.device_id, d.hostname, d.ip_address, d.hardware_type, d.vendor, d.status, d.source,
             x.site_id, x.role, x.rack, x.os_version, x.criticality, x.ports_total, x.ports_used,
             m.latency_ms, m.cpu_percent, m.memory_percent, m.bandwidth_in_bps, m.bandwidth_out_bps, m.measured_at
      FROM monitored_devices d
      LEFT JOIN noc_device_ext x ON x.device_id = d.device_id
      LEFT JOIN network_metrics m ON m.metric_id = (SELECT MAX(metric_id) FROM network_metrics WHERE device_id = d.device_id)
      ORDER BY d.device_id LIMIT 500`);
    const [links] = await pool.query('SELECT link_id, source_device_id AS a, target_device_id AS b, label FROM topology_links LIMIT 1000');
    const [events] = await pool.query('SELECT event_id, device_id, site_id, level, category, message, source, status, ticket_id, created_at FROM noc_events ORDER BY event_id DESC LIMIT 80');
    const [[lv]] = await pool.query("SELECT COALESCE(MAX(level),0) AS top FROM noc_events WHERE status='open' AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)");
    const [byLevel] = await pool.query("SELECT level, COUNT(*) AS n FROM noc_events WHERE status<>'resolved' GROUP BY level");
    const snap = { mode: 'live', now: new Date().toISOString(), sites, devices, links, events, top_level: Number(lv.top), by_level: byLevel, tickets: null, jobs: null, errors: null, queue_stats: null, error_stats: null, user: null };
    if (await authed(req, res)) {
      snap.user = { name: req.user.display_name, role: req.user.role };
      [snap.tickets] = await pool.query("SELECT ticket_id, event_id, device_id, subject, description, level, status, assignee, sla_due, escalated, created_at, updated_at, resolved_at FROM noc_tickets WHERE status<>'closed' OR updated_at > DATE_SUB(NOW(), INTERVAL 1 DAY) ORDER BY FIELD(status,'new','triaged','in_progress','resolved','closed'), level DESC, ticket_id DESC LIMIT 120");
      [snap.jobs] = await pool.query('SELECT job_id, queue, type, priority, status, attempts, max_attempts, run_after, last_error, created_at, finished_at FROM noc_jobs ORDER BY job_id DESC LIMIT 60');
      [snap.errors] = await pool.query("SELECT error_id, job_id, queue, type, priority, error_message, attempts, status, failed_at FROM noc_error_queue ORDER BY FIELD(status,'unresolved','requeued','dismissed'), error_id DESC LIMIT 60");
      [snap.queue_stats] = await pool.query('SELECT status, COUNT(*) AS n FROM noc_jobs GROUP BY status');
      [[snap.error_stats]] = await pool.query("SELECT SUM(status='unresolved') AS unresolved, COUNT(*) AS total FROM noc_error_queue");
    }
    res.json(snap);
  }));

  /* ── Real telemetry written by the sensor (npm run sensor) ── */
  router.get('/traffic', requireAuth, wrap(async (req, res) => {
    const mins = Math.min(1440, Math.max(5, Number(req.query.minutes) || 60));
    const [samples] = await pool.query(`SELECT sampled_at, rx_bps, tx_bps, established, listening, remote_hosts, public_remote, cpu_percent, mem_percent FROM noc_traffic_samples WHERE sampled_at > DATE_SUB(NOW(), INTERVAL ${mins} MINUTE) ORDER BY sample_id DESC LIMIT 720`);
    const [[last]] = await pool.query('SELECT MAX(sampled_at) AS at FROM noc_traffic_samples');
    const [conns] = await pool.query('SELECT proto, local_addr, local_port, remote_addr, remote_port, state, process, is_private, risky FROM noc_connections ORDER BY risky DESC, is_private ASC, conn_id DESC LIMIT 200');
    const [top] = await pool.query('SELECT process, COUNT(*) AS n FROM noc_connections GROUP BY process ORDER BY n DESC LIMIT 8');
    const age = last.at ? Math.round((Date.now() - new Date(last.at).getTime()) / 1000) : null;
    res.json({ samples: samples.reverse(), connections: conns, top_processes: top, last_sample_age_s: age, sensor_online: age !== null && age < 60 });
  }));

  router.get('/security', requireAuth, wrap(async (req, res) => {
    // the listener and intrusion lists are served (searched, filtered, paged) by /api/noc/list/*; only the totals are needed here
    const [[lc]] = await pool.query('SELECT COUNT(*) AS n, COALESCE(SUM(approved=0),0) AS unapproved FROM noc_listeners');
    const [blocklist] = await pool.query('SELECT ip, reason, banned_by, created_at, expires_at FROM noc_blocklist WHERE expires_at IS NULL OR expires_at > NOW() ORDER BY created_at DESC LIMIT 200');
    const [[c]] = await pool.query("SELECT SUM(source='waf' AND created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)) AS waf24, SUM(source='sensor' AND status='open') AS sensor_open FROM noc_events");
    res.json({ listeners: [], blocklist, waf: [], counts: { waf_24h: Number(c.waf24 || 0), sensor_open: Number(c.sensor_open || 0), banned: blocklist.length, unapproved_listeners: Number(lc.unapproved), listeners: Number(lc.n) } });
  }));
  router.post('/listeners/:id/approve', requireAuth, writeRoles, wrap(async (req, res) => {
    const n = id(req.params.id); if (!n) return bad(res, 'Bad id');
    const [[lr]] = await pool.execute('SELECT proto, bind_addr, port, process FROM noc_listeners WHERE listener_id=?', [n]);
    await pool.execute('UPDATE noc_listeners SET approved=TRUE WHERE listener_id=?', [n]); await audit(req, 'noc.listener.approve', String(n));
    if (lr) await pool.execute("INSERT INTO noc_events(level,category,message,source) VALUES(1,'listener-approved',?,'sensor')", [`Listener approved: ${lr.proto} ${lr.port} (${lr.process || 'unknown process'}) on ${lr.bind_addr}`.slice(0, 300)]);
    res.json({ ok: true });
  }));
  router.post('/blocklist', requireAuth, writeRoles, wrap(async (req, res) => {
    const ip = clean(req.body?.ip, 45); if (!require('node:net').isIP(ip)) return bad(res, 'Valid IP required');
    const mins = Math.min(525600, Math.max(1, Number(req.body?.minutes) || 1440));
    await pool.execute("INSERT INTO noc_blocklist (ip, reason, banned_by, expires_at) VALUES (?,?,?, DATE_ADD(NOW(), INTERVAL " + Math.floor(mins) + " MINUTE)) ON DUPLICATE KEY UPDATE reason=VALUES(reason), expires_at=VALUES(expires_at), banned_by=VALUES(banned_by)", [ip, clean(req.body?.reason, 200) || 'manual block', req.user.display_name || 'admin']);
    await audit(req, 'noc.blocklist.add', ip); res.json({ ok: true });
  }));
  router.delete('/blocklist/:ip', requireAuth, writeRoles, wrap(async (req, res) => {
    const ip = clean(req.params.ip, 45); if (!require('node:net').isIP(ip)) return bad(res, 'Valid IP required');
    await pool.execute('DELETE FROM noc_blocklist WHERE ip=?', [ip]); await audit(req, 'noc.blocklist.remove', ip); res.json({ ok: true });
  }));

  router.get('/tickets/:id/activity', requireAuth, wrap(async (req, res) => {
    const t = id(req.params.id); if (!t) return bad(res, 'Invalid ticket ID');
    const [rows] = await pool.execute('SELECT activity_id, actor, kind, message, created_at FROM noc_ticket_activity WHERE ticket_id=? ORDER BY activity_id DESC LIMIT 100', [t]);
    res.json({ rows });
  }));

  router.post('/events', requireAuth, writeRoles, wrap(async (req, res) => {
    const level = Number(req.body && req.body.level), category = clean(req.body && req.body.category, 40) || 'manual', message = clean(req.body && req.body.message, 300);
    if (!Number.isInteger(level) || level < 1 || level > 5) return bad(res, 'level must be 1 to 5');
    if (!message) return bad(res, 'message is required');
    const dev = req.body.device_id ? id(req.body.device_id) : null; if (req.body.device_id && !dev) return bad(res, 'Invalid device_id');
    let site = null; if (dev) { const [[x]] = await pool.execute('SELECT site_id FROM noc_device_ext WHERE device_id=?', [dev]); site = x ? x.site_id : null; }
    const [r] = await pool.execute("INSERT INTO noc_events(device_id,site_id,level,category,message,source) VALUES(?,?,?,?,?,'manual')", [dev, site, level, category, message]);
    const job = await q.enqueue(pool, { queue: 'triage', type: 'event.triage', payload: { event_id: r.insertId }, priority: level });
    await audit(req, 'NOC_EVENT_CREATED', `event ${r.insertId} level ${level}`);
    res.status(201).json({ event_id: r.insertId, job_id: job });
  }));

  router.patch('/events/:id', requireAuth, writeRoles, wrap(async (req, res) => {
    const e = id(req.params.id); const s = req.body && req.body.status;
    if (!e) return bad(res, 'Invalid event ID'); if (!EVENT_STATUS.includes(s)) return bad(res, 'Invalid status');
    await pool.execute('UPDATE noc_events SET status=? WHERE event_id=?', [s, e]);
    res.json({ ok: true });
  }));

  router.post('/tickets', requireAuth, writeRoles, wrap(async (req, res) => {
    const subject = clean(req.body && req.body.subject, 160), description = clean(req.body && req.body.description, 2000) || subject, level = Number(req.body && req.body.level) || 2;
    if (!subject) return bad(res, 'subject is required'); if (level < 1 || level > 5) return bad(res, 'level must be 1 to 5');
    const dev = req.body.device_id ? id(req.body.device_id) : null; const mins = q.SLA_MINUTES[level];
    const [r] = mins === null
      ? await pool.execute("INSERT INTO noc_tickets(device_id,subject,description,level,status) VALUES(?,?,?,?,'new')", [dev, subject, description, level])
      : await pool.execute("INSERT INTO noc_tickets(device_id,subject,description,level,status,sla_due) VALUES(?,?,?,?,'new',DATE_ADD(NOW(), INTERVAL ? MINUTE))", [dev, subject, description, level, mins]);
    await q.addActivity(pool, r.insertId, req.user.display_name, 'created', 'Ticket created manually.');
    await audit(req, 'NOC_TICKET_CREATED', `ticket ${r.insertId}`);
    res.status(201).json({ ticket_id: r.insertId });
  }));

  router.patch('/tickets/:id', requireAuth, writeRoles, wrap(async (req, res) => {
    const t = id(req.params.id); if (!t) return bad(res, 'Invalid ticket ID');
    const b = req.body || {}; const who = req.user.display_name;
    const [[cur]] = await pool.execute('SELECT status, assignee, level FROM noc_tickets WHERE ticket_id=?', [t]); if (!cur) return bad(res, 'Ticket not found', 404);
    if (b.status !== undefined) {
      if (!TICKET_STATUS.includes(b.status)) return bad(res, 'Invalid status');
      await pool.execute("UPDATE noc_tickets SET status=?, resolved_at=" + (['resolved', 'closed'].includes(b.status) ? 'NOW()' : 'NULL') + " WHERE ticket_id=?", [b.status, t]);
      await q.addActivity(pool, t, who, 'status', `Status ${cur.status} → ${b.status}`);
      if (b.status === 'resolved') await pool.execute("UPDATE noc_events SET status='resolved' WHERE ticket_id=?", [t]);
    }
    if (b.assignee !== undefined) {
      const a = clean(b.assignee, 80) || null; await pool.execute('UPDATE noc_tickets SET assignee=? WHERE ticket_id=?', [a, t]);
      await q.addActivity(pool, t, who, 'assign', a ? `Assigned to ${a}` : 'Unassigned');
    }
    if (b.level !== undefined) {
      const lv = Number(b.level); if (!Number.isInteger(lv) || lv < 1 || lv > 5) return bad(res, 'level must be 1 to 5');
      await pool.execute('UPDATE noc_tickets SET level=? WHERE ticket_id=?', [lv, t]); await q.addActivity(pool, t, who, 'escalate', `Level ${cur.level} → ${lv}`);
    }
    await audit(req, 'NOC_TICKET_UPDATED', `ticket ${t}`);
    res.json({ ok: true });
  }));

  router.post('/tickets/:id/comments', requireAuth, writeRoles, wrap(async (req, res) => {
    const t = id(req.params.id), m = clean(req.body && req.body.message, 500); if (!t || !m) return bad(res, 'ticket and message required');
    await q.addActivity(pool, t, req.user.display_name, 'comment', m); res.status(201).json({ ok: true });
  }));

  router.post('/queue/jobs', requireAuth, writeRoles, wrap(async (req, res) => {
    const type = req.body && req.body.type; if (!q.JOB_TYPES.includes(type)) return bad(res, 'Unknown job type');
    const jid = await q.enqueue(pool, { queue: clean(req.body.queue, 40) || 'default', type, payload: req.body.payload && typeof req.body.payload === 'object' ? req.body.payload : null, priority: req.body.priority, maxAttempts: req.body.max_attempts });
    await audit(req, 'NOC_JOB_ENQUEUED', `job ${jid} ${type}`); res.status(201).json({ job_id: jid });
  }));

  router.post('/errors/:id/requeue', requireAuth, writeRoles, wrap(async (req, res) => {
    const e = id(req.params.id); if (!e) return bad(res, 'Invalid error ID');
    const [[row]] = await pool.execute("SELECT * FROM noc_error_queue WHERE error_id=? AND status='unresolved'", [e]); if (!row) return bad(res, 'Not found or already handled', 404);
    const jid = await q.enqueue(pool, { queue: row.queue, type: row.type, payload: row.payload, priority: row.priority, maxAttempts: 3 });
    await pool.execute("UPDATE noc_error_queue SET status='requeued', resolved_at=NOW(), resolved_by=? WHERE error_id=?", [req.user.display_name, e]);
    await audit(req, 'NOC_ERROR_REQUEUED', `error ${e} → job ${jid}`); res.json({ job_id: jid });
  }));

  router.post('/errors/:id/dismiss', requireAuth, writeRoles, wrap(async (req, res) => {
    const e = id(req.params.id); if (!e) return bad(res, 'Invalid error ID');
    await pool.execute("UPDATE noc_error_queue SET status='dismissed', resolved_at=NOW(), resolved_by=? WHERE error_id=? AND status='unresolved'", [req.user.display_name, e]);
    await audit(req, 'NOC_ERROR_DISMISSED', `error ${e}`); res.json({ ok: true });
  }));

  require('./noc-list.cjs')(router, { pool, wrap });   // server-side search/filter/sort/paging for every list
  return router;
};
