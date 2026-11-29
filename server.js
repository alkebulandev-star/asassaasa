/* Minimal static file server for the Nestling PWA. Serves this directory only. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 5050;

/* Load .env.local (KEY=VALUE per line) into process.env without overwriting real env vars. */
try {
  const envFile = path.join(ROOT, '.env.local');
  if (fs.existsSync(envFile) && process.env.NESTLING_NO_ENV_FILE !== '1') { // tests set NESTLING_NO_ENV_FILE=1 so real keys are never used
    fs.readFileSync(envFile, 'utf8').split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    });
  }
} catch (e) {}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

/* ---- Mama's Help AI proxy: keeps the API key server-side; client never sees it.
   Put ANTHROPIC_API_KEY in .env.local (never in js/ — anything there is public).
   Model: NESTLING_MODEL, default claude-opus-5-5. claude-sonnet-5-5 / claude-haiku-5-5
   are cheaper for high-volume warm Q&A. ---- */
const CLAUDE_MODEL = process.env.NESTLING_MODEL || 'claude-opus-5-5';
// ANTHROPIC_BASE_URL only exists so the test suite can point at a fake Claude; leave unset in real use.
const CLAUDE_URL = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '') + '/v1/messages';
const { SYSTEM_PROMPT, systemFor, cleanMessages, REFUSAL_REPLY } = require('./api/_prompt.js'); // one shared, clinician-reviewed copy

function handleChat(req, res) {
  let body = '';
  let big = false;
  req.on('data', (c) => { body += c; if (body.length > 64000) { big = true; rejectTooBig(req, res); } });
  req.on('end', async () => {
    if (big) return;
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const key = process.env.ANTHROPIC_API_KEY || process.env.NESTLING_AI_KEY;
    if (!key) { send(503, { error: 'no-key' }); return; }
    let parsed; try { parsed = JSON.parse(body || '{}'); } catch (e) { send(400, { error: 'bad-json' }); return; }
    const msgs = cleanMessages(parsed.messages);
    if (!msgs) { send(400, { error: 'no-messages' }); return; }
    const system = systemFor(parsed.lang);
    try {
      const r = await fetchTimeout(CLAUDE_URL, {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 600, system, messages: msgs })
      }, 45000);
      if (!r.ok) { console.error('claude api', r.status, (await r.text().catch(() => '')).slice(0, 300)); send(502, { error: 'api' }); return; }
      const data = await r.json();
      if (data.stop_reason === 'refusal') { send(200, { reply: REFUSAL_REPLY }); return; }
      const reply = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      send(200, { reply: reply || 'I’m here, Mama. Could you say that again?' });
    } catch (e) { send(502, { error: 'network' }); }
  });
}

/* ---- Voice: Spitch text-to-speech proxy. Real Nigerian voices for all five app
   languages (English, Pidgin, Hausa, Yoruba, Igbo). Keeps SPITCH_API_KEY server-side;
   returns audio/mpeg bytes, or 503 when no key is set (the client then falls back to the
   phone's built-in voice). Mirrors the proven Lesson Teacher proxy: Yoruba tone-marking
   via Spitch's /diacritics, and Hausa hooked-letter normalization for the speech engine.
   Female voices per language; each overridable via SPITCH_VOICE_<LANG>. ---- */
const SPITCH_VOICES = {
  en: process.env.SPITCH_VOICE_EN || 'lucy',
  yo: process.env.SPITCH_VOICE_YO || 'sade',
  ha: process.env.SPITCH_VOICE_HA || 'amina',
  ig: process.env.SPITCH_VOICE_IG || 'ngozi',
  pcm: process.env.SPITCH_VOICE_PCM || 'ufoma'
};
const SPITCH_LANGS = { en: 1, yo: 1, ha: 1, ig: 1, pcm: 1 };
// Spitch /speech accepts en/yo/ha/ig but NOT "pcm" — Nigerian Pidgin is spoken by a
// Pidgin-accented voice (e.g. ufoma) under language "en". Map app lang -> Spitch lang code.
const SPITCH_CODE = { en: 'en', yo: 'yo', ha: 'ha', ig: 'ig', pcm: 'en' };

// Body too big: answer 413 (so the phone gets a clear error, not a dropped connection) and stop reading.
function rejectTooBig(req, res) {
  if (res.headersSent) return;
  req.removeAllListeners('data'); req.resume();
  res.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' });
  res.end('{"error":"too-big"}');
}
function fetchTimeout(url, opts, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 20000);
  return fetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(() => clearTimeout(t));
}
function normalizeForSpeech(text, lang) {
  let s = String(text || '');
  if (lang === 'ha') {
    s = s.replace(/ƙ/g, 'k').replace(/Ƙ/g, 'K').replace(/ƴ/g, 'y').replace(/Ƴ/g, 'Y')
         .replace(/ɗ/g, 'd').replace(/Ɗ/g, 'D').replace(/ɓ/g, 'b').replace(/Ɓ/g, 'B');
  }
  return s.replace(/\s+/g, ' ').trim();
}
async function spitchDiacritize(base, key, text) {
  try {
    const r = await fetchTimeout(base + '/diacritics', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ text, language: 'yo' })
    }, 12000);
    if (r.ok) { const j = await r.json().catch(() => null); if (j && j.text) return j.text; }
  } catch (e) {}
  return text; // already-toned text or a hiccup → speak what we have
}
function handleTts(req, res) {
  let body = '';
  let big = false;
  req.on('data', (c) => { body += c; if (body.length > 60000) { big = true; rejectTooBig(req, res); } });
  req.on('end', async () => {
    if (big) return;
    const sendJson = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const key = process.env.SPITCH_API_KEY;
    if (!key) { sendJson(503, { error: 'no-key', provider: 'spitch' }); return; } // client falls back to browser voice
    let p; try { p = JSON.parse(body || '{}'); } catch (e) { sendJson(400, { error: 'bad-json' }); return; }
    const text = (p.text || '').toString().slice(0, 1200);
    if (!text) { sendJson(400, { error: 'no-text' }); return; }
    let lang = (p.lang || p.language || 'en').toString().toLowerCase();
    if (!SPITCH_LANGS[lang]) lang = 'en';
    const voice = Object.values(SPITCH_VOICES).includes(p.voice) ? p.voice : (SPITCH_VOICES[lang] || SPITCH_VOICES.en); // only our own voices
    const base = (process.env.SPITCH_BASE_URL || 'https://api.spitch.app/v1').replace(/\/+$/, '');
    const apiLang = SPITCH_CODE[lang] || 'en';
    let speakText = normalizeForSpeech(text, lang);
    if (lang === 'yo') speakText = normalizeForSpeech(await spitchDiacritize(base, key, speakText), lang);
    const RETRY = new Set([408, 429, 500, 502, 503, 504]);
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const up = await fetchTimeout(base + '/speech', {
          method: 'POST',
          headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({ text: speakText, language: apiLang, voice })
        }, 45000);
        if (up.ok) {
          const ct = up.headers.get('content-type') || 'audio/mpeg';
          const buf = Buffer.from(await up.arrayBuffer());
          res.writeHead(200, { 'Content-Type': ct.indexOf('audio') > -1 ? ct : 'audio/mpeg', 'Cache-Control': 'no-store' });
          res.end(buf); return;
        }
        if (!RETRY.has(up.status) || attempt === 3) { sendJson(502, { error: 'spitch', status: up.status }); return; }
      } catch (e) {
        if (attempt === 3) { sendJson(502, { error: 'spitch-network' }); return; }
      }
      await new Promise((r2) => setTimeout(r2, 400 * attempt));
    }
    sendJson(502, { error: 'spitch-exhausted' });
  });
}

/* ---- Voice in: Spitch speech-to-text. The client records audio (MediaRecorder) and
   POSTs the raw bytes with ?lang=; we forward as multipart to Spitch /transcriptions and
   return {text}. 503 when no key. NOTE: browsers record webm (Android) or mp4 (iOS); if
   Spitch rejects those, a server-side transcode to wav/mp3 would be needed. ---- */
function handleStt(req, res) {
  const chunks = []; let size = 0;
  let big = false;
  req.on('data', (c) => { chunks.push(c); size += c.length; if (size > 8 * 1024 * 1024) { big = true; rejectTooBig(req, res); } });
  req.on('end', async () => {
    if (big) return;
    const sendJson = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const key = process.env.SPITCH_API_KEY;
    if (!key) { sendJson(503, { error: 'no-key', provider: 'spitch' }); return; }
    const buf = Buffer.concat(chunks);
    if (!buf.length) { sendJson(400, { error: 'no-audio' }); return; }
    let lang = (require('url').parse(req.url, true).query.lang || 'en').toString().toLowerCase();
    if (!SPITCH_LANGS[lang]) lang = 'en';
    const apiLang = SPITCH_CODE[lang] || 'en';
    const mime = /^audio\/[a-z0-9.+-]+$/i.test(req.headers['content-type'] || '') ? req.headers['content-type'] : 'audio/webm';
    const ext = (mime.indexOf('mp4') > -1 || mime.indexOf('m4a') > -1) ? 'm4a' : mime.indexOf('wav') > -1 ? 'wav' : mime.indexOf('mpeg') > -1 ? 'mp3' : 'webm';
    const base = (process.env.SPITCH_BASE_URL || 'https://api.spitch.app/v1').replace(/\/+$/, '');
    try {
      const fd = new FormData();
      fd.append('content', new Blob([buf], { type: mime }), 'audio.' + ext);
      fd.append('language', apiLang);
      const up = await fetchTimeout(base + '/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: fd }, 45000);
      if (!up.ok) { const d = await up.text().catch(() => ''); console.error('spitch stt', up.status, d.slice(0, 200)); sendJson(502, { error: 'spitch' }); return; }
      const j = await up.json().catch(() => null);
      const text = ((j && (j.text || j.transcript || (j.data && j.data.text))) || '').toString().trim();
      sendJson(200, { text });
    } catch (e) { console.error('spitch stt network', String(e).slice(0, 200)); sendJson(502, { error: 'spitch-network' }); }
  });
}

/* ---- Local database (SQLite, built into Node 22.5+; no npm install needed) ----
   One file holds everything: accounts, sessions and one health record per account.
   Default location: .data/nestling.db (a dotfolder, so the static server never serves it).
   Moving to a VPS later = copy this file there and set NESTLING_DB if you want another path. */
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const DB_PATH = process.env.NESTLING_DB || path.join(ROOT, '.data', 'nestling.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const sql = new DatabaseSync(DB_PATH);
try { fs.chmodSync(path.dirname(DB_PATH), 0o700); fs.chmodSync(DB_PATH, 0o600); } catch (e) {} // only this user can read health records
sql.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pw_salt     TEXT NOT NULL,
    pw_hash     TEXT NOT NULL,
    created_at  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS health_records (
    user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    baby_name   TEXT,
    data        TEXT NOT NULL DEFAULT '{}',
    updated_at  INTEGER NOT NULL
  );
`);
const SESSION_MS = 1000 * 60 * 60 * 24 * 90; // stay signed in for 90 days
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
// async so one sign-in doesn't freeze the server for everyone else
const hashPw = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, (e, k) => (e ? no(e) : ok(k.toString('hex')))));
const publicUser = (u) => ({ id: u.id, email: u.email });
const DUMMY_SALT = crypto.randomBytes(16).toString('hex');

const purgeSessions = () => { try { sql.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()); } catch (e) {} };
purgeSessions(); setInterval(purgeSessions, 60 * 60 * 1000).unref();

function newSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sql.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now, now + SESSION_MS);
  return token;
}
function authUser(req) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const row = sql.prepare('SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').get(sha256(m[1]));
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}
function readBody(req, limit, cb) {
  const chunks = []; let size = 0, tooBig = false;
  req.on('data', (c) => { size += c.length; if (size > limit) { tooBig = true; req.removeAllListeners('data'); req.resume(); } else chunks.push(c); });
  req.on('end', () => { if (tooBig) return cb('too-big'); try { cb(null, JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { cb('bad-json'); } });
}

function handleDb(req, res, route) {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const M = req.method;
  try {
    // ---- auth ----
    if (M === 'POST' && (route === '/api/auth/signup' || route === '/api/auth/signin')) {
      return readBody(req, 10000, async (err, b) => {
        if (err) return send(400, { error: err });
        try {
        const email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(400, { error: 'Please enter a valid email.' });
        if (pw.length > 200) return send(400, { error: 'Password is too long.' });
        if (route === '/api/auth/signup') {
          if (pw.length < 8) return send(400, { error: 'Password must be at least 8 characters.' });
          if (sql.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return send(409, { error: 'User already registered' });
          const id = crypto.randomUUID(), salt = crypto.randomBytes(16).toString('hex');
          sql.prepare('INSERT INTO users (id, email, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(id, email, salt, await hashPw(pw, salt), Date.now());
          return send(200, { user: { id, email }, token: newSession(id) });
        }
        // Wrong-password limits: 5 per email from one phone/IP locks that pair; a higher per-email cap across
        // all IPs stops spread-out guessing, without letting one stranger lock a mother out with 5 tries.
        const ip = clientIp(req), lockKey = 'fail:' + email + '|' + ip, allKey = 'failall:' + email;
        const wait = limitedPeek(lockKey, LIMITS.signinFailsPerEmail) || limitedPeek(allKey, LIMITS.signinFailsPerEmailTotal);
        if (wait) return tooMany(res, wait);
        const u = sql.prepare('SELECT * FROM users WHERE email = ?').get(email);
        // hash even when the email doesn't exist, so response time doesn't reveal which emails have accounts
        const h = await hashPw(pw, u ? u.pw_salt : DUMMY_SALT);
        const ok = !!u && crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.pw_hash, 'hex'));
        if (!ok) { limited(lockKey, LIMITS.signinFailsPerEmail); limited(allKey, LIMITS.signinFailsPerEmailTotal); return send(401, { error: 'Invalid login credentials' }); }
        RL.delete(lockKey);
        return send(200, { user: publicUser(u), token: newSession(u.id) });
        } catch (e) { console.error('auth error', e && e.message); return send(500, { error: 'server-error' }); }
      });
    }
    const user = authUser(req);
    if (!user) return send(401, { error: 'not-signed-in' });
    if (M === 'GET' && route === '/api/auth/me') return send(200, { user: publicUser(user) });
    // Delete account + health record for good (Nigeria Data Protection Act: right to erasure). Needs the password.
    if (M === 'POST' && route === '/api/auth/delete') {
      return readBody(req, 10000, async (err, b) => {
        if (err) return send(400, { error: err });
        try {
          const u = sql.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
          const h = await hashPw(String(b.password || ''), u.pw_salt);
          if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.pw_hash, 'hex'))) return send(401, { error: 'Invalid login credentials' });
          sql.prepare('DELETE FROM users WHERE id = ?').run(user.id); // sessions + health_records cascade
          return send(200, { ok: true, deleted: true });
        } catch (e) { console.error('delete error', e && e.message); return send(500, { error: 'server-error' }); }
      });
    }
    if (M === 'POST' && route === '/api/auth/signout') {
      sql.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256((req.headers.authorization || '').slice(7)));
      return send(200, { ok: true });
    }
    // ---- health record (one per account, whole app state as JSON) ----
    if (M === 'GET' && route === '/api/record') {
      const r = sql.prepare('SELECT data, updated_at FROM health_records WHERE user_id = ?').get(user.id);
      return send(200, r ? { data: JSON.parse(r.data), updated_at: r.updated_at } : { data: null, updated_at: 0 });
    }
    if ((M === 'POST' && route === '/api/record/backup') || (M === 'PUT' && route === '/api/record')) {
      const wait = limited('rec:' + user.id, LIMITS.recordWrites);
      if (wait) return tooMany(res, wait);
      return readBody(req, 20 * 1024 * 1024, (err, b) => { // records carry photo thumbnails
        if (err) return send(err === 'too-big' ? 413 : 400, { error: err });
        const state = b && b.data && typeof b.data === 'object' && !Array.isArray(b.data) ? b.data : null;
        if (!state) return send(400, { error: 'no-data' });
        for (const k of ['__proto__', 'constructor', 'prototype']) delete state[k];
        for (const k of ['logs', 'checks', 'growth', 'moods', 'memories', 'family']) if (k in state && !Array.isArray(state[k])) return send(400, { error: 'bad-' + k });
        if ('baby' in state && (typeof state.baby !== 'object' || state.baby === null || Array.isArray(state.baby))) return send(400, { error: 'bad-baby' });
        const babyName = (state.baby && state.baby.name) || null, now = Date.now();
        if (route === '/api/record/backup') { // INSERT only: never clobber an existing record
          const r = sql.prepare('INSERT OR IGNORE INTO health_records (user_id, baby_name, data, updated_at) VALUES (?, ?, ?, ?)').run(user.id, babyName, JSON.stringify(state), now);
          return r.changes ? send(200, { result: 'inserted', updated_at: now }) : send(409, { result: 'exists' });
        }
        sql.prepare(`INSERT INTO health_records (user_id, baby_name, data, updated_at) VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET baby_name = excluded.baby_name, data = excluded.data, updated_at = excluded.updated_at`).run(user.id, babyName, JSON.stringify(state), now);
        return send(200, { ok: true, updated_at: now });
      });
    }
    return send(404, { error: 'unknown-route' });
  } catch (e) { console.error('db error', e); return send(500, { error: 'db-error' }); }
}

/* ---- Rate limiting (in memory, per IP / per account). Protects the Claude + Spitch bills
   and stops password guessing. Limits are [max requests, window in ms]; override with env
   e.g. RL_CHAT=20/600 (20 per 600 seconds). Restarting the server resets the counters. ---- */
const envLimit = (name, max, sec) => {
  const m = /^(\d+)\/(\d+)$/.exec(process.env[name] || '');
  return m ? [+m[1], +m[2] * 1000] : [max, sec * 1000];
};
const LIMITS = {
  apiPerIp: envLimit('RL_API', 300, 60),                       // any /api call
  signup: envLimit('RL_SIGNUP', 5, 3600),                      // new accounts per IP
  signin: envLimit('RL_SIGNIN', 10, 900),                      // sign-in attempts per IP
  signinFailsPerEmail: envLimit('RL_SIGNIN_FAILS', 5, 900),    // wrong passwords per email from one IP, then locked
  signinFailsPerEmailTotal: envLimit('RL_SIGNIN_FAILS_TOTAL', 30, 3600), // per email, all IPs together
  chat: envLimit('RL_CHAT', 20, 600),                          // Mama's Help messages per IP
  chatDaily: envLimit('RL_CHAT_DAY', 150, 86400),
  chatGlobalDaily: envLimit('RL_CHAT_GLOBAL_DAY', 3000, 86400), // whole-app daily cap = bill ceiling
  tts: envLimit('RL_TTS', 60, 600),
  stt: envLimit('RL_STT', 30, 600),
  recordWrites: envLimit('RL_RECORD', 120, 600)
};
const RL = new Map(); // key -> timestamps
function prune(key, win, now) { const a = RL.get(key); if (!a) return []; while (a.length && a[0] <= now - win) a.shift(); return a; }
// count one request; returns 0 if allowed, else seconds to wait
function limited(key, [max, win]) {
  const now = Date.now(), a = prune(key, win, now);
  if (a.length >= max) return Math.max(1, Math.ceil((a[0] + win - now) / 1000));
  a.push(now); RL.set(key, a);
  if (RL.size > 100000) { let n = 10000; for (const k of RL.keys()) { RL.delete(k); if (--n <= 0) break; } } // bounded memory
  return 0;
}
// check without counting
function limitedPeek(key, [max, win]) {
  const now = Date.now(), a = prune(key, win, now);
  return a.length >= max ? Math.max(1, Math.ceil((a[0] + win - now) / 1000)) : 0;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of RL) { if (!a.length || a[a.length - 1] < now - 86400000) RL.delete(k); } }, 10 * 60 * 1000).unref();
function tooMany(res, wait) {
  res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(wait), 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: 'Too many attempts. Please wait a few minutes and try again.', retryAfter: wait }));
}
// Behind nginx/Caddy on the VPS set TRUST_PROXY=1 so we see the mother's IP, not the proxy's.
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
function clientIp(req) {
  let ip = req.socket.remoteAddress || 'unknown';
  if (TRUST_PROXY) {
    // nginx/Caddy APPEND the real address, so the RIGHTMOST entry is trustworthy; the left ones are whatever the client sent.
    const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (parts.length) ip = parts[parts.length - 1];
  }
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);                // IPv4 written as IPv6
  if (ip.includes(':')) ip = ip.split(':').slice(0, 4).join(':') + '::/64'; // one IPv6 customer usually owns a whole /64
  return ip;
}

/* ---- Security headers on every response ---- */
const CSP = [
  "default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:", "media-src 'self' data: blob:", "worker-src 'self'", "manifest-src 'self'",
  "connect-src 'self' https://api.open-meteo.com https://api.bigdatacloud.net https://overpass-api.de" + (process.env.CSP_CONNECT_EXTRA ? ' ' + process.env.CSP_CONNECT_EXTRA : '')
].join('; ');
function securityHeaders(req, res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()');
  if (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}
// Only our own pages may call the API from a browser (stops other sites spending our Claude credit).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
// Host must be ours: localhost, an IP address (phone testing on Wi-Fi), or a domain we configured.
// Blocks DNS-rebinding pages that pretend to be our server under their own domain name.
const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', ...ALLOWED_ORIGINS.map((o) => { try { return new URL(o).hostname; } catch (e) { return ''; } }),
  ...(process.env.PUBLIC_HOST || '').split(',').map((h) => h.trim().toLowerCase())].filter(Boolean));
function hostOk(req) {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  return ALLOWED_HOSTS.has(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^\[[0-9a-f:]+\]$/.test(host);
}
function originOk(req) {
  const o = req.headers.origin;
  if (!o) return true; // same-origin GETs and non-browser tools send none; rate limits still apply
  if (ALLOWED_ORIGINS.includes(o)) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}
// Only these files are public — never server.js, .env.local, .data/, api/, graphify-out/, supabase/.
const PUBLIC_FILES = new Set(['/index.html', '/app.css', '/manifest.webmanifest', '/sw.js']);
const PUBLIC_DIRS = ['/js/', '/assets/'];
const isPublic = (p) => PUBLIC_FILES.has(p) || PUBLIC_DIRS.some((d) => p.startsWith(d));

const server = http.createServer((req, res) => {
  securityHeaders(req, res);
  const route = (req.url || '').split('?')[0];
  if (route.startsWith('/api/')) {
    if (!hostOk(req) || !originOk(req)) { res.writeHead(403, { 'Content-Type': 'application/json' }); res.end('{"error":"origin"}'); return; }
    const ip = clientIp(req);
    let wait = limited('api:' + ip, LIMITS.apiPerIp);
    if (!wait && route === '/api/auth/signup' && req.method === 'POST') wait = limited('signup:' + ip, LIMITS.signup);
    if (!wait && route === '/api/auth/signin' && req.method === 'POST') wait = limited('signin:' + ip, LIMITS.signin);
    if (!wait && route === '/api/chat') {
      wait = limitedPeek('chatg', LIMITS.chatGlobalDaily) || limited('chat:' + ip, LIMITS.chat) || limited('chatd:' + ip, LIMITS.chatDaily);
      if (!wait) limited('chatg', LIMITS.chatGlobalDaily);
    }
    if (!wait && route === '/api/tts') wait = limited('tts:' + ip, LIMITS.tts);
    if (!wait && route === '/api/stt') wait = limited('stt:' + ip, LIMITS.stt);
    if (wait) return tooMany(res, wait);
  }
  if (route.startsWith('/api/auth/') || route === '/api/record' || route === '/api/record/backup') { handleDb(req, res, route); return; }
  if (req.method === 'POST' && (req.url || '').split('?')[0] === '/api/chat') { handleChat(req, res); return; }
  if (req.method === 'POST' && (req.url || '').split('?')[0] === '/api/tts') { handleTts(req, res); return; }
  if (req.method === 'POST' && (req.url || '').split('?')[0] === '/api/stt') { handleStt(req, res); return; }
  const notFound = () => { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); };
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  let urlPath;
  try { urlPath = decodeURIComponent(route || '/'); } catch (e) { return notFound(); } // bad %-encoding must not crash the server
  if (urlPath === '/') urlPath = '/index.html';
  // never serve dotfiles (.env.local, .data, .git), and only the app's own public files
  if (urlPath.includes('\0') || urlPath.split('/').some((seg) => seg.startsWith('.')) || !isPublic(urlPath)) return notFound();
  // prevent path traversal
  const filePath = path.normalize(path.join(ROOT, urlPath));
  if (!filePath.startsWith(ROOT + path.sep)) return notFound();

  fs.readFile(filePath, (err, data) => {
    if (err) {
      return notFound();
    }
    const type = TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

server.headersTimeout = 20000;   // slow-header attacks
server.requestTimeout = 120000;  // allows a voice upload on slow 3G, then gives up
server.keepAliveTimeout = 5000;
// 127.0.0.1 = only this laptop can reach it. To test on a phone on the same Wi-Fi: HOST=0.0.0.0
const HOST = process.env.HOST || '127.0.0.1';
server.listen(PORT, HOST, () => {
  console.log('Nestling running at http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT + '  (database: ' + DB_PATH + ')');
  console.log("Mama's Help: " + (process.env.ANTHROPIC_API_KEY || process.env.NESTLING_AI_KEY ? 'Claude key loaded, model ' + CLAUDE_MODEL : 'no ANTHROPIC_API_KEY — chat answers offline only'));
});
