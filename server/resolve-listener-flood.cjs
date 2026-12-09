'use strict';
/* One-time cleanup: marks the old "New ... listener" events as resolved (they flooded the log before temporary ports were grouped).
   Nothing is deleted; status just becomes 'resolved' so they leave the Threat Levels counts.
   Run:  node server/resolve-listener-flood.cjs          (shows counts only)
         node server/resolve-listener-flood.cjs --yes     (does it) */
const pool = require('./db.cjs');
(async () => {
  const where = "category='new-listener' AND status<>'resolved'";
  const [[c]] = await pool.query(`SELECT COUNT(*) AS n, SUM(port_hi) AS hi FROM (SELECT CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(message,' (',1),':',-1) AS UNSIGNED) >= 49152 AS port_hi FROM noc_events WHERE ${where}) t`);
  console.log(`Open "new-listener" events: ${c.n} (of which on temporary ports 49152+: ${c.hi || 0})`);
  if (process.argv.includes('--yes')) { const [r] = await pool.query(`UPDATE noc_events SET status='resolved' WHERE ${where}`); console.log(`Resolved ${r.affectedRows} events.`); }
  else console.log('Dry run only. Add --yes to resolve them.');
  await pool.end();
})().catch((e) => { console.error('failed:', e.code || e.message); process.exit(1); });
