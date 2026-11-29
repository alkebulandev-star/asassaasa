/* On-device colour analysis — pure pixel math. No network, no ML model, no upload.
 *
 * IMPORTANT (honesty): this is an UNCALIBRATED screening prototype. It has NO validated
 * accuracy and is NOT a bilirubin/haemoglobin measurement. It is built to (a) REFUSE a
 * photo it can't read (quality gate) rather than guess, (b) normalise the lighting colour
 * from the brightest neutral pixels (white-balance) so readings are less swayed by lamp
 * colour / phone white-balance, and (c) bias HARD toward "get this checked". A trustworthy
 * version needs a colour-reference card or flash/no-flash + a model validated against lab
 * results on labelled Nigerian newborn data (see neoSCB's sclera approach).
 */

/* ---- 1. Quality gate: reject blurry / dark / over-exposed / too-small photos.
   Returns { ok, reason }. A refused photo is safe; a guess on a bad photo is not. ---- */
export function assessQuality(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  if (!w || !h || w < 64 || h < 40) return { ok: false, reason: 'small' };
  const data = ctx.getImageData(0, 0, w, h).data;
  const N = w * h;
  const lum = new Float32Array(N);
  let sum = 0, clipHi = 0, clipLo = 0;
  for (let p = 0, i = 0; i < data.length; i += 4, p++) {
    const L = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lum[p] = L; sum += L;
    if (L > 250) clipHi++; else if (L < 12) clipLo++;
  }
  const mean = sum / N;
  if (mean < 55 || clipLo / N > 0.6) return { ok: false, reason: 'dark' };
  if (mean > 225 || clipHi / N > 0.4) return { ok: false, reason: 'bright' };
  // sharpness = mean neighbour-gradient relative to brightness (low => blurry/out of focus)
  let grad = 0, cnt = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) { grad += Math.abs(lum[y * w + x + 1] - lum[y * w + x]); cnt++; }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) { grad += Math.abs(lum[(y + 1) * w + x] - lum[y * w + x]); cnt++; }
  const sharp = (grad / cnt) / (mean || 1);
  if (sharp < 0.035) return { ok: false, reason: 'blurry' };
  return { ok: true, reason: null, mean: Math.round(mean), sharp: +sharp.toFixed(3) };
}

/* ---- 2. White-balance: estimate the lighting colour from the brightest NEUTRAL pixels
   (a white background/paper, or a specular highlight) and return per-channel gains that map
   it to neutral. Yellow sclera is NOT neutral (B much lower) so it's excluded from the
   reference — we measure its residual yellow AFTER correcting the light. Null if no usable
   white reference is found. ---- */
function whiteGains(data) {
  let rs = 0, gs = 0, bs = 0, m = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const L = 0.299 * r + 0.587 * g + 0.114 * b;
    if (L > 180 && (Math.max(r, g, b) - Math.min(r, g, b)) < 32) { rs += r; gs += g; bs += b; m++; }
  }
  if (m < 60) return null;
  const Rw = rs / m, Gw = gs / m, Bw = bs / m, t = Math.max(Rw, Gw, Bw);
  return { gR: t / Rw, gG: t / Gw, gB: t / Bw, m };
}

/* ---- 3. Jaundice — yellowness of the white of the eye (sclera), after white-balance.
   Returns { band, n, calibrated }. Bands bias toward referral; the UI never shows a number. ---- */
export function analyzeYellowness(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  if (!w || !h) return { band: 'retake', n: 0 };
  const data = ctx.getImageData(0, 0, w, h).data;
  // No white-balance here: without a separate printed colour card the brightest near-white area IS
  // the sclera, so "correcting" to it erases the yellow we are looking for (false reassurance).
  // Uncorrected warm light can over-read yellow instead — the safer direction for a screening aid.
  const wb = null, gR = 1, gG = 1, gB = 1;

  let sumR = 0, sumG = 0, sumB = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = Math.min(255, data[i] * gR), g = Math.min(255, data[i + 1] * gG), b = Math.min(255, data[i + 2] * gB);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // sclera candidate: bright, not too saturated, blue not dominant
    if (lum > 140 && max > 150 && (max - min) < 95 && b <= g && b <= r) { sumR += r; sumG += g; sumB += b; n++; }
  }
  // need a real eye-sized white area (≥2% of the photo), not a few bright pixels
  if (n < Math.max(300, 0.02 * w * h)) return { band: 'retake', n, reason: 'small' };
  const R = sumR / n, G = sumG / n, B = sumB / n;
  const yellow = ((R + G) / 2) - B; // residual yellow vs neutral white (after WB)
  let band;
  if (yellow < 7) band = 'ok';
  else if (yellow < 18) band = 'watch';
  else band = 'urgent';
  return { band, n, calibrated: !!wb };
}

/* ---- 4. Anaemia / pallor — redness of the inner eyelid / palm, after white-balance.
   Honesty: raw colour-to-haemoglobin signal is weak; bands bias toward referral. ---- */
export function analyzePallor(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  if (!w || !h) return { band: 'retake', n: 0 };
  const data = ctx.getImageData(0, 0, w, h).data;
  const wb = whiteGains(data);
  const gR = wb ? wb.gR : 1, gG = wb ? wb.gG : 1, gB = wb ? wb.gB : 1;

  let sumR = 0, sumG = 0, sumB = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = Math.min(255, data[i] * gR), g = Math.min(255, data[i + 1] * gG), b = Math.min(255, data[i + 2] * gB);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 90 && lum < 240 && r >= g && r >= b) { sumR += r; sumG += g; sumB += b; n++; }
  }
  if (n < 300) return { band: 'retake', n };
  const R = sumR / n, G = sumG / n, B = sumB / n;
  const redness = R - (G + B) / 2; // higher => healthier pink; lower => paler
  let band;
  if (redness >= 30) band = 'ok';
  else if (redness >= 16) band = 'watch';
  else band = 'urgent';
  return { band, n, calibrated: !!wb };
}
