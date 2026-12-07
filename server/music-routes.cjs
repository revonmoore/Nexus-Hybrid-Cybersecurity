// Music search for the site's mini player. The browser asks this server for songs; the server asks YouTube.
// The YouTube API key lives only in .env (YOUTUBE_API_KEY) and is never sent to the browser or written to logs.
// Protections: a fixed upstream address and fixed parameters (so this is not an open proxy), input cleaning,
// per-visitor rate limiting, a short cache, and a daily cap that keeps the free YouTube quota from running out.
const express = require('express');

const API = 'https://www.googleapis.com/youtube/v3/search';
const VIDEOS_API = 'https://www.googleapis.com/youtube/v3/videos';   // used to check each result can really be played inside another website (costs 1 unit)
const TTL_MS = 15 * 60 * 1000;
const MAX_CACHE = 200;

const clean = (v) => String(Array.isArray(v) ? v[0] : v || '')
  .normalize('NFKC')
  .replace(/[^\p{L}\p{N} .,'!&+:\-]/gu, ' ')   // letters, numbers and a few punctuation marks used in names
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 80);

const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/[\u0000-\u001f\u007f]/g, ' ');

module.exports = function musicRoutes({ rateLimit }) {
  const router = express.Router();
  const cache = new Map();
  let day = new Date().toISOString().slice(0, 10);
  let used = 0;
  const REGION = String(process.env.MUSIC_REGION || 'US').toUpperCase().slice(0, 2);   // songs blocked in this country are hidden
  const DAILY = Math.max(1, Number(process.env.MUSIC_DAILY_LIMIT || 90));   // each search costs 100 of YouTube's 10,000 free daily units

  router.get('/search',
    rateLimit({ windowMs: 60000, limit: 12, standardHeaders: true, legacyHeaders: false }),
    async (req, res) => {
      const q = clean(req.query.q);
      if (q.length < 2) return res.status(400).json({ error: 'Type at least two characters.' });
      const key = process.env.YOUTUBE_API_KEY || '';
      if (key.length < 20) return res.status(503).json({ code: 'not-configured', error: 'Music search is not set up on this server yet.' });

      const hit = cache.get(q.toLowerCase());
      if (hit && Date.now() - hit.t < TTL_MS) { res.set('Cache-Control', 'private, max-age=300'); return res.json({ results: hit.results, cached: true }); }

      const today = new Date().toISOString().slice(0, 10);
      if (today !== day) { day = today; used = 0; }
      if (used >= DAILY) return res.status(429).json({ code: 'limit', error: "Today's search limit has been reached. You can still paste a YouTube link." });
      used++;

      try {
        const params = new URLSearchParams({
          part: 'snippet', type: 'video', videoEmbeddable: 'true', videoSyndicated: 'true', videoCategoryId: '10',
          maxResults: '25', safeSearch: 'moderate', q, key,
        });
        const r = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(7000) });
        if (!r.ok) {
          console.warn('Music search: YouTube answered with status', r.status);        // status only: never the URL (it holds the key)
          const quota = r.status === 403 || r.status === 429;
          return res.status(quota ? 429 : 502).json({ code: quota ? 'limit' : 'upstream', error: quota ? "YouTube's search limit has been reached for today. You can still paste a link." : 'YouTube search is unavailable right now.' });
        }
        const data = await r.json();
        let results = (Array.isArray(data.items) ? data.items : [])
          .map((it) => ({ id: it?.id?.videoId, title: decode(it?.snippet?.title).slice(0, 120), channel: decode(it?.snippet?.channelTitle).slice(0, 80) }))
          .filter((x) => typeof x.id === 'string' && /^[\w-]{11}$/.test(x.id))
          .map((x) => ({ ...x, thumb: `https://i.ytimg.com/vi/${x.id}/mqdefault.jpg` }));
        // Keep only songs YouTube will actually play inside another website: embedding allowed, public, not age-restricted, not blocked here.
        // If this check cannot run, the unfiltered list is used (the player still handles a blocked song gracefully).
        try {
          if (results.length) {
            const vp = new URLSearchParams({ part: 'status,contentDetails', id: results.map((x) => x.id).join(','), maxResults: '50', key });
            const vr = await fetch(`${VIDEOS_API}?${vp}`, { signal: AbortSignal.timeout(7000) });
            if (vr.ok) {
              const vd = await vr.json();
              const ok = new Set();
              for (const v of Array.isArray(vd.items) ? vd.items : []) {
                const st = v.status || {}, cd = v.contentDetails || {}, rr = cd.regionRestriction || {};
                if (st.embeddable !== true || st.privacyStatus !== 'public') continue;
                if (cd.contentRating && cd.contentRating.ytRating === 'ytAgeRestricted') continue;
                if (Array.isArray(rr.blocked) && rr.blocked.includes(REGION)) continue;
                if (Array.isArray(rr.allowed) && !rr.allowed.includes(REGION)) continue;
                ok.add(v.id);
              }
              results = results.filter((x) => ok.has(x.id));
            }
          }
        } catch { /* keep the unfiltered list */ }
        results = results.slice(0, 15);
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
        cache.set(q.toLowerCase(), { t: Date.now(), results });
        res.set('Cache-Control', 'private, max-age=300');
        res.json({ results });
      } catch (e) {
        console.warn('Music search failed:', e && e.name === 'TimeoutError' ? 'timeout' : 'network error');
        res.status(502).json({ code: 'upstream', error: 'YouTube search is unavailable right now.' });
      }
    });

  return router;
};
