/* Tracking data helpers — richer than simple event logs.
   Log entry shapes (all carry `ts`):
     feed:   { type:'feed',   ts, method?:'breast'|'bottle'|'expressed'|'solids', side?:'L'|'R'|'both', ml? }
     diaper: { type:'diaper', ts, kind?:'wet'|'dirty'|'both' }      // legacy entries (no kind) count as wet
     sleep:  { type:'sleep',  ts (start), durationMin? }            // active session held in store.activeSleep
*/
import { store } from './store.js';

const DAY = 86400000;
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const todayList = (type) => { const t0 = startOfToday(); return store.logs.filter((l) => l.type === type && l.ts >= t0); };

export function fmtDur(min) {
  min = Math.round(min || 0);
  if (min < 60) return min + 'm';
  const h = Math.floor(min / 60), m = min % 60;
  return h + 'h' + (m ? ' ' + m + 'm' : '');
}
export function sleepStats() {
  const today = todayList('sleep');
  return {
    total: today.reduce((s, l) => s + (l.durationMin || 0), 0),
    naps: today.length,
    longest: today.reduce((m, l) => Math.max(m, l.durationMin || 0), 0)
  };
}
export function sleepByDay(days) {
  const t0 = startOfToday(); const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d0 = t0 - i * DAY, d1 = d0 + DAY;
    const mins = store.logs.filter((l) => l.type === 'sleep' && l.ts >= d0 && l.ts < d1).reduce((s, l) => s + (l.durationMin || 0), 0);
    out.push({ d0, mins });
  }
  return out;
}
export function diaperCountsToday() {
  const today = todayList('diaper'); let wet = 0, dirty = 0;
  today.forEach((l) => { const k = l.kind; if (k === 'wet' || k === 'both' || !k) wet++; if (k === 'dirty' || k === 'both') dirty++; });
  return { wet, dirty, total: today.length };
}
export function feedStatsToday() {
  const today = todayList('feed');
  let breast = 0, bottle = 0, bottleMl = 0;
  today.forEach((l) => {
    if (l.method === 'bottle' || l.method === 'expressed') { bottle++; bottleMl += (l.ml || 0); }
    else breast++;
  });
  return { count: today.length, breast, bottle, bottleMl };
}
export function activeSleepMin() {
  if (!store.activeSleep) return 0;
  return Math.max(0, Math.round((Date.now() - store.activeSleep) / 60000));
}
export function logLabel(l) {
  if (l.type === 'sleep') return l.durationMin ? 'Slept ' + fmtDur(l.durationMin) : 'Sleep started';
  if (l.type === 'diaper') return 'Diaper' + (l.kind ? ' · ' + l.kind : '');
  if (l.type === 'feed') {
    const p = [];
    if (l.method === 'breast' || !l.method) p.push('Breast' + (l.side && l.side !== 'both' ? ' ' + l.side : ''));
    else p.push(l.method.charAt(0).toUpperCase() + l.method.slice(1));
    if (l.ml) p.push(l.ml + 'ml');
    return 'Feed · ' + p.join(' ');
  }
  return l.type;
}
