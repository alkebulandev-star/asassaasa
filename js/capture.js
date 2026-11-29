/* Shared camera capture: live preview with a guide-frame overlay + an upload fallback.
 * Resolves with a <canvas> of the region inside the guide frame. */
import { ICN } from './icons.js';

export function capturePhoto(mount, opts = {}) {
  const guide = opts.guide || 'eye';
  const hint = opts.hint || '';
  return new Promise((resolve, reject) => {
    mount.innerHTML = `
      <div class="capture">
        <div class="capture-stage">
          <video class="capture-video" playsinline muted></video>
          <div class="capture-overlay guide-${guide}"><div class="guide-frame"></div></div>
          <div class="capture-fallback hidden">Camera not available — use “Upload photo” below.</div>
        </div>
        <p class="capture-hint">${hint}</p>
        <div class="capture-actions">
          <button class="btn btn-primary cap-shot">${ICN('camera')}<span>Take photo</span></button>
          <button class="btn btn-soft cap-upload">${ICN('upload')}<span>Upload photo</span></button>
        </div>
        <input type="file" accept="image/*" capture="environment" class="cap-file hidden">
      </div>`;

    const video = mount.querySelector('.capture-video');
    const fileInput = mount.querySelector('.cap-file');
    let stream = null;

    const stop = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };

    // crop the region matching the on-screen guide frame
    const cropROI = (srcW, srcH, draw) => {
      const rw = guide === 'eye' ? 0.72 : 0.70;
      const rh = guide === 'eye' ? 0.43 : 0.70;
      const cw = Math.max(1, Math.round(srcW * rw));
      const ch = Math.max(1, Math.round(srcH * rh));
      const sx = Math.round((srcW - cw) / 2);
      const sy = Math.round((srcH - ch) / 2);
      const c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      draw(c.getContext('2d'), sx, sy, cw, ch);
      return c;
    };

    mount.querySelector('.cap-shot').addEventListener('click', () => {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!stream || !vw) { fileInput.click(); return; }
      const c = cropROI(vw, vh, (cx, sx, sy, cw, ch) => cx.drawImage(video, sx, sy, cw, ch, 0, 0, cw, ch));
      stop();
      resolve(c);
    });

    mount.querySelector('.cap-upload').addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      const img = new Image();
      img.onload = () => {
        const c = cropROI(img.naturalWidth, img.naturalHeight,
          (cx, sx, sy, cw, ch) => cx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch));
        stop();
        resolve(c);
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = URL.createObjectURL(f);
    });

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        .then((s) => { stream = s; video.srcObject = s; video.play().catch(() => {}); })
        .catch(() => { mount.querySelector('.capture-fallback').classList.remove('hidden'); });
    } else {
      mount.querySelector('.capture-fallback').classList.remove('hidden');
    }
  });
}
