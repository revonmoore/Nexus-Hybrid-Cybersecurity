// Spoken answers for the Digital Assistant, using Cartesia AI voices (https://cartesia.ai).
// The Cartesia API key lives only in .env (CARTESIA_API_KEY) and is never sent to the browser or written to logs.
// Only the voices chosen in .env are used (CARTESIA_VOICE_ZYRA for Zyra, CARTESIA_VOICE_ID for everyone else); the browser never sends a voice id.
// Protections: fixed upstream address and fixed parameters (not an open proxy), text length limit, per-visitor rate
// limiting, and a monthly character budget that keeps the free plan (20,000 credits, about 1 credit per character) from running out.
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

const BASE = String(process.env.CARTESIA_API_URL || 'https://api.cartesia.ai').replace(/\/+$/, '');
const VERSION = '2026-08-14';
const MODEL = String(process.env.CARTESIA_MODEL || 'sonic-3.6');
const BUDGET = Math.max(0, Number(process.env.CARTESIA_MONTHLY_CHARS || 15000));   // leaves headroom under the 20,000 free credits
const MAX_TEXT = 400;
const USAGE_FILE = path.resolve(__dirname, '.tts-usage.json');

const monthKey = () => new Date().toISOString().slice(0, 7);
function loadUsage() {
  try { const u = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')); if (u && u.month === monthKey() && Number.isFinite(u.chars)) return u; } catch { /* first run */ }
  return { month: monthKey(), chars: 0 };
}
const cleanText = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

module.exports = function ttsRoutes({ rateLimit }) {
  const router = express.Router();
  let usage = loadUsage();
    const key = () => String(process.env.CARTESIA_API_KEY || '').trim();
  const headers = () => ({ Authorization: 'Bearer ' + key(), 'Cartesia-Version': VERSION });
  const rollMonth = () => { if (usage.month !== monthKey()) usage = { month: monthKey(), chars: 0 }; };
  const save = () => { try { fs.writeFileSync(USAGE_FILE, JSON.stringify(usage)); } catch { /* best effort */ } };

  const ID_OK = /^[0-9a-fA-F-]{20,60}$/;
  const voiceFor = (who) => {
    const dflt = String(process.env.CARTESIA_VOICE_ID || '').trim(), zyra = String(process.env.CARTESIA_VOICE_ZYRA || '').trim();
    const v = who === 'zyra' && ID_OK.test(zyra) ? zyra : dflt;
    return ID_OK.test(v) ? v : '';
  };

  router.get('/status', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }), (_req, res) => {
    rollMonth();
    const on = !!key() && BUDGET > 0 && !!(voiceFor('zyra') || voiceFor('x'));
    res.json({ enabled: on, remaining: on ? Math.max(0, BUDGET - usage.chars) : 0 });
  });

  router.post('/speak', rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many voice requests. Wait a moment.' } }), async (req, res) => {
    if (!key()) return res.status(503).json({ error: 'not-configured' });
    const text = cleanText(req.body && req.body.text).slice(0, MAX_TEXT);
    const voiceId = voiceFor(String((req.body && req.body.who) || ''));
    if (!voiceId) return res.status(503).json({ error: 'not-configured' });
    if (!text) return res.status(400).json({ error: 'Text required' });
    rollMonth();
    if (usage.chars + text.length > BUDGET) return res.status(429).json({ error: 'budget', remaining: Math.max(0, BUDGET - usage.chars) });
    try {
      const r = await fetch(BASE + '/tts/bytes', {
        method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ model_id: MODEL, transcript: text, voice: { mode: 'id', id: voiceId }, language: 'en', output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 } }),
      });
      if (!r.ok) return res.status(502).json({ error: 'provider', status: r.status });
      const buf = Buffer.from(await r.arrayBuffer());
      usage.chars += text.length; save();
      res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Voice-Remaining': String(Math.max(0, BUDGET - usage.chars)) });
      res.send(buf);
    } catch { res.status(502).json({ error: 'provider' }); }
  });

  return router;
};
