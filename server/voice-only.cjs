// A small server that does only one job: the Zyra, David and Revon voices (/api/tts).
// It is what you host online so the GitHub Pages site can speak. It needs no database.
// Keys come from environment variables set on the host (see render.yaml); they are never in the website code.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const app = express();
app.set('trust proxy', 1);                       // hosts such as Render sit behind one proxy; this keeps the per-visitor limit per visitor
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// Only your website may call it from a browser. ALLOWED_ORIGINS is a comma-separated list; the default is your GitHub Pages site.
const ORIGINS = String(process.env.ALLOWED_ORIGINS || 'https://revonmoore.github.io,http://127.0.0.1:5174,http://localhost:5174').split(',').map((s) => s.trim()).filter(Boolean);
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && ORIGINS.includes(o)) {
    res.set({ 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Expose-Headers': 'X-Voice-Remaining', 'Access-Control-Max-Age': '600' });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(o && ORIGINS.includes(o) ? 204 : 403);
  next();
});

app.get('/', (_req, res) => res.type('text').send('NEXUS voice server is running.'));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api/tts', require('./tts-routes.cjs')({ rateLimit }));
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

const port = Number(process.env.PORT || 3002);
app.listen(port, () => console.log('NEXUS voice server listening on port ' + port));
