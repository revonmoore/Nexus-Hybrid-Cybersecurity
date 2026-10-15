'use strict';
// Prepared-statement example. No database connection or query execution.
function validateEmail(input) {
  if (typeof input !== 'string') throw new TypeError('Email must be text');
  const email = input.trim().toLowerCase();
  if (email.length < 3 || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid email');
  }
  return email;
}
function buildSecureQuery(input) {
  const email = validateEmail(input);
  return {
    sql: 'SELECT id, email FROM demo_users WHERE email = ?',
    params: [email],
  };
}
for (const input of ['student@example.com', "' OR '1'='1"]) {
  try {
    const { sql, params } = buildSecureQuery(input);
    console.log('\nInput:', input, '\nPrepared SQL:', sql, '\nBound parameters:', params);
  } catch (err) {
    console.log('\nInput:', input, '\nRejected:', err.message);
  }
}
console.log('\nProduction pattern: await pool.execute(sql, params);');
console.log('No database connection was opened; no query was executed.');
module.exports = { validateEmail, buildSecureQuery };
