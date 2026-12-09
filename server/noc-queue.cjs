'use strict';
/* Queue core shared by the API, the worker and the self-test.
   Semantics: priority 5 is claimed first; failed jobs retry with exponential backoff (5s, 10s, 20s ...);
   after max_attempts a job is moved to noc_error_queue (dead letter) and a level-1 event (it affects only the monitoring system) is raised. */
const LEVEL_NAMES = ['', 'Minuscule', 'Low', 'Moderate', 'High', 'Critical'];
const SLA_MINUTES = { 5: 15, 4: 60, 3: 240, 2: 1440, 1: null };
const JOB_TYPES = ['event.triage', 'ticket.sla_check', 'device.probe', 'notify.oncall', 'test.ok', 'test.fail'];

async function enqueue(pool, { queue = 'default', type, payload = null, priority = 3, maxAttempts = 3, delaySeconds = 0 }) {
  if (!JOB_TYPES.includes(type)) throw new Error('Unknown job type');
  const pr = Math.min(5, Math.max(1, Number(priority) || 3));
  const [r] = await pool.execute(
    'INSERT INTO noc_jobs(queue,type,payload,priority,max_attempts,run_after) VALUES(?,?,?,?,?,DATE_ADD(NOW(3), INTERVAL ? SECOND))',
    [String(queue).slice(0, 40), type, payload === null ? null : JSON.stringify(payload), pr, Math.min(10, Math.max(1, Number(maxAttempts) || 3)), Math.max(0, Math.floor(Number(delaySeconds) || 0))]
  );
  return r.insertId;
}

/* Atomically claim one runnable job. Concurrent workers never receive the same row (SKIP LOCKED). */
async function claim(pool, workerId, onlyQueue = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = onlyQueue
      ? await conn.query("SELECT job_id FROM noc_jobs WHERE status='queued' AND queue=? AND run_after <= NOW(3) ORDER BY priority DESC, job_id ASC LIMIT 1 FOR UPDATE SKIP LOCKED", [onlyQueue])
      : await conn.query("SELECT job_id FROM noc_jobs WHERE status='queued' AND run_after <= NOW(3) ORDER BY priority DESC, job_id ASC LIMIT 1 FOR UPDATE SKIP LOCKED");
    if (!rows.length) { await conn.commit(); return null; }
    const id = rows[0].job_id;
    await conn.execute("UPDATE noc_jobs SET status='processing', attempts=attempts+1, locked_by=?, locked_at=NOW(3) WHERE job_id=?", [String(workerId).slice(0, 60), id]);
    const [[job]] = await conn.execute('SELECT * FROM noc_jobs WHERE job_id=?', [id]);
    await conn.commit();
    return job;
  } catch (e) { try { await conn.rollback(); } catch { /* ignore */ } throw e; }
  finally { conn.release(); }
}

async function complete(pool, job) {
  await pool.execute("UPDATE noc_jobs SET status='done', finished_at=NOW(3), locked_by=NULL, last_error=NULL WHERE job_id=?", [job.job_id]);
}

async function fail(pool, job, err) {
  const msg = String(err && err.message ? err.message : err).slice(0, 480);
  if (job.attempts >= job.max_attempts) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute("UPDATE noc_jobs SET status='failed', finished_at=NOW(3), locked_by=NULL, last_error=? WHERE job_id=?", [msg, job.job_id]);
      await conn.execute(
        'INSERT INTO noc_error_queue(job_id,queue,type,payload,priority,error_message,attempts) VALUES(?,?,?,?,?,?,?)',
        [job.job_id, job.queue, job.type, job.payload === null || job.payload === undefined ? null : JSON.stringify(job.payload), job.priority, msg, job.attempts]
      );
      await conn.execute(
        "INSERT INTO noc_events(level,category,message,source) VALUES(1,'queue',?, 'worker')",
        [`Job #${job.job_id} (${job.type}) moved to the error queue after ${job.attempts} attempts: ${msg}`.slice(0, 300)]
      );
      await conn.commit();
    } catch (e) { try { await conn.rollback(); } catch { /* ignore */ } throw e; }
    finally { conn.release(); }
    return 'dead';
  }
  const backoff = 5 * Math.pow(2, job.attempts - 1);
  await pool.execute("UPDATE noc_jobs SET status='queued', locked_by=NULL, last_error=?, run_after=DATE_ADD(NOW(3), INTERVAL ? SECOND) WHERE job_id=?", [msg, backoff, job.job_id]);
  return 'retry';
}

/* Jobs stuck in 'processing' (worker crashed) are released after 2 minutes. */
async function releaseStale(pool) {
  const [r] = await pool.execute("UPDATE noc_jobs SET status='queued', locked_by=NULL WHERE status='processing' AND locked_at < DATE_SUB(NOW(3), INTERVAL 120 SECOND)");
  return r.affectedRows;
}

async function addActivity(pool, ticketId, actor, kind, message) {
  await pool.execute('INSERT INTO noc_ticket_activity(ticket_id,actor,kind,message) VALUES(?,?,?,?)', [ticketId, String(actor).slice(0, 80), kind, String(message).slice(0, 500)]);
}

const handlers = {
  /* Classify an event, raise its level for business-critical devices, and open a ticket at level 3+. */
  async 'event.triage'(pool, job) {
    const id = Number(job.payload && job.payload.event_id);
    if (!Number.isSafeInteger(id)) throw new Error('payload.event_id missing');
    const [[ev]] = await pool.execute('SELECT * FROM noc_events WHERE event_id=?', [id]);
    if (!ev) throw new Error('event ' + id + ' not found');
    if (ev.ticket_id) return;
    let level = ev.level;
    if (ev.device_id) {
      const [[x]] = await pool.execute('SELECT criticality FROM noc_device_ext WHERE device_id=?', [ev.device_id]);
      if (x && x.criticality >= 5 && level < 5 && level >= 3) level += 1;
    }
    if (level !== ev.level) await pool.execute('UPDATE noc_events SET level=? WHERE event_id=?', [level, id]);
    // every level gets a ticket: L1 one user, L2 local zone, L3 city, L4 region, L5 global (L1 has no deadline)
    const mins = SLA_MINUTES[level]; const subj = `[${LEVEL_NAMES[level]}] ${ev.category}: ${ev.message}`.slice(0, 160);
    const [r] = mins === null
      ? await pool.execute("INSERT INTO noc_tickets(event_id,device_id,subject,description,level,status) VALUES(?,?,?,?,?,'new')", [id, ev.device_id, subj, ev.message, level])
      : await pool.execute("INSERT INTO noc_tickets(event_id,device_id,subject,description,level,status,sla_due) VALUES(?,?,?,?,?,'new',DATE_ADD(NOW(), INTERVAL ? MINUTE))", [id, ev.device_id, subj, ev.message, level, mins]);
    await pool.execute('UPDATE noc_events SET ticket_id=? WHERE event_id=?', [r.insertId, id]);
    await addActivity(pool, r.insertId, 'triage-worker', 'created', `Opened automatically from event #${id} at level ${level} (${LEVEL_NAMES[level]}). SLA ${mins === null ? 'none' : mins + ' minutes'}.`);
    if (level === 5) await enqueue(pool, { queue: 'alerts', type: 'notify.oncall', payload: { ticket_id: r.insertId }, priority: 5 });
  },
  /* Escalate tickets that are past their SLA and still not resolved. */
  async 'ticket.sla_check'(pool) {
    const [rows] = await pool.query("SELECT ticket_id, level FROM noc_tickets WHERE status IN ('new','triaged','in_progress') AND sla_due IS NOT NULL AND sla_due < NOW() AND level < 5 AND escalated < 3");
    for (const t of rows) {
      const lv = t.level + 1, mins = SLA_MINUTES[lv];
      await pool.execute('UPDATE noc_tickets SET level=?, escalated=escalated+1, sla_due=DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE ticket_id=?', [lv, mins, t.ticket_id]);
      await addActivity(pool, t.ticket_id, 'sla-monitor', 'escalate', `SLA breached. Escalated to level ${lv} (${LEVEL_NAMES[lv]}).`);
    }
  },
  /* Check the freshest metric for a device; raise an event if it is down or stale. */
  async 'device.probe'(pool, job) {
    const id = Number(job.payload && job.payload.device_id);
    if (!Number.isSafeInteger(id)) throw new Error('payload.device_id missing');
    const [[d]] = await pool.execute('SELECT device_id, hostname, status FROM monitored_devices WHERE device_id=?', [id]);
    if (!d) throw new Error('device ' + id + ' not found');
    const [[m]] = await pool.execute('SELECT availability, TIMESTAMPDIFF(SECOND, measured_at, NOW(3)) AS age FROM network_metrics WHERE device_id=? ORDER BY measured_at DESC LIMIT 1', [id]);
    const [[x]] = await pool.execute('SELECT site_id, criticality FROM noc_device_ext WHERE device_id=?', [id]);
    const bad = !m ? 'no metrics received yet' : m.availability === 0 ? 'device reported unavailable' : m.age > 90 ? `no metrics for ${m.age}s` : null;
    if (bad) {
      const level = Math.min(5, 2 + ((x && x.criticality) || 3) - 1);
      const [e] = await pool.execute("INSERT INTO noc_events(device_id,site_id,level,category,message,source) VALUES(?,?,?,'availability',?,'probe')", [id, x ? x.site_id : null, level, `${d.hostname}: ${bad}`.slice(0, 300)]);
      await enqueue(pool, { queue: 'triage', type: 'event.triage', payload: { event_id: e.insertId }, priority: level });
    }
  },
  async 'notify.oncall'(pool, job) {
    const id = Number(job.payload && job.payload.ticket_id);
    if (!Number.isSafeInteger(id)) throw new Error('payload.ticket_id missing');
    await addActivity(pool, id, 'pager', 'note', 'On-call engineer paged (logged only: no paging provider is configured in this build).');
  },
  async 'test.ok'() { /* succeeds immediately */ },
  async 'test.fail'() { throw new Error('Simulated failure (test.fail always throws)'); },
};

async function runOne(pool, workerId, onlyQueue = null) {
  const job = await claim(pool, workerId, onlyQueue);
  if (!job) return null;
  try {
    const fn = handlers[job.type];
    if (!fn) throw new Error('No handler for ' + job.type);
    await fn(pool, job);
    await complete(pool, job);
    return { job_id: job.job_id, type: job.type, result: 'done' };
  } catch (e) {
    const r = await fail(pool, job, e);
    return { job_id: job.job_id, type: job.type, result: r, error: String(e.message || e) };
  }
}

module.exports = { LEVEL_NAMES, SLA_MINUTES, JOB_TYPES, enqueue, claim, complete, fail, releaseStale, addActivity, runOne, handlers };
