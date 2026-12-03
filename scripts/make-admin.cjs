'use strict';
/* Gives an EXISTING website account the SuperAdmin role (and makes sure it is active).
   Register the account on the website first, then run:
       node scripts/make-admin.cjs your-email@example.com
   List accounts:  node scripts/make-admin.cjs --list                                     */
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const pool = require('../server/db.cjs');
(async () => {
  const arg = process.argv[2];
  if (!arg || arg === '--list') {
    const [rows] = await pool.query('SELECT email, display_name, role, account_status, mfa_enabled FROM nexus_hybrid_users ORDER BY id');
    if (!rows.length) { console.log('No accounts yet. Register one on the website first.'); return; }
    console.table(rows.map((r) => ({ email: r.email, name: r.display_name, role: r.role, status: r.account_status, authenticator: r.mfa_enabled ? 'set up' : 'not set up' })));
    console.log('\nTo promote one:  node scripts/make-admin.cjs <email>');
    return;
  }
  const email = arg.toLowerCase();
  const [r] = await pool.execute("UPDATE nexus_hybrid_users SET role='SuperAdmin', account_status='active', failed_attempts=0, locked_until=NULL WHERE email=?", [email]);
  if (!r.affectedRows) { console.error('No account with that email. Run with --list to see the accounts.'); process.exitCode = 1; return; }
  console.log(email + ' is now SuperAdmin. Sign out and sign back in so the new role applies.');
})().catch((e) => { console.error('Failed:', e.code || e.message, '\nIs MySQL running and .env correct?'); process.exitCode = 1; }).finally(() => pool.end && pool.end());
