'use strict';
/* Server-side search / filter / sort / paging for the Network Operations lists.
   The browser used to receive only the newest rows (80 events, 60 jobs ...) and filter those, so a level card could say 87
   while the list showed 1. Here the database does the filtering, so every count and every result covers ALL stored rows.
   GET /api/noc/list/:kind?q=&sort=&dir=&limit=&offset=&<filters>   ->  { total, all, rows, facets }
     total = rows matching the filters, all = rows before any filter, facets = counts for the dropdowns and pills.
   Every filter value is checked against a whitelist or sent as a bound parameter; nothing from the URL is put into the SQL text. */

const esc = (w) => w.replace(/[\\%_]/g, (m) => '\\' + m);
const words = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => w.slice(0, 60));
const num = (v, d, lo, hi) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const dirOf = (v, d = 'DESC') => (String(v || '').toLowerCase() === 'asc' ? 'ASC' : String(v || '').toLowerCase() === 'desc' ? 'DESC' : d);
const pick = (v, allowed, d) => (allowed.includes(v) ? v : d);
const LEVEL_NAMES = { minuscule: 1, low: 2, moderate: 3, high: 4, critical: 5 };
const RANGES = { '1h': 1, '24h': 24, '7d': 168 };            // hours

/* AND of search words; each word may hit any of the given text columns, an exact id, or a level (l2, "critical") */
function search(q, cols, opts, where, args) {
  for (const w of words(q)) {
    const like = '%' + esc(w) + '%'; const parts = cols.map((c) => `LOWER(COALESCE(${c},'')) LIKE ?`); args.push(...cols.map(() => like));
    if (opts.id) { parts.push(`CAST(${opts.id} AS CHAR)=?`); args.push(w.replace(/^#/, '')); }
    if (opts.level) { parts.push(`CONCAT('l',${opts.level})=?`); args.push(w); if (Object.prototype.hasOwnProperty.call(LEVEL_NAMES, w)) { parts.push(`${opts.level}=?`); args.push(LEVEL_NAMES[w]); } }
    where.push('(' + parts.join(' OR ') + ')');
  }
}
const W = (where) => (where.length ? 'WHERE ' + where.join(' AND ') : '');

module.exports = function register(router, { pool, wrap }) {
  const page = (p) => ({ limit: num(p.limit, 40, 1, 500), offset: num(p.offset, 0, 0, 1e6) });

  const KINDS = {
    /* ---- events: the Threats event stream ---- */
    async events(p) {
      const where = [], args = [];
      const st = pick(p.status, ['unresolved', 'open', 'acknowledged', 'resolved', 'all'], 'unresolved');
      if (st === 'unresolved') where.push("e.status<>'resolved'"); else if (st !== 'all') { where.push('e.status=?'); args.push(st); }
      if (p.site && p.site !== 'all') { if (p.site === '0') where.push('e.site_id IS NULL'); else { const s = num(p.site, 0, 0, 1e9); if (s) { where.push('e.site_id=?'); args.push(s); } } }
      if (p.category && p.category !== 'all') { where.push('e.category=?'); args.push(String(p.category).slice(0, 60)); }
      search(p.q, ['e.message', 'e.category', 'e.status', 's.code'], { id: 'e.event_id', level: 'e.level' }, where, args);
      const lv = num(p.level, 0, 0, 5); const wl = lv ? [...where, 'e.level=?'] : where; const al = lv ? [...args, lv] : args;
      const dir = dirOf(p.dir); const sort = pick(p.sort, ['newest', 'level', 'category', 'site', 'status'], 'newest');
      const order = { newest: `e.created_at ${dir}, e.event_id ${dir}`, level: `e.level ${dir}, e.event_id DESC`, category: `e.category ${dir}, e.event_id DESC`, site: `COALESCE(s.code,'~') ${dir}, e.event_id DESC`, status: `e.status ${dir}, e.event_id DESC` }[sort];
      const from = 'FROM noc_events e LEFT JOIN noc_sites s ON s.site_id=e.site_id';
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT e.event_id, e.device_id, e.site_id, e.level, e.category, e.message, e.source, e.status, e.ticket_id, e.created_at ${from} ${W(wl)} ORDER BY ${order} LIMIT ? OFFSET ?`, [...al, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n ${from} ${W(wl)}`, al);
      const [[a]] = await pool.query('SELECT COUNT(*) AS n FROM noc_events');
      const [levels] = await pool.query(`SELECT e.level, COUNT(*) AS n ${from} ${W(where)} GROUP BY e.level`, args);
      const [categories] = await pool.query('SELECT category, COUNT(*) AS n FROM noc_events GROUP BY category ORDER BY n DESC LIMIT 100');
      return { total: Number(t.n), all: Number(a.n), rows, facets: { levels, categories } };
    },

    /* ---- intrusion attempts (WAF events) ---- */
    async waf(p) {
      const where = ["e.source='waf'"], args = [];
      if (Object.prototype.hasOwnProperty.call(RANGES, p.range)) where.push('e.created_at > DATE_SUB(NOW(), INTERVAL ? HOUR)'), args.push(RANGES[p.range]);
      search(p.q, ['e.message'], { id: 'e.event_id', level: 'e.level' }, where, args);
      const lv = num(p.level, 0, 0, 5); const wl = lv ? [...where, 'e.level=?'] : where; const al = lv ? [...args, lv] : args;
      const dir = dirOf(p.dir); const order = pick(p.sort, ['newest', 'level'], 'newest') === 'level' ? `e.level ${dir}, e.event_id DESC` : `e.created_at ${dir}, e.event_id ${dir}`;
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT e.event_id, e.level, e.message, e.created_at FROM noc_events e ${W(wl)} ORDER BY ${order} LIMIT ? OFFSET ?`, [...al, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n FROM noc_events e ${W(wl)}`, al);
      const [[a]] = await pool.query("SELECT COUNT(*) AS n FROM noc_events WHERE source='waf'");
      const [levels] = await pool.query(`SELECT e.level, COUNT(*) AS n FROM noc_events e ${W(where)} GROUP BY e.level`, args);
      return { total: Number(t.n), all: Number(a.n), rows, facets: { levels } };
    },

    /* ---- listening ports ---- */
    async listeners(p) {
      const LOCAL = "(l.bind_addr IN ('127.0.0.1','::1','localhost') OR l.bind_addr LIKE '127.%')", WILD = "l.bind_addr IN ('0.0.0.0','::','*','')";
      const where = [], args = [];
      const st = pick(p.state, ['review', 'approved', 'all'], 'review');
      if (st === 'review') where.push('l.approved=0'); else if (st === 'approved') where.push('l.approved=1');
      const scope = pick(p.scope, ['wild', 'net', 'local', 'all'], 'all');
      if (scope === 'local') where.push(LOCAL); else if (scope === 'wild') where.push(WILD); else if (scope === 'net') where.push(`NOT ${LOCAL} AND NOT (${WILD})`);
      const rg = pick(p.range, ['well', 'reg', 'temp', 'all'], 'all');
      if (rg === 'well') where.push('l.port<1024'); else if (rg === 'reg') where.push('l.port>=1024 AND l.port<49152'); else if (rg === 'temp') where.push('l.port>=49152');
      if (p.proto === 'TCP' || p.proto === 'UDP') { where.push('l.proto=?'); args.push(p.proto); }
      if (p.program && p.program !== 'all') { if (p.program === 'unknown') where.push("(l.process IS NULL OR l.process='')"); else { where.push('l.process=?'); args.push(String(p.program).slice(0, 120)); } }
      search(p.q, ['l.proto', 'CAST(l.port AS CHAR)', 'l.process', 'l.bind_addr'], {}, where, args);
      const dir = dirOf(p.dir, 'ASC'); const sort = pick(p.sort, ['risk', 'port', 'program', 'seen', 'proto'], 'risk');
      const kind = `CASE WHEN ${WILD} THEN 0 WHEN ${LOCAL} THEN 2 ELSE 1 END`;
      const order = { risk: `l.approved ASC, ${kind} ASC, l.port ASC`, port: `l.port ${dir}, l.listener_id`, program: `COALESCE(NULLIF(l.process,''),'~') ${dir}, l.port`, seen: `l.first_seen ${dir}, l.listener_id`, proto: `l.proto ${dir}, l.port` }[sort];
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT l.listener_id, l.proto, l.bind_addr, l.port, l.process, l.approved, l.first_seen, l.last_seen FROM noc_listeners l ${W(where)} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n FROM noc_listeners l ${W(where)}`, args);
      const [[c]] = await pool.query('SELECT COUNT(*) AS n, COALESCE(SUM(approved=0),0) AS review, COALESCE(SUM(approved=1),0) AS approved FROM noc_listeners');
      const [programs] = await pool.query("SELECT COALESCE(NULLIF(process,''),'unknown') AS program, COUNT(*) AS n FROM noc_listeners GROUP BY program ORDER BY n DESC LIMIT 15");
      return { total: Number(t.n), all: Number(c.n), rows, facets: { counts: { review: Number(c.review), approved: Number(c.approved), all: Number(c.n) }, programs } };
    },

    /* ---- job queue ---- */
    async jobs(p) {
      const where = [], args = [];
      if (['queued', 'processing', 'done', 'failed'].includes(p.status)) { where.push('j.status=?'); args.push(p.status); }
      if (p.queue && p.queue !== 'all') { where.push('j.queue=?'); args.push(String(p.queue).slice(0, 40)); }
      search(p.q, ['j.queue', 'j.type', 'j.status', 'j.last_error'], { id: 'j.job_id' }, where, args);
      const dir = dirOf(p.dir); const sort = pick(p.sort, ['newest', 'priority', 'status', 'type', 'tries'], 'newest');
      const order = { newest: `j.job_id ${dir}`, priority: `j.priority ${dir}, j.job_id DESC`, status: `j.status ${dir}, j.job_id DESC`, type: `j.type ${dir}, j.job_id DESC`, tries: `j.attempts ${dir}, j.job_id DESC` }[sort];
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT j.job_id, j.queue, j.type, j.priority, j.status, j.attempts, j.max_attempts, j.run_after, j.last_error, j.created_at, j.finished_at FROM noc_jobs j ${W(where)} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n FROM noc_jobs j ${W(where)}`, args);
      const [[a]] = await pool.query('SELECT COUNT(*) AS n FROM noc_jobs');
      const [queues] = await pool.query('SELECT queue, COUNT(*) AS n FROM noc_jobs GROUP BY queue ORDER BY queue');
      const [lanes] = await pool.query("SELECT priority, COUNT(*) AS n FROM noc_jobs WHERE status IN ('queued','processing') GROUP BY priority");
      return { total: Number(t.n), all: Number(a.n), rows, facets: { queues, lanes } };
    },

    /* ---- error queue (dead letters) ---- */
    async errors(p) {
      const where = [], args = [];
      if (['unresolved', 'requeued', 'dismissed'].includes(p.status)) { where.push('x.status=?'); args.push(p.status); }
      search(p.q, ['x.queue', 'x.type', 'x.error_message', 'x.status'], { id: 'x.job_id' }, where, args);
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT x.error_id, x.job_id, x.queue, x.type, x.priority, x.error_message, x.attempts, x.status, x.failed_at FROM noc_error_queue x ${W(where)} ORDER BY FIELD(x.status,'unresolved','requeued','dismissed'), x.error_id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n FROM noc_error_queue x ${W(where)}`, args);
      const [[a]] = await pool.query('SELECT COUNT(*) AS n FROM noc_error_queue');
      return { total: Number(t.n), all: Number(a.n), rows, facets: {} };
    },

    /* ---- active connections (Traffic) ---- */
    async connections(p) {
      const where = [], args = [];
      const sc = pick(p.scope, ['suspicious', 'internet', 'local', 'all'], 'all');
      if (sc === 'suspicious') where.push('c.risky=1'); else if (sc === 'internet') where.push('c.risky=0 AND c.is_private=0'); else if (sc === 'local') where.push('c.risky=0 AND c.is_private=1');
      if (p.proto && p.proto !== 'all') { where.push('c.proto=?'); args.push(String(p.proto).slice(0, 10)); }
      search(p.q, ['c.proto', 'c.local_addr', 'CAST(c.local_port AS CHAR)', 'c.remote_addr', 'CAST(c.remote_port AS CHAR)', 'c.process', 'c.state'], {}, where, args);
      const dir = dirOf(p.dir); const sort = pick(p.sort, ['scope', 'process', 'remote', 'remoteport', 'localport', 'proto'], 'scope');
      const order = { scope: `c.risky ${dir}, c.is_private ASC, c.conn_id DESC`, process: `COALESCE(NULLIF(c.process,''),'~') ${dir}`, remote: `c.remote_addr ${dir}`, remoteport: `c.remote_port ${dir}`, localport: `c.local_port ${dir}`, proto: `c.proto ${dir}` }[sort];
      const { limit, offset } = page(p);
      const [rows] = await pool.query(`SELECT c.proto, c.local_addr, c.local_port, c.remote_addr, c.remote_port, c.state, c.process, c.is_private, c.risky FROM noc_connections c ${W(where)} ORDER BY ${order} LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const [[t]] = await pool.query(`SELECT COUNT(*) AS n FROM noc_connections c ${W(where)}`, args);
      const [[a]] = await pool.query('SELECT COUNT(*) AS n, COALESCE(SUM(risky=1),0) AS risky, COALESCE(SUM(risky=0 AND is_private=0),0) AS internet FROM noc_connections');
      const [protos] = await pool.query('SELECT proto, COUNT(*) AS n FROM noc_connections GROUP BY proto ORDER BY proto');
      return { total: Number(t.n), all: Number(a.n), rows, facets: { protos, risky: Number(a.risky), internet: Number(a.internet) } };
    },
  };

  router.get('/list/:kind', wrap(async (req, res) => {
    const fn = Object.prototype.hasOwnProperty.call(KINDS, req.params.kind) ? KINDS[req.params.kind] : null;
    if (!fn) return res.status(404).json({ error: 'Unknown list' });
    res.json(await fn(req.query || {}));
  }));
  return KINDS;
};
