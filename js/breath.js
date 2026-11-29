/* Camera-assisted breathing-rate estimate (BETA). Reads the rise/fall of the baby's
   chest as brightness change in a centre region over ~60s, then counts the periodic
   peaks. On-device, no upload. Honest: this is an experimental assist — the tap-counter
   is the trusted method. Resolves { rate, n }. */
import { ICN } from './icons.js';

const HZ = 10; // samples per second

export function measureBreath(mount, opts = {}) {
  const seconds = opts.seconds || 60;
  return new Promise((resolve, reject) => {
    mount.innerHTML = `
      <div class="breathcam">
        <div class="capture-stage">
          <video class="capture-video" playsinline muted></video>
          <div class="capture-overlay guide-chest"><div class="guide-frame"></div></div>
          <div class="capture-fallback hidden">Camera not available — use “Tap each breath” instead.</div>
        </div>
        <canvas class="wave" width="320" height="70"></canvas>
        <p class="capture-hint">Hold the phone steady over baby’s bare chest or tummy. <b class="br-left">${seconds}</b>s left.</p>
        <button class="btn btn-soft br-cancel">${ICN('close', { size: 18 })}<span>Cancel</span></button>
      </div>`;

    const video = mount.querySelector('.capture-video');
    const wave = mount.querySelector('.wave');
    const wctx = wave.getContext('2d');
    const leftEl = mount.querySelector('.br-left');
    const samp = document.createElement('canvas'); samp.width = 48; samp.height = 48;
    const sctx = samp.getContext('2d');
    const samples = [];
    let stream = null, tick = null, cd = null, stopped = false;

    const cleanup = () => { stopped = true; if (stream) stream.getTracks().forEach((t) => t.stop()); if (tick) clearInterval(tick); if (cd) clearInterval(cd); };
    mount.querySelector('.br-cancel').addEventListener('click', () => { cleanup(); reject(new Error('cancel')); });

    const drawWave = () => {
      const w = wave.width, h = wave.height; wctx.clearRect(0, 0, w, h);
      const seg = samples.slice(-w); if (seg.length < 2) return;
      const min = Math.min(...seg), max = Math.max(...seg), rng = (max - min) || 1;
      wctx.strokeStyle = '#5E8A6F'; wctx.lineWidth = 2; wctx.beginPath();
      seg.forEach((v, i) => { const x = i * (w / seg.length); const y = h - ((v - min) / rng) * (h - 8) - 4; i ? wctx.lineTo(x, y) : wctx.moveTo(x, y); });
      wctx.stroke();
    };
    const sample = () => {
      if (stopped) return;
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw) return;
      const rw = vw * 0.5, rh = vh * 0.5;
      sctx.drawImage(video, (vw - rw) / 2, (vh - rh) / 2, rw, rh, 0, 0, 48, 48);
      const d = sctx.getImageData(0, 0, 48, 48).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      samples.push(s / (48 * 48));
      drawWave();
    };

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then((s) => {
        stream = s; video.srcObject = s; video.play().catch(() => {});
        tick = setInterval(sample, 1000 / HZ);
        let left = seconds;
        cd = setInterval(() => { left--; if (leftEl) leftEl.textContent = left; if (left <= 0) { cleanup(); resolve({ rate: estimateRate(samples), n: samples.length }); } }, 1000);
      }).catch(() => { mount.querySelector('.capture-fallback').classList.remove('hidden'); reject(new Error('no-camera')); });
    } else {
      mount.querySelector('.capture-fallback').classList.remove('hidden');
      reject(new Error('no-camera'));
    }
  });
}

function estimateRate(samples) {
  if (samples.length < HZ * 10) return 0; // need at least ~10s of data
  const W = 5, sm = [];
  for (let i = 0; i < samples.length; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - W); j <= Math.min(samples.length - 1, i + W); j++) { s += samples[j]; c++; }
    sm.push(s / c);
  }
  const mean = sm.reduce((a, b) => a + b, 0) / sm.length;
  const std = Math.sqrt(sm.reduce((a, b) => a + (b - mean) * (b - mean), 0) / sm.length) || 1;
  const thr = mean + std * 0.3;
  const refractory = HZ * 0.4; // breaths can't be < 0.4s apart
  let peaks = 0, last = -999;
  for (let i = 1; i < sm.length - 1; i++) {
    if (sm[i] > thr && sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && (i - last) > refractory) { peaks++; last = i; }
  }
  return Math.round(peaks / (samples.length / HZ / 60));
}
