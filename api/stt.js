/* Vercel serverless function — Spitch speech-to-text. The client POSTs raw recorded audio
   with ?lang=; we forward it as multipart to Spitch /transcriptions and return {text}.
   503 when no key. Body parsing is disabled so we receive the raw audio bytes. */
module.exports.config = { api: { bodyParser: false } };

const SPITCH_LANGS = { en: 1, yo: 1, ha: 1, ig: 1, pcm: 1 };
const SPITCH_CODE = { en: 'en', yo: 'yo', ha: 'ha', ig: 'ig', pcm: 'en' };

const { guard, readRaw } = require('./_guard.js');

module.exports = async (req, res) => {
  if (!guard(req, res, 'stt')) return;
  const key = process.env.SPITCH_API_KEY;
  if (!key) { res.status(503).json({ error: 'no-key', provider: 'spitch' }); return; }
  const buf = await readRaw(req, 4 * 1024 * 1024); // ~2 minutes of 16 kHz voice
  if (buf === null) { res.status(413).json({ error: 'too-big' }); return; }
  if (!buf || !buf.length) { res.status(400).json({ error: 'no-audio' }); return; }
  let lang = ((req.query && req.query.lang) || 'en').toString().toLowerCase();
  if (!SPITCH_LANGS[lang]) lang = 'en';
  const apiLang = SPITCH_CODE[lang] || 'en';
  const mime = /^audio\/[a-z0-9.+-]+$/i.test(req.headers['content-type'] || '') ? req.headers['content-type'] : 'audio/webm';
  const ext = (mime.indexOf('mp4') > -1 || mime.indexOf('m4a') > -1) ? 'm4a' : mime.indexOf('wav') > -1 ? 'wav' : mime.indexOf('mpeg') > -1 ? 'mp3' : 'webm';
  const base = (process.env.SPITCH_BASE_URL || 'https://api.spitch.app/v1').replace(/\/+$/, '');
  try {
    const fd = new FormData();
    fd.append('content', new Blob([buf], { type: mime }), 'audio.' + ext);
    fd.append('language', apiLang);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 45000);
    const up = await fetch(base + '/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + key }, body: fd, signal: ctl.signal }).finally(() => clearTimeout(t));
    if (!up.ok) { console.error('spitch stt', up.status); res.status(502).json({ error: 'spitch' }); return; }
    const j = await up.json().catch(() => null);
    const text = ((j && (j.text || j.transcript || (j.data && j.data.text))) || '').toString().trim();
    res.status(200).json({ text });
  } catch (e) { res.status(502).json({ error: 'spitch-network' }); }
};
