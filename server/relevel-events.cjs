'use strict';
/* One-time: re-labels the sensor's existing events to the geographic threat scale.
   1 one user/device (PAN/BAN/HAN) · 2 local zone (LAN/NAN/CAN) · 3 city or town (MAN) · 4 region/state (WAN) · 5 global (GAN)
   Only rows from the real sensor (source='sensor') are touched, and only their level number. Nothing is deleted.
   Run:  node server/relevel-events.cjs          (shows what would change)
         node server/relevel-events.cjs --yes     (applies it) */
const pool = require('./db.cjs');
const NEW = `CASE
  WHEN category IN ('connectivity','latency','recovered') AND message LIKE 'dns%' THEN 3
  WHEN category IN ('connectivity','latency','recovered') AND message LIKE 'internet%' THEN 4
  WHEN category IN ('connectivity','latency','recovered') THEN 2
  WHEN category = 'new-device' THEN 2
  WHEN category IN ('suspicious-port','new-listener','temporary-listeners','sensor-ok','listener-approved') THEN 1
  ELSE level END`;
(async () => {
  const [rows] = await pool.query(`SELECT category, level AS old_level, ${NEW} AS new_level, COUNT(*) AS n FROM noc_events WHERE source='sensor' AND status<>'resolved' GROUP BY category, level, new_level HAVING old_level<>new_level ORDER BY n DESC`);
  console.table(rows);
  if (process.argv.includes('--yes')) { const [r] = await pool.query(`UPDATE noc_events SET level=${NEW} WHERE source='sensor' AND status<>'resolved'`); console.log(`Updated ${r.changedRows} events.`); }
  else console.log('Dry run only. Add --yes to apply.');
  await pool.end();
})().catch((e) => { console.error('failed:', e.code || e.message); process.exit(1); });
