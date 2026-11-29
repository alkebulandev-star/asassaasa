/* Local-first state + shared helpers. Everything stays on the device (offline, private). */
const KEY = 'nestling.state.v2';

export const store = load();
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
let _onSave = null;
export function setSaveHook(fn) { _onSave = fn; }
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  if (_onSave) { try { _onSave(); } catch (e) {} }
}

/* defaults for every feature */
store.baby = store.baby || { name: 'Baby', ageWeeks: 3 };
/* Age moves forward by itself: we keep the birth time and work the age out from it every time
   (a baby entered at 4 weeks must not stay "4 weeks" — breathing limits depend on real age). */
const DAY_MS = 86400000;
if (!store.baby.bornTs && store.baby.ageWeeks != null) store.baby.bornTs = Date.now() - store.baby.ageWeeks * 7 * DAY_MS;
export function refreshAge() { if (store.baby.bornTs) store.baby.ageWeeks = Math.max(0, Math.floor((Date.now() - store.baby.bornTs) / (7 * DAY_MS))); }
export function setAgeWeeks(w) { store.baby.ageWeeks = w; store.baby.bornTs = Date.now() - w * 7 * DAY_MS; save(); }
export function ageDays() { return store.baby.bornTs ? (Date.now() - store.baby.bornTs) / DAY_MS : null; }
refreshAge();
store.logs = store.logs || [];                 // { type, ts }
store.checks = store.checks || [];
store.vaccinesDone = store.vaccinesDone || {};  // id -> true
store.milestonesDone = store.milestonesDone || {};
store.growth = store.growth || [];             // { ts, weight, length }
store.memories = store.memories || [];         // { ts, title, note }
store.family = store.family || [];             // { name, role }
store.moods = store.moods || [];               // { ts, score }
store.checklists = store.checklists || { bag: {}, newborn: {} };
store.pregnancy = Object.assign({ on: false, edd: null, lmp: null, source: null }, store.pregnancy || {});
store.records = store.records || { files: [], note: '' }; // attached photos/docs (thumbnails)
if (!('activeSleep' in store)) store.activeSleep = null; // ts while a sleep session is running
store.account = store.account || { name: '', phone: '', registered: false, memberUntil: 0 };
store.consultRequests = store.consultRequests || [];
if (!('onboarded' in store)) store.onboarded = (store.baby.name && store.baby.name !== 'Baby') || (store.logs && store.logs.length > 0);
store.viewerRole = store.viewerRole || null; // null = owner (full); 'carer'|'watcher'|'coparent' on a joiner's device
store.remindVaccines = store.remindVaccines || false;
store.cycle = store.cycle || { periods: [], symptoms: [] };
store.lang = store.lang || 'en'; // Mama's Help chat language: en|pcm|ha|yo|ig

export function addLog(type) { store.logs.push({ type, ts: Date.now() }); save(); }
export function lastOf(type) {
  const a = store.logs.filter((x) => x.type === type).sort((x, y) => y.ts - x.ts);
  return a.length ? a[0].ts : null;
}
export function sinceText(ts) {
  if (!ts) return 'not yet';
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ' + (m % 60) + 'm ago';
  return Math.floor(h / 24) + 'd ago';
}
export function fmtDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
/* Pregnancy: store ONLY the estimated due date (edd, ms). Everything else is derived
   here on every render so it can never go stale. Returns {has:false} until edd is set. */
export function pregInfo() {
  const p = store.pregnancy || {};
  if (!p.edd) return { has: false };
  const DAY = 86400000, now = Date.now();
  let gaDays = 280 - Math.round((p.edd - now) / DAY);
  gaDays = Math.max(0, Math.min(294, gaDays)); // 0 .. ~42 weeks
  const gaWeeks = Math.floor(gaDays / 7);
  const daysLeft = Math.round((p.edd - now) / DAY);
  return {
    has: true,
    gaWeeks, gaDaysRem: gaDays % 7,
    trimester: gaDays <= 97 ? 1 : (gaDays <= 195 ? 2 : 3),
    daysLeft, weeksLeft: Math.max(0, Math.floor(daysLeft / 7)),
    eddDate: new Date(p.edd).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }),
    preterm: gaWeeks < 37
  };
}
/* deterministic "pick of the day" so it changes daily but is stable within a day */
export function pickOfDay(arr) {
  const day = Math.floor(Date.now() / 86400000);
  return arr[day % arr.length];
}
