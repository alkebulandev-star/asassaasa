/* Nestling voice. speak(text, lang) reads text aloud with a real Nigerian voice
   (Spitch, via the /api/tts proxy) when a key is configured and we're online —
   caching each clip so it replays offline — and otherwise falls back to the phone's
   own built-in voice (reliable for English), then to silence. Tap the same button
   again to stop. stopSpeaking() halts whatever is playing.

   Spitch covers all five app languages (English, Pidgin, Hausa, Yoruba, Igbo); the
   browser fallback realistically only has an English voice on most phones, so for
   yo/ha/ig a missing Spitch key means no audio — by design, never a crash. */

const TTS_CACHE = 'nestling-tts-v1';

let curAudio = null;   // <audio> currently playing (Spitch path)
let curBtn = null;     // button showing the "playing" state, if any
let spitchOff = false; // flips true once we learn no key is set — stop hitting the proxy
let token = 0;         // bumps on every stop/new speak so stale async work bails out

function setPlaying(btn, on) { if (btn) { try { btn.classList.toggle('playing', on); } catch (e) {} } }

export function stopSpeaking() {
  token++;
  if (curAudio) { try { curAudio.pause(); curAudio.currentTime = 0; } catch (e) {} curAudio = null; }
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) {}
  setPlaying(curBtn, false);
  curBtn = null;
}

/* ---- Spitch real Nigerian voices via the server proxy, with an offline audio cache ---- */
async function speakSpitch(text, lang, btn, my) {
  if (spitchOff || !('fetch' in window)) return false;
  // Cache API keys must be http(s) URLs — use a same-origin path keyed by a hash of the text
  let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  const ckey = location.origin + '/__tts/' + encodeURIComponent(lang) + '/' + h.toString(36) + '-' + text.length;
  let blob = null;
  try {
    if ('caches' in window) {
      const c = await caches.open(TTS_CACHE);
      const hit = await c.match(ckey);
      if (hit) blob = await hit.blob();
    }
  } catch (e) {}
  if (!blob) {
    if (!navigator.onLine) return false;
    let r;
    try {
      r = await fetch('api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, lang })
      });
    } catch (e) { return false; }
    if (r.status === 503) { spitchOff = true; return false; } // no key configured → fall back for good
    if (!r.ok) return false;
    blob = await r.blob();
    if (!blob || !blob.size) return false;
    try {
      if ('caches' in window) {
        const c = await caches.open(TTS_CACHE);
        await c.put(ckey, new Response(blob, { headers: { 'content-type': blob.type || 'audio/mpeg' } }));
      }
    } catch (e) {}
  }
  if (my !== token) return true; // superseded by a newer tap — treat as handled, don't fall through
  const url = URL.createObjectURL(blob);
  const a = new Audio(url);
  curAudio = a;
  a.onended = a.onerror = () => {
    URL.revokeObjectURL(url);
    if (curAudio === a) curAudio = null;
    if (my === token) { setPlaying(btn, false); if (curBtn === btn) curBtn = null; }
  };
  try { await a.play(); }
  catch (e) { URL.revokeObjectURL(url); if (curAudio === a) curAudio = null; return false; }
  return true;
}

/* speak(text, lang, btn?) — btn is optional and only drives the visual "playing" state.
   Tapping the button that's currently playing stops it (toggle). */
export async function speak(text, lang, btn) {
  text = (text || '').toString().replace(/\s+/g, ' ').trim();
  if (!text) return;
  if (btn && btn === curBtn) { stopSpeaking(); return; } // toggle off
  stopSpeaking();                 // bumps token, clears any previous button
  const my = token;
  lang = (lang || 'en').toLowerCase();
  curBtn = btn || null; setPlaying(btn, true);
  if (await speakSpitch(text, lang, btn, my)) return;
  // Spitch-only by design — no browser-voice fallback (it can't say yo/ha/ig properly).
  // If Spitch is unreachable (offline + uncached), we stay silent rather than mispronounce.
  if (my === token) { setPlaying(btn, false); if (curBtn === btn) curBtn = null; }
}
