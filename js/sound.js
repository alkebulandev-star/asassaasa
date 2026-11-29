/* Soothing sounds generated on-device with the Web Audio API — no files, works offline.
   white = white noise · womb = deep filtered noise (heartbeat-ish) · shush = airy hush */
let ctx = null, node = null;

export function playSound(type) {
  stopSound();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  const size = 2 * ctx.sampleRate;
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) out[i] = Math.random() * 2 - 1;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0.22;

  if (type === 'womb' || type === 'shush') {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = type === 'womb' ? 350 : 1400;
    src.connect(f); f.connect(gain);
  } else {
    src.connect(gain);
  }
  gain.connect(ctx.destination);
  src.start(0);
  node = src;
  return true;
}

export function stopSound() {
  try { if (node) node.stop(); if (ctx) ctx.close(); } catch (e) {}
  node = null; ctx = null;
}
export function soundOn() { return !!ctx; }
