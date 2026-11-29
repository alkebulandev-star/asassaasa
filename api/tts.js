/* Vercel serverless function — Spitch text-to-speech proxy. Keeps SPITCH_API_KEY server-side.
   Returns audio/mpeg bytes, or 503 when no key. Yoruba tone-marking + Hausa normalization. */
const SPITCH_VOICES = {
  en: process.env.SPITCH_VOICE_EN || 'lucy',
  yo: process.env.SPITCH_VOICE_YO || 'sade',
  ha: process.env.SPITCH_VOICE_HA || 'amina',
  ig: process.env.SPITCH_VOICE_IG || 'ngozi',
  pcm: process.env.SPITCH_VOICE_PCM || 'ufoma'
};
const SPITCH_LANGS = { en: 1, yo: 1, ha: 1, ig: 1, pcm: 1 };
const SPITCH_CODE = { en: 'en', yo: 'yo', ha: 'ha', ig: 'ig', pcm: 'en' }; // Spitch /speech rejects "pcm"

const { guard, readJson, fetchTimeout } = require('./_guard.js');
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
  return text;
}
module.exports = async (req, res) => {
  if (!guard(req, res, 'tts')) return;
  const key = process.env.SPITCH_API_KEY;
  if (!key) { res.status(503).json({ error: 'no-key', provider: 'spitch' }); return; }
  const p = await readJson(req, 60000);
  if (p.tooBig) { res.status(413).json({ error: 'too-big' }); return; }
  const text = (p.text || '').toString().slice(0, 1200);
  if (!text) { res.status(400).json({ error: 'no-text' }); return; }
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
        res.setHeader('Content-Type', ct.indexOf('audio') > -1 ? ct : 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(buf);
        return;
      }
      if (!RETRY.has(up.status) || attempt === 3) { console.error('spitch tts', up.status); res.status(502).json({ error: 'spitch' }); return; }
    } catch (e) {
      if (attempt === 3) { res.status(502).json({ error: 'spitch-network' }); return; }
    }
    await new Promise((r2) => setTimeout(r2, 400 * attempt));
  }
  res.status(502).json({ error: 'spitch-exhausted' });
};
