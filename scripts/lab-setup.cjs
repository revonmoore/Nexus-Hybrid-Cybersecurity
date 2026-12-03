'use strict';
/* One command to make the real SQL injection lab work:   npm run lab:setup
   It uses a MySQL admin login (usually root) once, and does not save that password anywhere. It will:
     1. create the separate database nexus_training_lab with two made-up accounts (nothing from the real site)
     2. create the limited MySQL user from LAB_DB_USER / LAB_DB_PASSWORD in .env (it can only touch that lab database)
     3. log in as that limited user and run a safe query and an injection query, so you can see the lab really works
   Safe to run again.                                                                                                   */
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();
let muted = false; const writeOut = rl._writeToOutput.bind(rl); rl._writeToOutput = (s) => { if (!muted) writeOut(s); };
async function ask(q, hidden, def) {
  process.stdout.write(q); muted = !!hidden && !!process.stdin.isTTY;
  const { value } = await lines.next(); muted = false;
  if (hidden && process.stdin.isTTY) process.stdout.write('\n');
  return (value ?? '') || def || '';
}
const port = Number(process.env.DB_PORT || 3306);
const labUser = process.env.LAB_DB_USER || 'nexus_lab';
const labPass = process.env.LAB_DB_PASSWORD;

(async () => {
  if (!labPass) { console.error('LAB_DB_PASSWORD is empty in .env. Put any password there (used only for this lab), then run this again.'); process.exitCode = 1; return; }
  const adminUser = await ask('MySQL admin user [root]: ', false, 'root');
  const adminPass = await ask('MySQL admin password (typing is hidden): ', true);
  let admin;
  try { admin = await mysql.createConnection({ host: '127.0.0.1', port, user: adminUser, password: adminPass, multipleStatements: true }); }
  catch (e) { console.error('Could not log in to MySQL as ' + adminUser + ': ' + (e.code || e.message) + '\nCheck that the MySQL80 service is running and the password is right.'); process.exitCode = 1; return; }
  try {
    await admin.query(fs.readFileSync(path.resolve(__dirname, '../lab/01_lab_schema.sql'), 'utf8'));
    console.log('ok   lab database and tables (nexus_training_lab)');
    for (const host of ['localhost', '127.0.0.1']) {
      const who = admin.escape(labUser) + '@' + admin.escape(host);
      await admin.query('CREATE USER IF NOT EXISTS ' + who + ' IDENTIFIED BY ' + admin.escape(labPass));
      await admin.query('ALTER USER ' + who + ' IDENTIFIED BY ' + admin.escape(labPass));
      await admin.query('GRANT SELECT ON nexus_training_lab.demo_accounts TO ' + who);
      await admin.query('GRANT INSERT, SELECT ON nexus_training_lab.injection_results TO ' + who);
    }
    await admin.query('FLUSH PRIVILEGES');
    console.log('ok   limited user ' + labUser + ' (can only reach the lab database)');
  } catch (e) { console.error('Setup failed:', e.code, e.sqlMessage || e.message); process.exitCode = 1; await admin.end(); return; }
  await admin.end();

  let lab;
  try { lab = await mysql.createConnection({ host: '127.0.0.1', port, user: labUser, password: labPass, database: 'nexus_training_lab' }); }
  catch (e) { console.error('Created the user but could not log in as it:', e.code || e.message); process.exitCode = 1; return; }
  const [good] = await lab.execute('SELECT id,username FROM demo_accounts WHERE username=? AND demo_password=?', ['admin', 'admin123']);
  const evil = "' OR '1'='1' -- ";
  const [safe] = await lab.execute('SELECT id,username FROM demo_accounts WHERE username=? AND demo_password=?', [evil, '']);
  const [hit] = await lab.query(`SELECT id,username FROM demo_accounts WHERE username='${evil}' AND demo_password=''`);
  await lab.end();
  console.log('\nSelf-test on the real database:');
  console.log('  normal login (parameterized)         ->', good.length, 'row   (expected 1)');
  console.log('  injection against secure query        ->', safe.length, 'rows  (expected 0)');
  console.log('  injection against vulnerable query    ->', hit.length, 'rows  (expected 2: the injection works, this is the lesson)');
  const ok = good.length === 1 && safe.length === 0 && hit.length === 2;
  console.log(ok ? '\nLab is ready. Start it with:  npm run lab   then open http://127.0.0.1:3010' : '\nSomething did not match the expected numbers. Copy this output to Claude.');
  if (!ok) process.exitCode = 1;
})().catch((e) => { console.error('Failed:', e.code || e.message); process.exitCode = 1; }).finally(() => rl.close());
