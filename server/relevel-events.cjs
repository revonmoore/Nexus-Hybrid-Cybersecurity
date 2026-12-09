'use strict';
/* One-time: re-labels the sensor's existing events to the geographic threat scale.
   1 one user/device (PAN/BAN/HAN) · 2 local zone (LAN/NAN/CAN) · 3 city or town (MAN) · 4 region/state (WAN) · 5 global (GAN)
   Covers the sensor's events, the intrusion-attempt (WAF) events and queue errors; only their level number changes. Nothing is deleted.
   Run:  node server/relevel-events.cjs          (shows what would change)
         node server/relevel-events.cjs --yes     (applies it) */
const pool = require('./db.cjs');
const SENSOR = `CASE
  WHEN category IN ('connectivity','latency','recovered') AND message LIKE 'dns%' THEN 3
  WHEN category IN ('connectivity','latency','recovered') AND message LIKE 'internet%' THEN 4
  WHEN category IN ('connectivity','latency','recovered') THEN 2
  WHEN category = 'new-device' THEN 2
  WHEN category IN ('suspicious-port','new-listener','temporary-listeners','sensor-ok','listener-approved') THEN 1
  ELSE level END`;
// attack attempts: a single blocked attempt is L1; a repeat offender at the strike limit, or an IP ban, is L2
const WAF = `CASE
  WHEN message LIKE 'IP % banned%' THEN 2
  WHEN message LIKE '%(strike %/%)%' AND CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(message,'strike ',-1),'/',1) AS UNSIGNED) >= CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(message,'/',-1),')',1) AS UNSIGNED) THEN 2
  WHEN message LIKE 'Blocked %' THEN 1
  ELSE level END`;
const QUEUE = `CASE WHEN category='queue' THEN 1 ELSE level END`;
const SETS = [["sensor", SENSOR, "source='sensor'"], ["waf", WAF, "source='waf'"], ["queue", QUEUE, "source='worker' AND category='queue'"]];
(async () => {
  for (const [name, expr, where] of SETS) {
    const [rows] = await pool.query(`SELECT category, level AS old_level, ${expr} AS new_level, COUNT(*) AS n FROM noc_events WHERE ${where} AND status<>'resolved' GROUP BY category, level, new_level HAVING old_level<>new_level ORDER BY n DESC`);
    console.log(`\n${name}: events that would change`); console.table(rows);
    if (process.argv.includes('--yes')) { const [r] = await pool.query(`UPDATE noc_events SET level=${expr} WHERE ${where} AND status<>'resolved'`); console.log(`${name}: updated ${r.changedRows} events.`); }
  }
  if (!process.argv.includes('--yes')) console.log('\nDry run only. Add --yes to apply.');
  await pool.end();
})().catch((e) => { console.error('failed:', e.code || e.message); process.exit(1); });
