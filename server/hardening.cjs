'use strict';
/* Request-hardening layer. Mount BEFORE routes:  app.use(createHardening({ pool }).middleware)
   - blocklist (memory + MySQL noc_blocklist), auto-ban after repeated attack signatures
   - CSRF: state-changing requests must come from this site's own origin
   - JSON-only bodies, per-IP rate limit
   - signature scan of URL, query and JSON body (SQLi, XSS, path traversal, command injection, log4shell)
   This is a defence-in-depth filter, NOT a replacement for parameterised SQL, output escaping and auth. */
const net = require('node:net');

const RULES = [
  ['sqli-union', /\bunion\b[\s\S]{0,30}\bselect\b/i],
  ['sqli-tautology', /(['"])\s*(or|and)\s+\1?\d+\1?\s*=\s*\1?\d+/i],
  ['sqli-tautology', /\bor\s+\d+\s*=\s*\d+\b/i],
  ['sqli-time', /\b(sleep|benchmark|pg_sleep|waitfor\s+delay)\s*\(?\s*['"]?\d/i],
  ['sqli-stacked', /;\s*(drop|delete|truncate|alter|insert|update)\s+/i],
  ['sqli-comment', /['"]\s*(--|#|\/\*)/],
  ['sqli-tautology-text', /(['"])\s*(or|and|\|\||&&)\s*(['"]?)[\w.]+\3\s*(=|like)\s*['"]?[\w.%]+/i],
  ['sqli-schema', /\binformation_schema\b|\b(load_file|xp_cmdshell)\s*\(|\binto\s+(out|dump)file\b/i],
  ['xss-script', /<\s*\/?\s*script\b/i],
  ['xss-handler', /\bon(error|load|click|mouseover|focus|toggle|begin)\s*=/i],
  ['xss-uri', /\bjavascript\s*:/i],
  ['xss-svg', /<\s*(svg|iframe|object|embed)\b[^>]*(on\w+\s*=|src\s*=)/i],
  ['path-traversal', /(\.\.[\\/])|(%2e%2e(%2f|%5c))/i],
  ['null-byte', /%00|\u0000/],
  ['cmd-injection', /(;|\||&&|`|\$\()\s*(cat|ls|rm|nc|ncat|curl|wget|bash|sh|powershell|cmd)\b/i],
  ['log4shell', /\$\{\s*jndi\s*:/i],
  ['ssrf-meta', /169\.254\.169\.254|metadata\.google\.internal/i],
];

function scan(value, depth = 0) {
  if (value == null || depth > 6) return null;
  if (typeof value === 'string') {
    let s = value;
    try { s = decodeURIComponent(value); } catch { /* keep raw */ }
    for (const [name, re] of RULES) if (re.test(value) || re.test(s)) return name;
    return null;
  }
  if (Array.isArray(value)) { for (const v of value.slice(0, 200)) { const r = scan(v, depth + 1); if (r) return r; } return null; }
  if (typeof value === 'object') { for (const [k, v] of Object.entries(value).slice(0, 200)) { const r = scan(k, depth + 1) || scan(v, depth + 1); if (r) return r; } }
  return null;
}

function createHardening({ pool, maxPerMinute = 300, strikesToBan = 3, banMinutes = 60, allowedOrigins = [], log = () => {}, now = () => Date.now() } = {}) {
  const banned = new Map();   // ip -> expiresAt (ms) | Infinity
  const strikes = new Map();  // ip -> [timestamps]
  const hits = new Map();     // ip -> [timestamps] (rate limit)
  let lastSync = 0;

  const unsaved = new Set(); // bans whose DB write failed: keep them in memory
  async function syncBans() {
    if (!pool || now() - lastSync < 15000) return; lastSync = now();
    try {
      const [rows] = await pool.query('SELECT ip, expires_at FROM noc_blocklist WHERE expires_at IS NULL OR expires_at > NOW()');
      const fresh = new Map();
      for (const r of rows) fresh.set(r.ip, r.expires_at ? new Date(r.expires_at).getTime() : Infinity);
      for (const ip of unsaved) if (banned.has(ip)) fresh.set(ip, banned.get(ip));
      banned.clear(); for (const [k, v] of fresh) banned.set(k, v); // DB is the source of truth: an unban there takes effect within 15 s
    } catch (e) { log('blocklist sync failed: ' + (e.code || e.message)); }
  }
  async function ban(ip, reason, by = 'waf') {
    const until = now() + banMinutes * 60000; banned.set(ip, until);
    if (!pool) return;
    try {
      await pool.execute('INSERT INTO noc_blocklist (ip, reason, banned_by, expires_at) VALUES (?,?,?, DATE_ADD(NOW(), INTERVAL ' + Math.floor(banMinutes) + ' MINUTE)) ON DUPLICATE KEY UPDATE reason=VALUES(reason), expires_at=VALUES(expires_at)', [ip, String(reason).slice(0, 200), by]);
      unsaved.delete(ip);
    } catch (e) { unsaved.add(ip); log('ban persist failed: ' + (e.code || e.message)); }
  }
  async function report(level, message) {
    if (!pool) return;
    try { await pool.execute("INSERT INTO noc_events (level, category, message, source) VALUES (?,?,?, 'waf')", [level, 'intrusion-attempt', String(message).slice(0, 300)]); } catch (e) { log('event failed: ' + (e.code || e.message)); }
  }
  async function strike(ip, rule, req) {
    const t = now(); const arr = (strikes.get(ip) || []).filter((x) => t - x < 600000); arr.push(t); strikes.set(ip, arr);
    await report(arr.length >= strikesToBan ? 4 : 3, `Blocked ${rule} attempt from ${ip} on ${req.method} ${String(req.path).slice(0, 80)} (strike ${arr.length}/${strikesToBan})`);
    if (arr.length >= strikesToBan) { await ban(ip, `auto-ban: repeated ${rule}`); await report(4, `IP ${ip} banned for ${banMinutes} min after ${arr.length} attack signatures`); }
  }

  async function middleware(req, res, next) {
    try {
      const ip = (req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
      if (!net.isIP(ip)) return res.status(400).json({ error: 'Bad request' });
      await syncBans();
      const exp = banned.get(ip);
      if (exp !== undefined) { if (exp === Infinity || exp > now()) return res.status(403).json({ error: 'Access denied' }); banned.delete(ip); }

      // rate limit
      const t = now(); const h = (hits.get(ip) || []).filter((x) => t - x < 60000); h.push(t); hits.set(ip, h);
      if (h.length > maxPerMinute) { await strike(ip, 'rate-flood', req); return res.status(429).json({ error: 'Too many requests' }); }
      if (hits.size > 50000) hits.clear();

      const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      if (unsafe) {
        // CSRF: browsers always send Origin on cross-site POST; it must match this host.
        const origin = req.get('origin');
        if (origin) {
          let host = ''; try { host = new URL(origin).host; } catch { /* invalid */ }
          if (host !== req.get('host') && !allowedOrigins.includes(origin)) { await strike(ip, 'csrf-origin', req); return res.status(403).json({ error: 'Cross-site request refused' }); }
        }
        const ct = (req.get('content-type') || '').toLowerCase();
        if (req.get('content-length') !== '0' && req.get('content-length') !== undefined && !ct.startsWith('application/json')) return res.status(415).json({ error: 'JSON only' });
      }

      // Inspect-only endpoint for the website's security panel: classifies text with the same rules, never stores it,
      // never counts as a strike (so testing the filter cannot get your own IP banned).
      if (req.method === 'POST' && req.path === '/api/security/inspect') {
        const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 500) : '';
        return res.json({ rule: scan(text) });
      }

      let hit = scan(req.originalUrl || req.url) || scan(req.query);
      if (!hit && req.body && typeof req.body === 'object') hit = scan(req.body);
      if (hit) { await strike(ip, hit, req); return res.status(400).json({ error: 'Request rejected' }); }
      next();
    } catch (e) { log('hardening error: ' + (e.message)); next(); }
  }
  return { middleware, scan, ban, _banned: banned };
}

module.exports = { createHardening, scan, RULES };
