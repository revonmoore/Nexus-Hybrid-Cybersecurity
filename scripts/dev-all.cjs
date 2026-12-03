'use strict';
/* One command to start everything:  npm run up
   Starts the API (port 3001), the web page (port 5174) and the network sensor. Ctrl+C stops all three. */
const { spawn } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const procs = [];
const run = (name, cmd, args) => {
  const p = spawn(cmd, args, { cwd: root, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  const tag = `[${name}] `;
  const pipe = (s, out) => s.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => out.write(tag + l + '\n')));
  pipe(p.stdout, process.stdout); pipe(p.stderr, process.stderr);
  p.on('exit', (c) => console.log(tag + 'stopped (code ' + c + ')'));
  procs.push(p);
};
run('api', 'node', ['server/index.cjs']);
setTimeout(() => run('web', 'npx', ['vite']), 800);
if (!process.argv.includes('--no-sensor')) setTimeout(() => run('sensor', 'node', ['server/sensor.cjs']), 2500);
console.log('Starting API, web and sensor. Open http://127.0.0.1:5174  — Ctrl+C to stop.');
const stop = () => { procs.forEach((p) => { try { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F']); else p.kill(); } catch {} }); setTimeout(() => process.exit(0), 600); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
