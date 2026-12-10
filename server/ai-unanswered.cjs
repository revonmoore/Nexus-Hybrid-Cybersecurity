// Questions NEXUS AI could not answer from its own notes. Used to decide which topics to add next.
// Stores only the cleaned question text, the page it was asked on and a count. No account, IP address or session is kept.
//   POST  /api/ai/unanswered        (anyone, rate limited)   record a question
//   GET   /api/ai/unanswered        (SuperAdmin, SecurityAnalyst)   most asked first
//   PATCH /api/ai/unanswered/:id    (SuperAdmin, SecurityAnalyst)   mark as added or ignored
const crypto = require('crypto');

module.exports = function registerUnanswered({ app, pool, requireAuth, roles, rateLimit, safe, asyncRoute, error }) {
  let ready = null;
  const ensure = () => (ready ??= pool.query(
    "CREATE TABLE IF NOT EXISTS nexus_hybrid_ai_unanswered (" +
    "id INT AUTO_INCREMENT PRIMARY KEY, q_key CHAR(40) NOT NULL UNIQUE, question VARCHAR(200) NOT NULL, page VARCHAR(30) NULL, " +
    "times INT NOT NULL DEFAULT 1, first_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, " +
    "status ENUM('new','added','ignored') NOT NULL DEFAULT 'new', KEY idx_status_times (status, times)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
  ).catch((e) => { ready = null; throw e; }));

  // Remove anything that could identify a person, then keep only plain words
  const clean = (q) => String(q || '')
    .toLowerCase()
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ' ')
    .replace(/\b[\da-f:]{15,}\b/g, ' ')
    .replace(/\d{5,}/g, ' ')
    .replace(/[^a-z0-9\s'?+#.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);

  app.post('/api/ai/unanswered', rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false }), asyncRoute(async (req, res) => {
    const q = clean(req.body?.question);
    if (q.length < 6 || q.split(' ').length < 2) return res.json({ ok: true, stored: false });
    await ensure();
    const key = crypto.createHash('sha1').update(q).digest('hex');
    await pool.execute(
      'INSERT INTO nexus_hybrid_ai_unanswered (q_key, question, page) VALUES (?,?,?) ON DUPLICATE KEY UPDATE times = times + 1, last_seen = NOW()',
      [key, q, safe(req.body?.page, 30).replace(/[^a-z0-9_-]/gi, '') || null]
    );
    res.json({ ok: true, stored: true });
  }));

  app.get('/api/ai/unanswered', requireAuth, roles('SuperAdmin', 'SecurityAnalyst'), asyncRoute(async (req, res) => {
    await ensure();
    const status = ['new', 'added', 'ignored'].includes(req.query.status) ? req.query.status : 'new';
    const [rows] = await pool.query(
      'SELECT id, question, page, times, first_seen, last_seen, status FROM nexus_hybrid_ai_unanswered WHERE status = ? ORDER BY times DESC, last_seen DESC LIMIT 50',
      [status]
    );
    res.json({ rows });
  }));

  app.patch('/api/ai/unanswered/:id', requireAuth, roles('SuperAdmin', 'SecurityAnalyst'), asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return error(res, 'Invalid ID');
    const status = req.body?.status;
    if (!['new', 'added', 'ignored'].includes(status)) return error(res, 'Invalid status');
    await ensure();
    await pool.execute('UPDATE nexus_hybrid_ai_unanswered SET status = ? WHERE id = ?', [status, id]);
    res.json({ ok: true });
  }));
};
