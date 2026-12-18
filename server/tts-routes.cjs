// Spoken answers for the Digital Assistant, using Cartesia AI voices (https://cartesia.ai).
// The Cartesia API key lives only in .env (CARTESIA_API_KEY) and is never sent to the browser or written to logs.
// Only the voices chosen in .env are used (CARTESIA_VOICE_ZYRA for Zyra, CARTESIA_VOICE_ID for everyone else); the browser never sends a voice id.
// The site owner's own cloned voice (ElevenLabs) is optional: ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID, used when the visitor picks "My cloned voice".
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
const EL_BASE = String(process.env.ELEVENLABS_API_URL || 'https://api.elevenlabs.io').replace(/\/+$/, '');
const EL_MODEL = String(process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2');
// Revon's cloned voice speaks a little slower than the default so long answers sound like a person talking (0.7 to 1.2, 1 is normal).
const EL_SPEED = Math.min(1.2, Math.max(0.7, Number(process.env.ELEVENLABS_SPEED) || 0.9));
const EL_BUDGET = Math.max(0, Number(process.env.ELEVENLABS_MONTHLY_CHARS || 20000));
const USAGE_FILE = process.env.TTS_USAGE_FILE ? path.resolve(process.env.TTS_USAGE_FILE) : path.resolve(__dirname, '.tts-usage.json');

const monthKey = () => new Date().toISOString().slice(0, 7);
function loadUsage() {
  try { const u = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')); if (u && u.month === monthKey() && Number.isFinite(u.chars)) return { month: u.month, chars: u.chars, mine: Number.isFinite(u.mine) ? u.mine : 0 }; } catch { /* first run */ }
  return { month: monthKey(), chars: 0, mine: 0 };
}
const cleanText = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

module.exports = function ttsRoutes({ rateLimit }) {
  const router = express.Router();
  let usage = loadUsage();
    const key = () => String(process.env.CARTESIA_API_KEY || '').trim();
  const headers = () => ({ Authorization: 'Bearer ' + key(), 'Cartesia-Version': VERSION });
  const rollMonth = () => { if (usage.month !== monthKey()) usage = { month: monthKey(), chars: 0, mine: 0 }; };
  const save = () => { try { fs.writeFileSync(USAGE_FILE, JSON.stringify(usage)); } catch { /* best effort */ } };

  const ID_OK = /^[0-9a-fA-F-]{20,60}$/;
  const voiceFor = (who) => {
    const dflt = String(process.env.CARTESIA_VOICE_ID || '').trim(), zyra = String(process.env.CARTESIA_VOICE_ZYRA || '').trim(), david = String(process.env.CARTESIA_VOICE_DAVID || '').trim();
    if (who === 'david') return ID_OK.test(david) ? david : '';
    const v = who === 'zyra' && ID_OK.test(zyra) ? zyra : dflt;
    return ID_OK.test(v) ? v : '';
  };

  const elKey = () => String(process.env.ELEVENLABS_API_KEY || '').trim();
  const elVoice = () => { const v = String(process.env.ELEVENLABS_VOICE_ID || '').trim(); return /^[A-Za-z0-9]{15,40}$/.test(v) ? v : ''; };
  const mineOn = () => !!elKey() && !!elVoice() && EL_BUDGET > 0;

  router.get('/status', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }), (_req, res) => {
    rollMonth();
    const on = !!key() && BUDGET > 0 && !!(voiceFor('zyra') || voiceFor('x') || voiceFor('david'));
    res.json({ enabled: on, david: on && !!voiceFor('david'), zyra: on && !!(voiceFor('zyra') && String(process.env.CARTESIA_VOICE_ZYRA || '').trim()), remaining: on ? Math.max(0, BUDGET - usage.chars) : 0, mine: mineOn(), mineRemaining: mineOn() ? Math.max(0, EL_BUDGET - usage.mine) : 0 });
  });

  router.post('/speak', rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many voice requests. Wait a moment.' } }), async (req, res) => {
    const who = String((req.body && req.body.who) || '');
    const text = cleanText(req.body && req.body.text).slice(0, MAX_TEXT);
    if (who === 'me') {                                                // the owner's cloned voice (ElevenLabs)
      if (!mineOn()) return res.status(503).json({ error: 'not-configured' });
      if (!text) return res.status(400).json({ error: 'Text required' });
      rollMonth();
      if (usage.mine + text.length > EL_BUDGET) return res.status(429).json({ error: 'budget', remaining: Math.max(0, EL_BUDGET - usage.mine) });
      try {
        const r = await fetch(EL_BASE + '/v1/text-to-speech/' + encodeURIComponent(elVoice()) + '?output_format=mp3_44100_128', {
          method: 'POST', headers: { 'xi-api-key': elKey(), 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, signal: AbortSignal.timeout(25000),
          body: JSON.stringify({ text, model_id: EL_MODEL, voice_settings: { stability: 0.6, similarity_boost: 0.8, style: 0, use_speaker_boost: true, speed: EL_SPEED } }),
        });
        if (!r.ok) return res.status(502).json({ error: 'provider', status: r.status });
        const buf = Buffer.from(await r.arrayBuffer());
        usage.mine += text.length; save();
        res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'X-Voice-Remaining': String(Math.max(0, EL_BUDGET - usage.mine)) });
        return res.send(buf);
      } catch { return res.status(502).json({ error: 'provider' }); }
    }
    if (!key()) return res.status(503).json({ error: 'not-configured' });
    const voiceId = voiceFor(who);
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
