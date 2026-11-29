/* ============ Nestling — app shell, router, screens ============ */
import { ICN } from './icons.js';
import { capturePhoto } from './capture.js';
import { analyzeYellowness, analyzePallor, assessQuality } from './vision.js';
import { playSound, stopSound, soundOn } from './sound.js';
import { computeInsights } from './insights.js';
import { sleepStats, sleepByDay, diaperCountsToday, feedStatsToday, activeSleepMin, fmtDur, logLabel } from './track.js';
import { measureBreath } from './breath.js';
import { askMama } from './chat.js';
import { t, setLang, addLang, LANG_NAMES } from './i18n.js';
import './i18n-checks.js';
import {
  store, save, addLog, lastOf, sinceText, fmtDate, pickOfDay, pregInfo, setSaveHook, refreshAge, setAgeWeeks, ageDays
} from './store.js';
import * as db from './db.js';
import { speak, stopSpeaking } from './voice.js';
import { fetchWeather, weatherAdvice, WEATHER_STALE_MS } from './weather.js';
import {
  WORRIES, MAMA_WORRIES, POOPS, CRY_REASONS, SOOTHE_STEPS, VACCINES, MILESTONES,
  MILESTONE_REDFLAG, AFFIRMATIONS, SERVICES, NEWBORN_CHECKLIST, HOSPITAL_BAG, ARTICLES,
  ANC_CONTACTS, PREG_DANGER, PREG_WEEKLY
} from './data.js';

const app = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

/* ---------- shared helpers ---------- */
// Escape text before putting it into HTML (chat replies, names, map data) — blocks script injection.
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const ageLabel = () => {
  const w = store.baby.ageWeeks || 0;
  if (w <= 13) return t(w === 1 ? 'age.weekOld' : 'age.weeksOld', { n: w });
  const m = Math.round(w / 4.345);
  return t(m === 1 ? 'age.monthOld' : 'age.monthsOld', { n: m });
};
const shead = (title, back, say) => `
  <div class="shead">
    <button class="back" data-nav="${back}" aria-label="Back">${ICN('back')}</button>
    <h1>${title}</h1>
    <button class="listen" data-say="${esc(say || title)}" aria-label="Listen">${ICN('speaker')}</button>
  </div>`;
const voiceIsOn = () => store.voiceOn !== false;
const muteBtn = () => `<button class="iconbtn" data-action="mute" aria-label="${voiceIsOn() ? 'Mute voice' : 'Unmute voice'}" aria-pressed="${voiceIsOn() ? 'false' : 'true'}">${ICN(voiceIsOn() ? 'speaker' : 'speakerOff')}</button>`;
const langBtn = () => `<button class="langbtn ${langMenuOpen ? 'open' : ''}" data-action="langmenu" aria-label="Change language" aria-expanded="${langMenuOpen}">${ICN('globe', { size: 18 })}<span class="langcode">${(store.lang || 'en').toUpperCase()}</span></button>`;
const langSheet = () => !langMenuOpen ? '' : `
  <div class="sheet-backdrop" data-action="langmenu"></div>
  <div class="langpop" role="menu">
    ${LANG_NAMES.map(([c, n]) => `<button role="menuitemradio" aria-checked="${(store.lang || 'en') === c}" class="${(store.lang || 'en') === c ? 'on' : ''}" data-action="lang:${c}">${n}${(store.lang || 'en') === c ? ICN('check', { size: 16 }) : ''}</button>`).join('')}
  </div>`;
const topbar = (title) => `
  <div class="topbar">
    <div class="wordmark"><img src="assets/icon-192.png" alt="">${title}</div>
    <div class="topctl">
      ${langBtn()}
      ${muteBtn()}
      <button class="iconbtn" data-nav="#me/settings" aria-label="Settings">${ICN('bell')}</button>
    </div>
  </div>
  ${langSheet()}`;
const chip = (v) => `<span class="chip c-${v}">${t('chip.' + v)}</span>`;
const answerCard = (w) => `
  <div class="answer a-${w.verdict}">
    <div class="answer-h">${chip(w.verdict)}<b>${w.q}</b></div>
    <p>${w.a}</p>
    <button class="listen sm" data-say="${esc(w.q + '. ' + w.a)}" data-say-lang="en" aria-label="Listen">${ICN('speaker', { size: 17 })}</button>
  </div>`;

/* ---------- mini state ---------- */
let jStep = 'intro', jResult = null;
let triageAns = {};
let selectedAsk = null, selectedPoop = null, moodSel = null, askMode = 'you';
let chatThread = [], chatBusy = false;
let langMenuOpen = false;
let recState = 'idle', chatNote = '';
let recCtx = null, recStream = null, recProc = null, recSrc = null, recPcm = [], recRate = 0;
let welcomedBack = false;
let weatherOpen = false;
let cloudUser = null, syncState = db.cloudConfigured() ? 'signedout' : 'off', pushTimer = null, authNote = '';
let kicks = [], contractions = [];
let cyclePain = null;
let aStep = 'intro', aResult = null;

/* Friendly, specific reason a photo was refused by the quality gate. */
function qualityMsg(reason) {
  return ({
    blurry: 'The photo is too blurry to read — hold the phone steady, let it focus, and take it again.',
    dark: 'Too dark to read — move into daylight near a window and take it again.',
    bright: 'Too bright or glary — avoid direct sun/flash on the eye, then take it again.',
    small: 'Too far away — fill the frame with the white of the eye (or eyelid/palm) and take it again.'
  })[reason] || 'The photo wasn’t clear enough to read safely. Retake in good daylight, or upload a clearer one.';
}

/* =================== CHECK: jaundice =================== */
function renderJaundice() {
  if (jStep === 'intro') {
    app.innerHTML = `<section class="screen">
      ${shead('Jaundice check', '#check', 'Jaundice check. We photograph the white of the baby’s eye to check for yellowness.')}
      <div class="card"><h2>What this checks</h2>
        <p class="muted">Jaundice (yellowing) is common in the first week and can be dangerous if it climbs. We photograph the <b>white of the eye</b> — this works on every skin tone.</p></div>
      <div class="tip">${ICN('sun', { size: 18 })} <b>For a good photo:</b> use daylight near a window (no flash), gently hold one eye open, and fit the white of the eye in the frame. A <b>plain white paper or cloth</b> behind the eye helps the colour reading. You can also <b>upload a clearer photo</b> — even one taken on another phone.</div>
      <div class="disclaimer">This is a <b>screening helper, not a test</b>. It can hint that the eye looks yellow, but it cannot measure the level in the blood — only a bilirubin (blood) test at a clinic can confirm jaundice. If you’re worried, always go.</div>
      <button class="btn btn-primary" data-action="j:start">${ICN('camera')}<span>Start the check</span></button>
    </section>`;
  } else if (jStep === 'capture') {
    app.innerHTML = `<section class="screen">${shead('Photograph the eye', '#check')}<div id="capmount"></div></section>`;
    capturePhoto(document.getElementById('capmount'), {
      guide: 'eye', hint: 'Fit the white of the baby’s eye inside the frame, in good natural light.'
    }).then((canvas) => {
      jStep = 'analyzing'; renderJaundice();
      setTimeout(() => {
        const q = assessQuality(canvas);
        jResult = q.ok ? analyzeYellowness(canvas) : { band: 'retake', reason: q.reason };
        // A photo can't rule jaundice out, so we never say "ok" (see TRIAL_READINESS.md).
        if (jResult.band === 'ok') jResult.band = 'unclear';
        // Any visible yellow in the first 24 hours of life needs care now (WHO / NICE).
        if (jResult.band !== 'retake' && ageDays() != null && ageDays() < 1) jResult.band = 'urgent';
        if (jResult.band !== 'retake') { store.checks.push({ ts: Date.now(), kind: 'jaundice', band: jResult.band }); save(); }
        jStep = 'result'; renderJaundice();
      }, 700);
    }).catch(() => { jStep = 'intro'; renderJaundice(); });
  } else if (jStep === 'analyzing') {
    app.innerHTML = `<section class="screen">${shead('Checking…', '#check')}
      <div class="analyzing"><div class="spinner"></div><div class="muted">Reading the colour of the eye…</div></div></section>`;
  } else {
    app.innerHTML = `<section class="screen">${shead('Result', '#check')}${jaundiceResultCard(jResult)}</section>`;
  }
}
function jaundiceResultCard(r) {
  const map = {
    unclear: { cls: 'band-watch', icon: 'eye', title: 'No strong yellow seen — but a photo can’t rule jaundice out', line: 'In daylight, press gently on baby’s nose or chest. Go now if the palms or soles look yellow, yellow started in the first day of life, or baby is very sleepy or feeding poorly. If eyes or skin are still yellow after 2 weeks, see a health worker.' },
    watch: { cls: 'band-watch', icon: 'alert', title: 'Get this checked', line: 'The eye may look yellow — please see a health worker today.' },
    urgent: { cls: 'band-urgent', icon: 'alert', title: 'Get this checked now', line: 'The eye may look quite yellow — please have baby seen now.' },
    retake: { cls: 'band-retake', icon: 'camera', title: 'Let’s try again', line: qualityMsg(r && r.reason) }
  };
  const m = map[(r && r.band) || 'retake'];
  const next = (r && r.band === 'retake')
    ? `<button class="btn btn-primary" data-action="j:retry">${ICN('camera')}<span>Take another photo</span></button>`
    : (r && r.band === 'urgent')
      ? `${consultUrgentCTA()}<button class="btn btn-soft" style="margin-top:10px" data-action="j:retry">${ICN('camera')}<span>Re-check</span></button>`
      : `<button class="btn btn-danger" data-nav="#now/triage">${ICN('alert')}<span>Check danger signs</span></button>
         <div class="btn-row" style="margin-top:10px">
           <button class="btn btn-soft" data-action="j:retry">${ICN('camera')}<span>Re-check</span></button>
           <button class="btn btn-ghost" data-say="${esc(m.title + '. ' + m.line)}" data-say-lang="en">${ICN('speaker')}<span>Listen</span></button>
         </div>`;
  return `<div class="band ${m.cls}">${ICN(m.icon, { size: 40, stroke: 2.2 })}<h2>${m.title}</h2><p>${m.line}</p></div>
    <div class="disclaimer">A <b>screening helper, not a diagnosis</b> — no app can measure jaundice from a photo; only a <b>bilirubin (blood) test</b> confirms it. ${r && r.band !== 'retake' ? 'Also look at the palms and soles — if they look yellow, treat it as urgent. ' : ''}If the baby feeds poorly, is very sleepy, or you are worried, go to a health worker.</div>${next}`;
}

/* =================== CHECK: anemia / pallor =================== */
const ANEMIA_ENABLED = false; // paused: no evidence-based cut-off and warm light reads as "healthy" (see TRIAL_READINESS.md)
function renderAnemia() {
  if (!ANEMIA_ENABLED) {
    app.innerHTML = `<section class="screen">${shead('Anaemia check', '#check')}
      <div class="band band-retake">${ICN('drop', { size: 40 })}<h2>This check is paused</h2><p>We are testing it with clinics first, so it gives the right answer on every phone and in every light.</p></div>
      <div class="card"><h2>Signs to look for</h2><p class="muted">Very pale palms, inner eyelids or tongue, tiredness, or breathlessness. If you see these in yourself or your baby, see a health worker today — a simple blood test checks for anaemia. Go now if baby is pale <b>and</b> breathing fast, very sleepy or not feeding.</p></div>
      <button class="btn btn-danger" data-nav="#check/triage">${ICN('alert')}<span>${t('br.checkDanger')}</span></button></section>`;
    return;
  }
  if (aStep === 'intro') {
    app.innerHTML = `<section class="screen">
      ${shead('Anemia check', '#check', 'Anemia check. We read the colour of the inner eyelid or palm for paleness.')}
      <div class="card"><h2>What this checks</h2><p class="muted">Anemia (low blood) can make the inner eyelid, palms or tongue look pale. We read the redness from a photo — this works on every skin tone.</p></div>
      <div class="tip">${ICN('sun', { size: 18 })} <b>For a good photo:</b> in daylight (no flash), gently pull down the lower eyelid (or show the palm) and fit the red/pink part in the frame. A <b>plain white background</b> helps the colour reading, and you can <b>upload a clearer photo</b> too.</div>
      <div class="disclaimer">A <b>screening helper, not a test</b>. Paleness on a photo is a weak signal — only a <b>blood test</b> can confirm anaemia. If you’re worried, see a health worker.</div>
      <button class="btn btn-primary" data-action="a:start">${ICN('camera')}<span>Start the check</span></button></section>`;
  } else if (aStep === 'capture') {
    app.innerHTML = `<section class="screen">${shead('Photograph the eyelid or palm', '#check')}<div id="capmount"></div></section>`;
    capturePhoto(document.getElementById('capmount'), { guide: 'chest', hint: 'Fit the inner eyelid or the palm inside the frame, in good light.' })
      .then((canvas) => {
        aStep = 'analyzing'; renderAnemia();
        setTimeout(() => {
          const q = assessQuality(canvas);
          aResult = q.ok ? analyzePallor(canvas) : { band: 'retake', reason: q.reason };
          if (aResult.band !== 'retake') { store.checks.push({ ts: Date.now(), kind: 'anemia', band: aResult.band }); save(); }
          aStep = 'result'; renderAnemia();
        }, 700);
      }).catch(() => { aStep = 'intro'; renderAnemia(); });
  } else if (aStep === 'analyzing') {
    app.innerHTML = `<section class="screen">${shead('Checking…', '#check')}<div class="analyzing"><div class="spinner"></div><div class="muted">Reading the colour…</div></div></section>`;
  } else {
    app.innerHTML = `<section class="screen">${shead('Result', '#check')}${anemiaResultCard(aResult)}</section>`;
  }
}
function anemiaResultCard(r) {
  const map = {
    ok: { cls: 'band-ok', icon: 'check', title: 'Nothing strong stood out', line: 'But this is not a test for anaemia. Watch for paleness, tiredness, fast breathing or poor feeding — and see a health worker if you’re worried.' },
    watch: { cls: 'band-watch', icon: 'alert', title: 'Get this checked', line: 'There may be some paleness — see a health worker to check for anaemia.' },
    urgent: { cls: 'band-urgent', icon: 'alert', title: 'Get this checked', line: 'This looks pale — please see a health worker soon.' },
    retake: { cls: 'band-retake', icon: 'camera', title: 'Let’s try again', line: qualityMsg(r && r.reason) }
  };
  const m = map[(r && r.band) || 'retake'];
  const next = (r && r.band === 'retake')
    ? `<button class="btn btn-primary" data-action="a:retry">${ICN('camera')}<span>Take another photo</span></button>`
    : (r && r.band === 'urgent')
      ? `${consultUrgentCTA()}<button class="btn btn-soft" style="margin-top:10px" data-action="a:retry">${ICN('camera')}<span>Re-check</span></button>`
      : `<button class="btn btn-soft" data-action="a:retry">${ICN('camera')}<span>Re-check</span></button>`;
  return `<div class="band ${m.cls}">${ICN(m.icon, { size: 40, stroke: 2.2 })}<h2>${m.title}</h2><p>${m.line}</p></div>
    <div class="disclaimer">A <b>screening helper, not a diagnosis</b> — only a <b>blood test</b> confirms anaemia. Paleness with tiredness, fast breathing or poor feeding should be seen promptly.</div>${next}`;
}

/* =================== CHECK: triage =================== */
const DANGER_Q = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => 'tri.q' + i); // WHO IMCI danger signs — text in i18n-checks.js
function renderTriage() {
  const anyYes = Object.values(triageAns).some((v) => v === true);
  const allAns = DANGER_Q.every((_, i) => i in triageAns);
  let verdict;
  if (anyYes) verdict = `<div class="band band-urgent">${ICN('alert', { size: 40 })}<h2>${t('tri.urgentH')}</h2><p>${t('tri.urgentP')}</p></div>
    ${consultUrgentCTA()}`;
  else if (allAns) verdict = `<div class="band band-ok">${ICN('check', { size: 40 })}<h2>${t('tri.okH')}</h2><p>${t('tri.okP')}</p></div>`;
  else verdict = `<div class="disclaimer">${t('tri.answerAll')}</div>`;
  const rows = DANGER_Q.map((q, i) => `<div class="q"><div class="qt">${t(q)}</div>
    <div class="seg"><button class="yes ${triageAns[i] === true ? 'on' : ''}" data-action="tri:${i}:1">${t('common.yes')}</button>
    <button class="no ${triageAns[i] === false ? 'on' : ''}" data-action="tri:${i}:0">${t('common.no')}</button></div></div>`).join('');
  app.innerHTML = `<section class="screen">${shead(t('tri.title'), '#check', t('tri.say'))}${verdict}<div class="card">${rows}</div><div class="disclaimer">${t('tri.source')}</div></section>`;
}

/* =================== CHECK: hub + ask + poop + cry + guides =================== */
/* =================== CHECK: breathing (pneumonia) =================== */
let bShort = false, bStep = 'intro', bRate = 0, bIndraw = null, bTapCount = 0, bLeft = 60, bTimer = null, breathWasActive = false;
function clearBreathTimer() { if (bTimer) { clearInterval(bTimer); bTimer = null; } }
// WHO IMCI: under 2 months ≥60, 2–11 months ≥50, 12–59 months ≥40. Unknown age → strictest (under-2-months) rule.
const youngInfant = () => { const d = ageDays(); return d == null || d < 61; };
const breathThreshold = () => { const d = ageDays(); return d == null || d < 61 ? 60 : d < 365 ? 50 : 40; };
function breathVerdict(rate, indraw, w) {
  const thr = breathThreshold(w);
  if (!rate) return { band: 'retake', thr };
  if (indraw) return { band: 'urgent', thr };
  // WHO: fast breathing in a baby under 2 months is a sign of possible serious infection → care now
  if (rate >= thr) return { band: youngInfant() ? 'urgent' : 'watch', thr };
  return { band: 'ok', thr };
}
function renderBreath() {
  const thr = breathThreshold(store.baby.ageWeeks);
  if (bStep === 'intro') {
    app.innerHTML = `<section class="screen">${shead(t('br.title'), '#now', t('br.say'))}
      <div class="card"><h2>${t('br.whatH')}</h2><p class="muted">${t('br.what', { age: ageLabel(), thr })}</p></div>
      <div class="tip">${ICN('sun', { size: 18 })} ${t('br.calm')}</div>
      <button class="btn btn-primary" data-action="br:tap">${ICN('breath')}<span>${t('br.tap')}</span></button>
      ${/* camera count paused: its filter cannot see fast breathing (see TRIAL_READINESS.md) */ ''}
      <div class="disclaimer">${t('br.introDisc')}</div></section>`;
  } else if (bStep === 'tap') {
    app.innerHTML = `<section class="screen">${shead(t('br.counting'), '#now')}
      <div class="breathtap">
        <div class="ringwrap" id="brRing"><button class="taptarget" data-action="br:count"><span class="tapcount" id="brCount">${bTapCount}</span><span class="taphint">${t('br.tapHint')}</span></button></div>
        <p class="muted" style="text-align:center">${t('br.left', { n: `<b id="brLeft">${bLeft}</b>` })}</p>
        <button class="btn btn-soft" data-action="br:done">${ICN('check', { size: 18 })}<span>${t('br.done')}</span></button>
      </div></section>`;
  } else if (bStep === 'camera') {
    app.innerHTML = `<section class="screen">${shead(t('br.counting'), '#now')}<div id="brmount"></div></section>`;
    measureBreath(document.getElementById('brmount'), { seconds: 60 })
      .then((res) => { bRate = res.rate; bStep = 'indraw'; renderBreath(); })
      .catch(() => { bStep = 'intro'; renderBreath(); });
  } else if (bStep === 'indraw') {
    app.innerHTML = `<section class="screen">${shead(t('br.oneMore'), '#now')}
      <div class="card"><h2>${t('br.rate', { n: bRate })}</h2><p class="muted">${t('br.fastIs', { age: ageLabel(), thr })}</p></div>
      <div class="card"><div class="qt" style="font-weight:700">${t('br.indrawQ')}</div>
        <div class="btn-row" style="margin-top:12px"><button class="btn btn-soft" data-action="br:indraw:1">${t('common.yes')}</button><button class="btn btn-soft" data-action="br:indraw:0">${t('common.no')}</button></div></div></section>`;
  } else {
    app.innerHTML = `<section class="screen">${shead(t('br.result'), '#now')}${breathResultCard()}</section>`;
  }
}
function breathResultCard() {
  const v = breathVerdict(bRate, bIndraw, store.baby.ageWeeks);
  const map = {
    ok: { cls: 'band-ok', icon: 'check', title: t('br.okH'), line: t('br.okP', { n: bRate, thr: v.thr }) },
    watch: { cls: 'band-watch', icon: 'alert', title: t('br.watchH'), line: t('br.watchP', { n: bRate, thr: v.thr }) },
    urgent: { cls: 'band-urgent', icon: 'alert', title: t('br.urgentH'), line: bIndraw ? t('br.urgentIndraw') : t('br.urgentYoung', { n: bRate }) },
    retake: { cls: 'band-retake', icon: 'breath', title: t('br.retakeH'), line: bShort ? t('br.fullMinute') : t('br.retakeP') }
  };
  const m = map[v.band];
  const next = v.band === 'retake'
    ? `<button class="btn btn-primary" data-action="br:retry">${ICN('breath')}<span>${t('br.tryAgain')}</span></button>`
    : (v.band === 'urgent')
      ? `${consultUrgentCTA()}<button class="btn btn-soft" style="margin-top:10px" data-action="br:retry">${ICN('breath')}<span>${t('br.countAgain')}</span></button>`
      : `<button class="btn btn-danger" data-nav="#now/triage">${ICN('alert')}<span>${t('br.checkDanger')}</span></button>
         <button class="btn btn-soft" style="margin-top:10px" data-action="br:retry">${ICN('breath')}<span>${t('br.countAgain')}</span></button>`;
  return `<div class="band ${m.cls}">${ICN(m.icon, { size: 40, stroke: 2.2 })}<h2>${m.title}</h2><p>${m.line}</p></div>
    <div class="disclaimer">${t('br.resultDisc')}</div>${next}`;
}

function screenCheck() {
  const concern = hasConcern();
  return `<section class="screen">${topbar('Check')}
    <button class="${concern ? 'danger' : 'calmbanner'}" data-nav="#check/triage">${ICN(concern ? 'alert' : 'shield', { size: 26 })}<div>${concern ? 'Something needs attention' : 'Is baby okay?'}<small>${concern ? 'Review the danger signs now' : 'A quick safety check, any time'}</small></div></button>
    <div class="section-title">Worried about something?</div>
    <div class="card" style="padding:6px 16px">
      ${row('search', 'Is this normal? — Ask Mama’s Help', 'Answers to common worries', '#check/ask')}
      ${row('poop', 'Poop colour check', 'What the colour means', '#check/poop')}
      ${row('hen', 'Why is baby crying?', 'Reasons + soothing sounds', '#check/cry')}
    </div>
    <div class="section-title">Camera checks</div>
    <div class="card" style="padding:6px 16px">
      ${row('eye', 'Jaundice', 'Photograph the white of the eye', '#check/jaundice')}
      ${row('drop', 'Anemia / paleness', 'Paused while we test it with clinics', '#check/anemia')}
      ${rowSoon('breath', 'Breathing rate')}
    </div>
    <div class="disclaimer">Every check here is a <b>screening aid</b>, not a diagnosis. They are tuned to send you to a health worker when in doubt.</div>
  </section>`;
}
const row = (icon, t, s, nav) => `<button class="listrow soft" data-nav="${nav}"><div class="ic">${ICN(icon)}</div><div class="lt">${t}<div class="ls">${s}</div></div>${ICN('chevron', { cls: 'muted' })}</button>`;
const rowSoon = (icon, t) => `<button class="listrow soft" data-say="${t} is coming soon." data-say-lang="en"><div class="ic">${ICN(icon)}</div><div class="lt">${t}<div class="ls">Coming soon</div></div><span class="pill">Soon</span></button>`;

function askList(list, mode) {
  const full = mode === 'baby' ? WORRIES : MAMA_WORRIES;
  return list.map((w) => `<button class="listrow soft" data-action="starter:${mode}:${full.indexOf(w)}"><div class="lt">${w.q}</div>${chip(w.verdict)}</button>`).join('')
    || '<div class="muted" style="padding:12px 0">No matches. If you are worried, please talk to a health worker.</div>';
}
function offlineAnswer(text) {
  const q = (text || '').toLowerCase();
  let best = null, score = 0;
  MAMA_WORRIES.concat(WORRIES).forEach((w) => {
    let s = 0; (w.q + ' ' + w.tags).toLowerCase().split(/\s+/).forEach((word) => { if (word.length > 2 && q.includes(word)) s++; });
    if (s > score) { score = s; best = w; }
  });
  if (best && score > 0) return 'I can’t reach the internet right now, but here’s what I know: ' + best.a;
  return 'I can’t reach the internet right now, Mama. If it’s urgent — baby not feeding, very sleepy, fast breathing, fits, or you feel unsafe — please go to the nearest clinic or tap “Danger signs”. Otherwise try again when you’re back online.';
}
const rerenderAsk = () => { render(); const c = document.querySelector('.chat'); if (c) c.scrollTop = c.scrollHeight; if (!chatBusy) { const i = document.getElementById('chatInput'); if (i) i.focus(); } };
async function sendChat(text, fallback) {
  text = (text || '').trim();
  if (!text || chatBusy) return;
  chatThread.push({ role: 'user', text });
  chatBusy = true; rerenderAsk();
  let reply;
  try { reply = await askMama(chatThread.slice(-12).map((m) => ({ role: m.role, content: String(m.text).slice(0, 2000) })), store.lang || 'en'); }
  catch (e) { reply = e && e.status === 429 ? t('mama.busy') : (fallback || offlineAnswer(text)); }
  chatThread.push({ role: 'assistant', text: reply });
  chatBusy = false; rerenderAsk();
  // auto-read her reply aloud (when voice is on) — a worried mum hears reassurance, no tap needed
  if (voiceIsOn()) speak(reply.replace(/\*\*/g, ''), store.lang || 'en');
}
/* Record a spoken question instead of typing. We capture raw PCM via Web Audio and encode
   a 16-bit WAV in the browser — this works on BOTH iPhone (Safari can't make webm/wav via
   MediaRecorder) and Android, and WAV is a format Spitch transcription accepts. Language =
   the one she picked in the chat (store.lang). Sent to the /api/stt proxy. */
function recCleanup() {
  try { recProc && recProc.disconnect(); } catch (e) {}
  try { recSrc && recSrc.disconnect(); } catch (e) {}
  try { recStream && recStream.getTracks().forEach((t2) => t2.stop()); } catch (e) {}
  try { recCtx && recCtx.close(); } catch (e) {}
  recProc = recSrc = recStream = recCtx = null;
}
function micAbort() { if (recState === 'recording') { recCleanup(); recPcm = []; recState = 'idle'; } }
function wavBlob(chunks, inRate, outRate) {
  let len = 0; chunks.forEach((c) => { len += c.length; });
  const flat = new Float32Array(len); let o = 0; chunks.forEach((c) => { flat.set(c, o); o += c.length; });
  // downsample to outRate (mono)
  let data = flat;
  if (outRate < inRate) {
    const ratio = inRate / outRate, n = Math.round(flat.length / ratio); data = new Float32Array(n);
    let i = 0, j = 0; while (j < n) { const next = Math.round((j + 1) * ratio); let s = 0, c = 0; for (; i < next && i < flat.length; i++) { s += flat[i]; c++; } data[j++] = c ? s / c : 0; }
  }
  const buf = new ArrayBuffer(44 + data.length * 2), v = new DataView(buf);
  const wstr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
  wstr(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  wstr(36, 'data'); v.setUint32(40, data.length * 2, true);
  let p = 44; for (let i = 0; i < data.length; i++) { const s = Math.max(-1, Math.min(1, data[i])); v.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7FFF, true); p += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}
async function micToggle() {
  if (recState === 'transcribing') return;
  if (recState === 'recording') {
    recCleanup();
    const blob = wavBlob(recPcm, recRate || 44100, 16000); recPcm = [];
    if (!blob || blob.size < 2000) { recState = 'idle'; chatNote = t('mic.noText'); rerenderAsk(); return; }
    recState = 'transcribing'; chatNote = ''; rerenderAsk();
    try {
      const r = await fetch('api/stt?lang=' + (store.lang || 'en'), { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: blob });
      const data = await r.json().catch(() => null);
      recState = 'idle';
      if (r.ok && data && data.text) { chatNote = ''; rerenderAsk(); const el = document.getElementById('chatInput'); if (el) { el.value = data.text; el.focus(); } }
      else { chatNote = t('mic.noText'); rerenderAsk(); }
    } catch (e) { recState = 'idle'; chatNote = t('mic.noText'); rerenderAsk(); }
    return;
  }
  // start — build the AudioContext synchronously in the tap so iOS unlocks audio
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC) { chatNote = t('mic.permission'); rerenderAsk(); return; }
  try {
    recCtx = new AC();
    const resumeP = recCtx.state === 'suspended' ? recCtx.resume() : Promise.resolve();
    recStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    await resumeP;
    recRate = recCtx.sampleRate; recPcm = [];
    recSrc = recCtx.createMediaStreamSource(recStream);
    recProc = recCtx.createScriptProcessor(4096, 1, 1);
    recProc.onaudioprocess = (e) => { recPcm.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    recSrc.connect(recProc); recProc.connect(recCtx.destination);
  } catch (e) { recCleanup(); recState = 'idle'; chatNote = t('mic.permission'); rerenderAsk(); return; }
  recState = 'recording'; chatNote = ''; rerenderAsk();
}
function screenAsk() {
  const set = askMode === 'baby' ? WORRIES : MAMA_WORRIES;
  const langSel = `<div class="langseg">${LANG_NAMES.map(([c, n]) => `<button class="${(store.lang || 'en') === c ? 'on' : ''}" data-action="lang:${c}">${n}</button>`).join('')}</div>`;
  const bubbles = chatThread.map((m) => m.role === 'user'
    ? `<div class="bubble u">${esc(m.text)}</div>`
    : `<div class="bubble a"><img class="bav" src="assets/mama-help.png" alt="">${esc(m.text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}<button class="bubble-listen" data-say="${esc(m.text.replace(/\*\*/g, ''))}" aria-label="${t('chat.replay')}" title="${t('chat.replay')}">${ICN('speaker', { size: 16 })}</button></div>`).join('');
  const recCls = recState === 'recording' ? ' rec' : '';
  const micIcon = recState === 'recording' ? 'close' : 'mic';
  const placeholder = recState === 'recording' ? t('mic.listening') : recState === 'transcribing' ? t('mic.transcribing') : t('mama.placeholder');
  const noteLine = chatNote ? `<div class="chatnote">${chatNote}</div>` : '';
  const typing = chatBusy ? `<div class="bubble a"><img class="bav" src="assets/mama-help.png" alt=""><span class="typing">…</span></div>` : '';
  const chatBox = (chatThread.length || chatBusy) ? `<div class="chat">${bubbles}${typing}</div>` : '';
  const starters = (chatThread.length || chatBusy) ? '' : `
    <div class="modeseg"><button class="${askMode === 'you' ? 'on' : ''}" data-action="askmode:you">${t('mama.aboutYou')}</button><button class="${askMode === 'baby' ? 'on' : ''}" data-action="askmode:baby">${t('mama.aboutBaby')}</button></div>
    <div class="section-title">${t('mama.tapCommon')}</div>
    <div class="card" style="padding:6px 16px">${askList(set, askMode)}</div>
    <button class="listrow soft mh-support" data-nav="#help/ppd"><div class="ic">${ICN('heart')}</div><div class="lt">${t('mama.support')}<div class="ls">${t('mama.supportSub')}</div></div>${ICN('chevron', { cls: 'muted' })}</button>`;
  return `<section class="screen">${shead(t('mama.title'), '#now', t('mama.intro'))}
    <div class="mh-intro"><img src="assets/mama-help.png" alt="Mama’s Help"><div><div class="mh-name">${t('mama.title')} <span class="mh-tag">${t('mama.tag')}</span></div><div class="muted" style="font-size:12.5px;line-height:1.4">${t('mama.intro')}</div></div></div>
    ${langSel}
    ${chatBox}
    ${noteLine}
    <div class="chatbar"><input id="chatInput" placeholder="${placeholder}" autocomplete="off" ${recState !== 'idle' ? 'disabled' : ''}><button class="chatmic${recCls}" data-action="micrec" aria-label="${t('mic.record')}">${ICN(micIcon)}</button><button class="chatsend" data-action="chatsend" aria-label="Send">${ICN('chevron')}</button></div>
    ${starters}
    <div class="disclaimer">${t('mama.disclaimer')}</div>
  </section>`;
}
function screenPoop() {
  const sel = selectedPoop != null ? POOPS[selectedPoop] : null;
  const band = sel ? `<div class="answer a-${sel.range === 'normal' ? 'ok' : sel.range}">
    <div class="answer-h"><span class="dot" style="background:${sel.color}"></span><b>${t('poop.' + selectedPoop + '.l')}</b>${chip(sel.range === 'normal' ? 'ok' : sel.range)}</div>
    <p>${t('poop.' + selectedPoop + '.n')}</p></div>` : '';
  const grid = POOPS.map((p, i) => `<button class="swatch" data-action="poop:${i}"><span class="dot" style="background:${p.color}"></span><span class="sl">${t('poop.' + i + '.l')}</span></button>`).join('');
  return `<section class="screen">${shead(t('poop.title'), '#check', t('poop.hint'))}
    <p class="capture-hint">${t('poop.hint')}</p>${band}
    <div class="poopgrid">${grid}</div>
    <div class="disclaimer">${t('poop.disclaimer')}</div></section>`;
}
function screenCry() {
  const reasons = CRY_REASONS.map((r) => `<div class="listrow"><div class="ic">${ICN('chevron', { size: 16 })}</div><div class="lt" style="font-weight:600;font-size:14px">${r}</div></div>`).join('');
  const steps = SOOTHE_STEPS.map((s) => `<div class="listrow"><div class="ic">${ICN('heart', { size: 18 })}</div><div class="lt" style="font-weight:600;font-size:14px">${s}</div></div>`).join('');
  const playing = soundOn();
  return `<section class="screen">${shead('Why is baby crying?', '#check', 'Common reasons a baby cries, and ways to soothe.')}
    <div class="card"><h2>Run through these</h2>${reasons}</div>
    <div class="card"><h2>Soothing sounds</h2>
      <p class="muted" style="margin-bottom:10px">Steady sound calms many babies. Hold your phone nearby.</p>
      <div class="sounds">
        <button class="btn btn-soft" data-action="sound:womb">${ICN('moon', { size: 18 })}<span>Womb</span></button>
        <button class="btn btn-soft" data-action="sound:white">${ICN('sparkle', { size: 18 })}<span>White</span></button>
        <button class="btn btn-soft" data-action="sound:shush">${ICN('mic', { size: 18 })}<span>Shush</span></button>
      </div>
      ${playing ? '<button class="btn btn-ghost" style="margin-top:10px" data-action="sound:stop">Stop sound</button>' : ''}
    </div>
    <div class="card"><h2>Ways to soothe</h2>${steps}</div>
    <div class="disclaimer">If crying is constant and the baby has a fever, feeds poorly, or seems unwell, check the danger signs.</div></section>`;
}

/* =================== TRACK =================== */
function screenTrack() {
  const ss = sleepStats(), dc = diaperCountsToday(), fs = feedStatsToday();
  const sleeping = !!store.activeSleep;
  const banner = sleeping
    ? `<button class="sleepbanner" data-action="sleep:toggle">${ICN('moon', { size: 24 })}<div>Asleep — <span class="sleep-elapsed">${fmtDur(activeSleepMin())}</span> so far<small>Tap when baby wakes up</small></div></button>`
    : '';
  const recent = store.logs.slice().sort((a, b) => b.ts - a.ts).slice(0, 7).map((l) =>
    `<div class="listrow"><div class="ic">${ICN(l.type === 'feed' ? 'feed' : l.type === 'diaper' ? 'diaper' : 'moon', { size: 22 })}</div><div class="lt">${logLabel(l)}<div class="ls">${sinceText(l.ts)}</div></div></div>`).join('')
    || '<div class="muted" style="padding:12px 0">No logs yet.</div>';
  return `<section class="screen">${topbar(t('track.title'))}
    ${banner}
    <div class="card"><h2>Today</h2>
      <div class="status">
        <div class="stat"><div class="ic">${ICN('feed', { size: 22 })}</div><div class="val">${fs.count}</div><div class="lab">Feeds</div></div>
        <div class="stat"><div class="ic">${ICN('moon', { size: 22 })}</div><div class="val">${fmtDur(ss.total)}</div><div class="lab">Sleep · ${ss.naps}</div></div>
        <div class="stat"><div class="ic">${ICN('drop', { size: 22 })}</div><div class="val">${dc.wet} / ${dc.dirty}</div><div class="lab">Wet / Dirty</div></div>
      </div>
      <div class="quadlog">
        <button class="btn btn-soft" data-action="log:feed">${ICN('feed', { size: 18 })}<span>Feed</span></button>
        <button class="btn btn-soft" data-action="sleep:toggle">${ICN('moon', { size: 18 })}<span>${sleeping ? 'Wake up' : 'Sleep'}</span></button>
        <button class="btn btn-soft" data-action="diaper:wet">${ICN('drop', { size: 18 })}<span>Wet</span></button>
        <button class="btn btn-soft" data-action="diaper:dirty">${ICN('diaper', { size: 18 })}<span>Dirty</span></button>
      </div>
    </div>
    <div class="card" style="padding:6px 16px">
      ${row('moon', 'Sleep', 'Timer, naps, total & 7-day chart', '#track/sleep')}
      ${row('feed', 'Feeding', 'Breast, bottle & amounts', '#track/feeding')}
      ${row('diaper', 'Diapers', 'Wet & dirty log', '#track/diapers')}
    </div>
    <div class="card" style="padding:6px 16px">
      ${row('syringe', 'Immunisations', 'Schedule + digital card', '#track/vaccines')}
      ${row('star', 'Milestones', 'What to look for by age', '#track/milestones')}
      ${row('ruler', 'Growth', 'Track weight over time', '#track/growth')}
    </div>
    <div class="section-title">Understand &amp; share</div>
    <div class="card" style="padding:6px 16px">
      ${row('sparkle', 'Insights &amp; patterns', 'What Nestling notices in your logs', '#track/insights')}
      ${row('clipboard', 'Health record &amp; export', 'A report for the doctor', '#track/records')}
    </div>
    <div class="section-title">Recent</div>
    <div class="card" style="padding:6px 16px">${recent}</div>
  </section>`;
}
function screenSleep() {
  const sleeping = !!store.activeSleep;
  const ss = sleepStats();
  const days = sleepByDay(7);
  const maxM = Math.max(60, ...days.map((d) => d.mins));
  const bars = days.map((d) => {
    const ht = Math.round((d.mins / maxM) * 88);
    const lab = new Date(d.d0).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2);
    return `<div class="bar"><div class="barfill" style="height:${ht}px" title="${fmtDur(d.mins)}"></div><div class="barlab">${lab}</div></div>`;
  }).join('');
  const sessions = store.logs.filter((l) => l.type === 'sleep').slice().sort((a, b) => b.ts - a.ts).slice(0, 10).map((l) =>
    `<div class="listrow"><div class="ic">${ICN('moon', { size: 20 })}</div><div class="lt">${l.durationMin ? fmtDur(l.durationMin) : 'In progress'}<div class="ls">${new Date(l.ts).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</div></div></div>`).join('')
    || '<div class="muted" style="padding:10px 0">No sleeps logged yet.</div>';
  const timer = sleeping
    ? `<div class="card" style="text-align:center"><div class="muted" style="font-weight:800">Baby is asleep</div><div class="counterbig sleep-elapsed" style="color:var(--sage-deep);margin:6px 0">${fmtDur(activeSleepMin())}</div><button class="btn btn-primary" data-action="sleep:toggle">${ICN('sun', { size: 18 })}<span>Baby woke up</span></button></div>`
    : `<button class="bigtap" data-action="sleep:toggle">${ICN('moon', { size: 30 })}<span>Baby fell asleep</span><span style="font-weight:600;font-size:13px;opacity:.9">Tap to start the sleep timer</span></button>`;
  return `<section class="screen">${shead('Sleep', '#track', 'Sleep tracking — total, naps and patterns.')}
    ${timer}
    <div class="card"><h2>Today</h2><div class="status">
      <div class="stat"><div class="val">${fmtDur(ss.total)}</div><div class="lab">Total</div></div>
      <div class="stat"><div class="val">${ss.naps}</div><div class="lab">Naps</div></div>
      <div class="stat"><div class="val">${fmtDur(ss.longest)}</div><div class="lab">Longest</div></div>
    </div></div>
    <div class="card"><h2>Last 7 days</h2><div class="barchart">${bars}</div></div>
    <div class="card"><h2>Add a past nap</h2>
      <div class="formrow"><input class="input" id="napMin" type="number" inputmode="numeric" placeholder="Minutes, e.g. 45"><button class="btn btn-soft" style="width:auto" data-action="sleep:addNap">${ICN('plus', { size: 18 })}<span>Add</span></button></div></div>
    <div class="section-title">Recent sleeps</div><div class="card" style="padding:6px 16px">${sessions}</div>
  </section>`;
}
function screenFeeding() {
  const fs = feedStatsToday();
  const hist = store.logs.filter((l) => l.type === 'feed').slice().sort((a, b) => b.ts - a.ts).slice(0, 10).map((l) =>
    `<div class="listrow"><div class="ic">${ICN('feed', { size: 20 })}</div><div class="lt">${logLabel(l)}<div class="ls">${sinceText(l.ts)}</div></div></div>`).join('')
    || '<div class="muted" style="padding:10px 0">No feeds yet.</div>';
  return `<section class="screen">${shead('Feeding', '#track', 'Feeding log — breast, bottle and amounts.')}
    <div class="card"><h2>Today</h2><div class="status">
      <div class="stat"><div class="val">${fs.count}</div><div class="lab">Feeds</div></div>
      <div class="stat"><div class="val">${fs.breast}</div><div class="lab">Breast</div></div>
      <div class="stat"><div class="val">${fs.bottle}${fs.bottleMl ? ' · ' + fs.bottleMl + 'ml' : ''}</div><div class="lab">Bottle</div></div>
    </div></div>
    <div class="card"><h2>Log a feed</h2>
      <div class="quadlog" style="margin-top:0">
        <button class="btn btn-soft" data-action="feed:breastL">${ICN('feed', { size: 18 })}<span>Breast L</span></button>
        <button class="btn btn-soft" data-action="feed:breastR">${ICN('feed', { size: 18 })}<span>Breast R</span></button>
        <button class="btn btn-soft" data-action="feed:expressed">${ICN('milk', { size: 18 })}<span>Expressed</span></button>
        <button class="btn btn-soft" data-action="feed:solids">${ICN('heart', { size: 18 })}<span>Solids</span></button>
      </div>
      <div class="formrow"><input class="input" id="feedMl" type="number" inputmode="numeric" placeholder="Bottle amount (ml)"><button class="btn btn-primary" style="width:auto" data-action="feed:bottle">${ICN('plus', { size: 18 })}<span>Bottle</span></button></div>
    </div>
    <div class="section-title">Recent feeds</div><div class="card" style="padding:6px 16px">${hist}</div>
  </section>`;
}
function screenDiapers() {
  const dc = diaperCountsToday();
  const hist = store.logs.filter((l) => l.type === 'diaper').slice().sort((a, b) => b.ts - a.ts).slice(0, 10).map((l) =>
    `<div class="listrow"><div class="ic">${ICN(l.kind === 'dirty' ? 'diaper' : 'drop', { size: 20 })}</div><div class="lt">${logLabel(l)}<div class="ls">${sinceText(l.ts)}</div></div></div>`).join('')
    || '<div class="muted" style="padding:10px 0">No diapers yet.</div>';
  return `<section class="screen">${shead('Diapers', '#track', 'Diaper log — wet and dirty.')}
    <div class="card"><h2>Today</h2><div class="status">
      <div class="stat"><div class="ic">${ICN('drop', { size: 22 })}</div><div class="val">${dc.wet}</div><div class="lab">Wet</div></div>
      <div class="stat"><div class="ic">${ICN('diaper', { size: 22 })}</div><div class="val">${dc.dirty}</div><div class="lab">Dirty</div></div>
    </div>
    <p class="muted" style="margin-top:10px">${dc.wet < 6 ? 'Aim for 6+ wet diapers a day — fewer can mean baby needs more milk.' : 'Healthy number of wet diapers — baby is feeding well.'}</p>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn btn-soft" data-action="diaper:wet">${ICN('drop', { size: 18 })}<span>Wet</span></button>
      <button class="btn btn-soft" data-action="diaper:dirty">${ICN('diaper', { size: 18 })}<span>Dirty</span></button>
      <button class="btn btn-soft" data-action="diaper:both">${ICN('plus', { size: 18 })}<span>Both</span></button>
    </div></div>
    <div class="section-title">Recent</div><div class="card" style="padding:6px 16px">${hist}</div>
  </section>`;
}
function bornTs() {
  if (!store.baby.bornTs) { store.baby.bornTs = Date.now() - (store.baby.ageWeeks || 0) * 7 * 86400000; save(); }
  return store.baby.bornTs;
}
const fmtDue = (ts) => {
  const dd = Math.round((ts - Date.now()) / 86400000);
  if (dd < -1) return 'Overdue by ' + Math.abs(dd) + ' days';
  if (dd <= 0) return 'Due now';
  if (dd <= 14) return 'Due in ' + dd + ' days';
  const wk = Math.round(dd / 7); return 'Due in ' + wk + ' week' + (wk === 1 ? '' : 's');
};
function vaccineStatus(g) {
  const dueTs = bornTs() + g.weeks * 7 * 86400000;
  const allDone = g.items.every((it) => store.vaccinesDone[it.id]);
  const st = allDone ? 'given' : dueTs < Date.now() - 7 * 86400000 ? 'overdue' : dueTs <= Date.now() + 14 * 86400000 ? 'due' : 'upcoming';
  return { dueTs, allDone, st };
}
function screenVaccines() {
  let done = 0, total = 0, next = null;
  const groups = VACCINES.map((g) => {
    const { dueTs, allDone, st } = vaccineStatus(g);
    if (!allDone && !next) next = { g, dueTs, st };
    const items = g.items.map((it) => { total++; const on = !!store.vaccinesDone[it.id]; if (on) done++;
      return `<button class="checkrow" data-action="vacc:${it.id}"><div class="tick ${on ? 'on' : ''}">${on ? ICN('check', { size: 16 }) : ''}</div><div class="ct">${it.n}</div></button>`; }).join('');
    const badge = st === 'given' ? '<span class="vbadge v-ok">Given</span>' : st === 'upcoming' ? '' : `<span class="vbadge v-${st === 'overdue' ? 'urgent' : 'watch'}">${fmtDue(dueTs)}</span>`;
    return `<div class="agehdr">${g.age} ${badge}</div><div class="card" style="padding:6px 16px">${items}</div>`;
  }).join('');
  const on = store.remindVaccines;
  const nextCard = next
    ? `<div class="card vnext"><div class="today-lab">Next due</div>
        <h2 style="margin:2px 0 4px">${next.g.items.filter((it) => !store.vaccinesDone[it.id]).map((it) => it.n).join(', ')}</h2>
        <p style="font-weight:800;margin:0;color:${next.st === 'overdue' ? 'var(--urgent)' : 'var(--sage-deep)'}">${fmtDue(next.dueTs)} · ${new Date(next.dueTs).toLocaleDateString()}</p>
        <div class="btn-row" style="margin-top:12px">
          <button class="btn btn-soft" data-action="vrem:ics">${ICN('calendar', { size: 18 })}<span>Add to calendar</span></button>
          <button class="btn ${on ? 'btn-ghost' : 'btn-primary'}" data-action="vrem:${on ? 'off' : 'on'}">${ICN('bell', { size: 18 })}<span>${on ? 'Reminders on' : 'Remind me'}</span></button>
        </div></div>`
    : `<div class="card"><h2>All caught up 🎉</h2><p class="muted">No immunisations due right now.</p></div>`;
  return `<section class="screen">${shead('Immunisations', '#track', 'Your baby’s immunisation schedule and card.')}
    ${nextCard}
    <div class="card"><p><b>${done}</b> of <b>${total}</b> done. Free at any government PHC — bring this card.</p></div>
    ${groups}
    <div class="disclaimer">Dates are estimated from your baby’s age. “Add to calendar” puts the reminders on your phone, even offline. Tap each vaccine as your baby receives it.</div></section>`;
}
function downloadVaccineICS() {
  const DOB = bornTs(); const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nestling//Vaccines//EN'];
  VACCINES.forEach((g) => {
    if (g.items.every((it) => store.vaccinesDone[it.id])) return;
    const due = new Date(DOB + g.weeks * 7 * 86400000);
    const d = due.getFullYear() + String(due.getMonth() + 1).padStart(2, '0') + String(due.getDate()).padStart(2, '0');
    const names = g.items.filter((it) => !store.vaccinesDone[it.id]).map((it) => it.n).join(', ');
    lines.push('BEGIN:VEVENT', 'UID:nestling-vacc-' + g.weeks + '@nestling', 'DTSTART;VALUE=DATE:' + d,
      'SUMMARY:' + store.baby.name + '’s immunisation — ' + names, 'DESCRIPTION:Free at any government PHC. Bring the immunisation card.',
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Immunisation due tomorrow', 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  download('nestling-vaccines.ics', 'text/calendar', lines.join('\r\n'));
}
function checkVaccineReminders() {
  if (!store.remindVaccines || !('Notification' in window) || Notification.permission !== 'granted') return;
  const DOB = bornTs(), now = Date.now();
  for (const g of VACCINES) {
    if (g.items.every((it) => store.vaccinesDone[it.id])) continue;
    if (DOB + g.weeks * 7 * 86400000 <= now + 3 * 86400000) {
      try { new Notification('Nestling — immunisation due', { body: store.baby.name + ': ' + g.items.filter((it) => !store.vaccinesDone[it.id]).map((it) => it.n).join(', ') + ' is due. Free at any PHC.' }); } catch (e) {}
      break;
    }
  }
}
function screenMilestones() {
  const groups = MILESTONES.map((g) => {
    const items = g.items.map((it) => {
      const on = !!store.milestonesDone[it.id];
      return `<button class="checkrow" data-action="mile:${it.id}"><div class="tick ${on ? 'on' : ''}">${on ? ICN('check', { size: 16 }) : ''}</div><div class="ct">${it.t}</div></button>`;
    }).join('');
    return `<div class="agehdr">${g.age}</div><div class="card" style="padding:6px 16px">${items}</div>`;
  }).join('');
  return `<section class="screen">${shead('Milestones', '#track', 'What to look for as your baby grows.')}
    ${groups}<div class="tip">${ICN('star', { size: 18 })} ${MILESTONE_REDFLAG}</div></section>`;
}
function screenGrowth() {
  const g = store.growth.slice().sort((a, b) => a.ts - b.ts);
  let chart = '<div class="muted" style="padding:10px 0">Add at least two weights to see the trend.</div>';
  if (g.length >= 2) {
    const ws = g.map((x) => x.weight), min = Math.min(...ws), max = Math.max(...ws), W = 300, H = 120, pad = 14;
    const pts = g.map((x, i) => {
      const px = pad + i * (W - 2 * pad) / (g.length - 1);
      const py = H - pad - ((x.weight - min) / ((max - min) || 1)) * (H - 2 * pad);
      return px.toFixed(0) + ',' + py.toFixed(0);
    }).join(' ');
    chart = `<svg viewBox="0 0 ${W} ${H}" class="chart"><polyline points="${pts}" fill="none" stroke="#5E8A6F" stroke-width="3"/></svg>`;
  }
  const list = g.slice().reverse().map((x) => `<div class="listrow"><div class="ic">${ICN('ruler', { size: 20 })}</div><div class="lt">${esc(x.weight)} kg<div class="ls">${fmtDate(x.ts)}</div></div></div>`).join('');
  return `<section class="screen">${shead('Growth', '#track', 'Track your baby’s weight over time.')}
    <div class="card"><h2>Add weight</h2>
      <input class="input" id="gW" type="number" inputmode="decimal" placeholder="Weight in kg, e.g. 4.2">
      <button class="btn btn-primary" data-action="grow:add">${ICN('plus', { size: 18 })}<span>Add weight</span></button></div>
    <div class="card"><h2>Trend</h2>${chart}</div>
    ${list ? '<div class="card" style="padding:6px 16px">' + list + '</div>' : ''}
    <div class="disclaimer">Steady gain is the goal. WHO percentile charts are coming. Tell a health worker if your baby is losing weight.</div></section>`;
}

/* =================== LEARN =================== */
/* ---- location-based health-facility finder (needs internet; nothing stored) ---- */
function haversine(la1, lo1, la2, lo2) {
  const R = 6371, toR = (d) => d * Math.PI / 180;
  const dLa = toR(la2 - la1), dLo = toR(lo2 - lo1);
  const a = Math.sin(dLa / 2) ** 2 + Math.cos(toR(la1)) * Math.cos(toR(la2)) * Math.sin(dLo / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const fmtKm = (km) => km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1) + ' km';
const kindLabel = (k) => ({ clinic: 'Clinic', hospital: 'Hospital', doctors: 'Doctor', pharmacy: 'Pharmacy' })[k] || 'Health facility';
const svcFallback = (msg) => `<div class="disclaimer">${msg}</div>
  <a class="btn btn-soft" href="https://www.google.com/maps/search/health+centre+near+me" target="_blank" rel="noopener">${ICN('pin')}<span>Open map search instead</span></a>`;

function svcLocate() {
  const out = document.getElementById('svcResults');
  if (!out) return;
  if (!navigator.geolocation) { out.innerHTML = svcFallback('Your phone can’t share its location.'); return; }
  out.innerHTML = `<div class="analyzing"><div class="spinner"></div><div class="muted">Finding your location…</div></div>`;
  navigator.geolocation.getCurrentPosition(
    (pos) => svcSearch(pos.coords.latitude, pos.coords.longitude),
    () => { out.innerHTML = svcFallback('Couldn’t get your location. Turn on location and allow it, or search the map.'); },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}
function svcSearch(lat, lon) {
  let out = document.getElementById('svcResults');
  if (!out) return;
  out.innerHTML = `<div class="analyzing"><div class="spinner"></div><div class="muted">Looking for care near you…</div></div>`;
  const filter = 'node["amenity"~"clinic|hospital|doctors|pharmacy"](around:6000,' + lat + ',' + lon + ');way["amenity"~"clinic|hospital|doctors|pharmacy"](around:6000,' + lat + ',' + lon + ');';
  const q = '[out:json][timeout:20];(' + filter + ');out center 50;';
  const ctrl = new AbortController();
  const killer = setTimeout(() => ctrl.abort(), 13000);
  fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: ctrl.signal })
    .then((r) => r.json())
    .then((d) => {
      clearTimeout(killer);
      out = document.getElementById('svcResults') || out;
      const items = (d.elements || []).map((e) => {
        const elat = e.lat != null ? e.lat : (e.center && e.center.lat);
        const elon = e.lon != null ? e.lon : (e.center && e.center.lon);
        if (elat == null) return null;
        const t = e.tags || {};
        return { name: t.name || kindLabel(t.amenity), kind: t.amenity || 'facility',
          phone: t.phone || t['contact:phone'] || '', lat: elat, lon: elon, dist: haversine(lat, lon, elat, elon) };
      }).filter(Boolean).sort((a, b) => a.dist - b.dist).slice(0, 12);
      if (!items.length) { out.innerHTML = svcFallback('No facilities found in the map data near you.'); return; }
      out.innerHTML = '<div class="section-title" style="margin-top:14px">Nearest to you</div><div class="card" style="padding:6px 16px">' +
        items.map((p) => `<div class="listrow"><div class="ic">${ICN(p.kind === 'pharmacy' ? 'milk' : 'pin', { size: 20 })}</div>
          <div class="lt">${esc(p.name)}<div class="ls">${kindLabel(p.kind)} · ${fmtKm(p.dist)}</div></div>
          <a class="iconbtn" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}" target="_blank" rel="noopener" aria-label="Directions">${ICN('pin', { size: 18 })}</a>
          ${p.phone ? `<a class="iconbtn" href="tel:${esc(String(p.phone).replace(/[^\d+]/g, ''))}" aria-label="Call">${ICN('phone', { size: 18 })}</a>` : ''}
        </div>`).join('') + '</div><div class="disclaimer">Distances are straight-line. Your location is used only for this search — it is never saved or sent anywhere else.</div>';
    })
    .catch(() => { clearTimeout(killer); out = document.getElementById('svcResults') || out; if (out) out.innerHTML = svcFallback('The search is taking too long, or there’s no internet. Try the map instead.'); });
}

function screenLearn(sub) {
  if (sub && ARTICLES[sub]) {
    const a = ARTICLES[sub];
    return `<section class="screen">${shead(a.title, '#learn', a.title + '. ' + a.body.replace(/<[^>]+>/g, ' '))}<div class="card article">${a.body}</div></section>`;
  }
  if (sub === 'services') {
    const list = SERVICES.map((s) => `<div class="card"><h2>${s.n}</h2><p class="muted">${s.how}</p></div>`).join('');
    return `<section class="screen">${shead('Find care near you', '#learn', 'Find health centres, hospitals and pharmacies near you.')}
      <button class="btn btn-primary" data-action="svc:locate">${ICN('pin')}<span>Find clinics near me</span></button>
      <div id="svcResults"></div>
      <div class="section-title" style="margin-top:16px">What’s usually free</div>
      ${list}
      <div class="disclaimer">Most child health services — immunisation, weighing, antenatal care — are free at government Primary Health Centres.</div></section>`;
  }
  if (sub === 'checklist') return checklistScreen('Newborn checklist', '#learn', 'newborn', NEWBORN_CHECKLIST);
  return `<section class="screen">${topbar(t('learn.title'))}
    <div class="section-title">Practical help</div>
    <div class="card" style="padding:6px 16px">
      ${row('pin', 'Free services near you', 'Immunisation, antenatal, malaria', '#learn/services')}
      ${row('clipboard', 'Newborn checklist', 'What you actually need', '#learn/checklist')}
    </div>
    <div class="section-title">Care made simple</div>
    <div class="card" style="padding:6px 16px">
      ${Object.keys(ARTICLES).map((k) => `<button class="listrow soft" data-nav="#learn/${k}"><div class="ic">${ICN(ARTICLES[k].icon)}</div><div class="lt">${ARTICLES[k].title}</div>${ICN('chevron', { cls: 'muted' })}</button>`).join('')}
    </div>
    <div class="disclaimer">Audio + animated guides in English, Pidgin, Hausa, Yoruba and Igbo are coming.</div></section>`;
}
function checklistScreen(title, back, key, items) {
  const done = store.checklists[key] || (store.checklists[key] = {});
  const rows = items.map((it, i) => `<button class="checkrow" data-action="chk:${key}:${i}"><div class="tick ${done[i] ? 'on' : ''}">${done[i] ? ICN('check', { size: 16 }) : ''}</div><div class="ct">${it}</div></button>`).join('');
  return `<section class="screen">${shead(title, back, title)}<div class="card" style="padding:6px 16px">${rows}</div></section>`;
}

/* =================== YOU (Mama) =================== */
/* =================== MEMBERSHIP + CONSULTS =================== */
const isMember = () => store.account.registered && store.account.memberUntil > Date.now();

const JOIN_PERKS = `<div class="perks">
  <div class="perk">${ICN('syringe', { size: 20 })}<span>Vaccine &amp; clinic scheduling + reminders</span></div>
  <div class="perk">${ICN('milk', { size: 20 })}<span>Lactation (breastfeeding) consults</span></div>
  <div class="perk">${ICN('check', { size: 20 })}<span>Doctor consults for mother &amp; baby</span></div>
  <div class="perk">${ICN('heart', { size: 20 })}<span>Postnatal counselling &amp; mood support</span></div>
  <div class="perk">${ICN('hen', { size: 20 })}<span>Ask Mama’s Help, our AI nurse, any time</span></div>
</div>`;

const CONSULTS = {
  lactation: { title: 'Lactation support', icon: 'milk', who: 'a trained breastfeeding counsellor', blurb: 'Help with latching, low milk supply, pain, or feeding while working or sick.', price: 'from ₦500' },
  doctor: { title: 'Doctor — mother & baby', icon: 'check', who: 'an MDCN-registered doctor', blurb: 'Talk to a doctor about a health concern for you or your baby.', price: 'from ₦1,000' },
  ppd: { title: 'Talk to a counsellor', icon: 'heart', who: 'a trained counsellor', blurb: 'Confidential support for low mood, anxiety, or feeling overwhelmed after birth.', price: 'from ₦1,000', crisis: true }
};
// Real staffed WhatsApp line, e.g. '2348012345678'. Empty = no nurse line yet, so the button is hidden.
const WA_NUMBER = '';
let careBooked = null;
function consultUrgentCTA() {
  const wa = WA_NUMBER ? 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent('Hello Nestling, I need urgent help with my baby.') : '';
  return `<div class="danger" style="cursor:default;margin-bottom:10px">${ICN('alert', { size: 24 })}<div>${t('care.goNow')}</div></div>
    <a class="btn btn-danger" href="tel:112">${ICN('phone')}<span>${t('care.call112')}</span></a>
    <button class="btn btn-soft" style="margin-top:10px" data-nav="#learn/services">${ICN('pin', { size: 18 })}<span>${t('care.findCare')}</span></button>
    ${wa ? `<a class="btn btn-soft" style="margin-top:10px" href="${wa}" target="_blank" rel="noopener">${ICN('phone', { size: 18 })}<span>${t('care.nurse')}</span></a>` : ''}`;
}

function screenJoin() {
  if (isMember()) {
    const until = new Date(store.account.memberUntil).toLocaleDateString();
    return `<section class="screen">${shead('Your membership', '#you', 'Your Nestling membership.')}
      <div class="band band-ok">${ICN('heart', { size: 38 })}<h2>You’re a member 💛</h2><p>Active until ${until}</p></div>
      <div class="card"><h2>What you have</h2>${JOIN_PERKS}</div>
      <div class="disclaimer">Thank you for supporting Nestling — your membership helps keep care affordable for every mother. Emergency danger-sign checks are always free.</div></section>`;
  }
  return `<section class="screen">${shead('Join Nestling', '#you', 'Join Nestling for one US dollar a year.')}
    <div class="card" style="text-align:center">
      <div class="henavatar" style="margin:4px auto 10px">${ICN('hen', { size: 30 })}</div>
      <h2 style="font-size:20px">Become a member</h2>
      <p class="muted">A full year of Nestling — just <b>$1</b>.</p>
    </div>
    <div class="card"><h2>Membership unlocks</h2>${JOIN_PERKS}</div>
    <input class="input" id="memName" placeholder="Your name" value="${esc(store.account.name || '')}">
    <input class="input" id="memPhone" inputmode="tel" placeholder="Phone (for reminders & consults)" value="${esc(store.account.phone || '')}">
    <button class="btn btn-primary" data-action="join:pay">${ICN('heart')}<span>Join — $1 / year</span></button>
    <div class="disclaimer">Pay by card or bank transfer (Paystack). Emergency danger-sign checks are always free, member or not.</div></section>`;
}

function upsell(title, msg) {
  return `<section class="screen">${shead(title, '#you', msg)}
    <div class="card" style="text-align:center"><div class="henavatar" style="margin:4px auto 10px">${ICN('hen', { size: 30 })}</div>
      <h2>${title}</h2><p class="muted">${msg}</p></div>
    <div class="card"><h2>Membership unlocks</h2>${JOIN_PERKS}</div>
    <button class="btn btn-primary" data-nav="#join">${ICN('heart')}<span>Join — $1 / year</span></button></section>`;
}

function screenConsults(sub) {
  if (sub && CONSULTS[sub]) {
    const c = CONSULTS[sub];
    const gated = (sub === 'lactation' || sub === 'doctor') && !isMember();
    if (gated) return upsell(c.title, c.title + ' consults come with Nestling membership — $1 a year.');
    const crisis = c.crisis ? `<div class="danger" style="cursor:default">${ICN('alert', { size: 24 })}<div>In crisis right now?<small>If you might harm yourself or your baby, treat it as an emergency and get help immediately.</small></div></div>` : '';
    const confirm = careBooked === sub ? `<div class="band band-ok">${ICN('check', { size: 36 })}<h2>Request sent</h2><p>We’ll reach you on WhatsApp to arrange your consult.</p></div>` : '';
    const wa = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent('Hi Nestling, I would like a ' + c.title.toLowerCase() + ' consult.');
    return `<section class="screen">${shead(c.title, '#help', c.title + '. ' + c.blurb)}
      ${crisis}${confirm}
      <div class="card"><p>Connect with ${c.who}.</p><p class="muted">${c.blurb}</p>
        <div class="weather" style="margin-top:10px">${ICN('clock', { size: 16 })} ${c.price} · billed after your consult</div></div>
      <a class="btn btn-primary" href="${wa}" target="_blank" rel="noopener">${ICN('phone')}<span>Chat on WhatsApp to book</span></a>
      <button class="btn btn-soft" style="margin-top:10px" data-action="care:book:${sub}">${ICN('bell', { size: 18 })}<span>Request a callback</span></button>
      <div class="disclaimer">Connects you to a real ${c.who}. You’ll see the price and confirm before any charge — you pay after the consult.</div></section>`;
  }
  return `<section class="screen">${topbar(t('help.title'))}
    <div class="section-title">Free, any time</div>
    <div class="card" style="padding:6px 16px">
      ${row('search', 'Ask Mama’s Help', 'Quick answers to your worries', '#now/ask')}
      ${row('pin', 'Find care near you', 'Clinics, hospitals, pharmacies', '#learn/services')}
    </div>
    <div class="section-title">Talk to a professional</div>
    <div class="card" style="padding:6px 16px">
      ${row('milk', 'Lactation support', isMember() ? 'Breastfeeding help' : 'With membership', '#help/lactation')}
      ${row('check', 'Doctor — mother & baby', isMember() ? 'A health concern' : 'With membership', '#help/doctor')}
      ${row('heart', 'Talk to a counsellor', 'Low mood & overwhelm — free', '#help/ppd')}
    </div>
    ${isMember() ? '' : `<button class="insightpeek" data-nav="#join">${ICN('heart', { size: 22 })}<div><div style="font-weight:800">Join Nestling — $1 a year</div><div class="muted" style="font-size:12.5px;margin-top:2px">Unlocks lactation & doctor consults, reminders & more</div></div>${ICN('chevron', { cls: 'muted' })}</button>`}
    <div class="disclaimer">Mama’s Help and the danger-sign checks are always free. Consults are billed after, at standard rates — Mama’s Help guides you and never diagnoses.</div></section>`;
}

function screenYou(sub, sub2) {
  if (sub === 'mood') return screenMood();
  if (sub === 'journal') return screenJournal();
  if (sub === 'family') return screenFamily(sub2);
  if (sub === 'cycle') return screenCycle();
  if (sub === 'pregnancy') return screenPregnancy();
  if (sub === 'settings') return screenSettings();
  const affirm = pickOfDay(AFFIRMATIONS);
  return `<section class="screen">${topbar(t('me.title'))}
    <div class="affirm">${ICN('heart', { size: 22 })}<div><div class="muted" style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em">For you today</div><div style="font-weight:700;margin-top:2px">${affirm}</div></div></div>
    <button class="insightpeek" data-nav="#join">${ICN('heart', { size: 22 })}
      <div><div style="font-weight:800">${isMember() ? 'You’re a member 💛' : 'Join Nestling — $1 a year'}</div>
      <div class="muted" style="font-size:12.5px;margin-top:2px">${isMember() ? 'Active until ' + new Date(store.account.memberUntil).toLocaleDateString() : 'Unlock consults, reminders & Mama’s Help'}</div></div>${ICN('chevron', { cls: 'muted' })}</button>
    <div class="card" style="padding:6px 16px">
      ${row('chat', 'Talk to Mama’s Help', 'A friend for your questions & worries', '#now/ask')}
      ${row('phone', 'Talk to a professional', 'Lactation, doctor, counsellor', '#care')}
      ${row('smile', 'How are you today?', 'Mood check-in & support', '#you/mood')}
      ${row('drop', 'Cycle & periods', 'Periods, fertile days & symptoms', '#me/cycle')}
      ${row('pen', 'Baby journal & memories', 'Capture the moments', '#you/journal')}
      ${row('users', 'Family circle', 'Share with partner & grandma', '#you/family')}
      ${row('heart', 'Caring for you after birth', 'Recovery & danger signs', '#learn/postpartum')}
      ${row('bump', 'Pregnancy tools', 'Kick counter, contractions, bag', '#you/pregnancy')}
      ${row('bell', 'Baby & app settings', 'Name, age, language', '#you/settings')}
    </div></section>`;
}
function screenMood() {
  const labels = ['Very low', 'Low', 'Okay', 'Good', 'Great'];
  const recent = store.moods.slice(-5).reverse().map((m) => `<div class="listrow"><div class="ic">${ICN('smile', { size: 20 })}</div><div class="lt">${labels[m.score - 1] || ''}<div class="ls">${fmtDate(m.ts)}</div></div></div>`).join('');
  let support = '';
  if (moodSel != null) {
    support = moodSel <= 2
      ? `<div class="answer a-watch"><div class="answer-h">${chip('watch')}<b>It’s okay to not be okay</b></div><p>Many mothers feel low after birth. Talk to someone you trust and tell a health worker. If you ever have thoughts of harming yourself or the baby, get help <b>now</b> — that is an emergency, not a weakness.</p></div>`
      : `<div class="answer a-ok"><div class="answer-h">${chip('ok')}<b>Glad to hear it, Mama</b></div><p>Keep doing what nourishes you — rest, food, water, and a little support.</p></div>`;
  }
  return `<section class="screen">${shead('How are you?', '#you', 'How are you feeling today, Mama?')}
    <div class="card"><h2>How are you feeling today?</h2>
      <div class="moodscale">${labels.map((l, i) => `<button class="${moodSel === i + 1 ? 'on' : ''}" data-action="mood:${i + 1}">${i + 1}</button>`).join('')}</div>
      <div class="scalelabels"><span>Very low</span><span>Great</span></div></div>
    ${support}
    ${recent ? '<div class="section-title">Recent</div><div class="card" style="padding:6px 16px">' + recent + '</div>' : ''}
    <div class="disclaimer">You matter too. This is a simple check-in, not a diagnosis — reach out to a health worker if low feelings persist.</div></section>`;
}
function screenJournal() {
  const list = store.memories.slice().reverse().map((m) => `<div class="mem"><div class="mt">${esc(m.title)}</div>${m.note ? '<div style="font-size:14px;margin:3px 0">' + esc(m.note) + '</div>' : ''}<div class="md">${fmtDate(m.ts)}</div></div>`).join('')
    || '<div class="muted" style="padding:12px 0">No memories yet — capture the first one.</div>';
  return `<section class="screen">${shead('Journal & memories', '#you', 'Capture your baby’s moments.')}
    <div class="card"><h2>Add a memory</h2>
      <input class="input" id="memTitle" placeholder="Title — e.g. First smile!">
      <input class="input" id="memNote" placeholder="A few words (optional)">
      <button class="btn btn-primary" data-action="mem:add">${ICN('plus', { size: 18 })}<span>Save memory</span></button></div>
    <button class="btn btn-soft" data-action="card:make">${ICN('download')}<span>Make a milestone card to share</span></button>
    <div class="section-title" style="margin-top:16px">Memories</div>
    <div class="card">${list}</div></section>`;
}
const ROLE_LABEL = { carer: 'Carer', watcher: 'Watcher', coparent: 'Co-parent' };
const ROLE_ICON = { carer: 'users', watcher: 'smile', coparent: 'heart' };
const ROLE_DESC = {
  carer: 'Can see baby’s day and log feeds, sleep, diapers and checks. Can’t delete records or spend money.',
  watcher: 'Can see the daily glance and milestones. Can’t change anything.',
  coparent: 'Full access, including the doctor report. Can’t remove people or manage membership.'
};
let famDraft = { role: null, code: null };
function genCode(name) {
  const nm = ((name || 'BABY').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)) || 'BABY';
  const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = ''; for (let i = 0; i < 4; i++) r += al[Math.floor(Math.random() * al.length)];
  return 'NEST-' + nm + '-' + r;
}
function screenFamily(sub) {
  if (sub === 'join') {
    return `<section class="screen">${shead('Join a nest', '#me/family', 'Enter the code a family member shared with you.')}
      <div class="card"><h2>Have a code?</h2>
        <input class="input" id="joinCode" placeholder="e.g. NEST-ADA-7F3K">
        <input class="input" id="joinName" placeholder="Your name">
        <button class="btn btn-primary" data-action="fam:join">${ICN('users')}<span>Join the nest</span></button>
        <p class="muted" style="font-size:12.5px;margin-top:10px">The code sets your role and which baby you’re helping with. Each phone keeps its own notes for now — live sharing across phones is coming.</p></div></section>`;
  }
  const list = store.family.map((f, i) => `<div class="fam"><div class="av">${esc((f.name || f.code || '?').slice(0, 1).toUpperCase())}</div><div class="lt">${esc(f.name || f.code)}<div class="ls">${ROLE_LABEL[f.role] || f.role || 'Family'}${f.status === 'invited' ? ' · invited' : ''}</div></div><button class="iconbtn" data-action="fam:remove:${i}" aria-label="Remove">${ICN('close', { size: 16 })}</button></div>`).join('')
    || '<div class="muted" style="padding:12px 0">No one added yet.</div>';
  const roleCards = ['carer', 'watcher', 'coparent'].map((r) => `<button class="rolecard ${famDraft.role === r ? 'on' : ''}" data-action="fam:role:${r}"><div class="ic">${ICN(ROLE_ICON[r])}</div><div><div class="rt">${ROLE_LABEL[r]}</div><div class="rs">${ROLE_DESC[r]}</div></div></button>`).join('');
  let invite = '';
  if (famDraft.role && famDraft.code) {
    const wa = 'https://wa.me/?text=' + encodeURIComponent('Come help watch over ' + store.baby.name + ' on Nestling (as ' + ROLE_LABEL[famDraft.role] + '). Open the app, tap Me › Family circle › “I have a code”, and enter ' + famDraft.code);
    invite = `<div class="card"><h2>Invite code</h2>
      <div class="codebox">${famDraft.code}</div>
      <a class="btn btn-primary" href="${wa}" target="_blank" rel="noopener">${ICN('phone')}<span>Invite on WhatsApp</span></a>
      <button class="btn btn-soft" style="margin-top:10px" data-action="fam:save">${ICN('plus', { size: 18 })}<span>Add to circle</span></button>
      <p class="muted" style="font-size:12.5px;margin-top:10px">${ROLE_DESC[famDraft.role]}</p></div>`;
  }
  return `<section class="screen">${shead('Family circle', '#me', 'Add the people who help care for your baby.')}
    <div class="card"><h2>Invite someone</h2><p class="muted" style="margin:0 0 10px">Choose what they can do:</p>
      <div class="roles">${roleCards}</div></div>
    ${invite}
    <div class="card"><h2>Your circle</h2>${list}</div>
    <button class="btn btn-ghost" data-nav="#me/family/join">${ICN('users')}<span>I have a code</span></button>
    <div class="disclaimer" style="margin-top:14px">Right now each phone keeps its own notes — family can log on their own phone, and you can share the health record (Track › Health record) any time. Live sharing across phones is coming; your codes and roles carry over.</div></section>`;
}
function finishPregOnboard() {
  save();
  if (!store.onboarded || welcomeStep === 'preg') {
    if (db.cloudConfigured() && !cloudUser) { welcomeStep = 'account'; authNote = ''; renderWelcome(); } // offer cloud backup before finishing
    else { store.onboarded = true; welcomeStep = 0; save(); location.hash = '#me/pregnancy'; render(); }
  } else { rerender(); }
}
/* After the onboarding "create account / maybe later" step: continue to where the user was headed. */
function acctContinue() {
  if (store.pregnancy.on) { store.onboarded = true; welcomeStep = 0; save(); location.hash = '#me/pregnancy'; render(); }
  else { welcomeStep = 3; authNote = ''; renderWelcome(); }
}
const fmtMs = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + 'm ' + (s % 60) + 's'; };
const gaText = (pi) => pi.gaDaysRem ? t('preg.weeksDaysUnit', { w: pi.gaWeeks, d: pi.gaDaysRem }) : t('preg.weeksUnit', { n: pi.gaWeeks });
const triKey = (tri) => tri === 1 ? 'preg.ga.tri1' : tri === 2 ? 'preg.ga.tri2' : 'preg.ga.tri3';
const weeklyTipKey = (w) => (PREG_WEEKLY.find((x) => w <= x.max) || PREG_WEEKLY[PREG_WEEKLY.length - 1]).key;
function pregDateInputs() {
  return `<label class="lbl">${t('onb.preg.byWeeks')}</label>
    <div class="dateset"><input class="input" id="pregWeeks" type="number" inputmode="numeric" min="1" max="42" placeholder="${t('onb.preg.weeksPh')}"><button class="btn btn-soft" data-action="preg:saveweeks">OK</button></div>
    <label class="lbl" style="margin-top:12px">${t('onb.preg.byEdd')}</label>
    <div class="dateset"><input class="input" id="pregEdd" type="date"><button class="btn btn-soft" data-action="preg:saveedd">OK</button></div>`;
}
function ancCardHtml(pi) {
  const cur = pi.has ? pi.gaWeeks : null;
  const next = pi.has ? ANC_CONTACTS.find((w) => w >= cur) : null;
  const rows = ANC_CONTACTS.map((w) => {
    let st = '', cls = 'later';
    if (pi.has) { if (w < cur - 1) { st = t('anc.done'); cls = 'done'; } else if (w === next) { st = t('anc.soon'); cls = 'soon'; } else { st = t('anc.later'); } }
    return `<div class="anc-row ${cls}"><span class="anc-wk">${t('anc.week', { n: w })}</span><span class="anc-st">${st}</span></div>`;
  }).join('');
  const nextLine = (pi.has && next) ? `<p class="muted" style="margin:12px 0 0;font-weight:700;color:var(--sage-deep)">${t('anc.next', { weeks: next })}</p>` : `<p class="muted" style="margin:12px 0 0">${t('anc.bookEarly')}</p>`;
  return `<div class="card"><h2>${t('anc.title')}</h2><p class="muted" style="font-size:13px;margin:0 0 12px">${t('anc.intro')}</p>
    <div class="anc-grid">${rows}</div>${nextLine}
    <div class="muted" style="font-size:12px;margin-top:10px">${t('anc.nigeriaNote')}</div></div>`;
}
function kickCardHtml(pi) {
  if (pi.has && pi.gaWeeks < 28) return `<div class="card"><h2>${t('kick.title')}</h2><p class="muted">${t('kick.tooEarly')}</p></div>`;
  const kc = kicks.length;
  const mins = kc >= 1 ? Math.round((Date.now() - kicks[0]) / 60000) : 0;
  const over2h = kc >= 1 && kc < 10 && (Date.now() - kicks[0]) > 2 * 3600000;
  const status = kc >= 10 ? t('kick.done', { mins }) : over2h ? t('kick.worry') : t('kick.progress', { count: kc, mins });
  return `<div class="card"><h2>${t('kick.title')}</h2>
    <p class="muted" style="font-size:13px;margin:0 0 12px">${t('kick.how')}</p>
    <button class="bigtap" data-action="kick:add">${ICN('foot', { size: 30 })}<span class="counterbig">${kc}</span><span>${t('kick.tap')}</span></button>
    <p style="margin-top:10px;${over2h ? 'color:var(--urgent);font-weight:700' : 'color:var(--muted)'}">${status}</p>
    <button class="btn btn-ghost" data-action="kick:reset">${t('kick.reset')}</button>
    <div class="disclaimer" style="margin-top:10px">${t('kick.note')}</div></div>`;
}
function contractionCardHtml(pi) {
  const cons = contractions;
  const inProgress = cons.length && cons[cons.length - 1].stop == null;
  const recent = cons.filter((c) => Date.now() - c.start < 3600000);
  let reading = '', is511 = false;
  if (recent.length >= 2) {
    const starts = recent.map((c) => c.start);
    const gaps = []; for (let i = 1; i < starts.length; i++) gaps.push(starts[i] - starts[i - 1]);
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const lens = recent.filter((c) => c.stop).map((c) => c.stop - c.start);
    const avgLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
    const span = starts[starts.length - 1] - starts[0];
    reading = t('contraction.reading', { gap: fmtMs(avgGap), length: avgLen ? fmtMs(avgLen) : '—', span: fmtMs(span) });
    is511 = avgGap <= 6 * 60000 && avgLen >= 45000 && span >= 50 * 60000;
  }
  const alert = is511 ? `<div class="danger" style="margin:10px 0 0">${ICN('alert', { size: 22 })}<div>${t('contraction.go511')}</div></div>` : '';
  const pretermNote = (pi.has && pi.preterm) ? `<div class="disclaimer" style="margin-top:10px;background:#FCEDEC;color:#9B2F28">${t('contraction.preterm')}</div>` : '';
  return `<div class="card"><h2>${t('contraction.title')}</h2>
    <button class="btn btn-primary" data-action="contraction:tap">${ICN('clock')}<span>${inProgress ? t('contraction.tapStop') : t('contraction.tapStart')}</span></button>
    <p class="muted" style="margin-top:10px">${reading || t('contraction.recorded', { n: cons.length })}</p>
    ${alert}${pretermNote}
    <button class="btn btn-ghost" style="margin-top:10px" data-action="contraction:reset">${t('kick.reset')}</button>
    <div class="disclaimer" style="margin-top:10px">${t('contraction.rule')}<br><br>${t('contraction.exceptions')}</div></div>`;
}
function screenPregnancy() {
  if (!store.pregnancy.on) {
    return `<section class="screen">${shead(t('preg.secTitle'), '#you', t('preg.secSub'))}
      <div class="card"><h2>${t('now.imExpecting')}</h2><p class="muted">Turn on pregnancy tools — follow your weeks, antenatal visits, kicks, contractions and the danger signs.</p>
        <button class="btn btn-primary" style="margin-top:12px" data-action="preg:toggle">${ICN('bump')}<span>${t('onb.preg.save')}</span></button></div></section>`;
  }
  const pi = pregInfo();
  const gaCard = pi.has
    ? `<div class="card"><div class="today-lab">${t(triKey(pi.trimester))}</div>
        <h2 style="margin:0">${t('preg.ga.have', { ga: gaText(pi) })}</h2>
        <p class="muted" style="margin:6px 0 0">${t('preg.ga.countdown', { weeksLeft: pi.weeksLeft, date: pi.eddDate })}</p>
        <div class="tip" style="margin:12px 0 0">${t(weeklyTipKey(pi.gaWeeks))}</div>
        <p class="muted" style="font-size:12px;margin:10px 0 0">${t('preg.ga.estimate')}</p></div>`
    : `<div class="card"><h2>${t('preg.secTitle')}</h2><p class="muted">${t('preg.ga.missing')}</p>${pregDateInputs()}</div>`;
  const dangerCard = `<div class="card"><h2>${t('pregdanger.title')}</h2><p class="muted" style="margin:0 0 10px">${t('pregdanger.sub')}</p>
    ${PREG_DANGER.map((d) => `<div class="listrow"><div class="ic" style="${d.band === 'urgent' ? 'color:var(--urgent)' : ''}">${ICN(d.band === 'urgent' ? 'alert' : 'shield', { size: 18 })}</div><div class="lt" style="font-weight:600;font-size:13.5px;line-height:1.4">${t(d.key)}</div></div>`).join('')}
    <div class="disclaimer" style="margin-top:10px">${t('pregdanger.disclaimer')}</div></div>`;
  return `<section class="screen">${shead(t('preg.secTitle'), '#you', t('preg.secSub'))}
    ${gaCard}
    ${ancCardHtml(pi)}
    ${kickCardHtml(pi)}
    ${contractionCardHtml(pi)}
    ${dangerCard}
    ${checklistInline('Hospital bag', 'bag', HOSPITAL_BAG)}
    <button class="btn btn-soft" style="margin-top:6px" data-action="preg:toggle">Turn off pregnancy tools</button></section>`;
}
function checklistInline(title, key, items) {
  const done = store.checklists[key] || (store.checklists[key] = {});
  const rows = items.map((it, i) => `<button class="checkrow" data-action="chk:${key}:${i}"><div class="tick ${done[i] ? 'on' : ''}">${done[i] ? ICN('check', { size: 16 }) : ''}</div><div class="ct">${it}</div></button>`).join('');
  return `<div class="card"><h2>${title}</h2><div style="padding:0 0">${rows}</div></div>`;
}
function screenCycle() {
  const DAY = 86400000;
  const periods = (store.cycle.periods || []).slice().sort((a, b) => a - b);
  const sym = store.cycle.symptoms || [];
  let predictCard;
  if (periods.length) {
    let avg = 28;
    if (periods.length >= 2) { let s = 0, n = 0; for (let i = 1; i < periods.length; i++) { const d = Math.round((periods[i] - periods[i - 1]) / DAY); if (d >= 18 && d <= 45) { s += d; n++; } } if (n) avg = Math.round(s / n); }
    const last = periods[periods.length - 1], next = last + avg * DAY, ov = next - 14 * DAY;
    const dleft = Math.round((next - Date.now()) / DAY);
    const cycleDay = Math.floor((Date.now() - last) / DAY) + 1;
    predictCard = `<div class="card vnext"><div class="today-lab">Your cycle</div>
      <p style="margin:2px 0 0;font-weight:800">Day ${cycleDay} · average ${avg}-day cycle</p>
      <p class="muted" style="margin:6px 0 0">Next period: <b>${new Date(next).toLocaleDateString()}</b> (${dleft >= 0 ? 'in ' + dleft + ' days' : Math.abs(dleft) + ' days ago'})<br>Fertile days around: <b>${new Date(ov - 4 * DAY).toLocaleDateString()} – ${new Date(ov + DAY).toLocaleDateString()}</b></p></div>`;
  } else {
    predictCard = `<div class="card"><h2>Track your cycle</h2><p class="muted">Log the first day of your period and Nestling will estimate your next period and fertile days.</p></div>`;
  }
  const painy = sym.filter((s) => s.pain >= 2);
  const fc = {}; painy.forEach((s) => (s.foods || '').split(',').map((f) => f.trim().toLowerCase()).filter(Boolean).forEach((f) => { fc[f] = (fc[f] || 0) + 1; }));
  const top = Object.entries(fc).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const notice = top.length ? `<div class="insight i-watch"><div class="ic">${ICN('sparkle')}</div><div class="ib"><div class="it">On the days you felt pain, you often had</div><div class="ix">${top.map(([f, n]) => esc(f) + ' (' + n + '×)').join(', ')}. It may be worth watching whether these affect you.</div></div></div>` : '';
  const recent = sym.slice().sort((a, b) => b.ts - a.ts).slice(0, 6).map((s) => `<div class="listrow"><div class="ic">${ICN('heart', { size: 20 })}</div><div class="lt">${['No pain', 'Mild', 'Moderate', 'Severe'][s.pain] || '—'}${s.foods ? ' · ' + esc(s.foods) : ''}<div class="ls">${new Date(s.ts).toLocaleDateString()}</div></div></div>`).join('') || '<div class="muted" style="padding:10px 0">No entries yet.</div>';
  const painSeg = ['No pain', 'Mild', 'Moderate', 'Severe'].map((l, i) => `<button class="seg-pain ${cyclePain === i ? 'on' : ''}" data-action="cycle:pain:${i}">${l}</button>`).join('');
  return `<section class="screen">${shead('Cycle & periods', '#me', 'Track your periods, fertile days, and what affects how you feel.')}
    ${predictCard}
    <button class="btn btn-primary" data-action="cycle:period">${ICN('drop')}<span>My period started today</span></button>
    <div class="card" style="margin-top:14px"><h2>How do you feel today?</h2>
      <div class="painseg">${painSeg}</div>
      <input class="input" id="cycleFoods" placeholder="Foods today — e.g. beans, milk, pepper" style="margin-top:12px">
      <button class="btn btn-soft" data-action="cycle:log">${ICN('plus', { size: 18 })}<span>Save how I feel</span></button></div>
    ${notice}
    <div class="section-title">Recent</div><div class="card" style="padding:6px 16px">${recent}</div>
    <div class="disclaimer">Private to your phone. Estimates are a guide — not contraception or medical advice.</div></section>`;
}
function screenSettings() {
  return `<section class="screen">${shead('Settings', '#you', 'Baby and app settings.')}
    <div class="card"><h2>Your baby</h2>
      <label class="lbl">Name</label>
      <input class="input" id="babyName" value="${esc(store.baby.name)}">
      <label class="lbl">Age in weeks</label>
      <input class="input" id="babyWeeks" type="number" inputmode="numeric" value="${esc(store.baby.ageWeeks)}">
    </div>
    <div class="card"><h2>${t('set.language')}</h2><div class="langseg">${LANG_NAMES.map(([c, n]) => `<button class="${(store.lang || 'en') === c ? 'on' : ''}" data-action="lang:${c}">${n}</button>`).join('')}</div></div>
    <div class="card"><h2>${t('set.voice')}</h2>
      <button class="toggle-row" data-action="mute" aria-pressed="${voiceIsOn()}">
        <div class="lt">${t('set.readAloud')}<div class="ls">${t('set.readAloudSub')}</div></div>
        <span class="toggle ${voiceIsOn() ? 'on' : ''}" aria-hidden="true"><span class="knob"></span></span>
      </button>
    </div>
    <div class="card"><h2>Backup</h2>
      ${!db.cloudConfigured()
        ? `<p class="muted">Backup is off. Your records stay on this phone only.</p>`
        : cloudUser
          ? `<p class="muted">Saved to your Nestling account <b>${esc(cloudUser.email || '')}</b>.</p>
             <div class="muted sync-status" style="font-size:12px;margin-top:4px">${syncLabel()}</div>
             <button class="btn btn-soft" style="margin-top:12px" data-action="auth:signout">Sign out</button>
             <button class="btn btn-ghost" style="margin-top:8px;color:var(--urgent)" data-action="auth:delete">Delete my account and backup</button>`
          : `<p class="muted" style="font-size:13px">Save ${esc(store.baby.name || 'your baby')}’s record to a Nestling account so you never lose it and can open it on another phone. Your account is protected by your password.</p>
             ${authNote ? `<div class="chatnote" style="margin:10px 0">${esc(authNote)}</div>` : ''}
             <input class="input" id="authEmail" type="email" inputmode="email" autocomplete="username" placeholder="Email" style="margin-top:8px">
             <input class="input" id="authPw" type="password" autocomplete="current-password" placeholder="Password (8+ characters)" style="margin-top:8px">
             <div class="btn-row" style="margin-top:10px"><button class="btn btn-primary" data-action="auth:signup">Create backup</button><button class="btn btn-soft" data-action="auth:signin">Sign in</button></div>`}
    </div>
    <div class="card"><h2>Privacy</h2><p class="muted">Your data stays on this phone${db.cloudConfigured() ? ', plus a copy in your Nestling account if you sign in above' : ''}. Nestling does not sell your data. Camera checks (jaundice, anaemia, breathing) are analysed on the phone and the photos are never uploaded.</p></div></section>`;
}

/* =================== NEST (home) =================== */
function ageTip(weeks) {
  if (weeks <= 1) return t('tip.w1') + ' ' + t('tip.earlyJaundice');
  if (weeks <= 4) return t('tip.prolongedJaundice');
  if (weeks <= 8) return t('tip.w8');
  return t('tip.older');
}
function hasConcern(ins) {
  ins = ins || computeInsights();
  return ins.cards.some((x) => x.level === 'urgent')
    || (store.checks || []).some((x) => x.band === 'urgent' && Date.now() - x.ts < 2 * 86400000);
}
function nestPrimaryAction(weeks) {
  if (weeks <= 4) return { nav: '#now/jaundice', icon: 'eye', key: 'pa.jaundice' };
  if (weeks <= 8) return { nav: '#track/vaccines', icon: 'syringe', key: 'pa.vaccine' };
  return { nav: '#track/sleep', icon: 'moon', key: 'pa.sleep' };
}
let weatherLoading = false, weatherErr = '', weatherAutoTry = 0;
// Fetch fresh weather. On failure keep the last good reading (shown with its time) and say why.
function loadWeather(userTapped) {
  if (weatherLoading) return;
  weatherLoading = true; weatherErr = ''; rerender();
  fetchWeather()
    .then((w) => { store.weather = w; if (userTapped) weatherOpen = true; save(); })
    .catch((e) => { weatherErr = (e && e.message) || 'weather-fail'; })
    .finally(() => { weatherLoading = false; if (location.hash.replace('#', '').split('/')[0] === 'now' || !location.hash) rerender(); });
}
// On the home screen: refresh a reading older than an hour, but only if location is already allowed (never pop a prompt by itself).
function maybeRefreshWeather() {
  const w = store.weather;
  if (!w || !w.ts || Date.now() - w.ts < WEATHER_STALE_MS || weatherLoading || !navigator.permissions) return;
  if (Date.now() - weatherAutoTry < 10 * 60 * 1000) return; // after a failure, don't retry on every screen draw
  weatherAutoTry = Date.now();
  navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') loadWeather(false); }).catch(() => {});
}
function weatherCard() {
  const w = store.weather;
  if (w && (w.lat != null || w.accuracy != null)) { delete w.lat; delete w.lon; delete w.accuracy; save(); }
  if (weatherLoading && !(w && w.ts)) return `<div class="card"><div class="muted" style="display:flex;align-items:center;gap:10px"><span class="spinner" style="width:22px;height:22px;border-width:3px"></span>${t('weather.locating')}</div></div>`;
  const errLine = weatherErr ? `<div class="ls" style="color:var(--watch)">${t(weatherErr === 'denied' ? 'weather.denied' : 'weather.offline')}</div>` : '';
  if (!w || !w.ts) return `<button class="listrow soft" data-action="weather:load" style="margin-bottom:14px"><div class="ic">${ICN('sun')}</div><div class="lt">${t('weather.locate')}<div class="ls">${t('weather.locePrompt')}</div>${errLine}</div>${ICN('chevron', { cls: 'muted' })}</button>`;
  const adv = weatherAdvice(w, store.baby && store.baby.ageWeeks);
  const old = Date.now() - w.ts > WEATHER_STALE_MS;
  const when = new Date(w.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (Date.now() - w.ts > 20 * 3600000 ? ' · ' + fmtDate(w.ts) : '');
  const head = adv[0], rest = adv.slice(1);
  const icon = w.code >= 95 ? 'alert' : (w.code >= 51 ? 'drop' : (w.isDay ? 'sun' : 'moon'));
  return `<div class="card weather-card${weatherOpen ? ' open' : ''}">
    <button class="wx-top" data-action="weather:toggle" aria-expanded="${weatherOpen}">
      <div class="wx-temp">${ICN(icon, { size: 24 })}<span>${w.temp}°C</span></div>
      <div class="wx-meta">${esc(w.place || '')}<br>${t('weather.feelsLike', { t: w.feels })}<br><span style="font-size:11.5px;${old ? 'color:var(--watch)' : 'opacity:.75'}">${weatherLoading ? t('weather.locating') : t('weather.updated', { time: when })}</span></div>
      <span class="wx-caret">${ICN('chevron', { size: 18 })}</span>
    </button>
    ${weatherErr ? `<div class="wx-note" style="color:var(--watch)">${t(weatherErr === 'denied' ? 'weather.denied' : 'weather.offline')}</div>` : ''}
    <div class="wx-head">${head.headline ? '<b>' + t(head.headline) + '</b> ' : ''}${t(head.key, head.vars || {})}</div>
    ${weatherOpen
      ? `${rest.map((c) => `<div class="wx-note">${t(c.key, c.vars || {})}</div>`).join('')}
         <div class="disclaimer" style="margin-top:10px">${t('weather.disclaimer')}</div>
         <button class="wx-refresh" data-action="weather:load">${ICN('pin', { size: 15 })}<span>${t('weather.refresh')}</span></button>`
      : (rest.length ? `<button class="wx-more" data-action="weather:toggle">${t('weather.more')} (${rest.length}) ${ICN('chevron', { size: 14 })}</button>` : '')}
  </div>`;
}
function screenNow() {
  const b = store.baby;
  const ins = computeInsights();
  const flag = ins.cards.find((c) => c.level !== 'ok');
  const concern = hasConcern(ins);
  const pregMode = !!(store.pregnancy && store.pregnancy.on);
  const pi = pregMode ? pregInfo() : null;
  const p = pregMode ? { nav: '#me/pregnancy', icon: 'bump', key: 'pa.kicks' } : nestPrimaryAction(b.ageWeeks);
  const greetSub = pregMode
    ? (pi.has ? t('now.pregWith', { ga: gaText(pi) }) : t('now.pregGreet'))
    : (concern ? t('now.checkBelow', { name: esc(b.name) }) : t('now.watching', { name: esc(b.name), age: ageLabel() }));
  const todayMsg = pregMode ? (pi.has ? t(weeklyTipKey(pi.gaWeeks)) : t('preg.ga.missing')) : ageTip(b.ageWeeks);
  const showBack = store.tourSeen && !welcomedBack;
  if (showBack) welcomedBack = true;
  return `<section class="screen">${topbar('Nestling')}
    ${showBack ? `<div class="welback">${ICN('smile', { size: 18 })}<span>${t('tour.back')}</span></div>` : ''}
    <div class="greet">
      <div class="henavatar sm"><img src="assets/mama-help.png" alt="Mama’s Help"></div>
      <div><div class="greet-name">Mama’s Help <span class="mh-tag">${t('now.nurse')}</span></div><div class="greet-sub">${t('now.greet')} — ${greetSub}</div></div>
    </div>
    <button class="${concern ? 'danger' : 'calmbanner'}" data-nav="#now/triage">${ICN(concern ? 'alert' : 'shield', { size: 26 })}<div>${concern ? t('now.danger') : t('now.isOkay')}<small>${concern ? t('now.dangerSub') : t('now.safetySub')}</small></div></button>
    <div class="today">
      <div class="today-lab">${t('now.today')}</div>
      <p class="today-msg">${todayMsg}</p>
      <button class="btn btn-primary" data-nav="${p.nav}">${ICN(p.icon)}<span>${t(p.key)}</span></button>
    </div>
    <div class="card glance">
      <div class="status">
        <div class="stat"><div class="ic">${ICN('feed', { size: 22 })}</div><div class="val">${sinceText(lastOf('feed'))}</div><div class="lab">${t('now.fed')}</div></div>
        <div class="stat"><div class="ic">${ICN('moon', { size: 22 })}</div><div class="val">${sinceText(lastOf('sleep'))}</div><div class="lab">${t('now.slept')}</div></div>
        <div class="stat"><div class="ic">${ICN('diaper', { size: 22 })}</div><div class="val">${sinceText(lastOf('diaper'))}</div><div class="lab">${t('now.changed')}</div></div>
      </div>
      ${flag ? `<button class="glance-note" data-nav="#track/insights"><img class="notav" src="assets/mama-help.png" alt="Mama’s Help"><span>${flag.text}</span>${ICN('chevron', { cls: 'muted', size: 18 })}</button>` : ''}
    </div>
    ${pregMode ? '' : weatherCard()}
    <div class="section-title">${t('now.worried')}</div>
    <div class="card" style="padding:6px 16px">
      ${row('chat', t('now.askMama'), t('now.askMamaSub'), '#now/ask')}
      ${row('poop', t('now.poop'), t('now.poopSub'), '#now/poop')}
      ${row('hen', t('now.cry'), t('now.crySub'), '#now/cry')}
    </div>
    <div class="section-title">${t('now.checkBaby')}</div>
    <div class="card" style="padding:6px 16px">
      ${row('eye', t('now.jaundice'), t('now.jaundiceSub'), '#now/jaundice')}
      ${row('drop', t('now.anemia'), t('now.anemiaSub'), '#now/anemia')}
      ${row('breath', t('now.breath'), t('now.breathSub'), '#now/breath')}
    </div>
    <div class="section-title">${t('now.expecting')}</div>
    <button class="btn btn-soft" data-nav="#me/pregnancy">${ICN('bump')}<span>${t('now.imExpecting')}</span></button>
    <div class="disclaimer" style="margin-top:14px">${t('now.screenAid')}</div>
  </section>`;
}

/* =================== ONBOARDING =================== */
let welcomeStep = 0;
function renderWelcome() {
  tabbar.style.display = 'none';
  const b = store.baby;
  if (welcomeStep === 0) {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo img" style="width:118px;height:118px"><img src="assets/icon-512.png" alt="Nestling"></div>
      <h1 class="wtitle">Nestling</h1>
      <p class="wsub">${t('land.tag')}</p>
      <div class="muted" style="font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:.05em;margin:2px 0 12px">${t('land.choose')}</div>
      <div class="langgrid">${LANG_NAMES.map(([c, n]) => `<button class="langbig ${(store.lang || 'en') === c ? 'on' : ''}" data-action="lang:${c}"><span>${n}</span>${(store.lang || 'en') === c ? ICN('check', { size: 18 }) : ''}</button>`).join('')}</div>
      <button class="btn btn-primary" style="margin-top:18px" data-action="wel:start">${ICN('heart')}<span>${t('land.start')}</span></button>
      ${db.cloudConfigured() ? `<button class="linklike" style="display:block;margin:14px auto 0" data-action="wel:signin">${t('onb.haveAcct')}</button>` : ''}
    </section>`;
  } else if (welcomeStep === 1) {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo img"><img src="assets/mama-help.png" alt="Mama’s Help"></div>
      <h1 class="wtitle">${t('onb.welcome')}</h1>
      <p class="wsub">${t('onb.welcomeSub')}</p>
      <button class="btn btn-primary" data-action="wel:baby">${ICN('heart')}<span>${t('onb.haveBaby')}</span></button>
      <button class="btn btn-soft" style="margin-top:10px" data-action="wel:expecting">${ICN('bump')}<span>${t('onb.expecting')}</span></button>
      <button class="linklike" style="display:block;margin:18px auto 0" data-action="wel:skip">${t('onb.justLooking')}</button>
    </section>`;
  } else if (welcomeStep === 2) {
    const chips = [['age.newborn', 1], ['age.2w', 2], ['age.1m', 5], ['age.2m', 9], ['age.3m', 13], ['age.6m', 26], ['age.older', 40]];
    app.innerHTML = `<section class="screen welcome">
      <h1 class="wtitle">${t('onb.babyTitle')}</h1>
      <input class="input" id="welName" placeholder="${t('onb.babyName')}" value="${b.name && b.name !== 'Baby' ? esc(b.name) : ''}">
      <div class="agechips">${chips.map(([k, w]) => `<button class="agechip ${b.ageWeeks === w ? 'on' : ''}" data-action="wel:age:${w}">${t(k)}</button>`).join('')}</div>
      <button class="linklike" style="margin-top:14px" data-action="wel:exact">${t('onb.exactWeeks')}</button>
      <div id="welExact" class="hidden"><input class="input" id="welWeeks" type="number" inputmode="numeric" placeholder="${t('onb.ageWeeks')}" style="margin-top:10px"></div>
      <button class="btn btn-primary" style="margin-top:18px" data-action="wel:done1">${ICN('chevron')}<span>${t('onb.thatsUs')}</span></button>
    </section>`;
  } else if (welcomeStep === 3) {
    const pa = (store.pregnancy.on) ? { icon: 'bump', key: 'pa.kicks' } : nestPrimaryAction(b.ageWeeks);
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo">${ICN(pa.icon, { size: 36 })}</div>
      <h1 class="wtitle">${esc(b.name)} · ${ageLabel()}</h1>
      <p class="wsub">${ageTip(b.ageWeeks)}</p>
      <button class="btn btn-primary" data-action="wel:primary">${ICN(pa.icon)}<span>${t(pa.key)}</span></button>
      <button class="btn btn-soft" style="margin-top:10px" data-action="wel:step3">${ICN('chevron')}<span>${t('onb.maybeLater')}</span></button>
    </section>`;
  } else if (welcomeStep === 'preg') {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo">${ICN('bump', { size: 36 })}</div>
      <h1 class="wtitle">${t('onb.preg.title')}</h1>
      <p class="wsub">${t('onb.preg.howFar')}</p>
      <div class="pregdates">${pregDateInputs()}</div>
      <button class="linklike" style="display:block;margin:16px auto 0" data-action="preg:notsure">${t('onb.preg.notSure')}</button>
    </section>`;
  } else if (welcomeStep === 'signin') {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo img"><img src="assets/mama-help.png" alt="Mama’s Help"></div>
      <h1 class="wtitle">${t('onb.signin.title')}</h1>
      <p class="wsub">${t('onb.signin.sub')}</p>
      ${authNote ? `<div class="chatnote" style="max-width:340px;margin:0 auto 10px">${esc(authNote)}</div>` : ''}
      <input class="input" id="authEmail" type="email" inputmode="email" autocomplete="username" placeholder="${t('auth.email')}">
      <input class="input" id="authPw" type="password" autocomplete="current-password" placeholder="${t('auth.pw')}" style="margin-top:10px">
      <button class="btn btn-primary" style="margin-top:16px" data-action="auth:signin">${ICN('check')}<span>${t('onb.signin.btn')}</span></button>
      <button class="linklike" style="display:block;margin:16px auto 0" data-action="wel:start">${t('onb.signin.back')}</button>
    </section>`;
  } else if (welcomeStep === 'account') {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo">${ICN('shield', { size: 36 })}</div>
      <h1 class="wtitle">${t('onb.acct.title')}</h1>
      <p class="wsub">${t('onb.acct.sub')}</p>
      ${authNote ? `<div class="chatnote" style="max-width:340px;margin:0 auto 10px">${esc(authNote)}</div>` : ''}
      <input class="input" id="authEmail" type="email" inputmode="email" autocomplete="username" placeholder="${t('auth.email')}">
      <input class="input" id="authPw" type="password" autocomplete="new-password" placeholder="${t('auth.pw')}" style="margin-top:10px">
      <button class="btn btn-primary" style="margin-top:16px" data-action="auth:signup">${ICN('shield')}<span>${t('onb.acct.create')}</span></button>
      <button class="btn btn-soft" style="margin-top:10px" data-action="acct:skip">${t('onb.acct.later')}</button>
      <button class="linklike" style="display:block;margin:14px auto 0" data-action="wel:signin">${t('onb.acct.have')}</button>
    </section>`;
  } else {
    app.innerHTML = `<section class="screen welcome">
      <div class="wlogo">${ICN('users', { size: 36 })}</div>
      <h1 class="wtitle">${t('onb.teamwork')}</h1>
      <p class="wsub">${t('onb.familySub', { name: esc(b.name) })}</p>
      <button class="btn btn-primary" data-action="wel:family">${ICN('users')}<span>${t('onb.shareFamily')}</span></button>
      <button class="btn btn-soft" style="margin-top:10px" data-action="wel:finish">${ICN('chevron')}<span>${t('onb.notNow')}</span></button>
      <div class="card" style="margin-top:18px"><div class="muted" style="font-size:13px">${t('onb.memberNote')}</div>
      <button class="linklike" style="margin-top:8px" data-action="wel:join">${t('onb.seeWhat')}</button></div>
    </section>`;
  }
}

/* First-run tour: a warm, one-time walkthrough of the five tabs. Shown once after
   onboarding (store.tourSeen). Returning users get a light "welcome back" banner instead. */
function renderTour() {
  tabbar.style.display = 'none';
  const items = [['shield', 'tour.now'], ['track', 'tour.track'], ['book', 'tour.learn'], ['hen', 'tour.help'], ['heart', 'tour.me']];
  app.innerHTML = `<section class="screen welcome tour">
    <div class="wlogo img"><img src="assets/mama-help.png" alt="Mama’s Help"></div>
    <h1 class="wtitle">${t('tour.title')}</h1>
    <p class="wsub">${t('tour.sub')}</p>
    <div class="tour-list">${items.map(([ic, k]) => `<div class="tour-row"><div class="ic">${ICN(ic)}</div><div class="tt">${t(k)}</div></div>`).join('')}</div>
    <button class="btn btn-primary" data-action="tour:done">${ICN('heart')}<span>${t('tour.start')}</span></button>
  </section>`;
}

/* =================== router =================== */
const TABS = [
  { id: 'now', key: 'tab.now', icon: 'shield' },
  { id: 'track', key: 'tab.track', icon: 'track' },
  { id: 'learn', key: 'tab.learn', icon: 'book' },
  { id: 'help', key: 'tab.help', icon: 'hen' },
  { id: 'me', key: 'tab.me', icon: 'heart' }
];
const ALIAS = { nest: 'now', check: 'now', care: 'help', you: 'me' }; // keep old hashes working
function renderTabbar(top) {
  tabbar.innerHTML = TABS.map((tab) => `<button class="tab ${tab.id === top ? 'active' : ''}" data-nav="#${tab.id}">${ICN(tab.icon, { size: 23 })}<span>${t(tab.key)}</span></button>`).join('');
}
const REDUCE_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function afterPaint() {
  // staggered card/tile entrance — render() rebuilds innerHTML, so set delays here each time
  if (!REDUCE_MOTION) {
    app.querySelectorAll('.screen .card, .screen .tile').forEach((el, i) => {
      el.classList.add('stagger-in');
      el.style.animationDelay = Math.min(i, 8) * 40 + 'ms';
    });
  }
  const tb = document.querySelector('.topbar');
  if (tb) tb.classList.toggle('scrolled', window.scrollY > 4);
}
function render() {
  refreshAge();
  paintScreen();
  afterPaint();
}
function paintScreen() {
  setLang(store.lang || 'en');
  document.body.classList.toggle('voice-off', !voiceIsOn());
  if (!store.onboarded && !(location.hash || '').includes('welcome')) { renderWelcome(); return; }
  const parts = (location.hash || '#now').slice(1).split('/');
  if (parts[0] === 'welcome') { renderWelcome(); return; }
  if (store.onboarded && !store.tourSeen) { renderTour(); return; }
  let top = parts[0]; const sub = parts[1];
  if (ALIAS[top]) top = ALIAS[top];
  tabbar.style.display = '';
  renderTabbar(top);
  window.scrollTo(0, 0);
  if (top === 'now') {
    if (sub === 'jaundice') return renderJaundice();
    if (sub === 'anemia') return renderAnemia();
    if (sub === 'breath') return renderBreath();
    if (sub === 'triage') return renderTriage();
    if (sub === 'ask') { app.innerHTML = screenAsk(); return; }
    if (sub === 'poop') { app.innerHTML = screenPoop(); return; }
    if (sub === 'cry') { app.innerHTML = screenCry(); return; }
    app.innerHTML = screenNow(); maybeRefreshWeather(); return;
  }
  if (top === 'track') {
    if (sub === 'sleep') { app.innerHTML = screenSleep(); return; }
    if (sub === 'feeding') { app.innerHTML = screenFeeding(); return; }
    if (sub === 'diapers') { app.innerHTML = screenDiapers(); return; }
    if (sub === 'vaccines') { app.innerHTML = screenVaccines(); return; }
    if (sub === 'milestones') { app.innerHTML = screenMilestones(); return; }
    if (sub === 'growth') { app.innerHTML = screenGrowth(); return; }
    if (sub === 'insights') { app.innerHTML = screenInsights(); return; }
    if (sub === 'records') { app.innerHTML = screenRecords(); return; }
    app.innerHTML = screenTrack(); return;
  }
  if (top === 'learn') { app.innerHTML = screenLearn(sub); return; }
  if (top === 'help') { app.innerHTML = screenConsults(sub); return; }
  if (top === 'me') { app.innerHTML = screenYou(sub, parts[2]); return; }
  if (top === 'join') { app.innerHTML = screenJoin(); return; }
  app.innerHTML = screenNow(); maybeRefreshWeather();
}
const rerender = () => render();

/* =================== events =================== */
document.addEventListener('click', (e) => {
  const nav = e.target.closest('[data-nav]');
  if (nav) { stopSound(); stopSpeaking(); langMenuOpen = false; location.hash = nav.getAttribute('data-nav'); return; }
  const say = e.target.closest('[data-say]');
  if (say && !e.target.closest('[data-action]')) {
    if (!voiceIsOn()) return; // voice muted
    const sl = say.getAttribute('data-say-lang') || store.lang || 'en';
    speak(say.getAttribute('data-say'), sl, say);
    return;
  }
  const act = e.target.closest('[data-action]');
  if (!act) return;
  const a = act.getAttribute('data-action');
  const [k, p1, p2] = a.split(':');

  if (k === 'log') { addLog(p1); rerender(); }
  else if (k === 'sleep') {
    if (p1 === 'toggle') {
      if (store.activeSleep) { const dur = Math.max(1, Math.round((Date.now() - store.activeSleep) / 60000)); store.logs.push({ type: 'sleep', ts: store.activeSleep, durationMin: dur }); store.activeSleep = null; }
      else { store.activeSleep = Date.now(); }
      save(); rerender();
    } else if (p1 === 'addNap') {
      const m = parseInt((document.getElementById('napMin') || {}).value, 10);
      if (m > 0) { store.logs.push({ type: 'sleep', ts: Date.now() - m * 60000, durationMin: m }); save(); }
      rerender();
    }
  }
  else if (k === 'feed') {
    const map = { breastL: { method: 'breast', side: 'L' }, breastR: { method: 'breast', side: 'R' }, both: { method: 'breast', side: 'both' }, expressed: { method: 'expressed' }, solids: { method: 'solids' }, bottle: { method: 'bottle' } };
    const f = Object.assign({ type: 'feed', ts: Date.now() }, map[p1] || {});
    if (p1 === 'bottle') { const ml = parseInt((document.getElementById('feedMl') || {}).value, 10); if (ml > 0) f.ml = ml; }
    store.logs.push(f); save(); rerender();
  }
  else if (k === 'diaper') { store.logs.push({ type: 'diaper', ts: Date.now(), kind: p1 }); save(); rerender(); }
  else if (k === 'svc') { if (p1 === 'locate') svcLocate(); }
  else if (k === 'join') {
    if (p1 === 'pay') {
      const nm = (document.getElementById('memName') || {}).value, ph = (document.getElementById('memPhone') || {}).value;
      if (nm && nm.trim()) store.account.name = nm.trim();
      if (ph && ph.trim()) store.account.phone = ph.trim();
      store.account.registered = true;
      store.account.memberUntil = Date.now() + 365 * 86400000;
      save(); rerender();
    }
  }
  else if (k === 'care') { if (p1 === 'book') { store.consultRequests.push({ type: p2, ts: Date.now() }); save(); careBooked = p2; rerender(); } }
  else if (k === 'j') { jStep = 'capture'; renderJaundice(); }
  else if (k === 'a') { aStep = 'capture'; renderAnemia(); }
  else if (k === 'br') {
    if (p1 === 'tap') {
      bTapCount = 0; bLeft = 60; bStep = 'tap'; clearBreathTimer();
      bTimer = setInterval(() => {
        bLeft--;
        const lt = document.getElementById('brLeft'); if (lt) lt.textContent = bLeft;
        const ring = document.getElementById('brRing'); if (ring) ring.style.background = 'conic-gradient(var(--sage) ' + ((60 - bLeft) / 60 * 360) + 'deg, var(--cream-2) 0)';
        if (bLeft <= 0) { clearBreathTimer(); bRate = bTapCount; bStep = 'indraw'; renderBreath(); }
      }, 1000);
      renderBreath();
    }
    else if (p1 === 'count') { bTapCount++; const el = document.getElementById('brCount'); if (el) el.textContent = bTapCount; }
    else if (p1 === 'done') { clearBreathTimer(); /* WHO needs a full 60-second count — no extrapolating a partial count */ if (bLeft > 0) { bRate = 0; bShort = true; bStep = 'result'; } else { bRate = bTapCount; bStep = 'indraw'; } renderBreath(); }
    else if (p1 === 'cam') { bStep = 'intro'; renderBreath(); } // camera count paused
    else if (p1 === 'indraw') { bIndraw = p2 === '1'; const v = breathVerdict(bRate, bIndraw, store.baby.ageWeeks); if (v.band !== 'retake') { store.checks.push({ ts: Date.now(), kind: 'breathing', band: v.band, rate: bRate }); save(); } bStep = 'result'; renderBreath(); }
    else if (p1 === 'retry') { bShort = false; bStep = 'intro'; bTapCount = 0; bRate = 0; bIndraw = null; clearBreathTimer(); renderBreath(); }
  }
  else if (k === 'tri') { triageAns[p1] = p2 === '1'; renderTriage(); }
  else if (k === 'askmode') { askMode = p1; rerender(); }
  else if (k === 'starter') { const full = p1 === 'baby' ? WORRIES : MAMA_WORRIES; const w = full[+p2]; if (w) sendChat(w.q, w.a); }
  else if (k === 'chatsend') { const el = document.getElementById('chatInput'); sendChat(el ? el.value : '', null); }
  else if (k === 'micrec') { micToggle(); }
  else if (k === 'tour') { if (p1 === 'done') { store.tourSeen = true; welcomedBack = true; save(); location.hash = '#now'; render(); } }
  else if (k === 'auth') {
    if (p1 === 'delete') {
      const pw = window.prompt('This permanently deletes your Nestling account and the backup on the server. It cannot be undone. Enter your password to confirm:');
      if (!pw) return;
      db.deleteAccount(pw).then((r) => {
        if (r.error) { authNote = friendlyAuthErr(r.error); rerender(); return; }
        cloudUser = null; cloudReady = false; setSyncState('signedout');
        const wipe = window.confirm('Your account is deleted. Also remove the records from this phone?');
        if (wipe) { try { localStorage.removeItem('nestling.state.v2'); } catch (e) {} location.hash = ''; location.reload(); return; }
        delete store._ownerId; save(); authNote = 'Your account and backup are deleted.'; rerender();
      });
      return;
    }
    if (p1 === 'signout') {
      // Shared family phones: a mother's records must not stay behind (or flow into the next account).
      const wipe = window.confirm('Also remove ' + (store.baby.name || 'your baby') + '’s records from this phone? They stay safe in your Nestling account — sign in again to get them back.');
      db.signOut().then(async () => {
        cloudUser = null; cloudReady = false; setSyncState('signedout');
        if (wipe) {
          try { localStorage.removeItem('nestling.state.v2'); } catch (e) {}
          try { for (const k of await caches.keys()) if (!k.startsWith('nestling-v')) await caches.delete(k); } catch (e) {}
          location.hash = ''; location.reload(); return;
        }
        rerender();
      });
    }
    else {
      const email = ((document.getElementById('authEmail') || {}).value || '').trim();
      const pw = (document.getElementById('authPw') || {}).value || '';
      if (!email || !pw) { authNote = 'Enter your email and password.'; rerender(); return; }
      authNote = p1 === 'signup' ? 'Creating your backup…' : 'Signing in…'; recentExplicitAuth = true; rerender();
      (p1 === 'signup' ? db.signUp : db.signIn)(email, pw).then(async (res) => {
        if (res.error) { recentExplicitAuth = false; authNote = friendlyAuthErr(res.error); rerender(); return; }
        if (p1 === 'signup' && res.user && !res.session) { recentExplicitAuth = false; authNote = 'Account made — check your email to confirm, then Sign in.'; rerender(); return; }
        authNote = ''; const u = await db.currentUser(); cloudUser = u;
        if (u) {
          setSyncState('syncing');
          if (p1 === 'signup') { // brand-new account → cloud is empty, just back up (fast, no pull/retries)
            const r = await safeBackup();
            if (r === 'other') { /* this phone holds another account's records */ }
            else if (r === 'exists') { await cloudPullMerge(); } else { cloudReady = r === 'inserted'; if (cloudReady) markOwner(); setSyncState(r === 'inserted' ? 'saved' : 'error'); }
          } else { await cloudPullMerge(); } // sign-in → restore the cloud record
        }
        recentExplicitAuth = false;
        if (welcomeStep === 'signin') { // returning mum restoring on this phone
          if (store.onboarded) { welcomeStep = 0; location.hash = '#now'; render(); }
          else { welcomeStep = 1; renderWelcome(); } // signed in but nothing to restore → onboard
        } else if (welcomeStep === 'account') { acctContinue(); } // new mum just made an account mid-onboarding
        else { rerender(); }
      });
    }
  }
  else if (k === 'acct') { if (p1 === 'skip') acctContinue(); }
  else if (k === 'weather') {
    if (p1 === 'load') {
      loadWeather(true);
    } else if (p1 === 'toggle') { weatherOpen = !weatherOpen; rerender(); }
  }
  else if (k === 'lang') { store.lang = p1; langMenuOpen = false; save(); setLang(p1); rerender(); }
  else if (k === 'langmenu') { langMenuOpen = !langMenuOpen; rerender(); }
  else if (k === 'mute') { store.voiceOn = !voiceIsOn(); if (!store.voiceOn) stopSpeaking(); save(); rerender(); }
  else if (k === 'poop') { selectedPoop = +p1; rerender(); }
  else if (k === 'sound') { if (p1 === 'stop') stopSound(); else playSound(p1); rerender(); }
  else if (k === 'vacc') { store.vaccinesDone[p1] = !store.vaccinesDone[p1]; save(); rerender(); }
  else if (k === 'vrem') {
    if (p1 === 'ics') downloadVaccineICS();
    else if (p1 === 'off') { store.remindVaccines = false; save(); rerender(); }
    else if (p1 === 'on') {
      if ('Notification' in window && Notification.permission !== 'granted') {
        Notification.requestPermission().then((perm) => { store.remindVaccines = (perm === 'granted'); save(); checkVaccineReminders(); rerender(); });
      } else { store.remindVaccines = true; save(); checkVaccineReminders(); rerender(); }
    }
  }
  else if (k === 'mile') { store.milestonesDone[p1] = !store.milestonesDone[p1]; save(); rerender(); }
  else if (k === 'grow') { const v = parseFloat((document.getElementById('gW') || {}).value); if (v > 0) { store.growth.push({ ts: Date.now(), weight: v }); save(); } rerender(); }
  else if (k === 'mood') { moodSel = +p1; store.moods.push({ ts: Date.now(), score: +p1 }); save(); rerender(); }
  else if (k === 'fam') {
    if (p1 === 'role') { famDraft = { role: p2, code: genCode(store.baby.name) }; rerender(); }
    else if (p1 === 'save') { if (famDraft.role) { store.family.push({ code: famDraft.code, name: '', role: famDraft.role, status: 'invited', createdAt: Date.now(), joinedAt: null }); famDraft = { role: null, code: null }; save(); } rerender(); }
    else if (p1 === 'remove') { store.family.splice(+p2, 1); save(); rerender(); }
    else if (p1 === 'join') {
      const code = (((document.getElementById('joinCode') || {}).value) || '').trim().toUpperCase();
      if (code) { const seg = code.split('-')[1] || ''; if (seg) store.baby.name = seg[0] + seg.slice(1).toLowerCase(); store.viewerRole = 'carer'; store.onboarded = true; save(); location.hash = '#now'; render(); }
      else rerender();
    }
  }
  else if (k === 'wel') {
    if (p1 === 'start') { welcomeStep = 1; authNote = ''; renderWelcome(); }
    else if (p1 === 'signin') { authNote = ''; welcomeStep = 'signin'; renderWelcome(); }
    else if (p1 === 'baby') { welcomeStep = 2; renderWelcome(); }
    else if (p1 === 'expecting') { store.pregnancy.on = true; save(); welcomeStep = 'preg'; renderWelcome(); }
    else if (p1 === 'skip') { store.onboarded = true; save(); location.hash = '#now'; render(); }
    else if (p1 === 'age') { const nm = (((document.getElementById('welName') || {}).value) || '').trim(); if (nm) store.baby.name = nm; setAgeWeeks(+p2); save(); renderWelcome(); }
    else if (p1 === 'exact') { const el = document.getElementById('welExact'); if (el) el.classList.remove('hidden'); }
    else if (p1 === 'done1') {
      const nm = (((document.getElementById('welName') || {}).value) || '').trim();
      if (nm) store.baby.name = nm;
      const wk = parseInt((document.getElementById('welWeeks') || {}).value, 10);
      if (wk >= 0) setAgeWeeks(wk);
      save(); welcomeStep = (db.cloudConfigured() && !cloudUser) ? 'account' : 3; authNote = ''; renderWelcome();
    }
    else if (p1 === 'primary') { store.onboarded = true; save(); const pa = store.pregnancy.on ? { nav: '#me/pregnancy' } : nestPrimaryAction(store.baby.ageWeeks); location.hash = pa.nav; render(); }
    else if (p1 === 'step3') { welcomeStep = 4; renderWelcome(); }
    else if (p1 === 'family') { store.onboarded = true; save(); location.hash = '#me/family'; render(); }
    else if (p1 === 'finish') { store.onboarded = true; save(); location.hash = '#now'; render(); }
    else if (p1 === 'join') { store.onboarded = true; save(); location.hash = '#join'; render(); }
  }
  else if (k === 'mem') { const t = (document.getElementById('memTitle') || {}).value, nt = (document.getElementById('memNote') || {}).value; if (t && t.trim()) { store.memories.push({ ts: Date.now(), title: t.trim(), note: (nt || '').trim() }); save(); } rerender(); }
  else if (k === 'card') { makeCard(); }
  else if (k === 'preg') {
    const DAY = 86400000;
    if (p1 === 'toggle') { store.pregnancy.on = !store.pregnancy.on; if (!store.pregnancy.on) store.pregnancy.edd = null; save(); rerender(); }
    else if (p1 === 'saveweeks') { const w = parseFloat((document.getElementById('pregWeeks') || {}).value); if (w > 0 && w <= 42) { store.pregnancy.on = true; store.pregnancy.edd = Date.now() + (280 - w * 7) * DAY; store.pregnancy.source = 'weeks'; finishPregOnboard(); } }
    else if (p1 === 'saveedd') { const v = (document.getElementById('pregEdd') || {}).value; const ts = v ? new Date(v + 'T12:00:00').getTime() : 0; if (ts) { store.pregnancy.on = true; store.pregnancy.edd = ts; store.pregnancy.source = 'edd'; finishPregOnboard(); } }
    else if (p1 === 'notsure') { store.pregnancy.on = true; store.pregnancy.edd = null; store.pregnancy.source = null; finishPregOnboard(); }
  }
  else if (k === 'cycle') {
    if (p1 === 'period') { store.cycle.periods.push(Date.now()); save(); rerender(); }
    else if (p1 === 'pain') { cyclePain = +p2; rerender(); }
    else if (p1 === 'log') { const f = (((document.getElementById('cycleFoods') || {}).value) || '').trim(); store.cycle.symptoms.push({ ts: Date.now(), pain: cyclePain || 0, foods: f }); cyclePain = null; save(); rerender(); }
  }
  else if (k === 'kick') { if (p1 === 'reset') kicks = []; else kicks.push(Date.now()); rerender(); }
  else if (k === 'contraction') {
    if (p1 === 'reset') contractions = [];
    else { const last = contractions[contractions.length - 1]; if (last && last.stop == null) last.stop = Date.now(); else contractions.push({ start: Date.now(), stop: null }); }
    rerender();
  }
  else if (k === 'chk') { const d = store.checklists[p1] || (store.checklists[p1] = {}); d[p2] = !d[p2]; save(); rerender(); }
  else if (k === 'rec') {
    if (p1 === 'print') window.print();
    else if (p1 === 'json') download('nestling-record.json', 'application/json', JSON.stringify(store, null, 2));
    else if (p1 === 'csv') download('nestling-logs.csv', 'text/csv', logsCsv());
    else if (p1 === 'attach') { const f = document.getElementById('recFile'); if (f) f.click(); }
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'askInput') {
    const box = document.getElementById('askResults'); if (!box) return;
    const set = askMode === 'baby' ? WORRIES : MAMA_WORRIES;
    const qy = e.target.value.trim().toLowerCase();
    const list = qy ? set.filter((w) => (w.q + ' ' + w.tags).toLowerCase().includes(qy)) : set;
    box.innerHTML = askList(list, askMode);
  } else if (e.target.id === 'babyName') { store.baby.name = e.target.value || 'Baby'; save(); }
  else if (e.target.id === 'babyWeeks') { const v = parseInt(e.target.value, 10); if (v >= 0) { setAgeWeeks(v); save(); } }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'recFile' && e.target.files && e.target.files[0]) addAttachment(e.target.files[0]);
});
document.addEventListener('keydown', (e) => {
  if (e.target.id === 'chatInput' && e.key === 'Enter') { e.preventDefault(); sendChat(e.target.value, null); }
});

function makeCard() {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
  const x = c.getContext('2d');
  x.fillStyle = '#FBF7F0'; x.fillRect(0, 0, 1080, 1080);
  x.fillStyle = '#7BA88C'; x.beginPath(); x.arc(540, 430, 250, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#E2A23D'; x.beginPath(); x.ellipse(540, 410, 95, 110, 0, 0, Math.PI * 2); x.fill();
  x.textAlign = 'center';
  x.fillStyle = '#3E5F4B'; x.font = 'bold 56px sans-serif'; x.fillText('Nestling', 540, 130);
  x.fillStyle = '#2E2A26'; x.font = 'bold 96px sans-serif'; x.fillText(store.baby.name, 540, 800);
  x.fillStyle = '#B97D17'; x.font = 'bold 72px sans-serif'; x.fillText(ageLabel(), 540, 900);
  x.fillStyle = '#8A8178'; x.font = '38px sans-serif'; x.fillText(new Date().toLocaleDateString(), 540, 980);
  const aEl = document.createElement('a'); aEl.href = c.toDataURL('image/png'); aEl.download = 'nestling-' + store.baby.name + '.png'; aEl.click();
}

/* =================== INSIGHTS + RECORDS =================== */
function nestInsightCard() {
  const ins = computeInsights();
  if (!ins.cards.length) return '';
  const top = ins.cards.find((c) => c.level !== 'ok') || ins.cards[0];
  return `<button class="insightpeek" data-nav="#track/insights">${ICN('sparkle', { size: 22 })}
    <div><div class="muted" style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em">What Nestling notices</div>
    <div style="font-weight:700;margin-top:2px">${top.text}</div></div>${ICN('chevron', { cls: 'muted' })}</button>`;
}
function screenInsights() {
  const ins = computeInsights();
  if (!ins.cards.length) return `<section class="screen">${shead('Insights & patterns', '#track', 'Insights from your logs.')}
    <div class="card"><h2>Start logging</h2><p class="muted">Log feeds, diapers, sleep and your mood for a few days. Nestling will study the patterns, show them here, and let you share them with a doctor.</p></div></section>`;
  const cards = ins.cards.map((c) => `<div class="insight i-${c.level}"><div class="ic">${ICN(c.icon)}</div><div class="ib"><div class="it">${c.title}</div><div class="ix">${c.text}</div></div>${c.level === 'ok' ? '' : chip(c.level)}</div>`).join('');
  return `<section class="screen">${shead('Insights & patterns', '#track', 'What Nestling notices in your logs.')}
    <div class="card"><h2>What Nestling notices</h2><p class="muted">Nestling studies what you log — feeds, sleep, diapers, mood and growth — to show you patterns. It all stays on your phone.</p></div>
    ${cards}
    <div class="disclaimer">These are patterns from your own logs, not a diagnosis. Anything flagged is worth raising with a health worker. <button class="linklike" data-nav="#track/records">Make a report for the doctor →</button></div></section>`;
}
function screenRecords() {
  const ins = computeInsights();
  const b = store.baby, s = ins.stats;
  const dob = new Date(bornTs()).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const pi = (store.pregnancy && store.pregnancy.on) ? pregInfo() : null;
  const pregBlock = (pi && pi.has) ? `<h3>Pregnancy</h3><p>About ${gaText(pi)} pregnant · ${t(triKey(pi.trimester))} · due around ${pi.eddDate}</p>` : '';
  const g = (store.growth || []).slice().sort((a, b) => a.ts - b.ts);
  const growthRows = g.length ? g.map((x) => `<tr><td>${fmtDate(x.ts)}</td><td>${esc(x.weight)} kg</td></tr>`).join('') : '<tr><td colspan="2" class="muted">No weights logged</td></tr>';
  const allV = VACCINES.flatMap((v) => v.items);
  const vaccDone = allV.filter((it) => store.vaccinesDone[it.id]).map((it) => it.n);
  const vaccDue = allV.filter((it) => !store.vaccinesDone[it.id]).map((it) => it.n);
  const checks = (store.checks || []).slice(-6).reverse().map((c) => `<tr><td>${fmtDate(c.ts)}</td><td style="text-transform:capitalize">${esc(c.kind)}</td><td>${esc(c.band)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No checks yet</td></tr>';
  const moods = (store.moods || []).slice(-7).reverse().map((m) => fmtDate(m.ts) + ': ' + m.score + '/5').join(' · ') || 'none logged';
  const files = (store.records.files || []).map((f) => `<div class="att"><img src="${/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f.thumb || '') ? f.thumb : ''}" alt=""><div class="lt">${esc(f.name)}<div class="ls">${fmtDate(f.ts)}</div></div></div>`).join('') || '<div class="muted" style="padding:8px 0">No files attached</div>';
  const insightLines = ins.cards.map((c) => `<li>${c.text}</li>`).join('') || '<li class="muted">Not enough logs yet</li>';
  return `<section class="screen">${shead('Health record', '#track', 'Your baby’s health record, ready for the doctor.')}
    <div class="btn-row no-print" style="margin-bottom:8px">
      <button class="btn btn-primary" data-action="rec:print">${ICN('download')}<span>Save / Print</span></button>
      <button class="btn btn-soft" data-action="rec:json">${ICN('download')}<span>Data</span></button>
      <button class="btn btn-soft" data-action="rec:csv">${ICN('download')}<span>Logs</span></button>
    </div>
    <div class="report" id="report">
      <div class="rhead"><div class="wordmark"><img src="assets/icon-192.png" alt="">Nestling</div><div class="muted" style="font-size:12px">Health summary · ${new Date().toLocaleDateString()}</div></div>
      <h2>${esc(b.name)} · ${ageLabel()}</h2>
      <p class="rmeta">Date of birth: ${dob}${store.account.name ? ' · Carer: ' + esc(store.account.name) : ''}${store.account.phone ? ' · ' + esc(store.account.phone) : ''}</p>
      <p class="muted" style="font-size:12.5px">A screening &amp; tracking aid, prepared from the family’s own logs — not a medical diagnosis.</p>
      ${pregBlock}
      <h3>Patterns</h3><ul class="rlist">${insightLines}</ul>
      <h3>Daily averages</h3><p>Feeds: ${s.feedsPerDay || '–'}/day · Sleep: ${s.sleepPerDayH ? s.sleepPerDayH + 'h' : '–'}/day · Wet diapers: ${s.wetPerDay || '–'}/day · Mood (of 5): ${s.moodAvg || '–'}</p>
      <h3>Growth</h3><table class="rtable">${growthRows}</table>
      <h3>Immunisations given</h3><p>${vaccDone.join(', ') || 'none recorded'}</p>
      <h3>Immunisations due</h3><p>${vaccDue.join(', ') || 'up to date'}</p>
      <h3>Screening checks</h3><table class="rtable"><tr><th>Date</th><th>Check</th><th>Result</th></tr>${checks}</table>
      <h3>Mood (recent)</h3><p>${moods}</p>
      <h3>Attached files</h3>${files}
    </div>
    <input type="file" accept="image/*,application/pdf" class="hidden" id="recFile">
    <button class="btn btn-ghost no-print" style="margin-top:12px" data-action="rec:attach">${ICN('upload')}<span>Attach a photo or document</span></button>
    <div class="disclaimer no-print">“Save / Print” saves this as a PDF to show or send to a doctor. Everything stays on your phone — you choose what to share. Uploaded photos are analysed by the screeners; AI reading of lab documents is coming.</div></section>`;
}
function download(name, type, content) {
  const a = document.createElement('a');
  a.href = 'data:' + type + ';charset=utf-8,' + encodeURIComponent(content);
  a.download = name; a.click();
}
function logsCsv() {
  const rows = [['type', 'date', 'time']];
  store.logs.slice().sort((x, y) => x.ts - y.ts).forEach((l) => { const d = new Date(l.ts); rows.push([l.type, d.toLocaleDateString(), d.toLocaleTimeString()]); });
  return rows.map((r) => r.join(',')).join('\n');
}
function addAttachment(file) {
  const img = new Image();
  const store2 = () => { save(); rerender(); };
  img.onload = () => {
    const max = 360, sc = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    store.records.files.push({ name: file.name, ts: Date.now(), thumb: c.toDataURL('image/jpeg', 0.6) });
    store2();
  };
  img.onerror = () => { store.records.files.push({ name: file.name, ts: Date.now(), thumb: '' }); store2(); };
  img.src = URL.createObjectURL(file);
}

/* =================== boot =================== */
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#check/jaundice')) { jStep = 'intro'; jResult = null; }
  if (!location.hash.startsWith('#check/anemia')) { aStep = 'intro'; aResult = null; }
  if (!location.hash.startsWith('#check/triage')) triageAns = {};
  if (!location.hash.includes('/ask')) { selectedAsk = null; askMode = 'you'; chatThread = []; chatBusy = false; chatNote = ''; micAbort(); }
  if (!location.hash.startsWith('#check/poop')) selectedPoop = null;
  if (!location.hash.startsWith('#you/mood')) moodSel = null;
  if (!location.hash.startsWith('#care/')) careBooked = null;
  const isBreath = location.hash.includes('breath');
  if (!isBreath || !breathWasActive) { bStep = 'intro'; bTapCount = 0; bRate = 0; bIndraw = null; clearBreathTimer(); }
  breathWasActive = isBreath;
  if (!location.hash.startsWith('#me/cycle')) cyclePain = null;
  render();
});
/* ============ backup to the Nestling server (server.js + SQLite — optional, offline-first) ============ */
const hasMeaningfulData = (s) => !!(s && (s.onboarded || (s.logs && s.logs.length) || (s.checks && s.checks.length) || (s.growth && s.growth.length) || (s.baby && s.baby.name && s.baby.name !== 'Baby')));
function syncLabel() { return ({ off: '', signedout: 'Not backed up', syncing: 'Saving…', saved: 'Backed up', error: 'Couldn’t save just now — will try again', other: 'This phone has another account’s records — not backed up' })[syncState] || ''; }
function setSyncState(v) { syncState = v; const el = document.querySelector('.sync-status'); if (el) el.textContent = syncLabel(); }
let cloudReady = false; // true only after we've safely reconciled with the cloud — gates all pushes
let recentExplicitAuth = false; // when the user just signed in/up via a button, that handler owns the sync (onAuth shouldn't double it)
function scheduleCloudPush(immediate) {
  if (!cloudUser || !cloudReady || !navigator.onLine) return; // never push local up before reconciling
  clearTimeout(pushTimer); setSyncState('syncing');
  if (store._ownerId && store._ownerId !== cloudUser.id) return; // never push one mother's records into another's account
  pushTimer = setTimeout(async () => { const okp = await db.pushState(store); setSyncState(okp ? 'saved' : 'error'); }, immediate ? 250 : 1500);
}
// Only plain data from the server goes into the store (no __proto__ tricks, no arrays as the root).
function cleanRecord(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const out = {};
  for (const k of Object.keys(d)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k] = d[k];
  return out;
}
// The ONLY way local records go up as a first backup: refuses when they belong to a different account
// (shared family phone — one mother's records must never land in another mother's account).
async function safeBackup() {
  const u = cloudUser || await db.currentUser();
  if (store._ownerId && u && store._ownerId !== u.id && hasMeaningfulData(store)) { setSyncState('other'); return 'other'; }
  return db.backupIfAbsent(store);
}
function markOwner() { if (cloudUser && store._ownerId !== cloudUser.id) { store._ownerId = cloudUser.id; save(); } }
function cloudRestore(remote) {
  const data = cleanRecord(remote.data); if (!data) { setSyncState('error'); return; }
  Object.keys(store).forEach((k) => delete store[k]);
  Object.assign(store, data); store._cloudAt = remote.updated_at;
  markOwner(); save(); setSyncState('saved');
}
async function cloudPullMerge() {
  cloudReady = false; // block pushes until we know the cloud's state
  const remote = await db.pullState();
  if (remote && remote.data && hasMeaningfulData(remote.data)) { cloudRestore(remote); cloudReady = true; return; } // restore from cloud
  if (remote === null) { setSyncState('error'); return; } // unreliable read — do NOT touch the cloud, no pushes
  // cloud looks empty → back up this device, but INSERT so we never overwrite a hidden row
  const r = await safeBackup();
  if (r === 'other') return;
  if (r === 'inserted') { cloudReady = true; markOwner(); setSyncState('saved'); return; }
  if (r === 'exists') { // a row existed after all (the empty read raced) → restore it, don't clobber
    const again = await db.pullState();
    if (again && again.data && hasMeaningfulData(again.data)) { cloudRestore(again); cloudReady = true; }
    else setSyncState('error');
    return;
  }
  setSyncState('error'); // couldn't back up — stay un-ready (no pushes) and retry next open
}
function friendlyAuthErr(msg) {
  msg = (msg || '').toLowerCase();
  if (msg.includes('invalid login')) return 'Wrong email or password.';
  if (msg.includes('already registered') || msg.includes('already exists')) return 'That email already has an account — tap Sign in.';
  if (msg.includes('too many')) return 'Too many tries. Please wait about 15 minutes and try again.';
  if (msg.includes('password')) return 'Password must be at least 8 characters.';
  if (msg.includes('email')) return 'Please enter a valid email.';
  return msg ? msg.charAt(0).toUpperCase() + msg.slice(1) : 'Something went wrong — please try again.';
}
async function initCloud() {
  setSaveHook(scheduleCloudPush);
  if (!db.cloudConfigured()) return;
  if (!(await db.probeBackend())) { setSyncState('off'); rerender(); return; } // no backup server on this host
  await db.onAuth(async (user) => {
    cloudUser = user;
    if (!user) { setSyncState('signedout'); return; }
    if (recentExplicitAuth) return; // a sign-in/up button handler is already syncing + routing
    setSyncState('syncing'); await cloudPullMerge(); rerender(); // e.g. returning user with a persisted session at boot
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
/* sticky topbar gains a soft shadow once the page scrolls */
window.addEventListener('scroll', () => {
  const tb = document.querySelector('.topbar');
  if (tb) tb.classList.toggle('scrolled', window.scrollY > 4);
}, { passive: true });
render();
checkVaccineReminders();
initCloud();

/* live tick for the active sleep timer */
setInterval(() => {
  if (!store.activeSleep) return;
  const txt = fmtDur(activeSleepMin());
  document.querySelectorAll('.sleep-elapsed').forEach((el) => { el.textContent = txt; });
}, 15000);
