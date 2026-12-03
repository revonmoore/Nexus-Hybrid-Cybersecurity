'use strict';
/* Run on your PC:  npm run noc:test
   Exercises the real MySQL queue end to end and prints PASS/FAIL for each check. Uses test rows only and cleans them up. */
const pool = require('../server/db.cjs');
const q = require('../server/noc-queue.cjs');
let fails = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (extra ? '  — ' + extra : '')); if (!ok) fails++; };
(async () => {
  try {
    await pool.query('DELETE FROM noc_jobs WHERE queue="selftest"'); await pool.query('DELETE FROM noc_error_queue WHERE queue="selftest"');
    const lo = await q.enqueue(pool, { queue: 'selftest', type: 'test.ok', priority: 1 });
    const hi = await q.enqueue(pool, { queue: 'selftest', type: 'test.ok', priority: 5 });
    const a = await q.claim(pool, 'test-a', 'selftest');
    check('Highest priority job is claimed first', a && a.job_id === hi, `claimed #${a && a.job_id}, expected #${hi}`);
    const b = await q.claim(pool, 'test-b', 'selftest');
    check('Second worker gets a different job (no double claim)', b && b.job_id === lo, `claimed #${b && b.job_id}`);
    const none = await q.claim(pool, 'test-c', 'selftest');
    check('Queue is empty once both are claimed', none === null);
    await q.complete(pool, a); await q.complete(pool, b);
    const [[d]] = await pool.query('SELECT COUNT(*) n FROM noc_jobs WHERE queue="selftest" AND status="done"');
    check('Completed jobs are marked done', d.n === 2, `done=${d.n}`);

    const f = await q.enqueue(pool, { queue: 'selftest', type: 'test.fail', maxAttempts: 2 });
    const r1 = await q.runOne(pool, 'test-w', 'selftest');
    check('Failing job is scheduled for retry with backoff', r1 && r1.job_id === f && r1.result === 'retry', JSON.stringify(r1));
    const early = await q.claim(pool, 'test-w', 'selftest');
    check('Retry is NOT runnable before its backoff time', early === null);
    await pool.execute('UPDATE noc_jobs SET run_after=NOW(3) WHERE job_id=?', [f]);
    const r2 = await q.runOne(pool, 'test-w', 'selftest');
    check('After max attempts the job is declared dead', r2 && r2.result === 'dead', JSON.stringify(r2));
    const [[e]] = await pool.query('SELECT status, attempts FROM noc_error_queue WHERE job_id=?', [f]);
    check('Dead job appears in the error queue', e && e.status === 'unresolved' && e.attempts === 2);
    const [[ev]] = await pool.query("SELECT COUNT(*) n FROM noc_events WHERE source='worker' AND message LIKE ?", [`%Job #${f} %`]);
    check('A level-4 event was raised for the dead job', ev.n === 1);

    const [er] = await pool.execute('INSERT INTO noc_events(level,category,message,source) VALUES(4,"selftest","Self-test high event","manual")');
    await q.enqueue(pool, { queue: 'selftest', type: 'event.triage', payload: { event_id: er.insertId }, priority: 4 });
    const t = await q.runOne(pool, 'test-w', 'selftest');
    const [[tk]] = await pool.execute('SELECT ticket_id, level, status, sla_due FROM noc_tickets WHERE event_id=?', [er.insertId]);
    check('Triage worker opened a ticket for a level-4 event', t && t.result === 'done' && !!tk, JSON.stringify(t));
    check('Ticket has an SLA deadline', tk && tk.sla_due !== null);
    await pool.execute('UPDATE noc_tickets SET sla_due=DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE ticket_id=?', [tk.ticket_id]);
    await q.enqueue(pool, { queue: 'selftest', type: 'ticket.sla_check' }); await q.runOne(pool, 'test-w', 'selftest');
    const [[tk2]] = await pool.execute('SELECT level, escalated FROM noc_tickets WHERE ticket_id=?', [tk.ticket_id]);
    check('SLA breach escalated the ticket from level 4 to 5', tk2.level === 5 && tk2.escalated === 1, `level=${tk2.level}`);

    await pool.query('DELETE FROM noc_tickets WHERE event_id=?', [er.insertId]); await pool.query('DELETE FROM noc_events WHERE category="selftest" OR (source="worker" AND message LIKE ?)', [`%Job #${f} %`]);
    await pool.query('DELETE FROM noc_jobs WHERE queue IN ("selftest","alerts")  AND created_at > DATE_SUB(NOW(), INTERVAL 10 MINUTE) AND (queue="selftest" OR type="notify.oncall")'); await pool.query('DELETE FROM noc_error_queue WHERE queue="selftest"');
  } catch (e) { console.log('ERROR ', e.message); fails++; }
  console.log(fails ? `\n${fails} check(s) FAILED` : '\nAll checks PASSED — the queue, retry, error queue, triage and SLA escalation work on your MySQL.');
  await pool.end(); process.exit(fails ? 1 : 0);
})();
