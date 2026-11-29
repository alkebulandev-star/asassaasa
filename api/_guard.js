/* Shared protections for the Vercel functions (chat, tts, stt).
   Files starting with "_" in api/ are not turned into routes by Vercel.

   IMPORTANT — limits of serverless: each Vercel instance keeps its own counters in memory and
   forgets them on a cold start, so these rate limits slow abuse down but are not a hard ceiling.
   The hard ceiling must be set outside the code:
     1. Claude Console → your key/workspace → monthly SPEND LIMIT (most important).
     2. Spitch dashboard → usage limit, if offered.
     3. Vercel → Firewall → a rate-limit rule on /api/* (if your plan has it). */

const DEFAULT_LIMITS = {
  chat: [15, 10 * 60e3],        // per IP per instance
  chatDay: [120, 24 * 3600e3],
  chatGlobalDay: [1500, 24 * 3600e3], // whole instance per day
  tts: [40, 10 * 60e3],
  stt: [20, 10 * 60e3]
};
const envLimit = (name, def) => {
  const m = /^(\d+)\/(\d+)$/.exec(process.env[name] || '');
  return m ? [+m[1], +m[2] * 1000] : def;
};
const LIMITS = {
  chat: envLimit('RL_CHAT', DEFAULT_LIMITS.chat),
  chatDay: envLimit('RL_CHAT_DAY', DEFAULT_LIMITS.chatDay),
  chatGlobalDay: envLimit('RL_CHAT_GLOBAL_DAY', DEFAULT_LIMITS.chatGlobalDay),
  tts: envLimit('RL_TTS', DEFAULT_LIMITS.tts),
  stt: envLimit('RL_STT', DEFAULT_LIMITS.stt)
};

const RL = new Map();
function hit(key, [max, win], countIt = true) {
  const now = Date.now();
  const a = (RL.get(key) || []).filter((t) => t > now - win);
  if (a.length >= max) { RL.set(key, a); return Math.max(1, Math.ceil((a[0] + win - now) / 1000)); }
  if (countIt) a.push(now);
  RL.set(key, a);
  if (RL.size > 50000) { let n = 5000; for (const k of RL.keys()) { RL.delete(k); if (--n <= 0) break; } }
  return 0;
}

// Vercel sets x-real-ip / x-forwarded-for itself from the real connection (clients can't spoof them there).
function clientIp(req) {
  let ip = String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'unknown').trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip.includes(':')) ip = ip.split(':').slice(0, 4).join(':') + '::/64';
  return ip;
}

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
// Browsers always send Origin on these POSTs. A different site's page → refused, so other sites
// can't spend our credit through visitors' browsers.
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // non-browser tools: rate limits + spend limit still apply
  if (ALLOWED_ORIGINS.includes(o)) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}

function securityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

/* Run all checks. Returns true when the request may continue; otherwise it has already answered. */
function guard(req, res, kind) {
  securityHeaders(res);
  if (req.method !== 'POST') { res.status(405).json({ error: 'method' }); return false; }
  if (!originOk(req)) { res.status(403).json({ error: 'origin' }); return false; }
  const ip = clientIp(req);
  let wait = 0;
  if (kind === 'chat') {
    wait = hit('chatg', LIMITS.chatGlobalDay, false) || hit('chat:' + ip, LIMITS.chat) || hit('chatd:' + ip, LIMITS.chatDay);
    if (!wait) hit('chatg', LIMITS.chatGlobalDay);
  } else wait = hit(kind + ':' + ip, LIMITS[kind]);
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.', retryAfter: wait });
    return false;
  }
  return true;
}

/* Read the raw body with a hard size cap. Resolves to a Buffer, or null when too big. */
function readRaw(req, limit) {
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.length > limit ? null : req.body);
  if (typeof req.body === 'string') return Promise.resolve(req.body.length > limit ? null : Buffer.from(req.body));
  if (req.body && typeof req.body === 'object') {
    const s = JSON.stringify(req.body);
    return Promise.resolve(s.length > limit ? null : Buffer.from(s));
  }
  return new Promise((resolve) => {
    const chunks = []; let size = 0, done = false;
    req.on('data', (c) => { if (done) return; size += c.length; if (size > limit) { done = true; resolve(null); } else chunks.push(c); });
    req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
    req.on('error', () => { if (!done) { done = true; resolve(null); } });
  });
}
async function readJson(req, limit) {
  const buf = await readRaw(req, limit);
  if (buf === null) return { tooBig: true };
  try { const v = JSON.parse(buf.toString('utf8') || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
}

function fetchTimeout(url, opts, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 20000);
  return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
}

module.exports = { guard, readRaw, readJson, fetchTimeout, clientIp, _RL: RL };
