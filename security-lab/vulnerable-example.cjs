'use strict';
// Educational demonstration ONLY. Never execute the generated SQL.
function buildVulnerableQuery(input) {
  return `SELECT id, email FROM demo_users WHERE email = '${input}'`;
}
const samples = [
  'student@example.com',
  "' OR '1'='1",
];
for (const input of samples) {
  console.log('\nInput:', input);
  console.log('UNSAFE SQL (display only):', buildVulnerableQuery(input));
}
console.log('\nNo database connection was opened; no query was executed.');
