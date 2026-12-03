'use strict';
/* Lists and clears the website's automatic IP bans (the "Access denied" screen).
   node scripts/unban.cjs         -> show current bans and what caused them
   node scripts/unban.cjs --all   -> remove every ban                                  */
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const pool = require('../server/db.cjs');
(async () => {
  const [rows] = await pool.query('SELECT ip, reason, expires_at FROM noc_blocklist ORDER BY ip');
  if (!rows.length) console.log('No bans stored in the database.'); else console.table(rows);
  if (process.argv[2] === '--all') { const [r] = await pool.query('DELETE FROM noc_blocklist'); console.log('Removed ' + r.affectedRows + ' ban(s). The site picks this up within about 15 seconds.'); }
  else if (rows.length) console.log('\nTo clear them:  node scripts/unban.cjs --all');
})().catch((e) => { console.error('Failed:', e.code || e.message); process.exitCode = 1; }).finally(() => pool.end && pool.end());
