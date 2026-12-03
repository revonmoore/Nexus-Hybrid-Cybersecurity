'use strict';
/* Creates/updates the NOC tables without needing the mysql command-line tool.
   Run:  npm run db:setup      (safe to run again: every statement is idempotent) */
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mysql = require('mysql2/promise');
(async () => {
  const files = ['03_noc.sql', '04_real.sql'];
  let conn;
  try {
    conn = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, multipleStatements: true });
  } catch (e) { console.error('Could not connect to MySQL:', e.code || e.message, '\nCheck DB_HOST / DB_USER / DB_PASSWORD / DB_NAME in .env and that the MySQL80 service is running.'); process.exit(1); }
  for (const f of files) {
    const sql = fs.readFileSync(path.resolve(__dirname, '../database', f), 'utf8');
    try { await conn.query(sql); console.log('ok   ', f); } catch (e) { console.error('FAIL ', f, '-', e.code, e.sqlMessage || e.message); await conn.end(); process.exit(1); }
  }
  const [rows] = await conn.query("SHOW TABLES LIKE 'noc\\_%'");
  console.log('NOC tables present:', rows.length);
  await conn.end();
})();
