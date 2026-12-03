'use strict';
/* Offline tests: parsers (fixtures) + hardening middleware (real Express + HTTP, stubbed DB). No MySQL needed.
   Run:  npm run sensor:test */
const assert = require('node:assert/strict');
const http = require('node:http');
const P = require('../server/sensor-parse.cjs');
const { createHardening, scan } = require('../server/hardening.cjs');
let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  FAIL', name, '\n      ', e.message); } };

const NETSTAT = `
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1180
  TCP    192.168.1.20:50422     142.250.80.46:443      ESTABLISHED     8812
  TCP    192.168.1.20:50433     10.0.0.5:4444          ESTABLISHED     7710
  TCP    [::1]:5174             [::]:0                 LISTENING       9004
  UDP    0.0.0.0:5353           *:*                                    2210
`;
const SS = `Netid State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
tcp   LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sshd",pid=801,fd=3))
tcp   ESTAB  0 0 192.168.1.20:44122 93.184.216.34:443 users:(("curl",pid=4402,fd=5))
`;
const IPCONFIG = `Ethernet adapter Ethernet:
   IPv4 Address. . . . . . . . . . . : 192.168.1.20(Preferred)
   Default Gateway . . . . . . . . . : 192.168.1.1
   DNS Servers . . . . . . . . . . . : 192.168.1.1
                                       8.8.8.8
`;
(async () => {
  console.log('Parsers');
  await t('netstat -ano: tcp/udp rows', () => { const r = P.parseNetstatWin(NETSTAT); assert.equal(r.length, 5); assert.equal(r[1].remote.port, 443); assert.equal(r[3].local.host, '::1'); assert.equal(r[4].proto, 'UDP'); });
  await t('private vs public addresses', () => { assert.ok(P.isPrivate('192.168.1.5')); assert.ok(P.isPrivate('10.1.2.3')); assert.ok(P.isPrivate('172.20.0.1')); assert.ok(!P.isPrivate('142.250.80.46')); assert.ok(!P.isPrivate('172.32.0.1')); assert.ok(P.isPrivate('::1')); });
  await t('risky ports include 4444', () => assert.ok(P.RISKY_PORTS.has(4444)));
  await t('ss -tunap parsing + pid', () => { const r = P.parseSsLinux(SS); assert.equal(r.length, 2); assert.equal(r[0].state, 'LISTENING'); assert.equal(r[1].pid, 4402); assert.equal(r[1].name, 'curl'); });
  await t('netstat -e bytes', () => assert.deepEqual(P.parseNetstatE('Interface Statistics\n\n                           Received            Sent\n\nBytes                  123456789        98765432\n'), { rx: 123456789, tx: 98765432 }));
  await t('/proc/net/dev excludes lo', () => { const r = P.parseProcNetDev('Inter-|   Receive\n face |bytes packets errs drop fifo frame compressed multicast|bytes packets\n    lo: 500 5 0 0 0 0 0 0 500 5 0 0 0 0 0 0\n  eth0: 1000 10 0 0 0 0 0 0 2000 20 0 0 0 0 0 0\n'); assert.deepEqual(r, { rx: 1000, tx: 2000 }); });
  await t('ping parse win/linux/timeout', () => { assert.deepEqual(P.parsePing('Reply from 1.1.1.1: bytes=32 time=14ms TTL=58'), { ok: true, ms: 14 }); assert.equal(P.parsePing('64 bytes from 1.1.1.1: icmp_seq=1 ttl=58 time=9.81 ms').ms, 9.81); assert.equal(P.parsePing('Request timed out.').ok, false); assert.equal(P.parsePing('Reply from 192.168.1.1: bytes=32 time<1ms TTL=64').ok, true); });
  await t('ipconfig gateway + dns', () => assert.deepEqual(P.parseIpconfig(IPCONFIG), { gateway: '192.168.1.1', dns: ['192.168.1.1', '8.8.8.8'] }));
  await t('arp -a filters multicast/broadcast', () => { const r = P.parseArp('  192.168.1.1           aa-bb-cc-dd-ee-01     dynamic\n  224.0.0.22            01-00-5e-00-00-16     static\n  192.168.1.255         ff-ff-ff-ff-ff-ff     static\n'); assert.deepEqual(r, [{ ip: '192.168.1.1', mac: 'aa:bb:cc:dd:ee:01' }]); });
  await t('tasklist csv', () => assert.equal(P.parseTasklist('"chrome.exe","8812","Console","1","210,000 K"').get(8812), 'chrome.exe'));
  await t('host validation rejects shell metacharacters', () => { assert.ok(P.validHost('router.local')); assert.ok(!P.validHost('a; rm -rf /')); assert.ok(!P.validHost('$(id)')); });

  console.log('Signature scan');
  const bad = ["' OR 1=1 --", "1 UNION SELECT password FROM users", '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', 'javascript:alert(1)', '../../etc/passwd', '%2e%2e%2fetc', '${jndi:ldap://x/a}', '; rm -rf /', "x'; DROP TABLE users;--", 'a%00b', 'id=1 AND SLEEP(5)'];
  for (const b of bad) await t('blocks ' + JSON.stringify(b).slice(0, 40), () => assert.ok(scan(b), 'not detected'));
  const good = ['Router firmware upgrade scheduled', 'Switch SW-04 port 12 flapping', 'It is a bit slow - please check', 'meeting 10:30 -- bring laptop', 'union meeting about selecting a vendor', 'C:\\Users\\rmoor\\notes.txt'];
  for (const g of good) await t('allows ' + JSON.stringify(g).slice(0, 40), () => assert.equal(scan(g), null));
  await t('scans nested JSON', () => assert.ok(scan({ a: [{ b: { c: '<script>' } }] })));

  console.log('Middleware over real HTTP');
  const express = require('express');
  const events = [], bans = [];
  const pool = { query: async () => [[]], execute: async (sql, p) => { if (/noc_events/.test(sql)) events.push(p); if (/noc_blocklist/.test(sql)) bans.push(p); return [{}]; } };
  const h = createHardening({ pool, maxPerMinute: 25, strikesToBan: 3, log: () => {} });
  const app = express(); app.use(express.json()); app.use(h.middleware);
  app.all('/api/x', (req, res) => res.json({ ok: true }));
  const srv = http.createServer(app); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const call = (method, path, body, headers = {}, raw = null) => new Promise((res) => { const data = raw !== null ? raw : body ? JSON.stringify(body) : null; const rq = http.request({ host: '127.0.0.1', port, method, path, agent: false, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => res({ status: r.statusCode, body: b })); }); if (data) rq.write(data); rq.end(); });
  await t('clean request passes', async () => assert.equal((await call('GET', '/api/x?q=hello')).status, 200));
  await t('cross-site POST refused (CSRF)', async () => assert.equal((await call('POST', '/api/x', { a: 1 }, { origin: 'https://evil.example' })).status, 403));
  await t('same-origin POST allowed', async () => assert.equal((await call('POST', '/api/x', { a: 1 }, { origin: `http://127.0.0.1:${port}` })).status, 200));
  await t('non-JSON POST refused', async () => assert.equal((await call('POST', '/api/x', null, { 'content-type': 'text/plain' }, 'abc')).status, 415));
  await t('SQLi in query rejected + event logged', async () => { const n = events.length; assert.equal((await call('GET', "/api/x?id=1%27%20OR%201%3D1--")).status, 400); assert.ok(events.length > n); });
  await t('XSS in body rejected', async () => assert.equal((await call('POST', '/api/x', { note: '<script>x</script>' })).status, 400));
  await t('repeat offender is banned (403) and persisted', async () => { const r = await call('GET', '/api/x'); assert.equal(r.status, 403); assert.ok(bans.length >= 1); });
  await t('banned IP cannot reach clean routes either', async () => assert.equal((await call('GET', '/api/x')).status, 403));
  srv.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
