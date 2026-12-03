'use strict';
/* Resets the password of a website account in YOUR local MySQL database.
   Passwords are stored as bcrypt hashes, so an old password can never be read back; it can only be replaced.
   Your authenticator (MFA) is not touched, so the same authenticator code still works after the reset.

   List the accounts:   node scripts/reset-password.cjs --list
   Reset one:           node scripts/reset-password.cjs your-email@example.com                                  */
const path = require('node:path');
const readline = require('node:readline');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const bcrypt = require('bcryptjs');
const pool = require('../server/db.cjs');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
let muted = false; const writeOut = rl._writeToOutput.bind(rl); rl._writeToOutput = (s) => { if (!muted) writeOut(s); };
async function ask(q, hidden, def) {
  process.stdout.write(q); muted = !!hidden && !!process.stdin.isTTY;
  const { value } = await lines.next(); muted = false;
  if (hidden && process.stdin.isTTY) process.stdout.write('\n');
  return (value ?? '') || def || '';
}

(async () => {
  const arg = process.argv[2];
  if (arg === '--list' || !arg) {
    const [rows] = await pool.query('SELECT email, display_name, role, account_status, mfa_enabled, last_seen_at FROM nexus_hybrid_users ORDER BY id');
    if (!rows.length) { console.log('No accounts exist yet. Register one on the website first.'); return; }
    console.table(rows.map((r) => ({ email: r.email, name: r.display_name, role: r.role, status: r.account_status, authenticator: r.mfa_enabled ? 'set up' : 'not set up', last_seen: r.last_seen_at ? String(r.last_seen_at).slice(0, 19) : '' })));
    console.log('\nTo reset one:  node scripts/reset-password.cjs <email>');
    return;
  }
  const email = arg.toLowerCase();
  const [[u]] = await pool.execute('SELECT id, email, account_status FROM nexus_hybrid_users WHERE email=?', [email]);
  if (!u) { console.error('No account with that email. Run with --list to see the accounts.'); process.exitCode = 1; return; }
  if (u.account_status !== 'active') console.log('Note: this account is marked ' + u.account_status + ', and the site only lets active accounts sign in.');
  const a = await ask('New password (12 to 128 characters, typing is hidden): ', true);
  if (a.length < 12 || a.length > 128) { console.error('The website requires 12 to 128 characters. Nothing was changed.'); process.exitCode = 1; return; }
  const b = await ask('Type it again: ', true);
  if (a !== b) { console.error('The two entries did not match. Nothing was changed.'); process.exitCode = 1; return; }
  const hash = await bcrypt.hash(a, 12);
  await pool.execute('UPDATE nexus_hybrid_users SET password_hash=?, failed_attempts=0, locked_until=NULL WHERE id=?', [hash, u.id]);
  await pool.execute('DELETE FROM nexus_hybrid_sessions WHERE user_id=?', [u.id]);
  console.log('Password changed for ' + u.email + '. Old sign-ins were ended and any lockout was cleared. Sign in with the new password and your usual authenticator code.');
})().catch((e) => { console.error('Failed:', e.code || e.message, '\nIs MySQL running, and are DB_HOST, DB_USER, DB_PASSWORD and DB_NAME in .env correct?'); process.exitCode = 1; }).finally(() => { rl.close(); return pool.end(); });
