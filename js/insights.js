/* Insights engine — transparent, on-device statistics over the mother's own logs.
   No network, no upload. Turns feeds / diapers / sleep / mood / growth into patterns
   she can see (and a doctor can read). Biased to gently flag, never to diagnose. */
import { store } from './store.js';

const DAY = 86400000;
const card = (icon, title, text, level) => ({ icon, title, text, level });
const inLast = (ms, ts) => Date.now() - ts <= ms;

function ratePerDay(list, days) {
  if (!list.length) return 0;
  const recent = list.filter((l) => inLast(days * DAY, l.ts));
  const first = Math.min(...list.map((l) => l.ts));
  const covered = Math.min(days, Math.max(1, Math.ceil((Date.now() - first) / DAY)));
  return Math.round((recent.length / covered) * 10) / 10;
}
function peakHour(list) {
  const h = new Array(24).fill(0);
  list.forEach((l) => { h[new Date(l.ts).getHours()]++; });
  let mi = 0; for (let i = 1; i < 24; i++) if (h[i] > h[mi]) mi = i;
  return mi;
}
function hourLabel(h) { const am = h < 12; let x = h % 12; if (x === 0) x = 12; return x + (am ? 'am' : 'pm'); }

export function computeInsights() {
  const out = { stats: {}, cards: [] };
  const feeds = store.logs.filter((l) => l.type === 'feed');
  const diapers = store.logs.filter((l) => l.type === 'diaper');
  const sleeps = store.logs.filter((l) => l.type === 'sleep');
  const moods = store.moods || [];
  const growth = (store.growth || []).slice().sort((a, b) => a.ts - b.ts);

  if (feeds.length) {
    const f24 = feeds.filter((l) => inLast(DAY, l.ts)).length;
    out.stats.feedsPerDay = ratePerDay(feeds, 7);
    out.cards.push(card('feed', 'Feeding',
      f24 + ' feed' + (f24 === 1 ? '' : 's') + ' in the last 24 hours, about ' + out.stats.feedsPerDay + ' a day this week.',
      (f24 >= ((store.baby && store.baby.ageWeeks < 13) ? 8 : 6) || feeds.length < 4) ? 'ok' : 'watch')); // newborns need 8–12 feeds a day
  }
  if (diapers.length) {
    const wet = diapers.filter((l) => { const k = l.kind; return k === 'wet' || k === 'both' || !k; });
    const dpd = ratePerDay(wet, 3);
    out.stats.wetPerDay = dpd;
    const low = dpd < 6 && wet.length >= 4;
    out.cards.push(card('diaper', 'Wet diapers (hydration)',
      'About ' + dpd + ' wet a day. ' + (low ? 'Fewer than 6 can mean baby needs more milk — watch closely.' : 'A good sign baby is feeding and staying hydrated.'),
      low ? 'watch' : 'ok'));
  }
  const sleepLogs = sleeps.filter((l) => l.durationMin);
  if (sleepLogs.length) {
    const recent = sleepLogs.filter((l) => inLast(7 * DAY, l.ts));
    const totalMin = recent.reduce((s, l) => s + l.durationMin, 0);
    const days = Math.min(7, Math.max(1, Math.ceil((Date.now() - Math.min(...sleepLogs.map((l) => l.ts))) / DAY)));
    out.stats.sleepPerDayH = Math.round((totalMin / days / 60) * 10) / 10;
    out.cards.push(card('moon', 'Sleep',
      'About ' + out.stats.sleepPerDayH + 'h of sleep a day, across roughly ' + Math.max(1, Math.round(recent.length / days)) + ' naps.', 'ok'));
  } else if (sleeps.length) {
    out.cards.push(card('moon', 'Sleep', 'Use the sleep timer (Track → Sleep) so Nestling can show total sleep and patterns.', 'ok'));
  }
  if (moods.length) {
    const recent = moods.slice(-7);
    const avg = recent.reduce((s, m) => s + m.score, 0) / recent.length;
    out.stats.moodAvg = Math.round(avg * 10) / 10;
    const low = moods.slice(-3).filter((m) => m.score <= 2).length >= 3 || moods.slice(-6).filter((m) => m.score <= 2).length >= 4;
    let trend = '';
    if (moods.length >= 6) {
      const a = moods.slice(-3).reduce((s, m) => s + m.score, 0) / 3;
      const b = moods.slice(-6, -3).reduce((s, m) => s + m.score, 0) / 3;
      if (a - b >= 0.7) trend = ' Your mood has been lifting lately.';
      else if (b - a >= 0.7) trend = ' Your mood has dipped a little lately.';
    }
    out.cards.push(card('smile', 'Your mood',
      'Average lately is ' + out.stats.moodAvg + ' out of 5.' + trend +
      (low ? ' You’ve logged several low days — please talk to someone you trust and a health worker. You are not alone.' : ''),
      low ? 'urgent' : avg < 3 ? 'watch' : 'ok'));
  }
  if (growth.length >= 2) {
    const last = growth[growth.length - 1], prev = growth[growth.length - 2];
    const d = Math.round((last.weight - prev.weight) * 100) / 100;
    out.stats.weight = last.weight;
    out.cards.push(card('ruler', 'Growth',
      (d > 0 ? 'Gained ' : d === 0 ? 'No change — ' : 'Dropped ') + (d === 0 ? 'same weight as' : Math.abs(d) + ' kg since') + ' the last weigh-in (now ' + last.weight + ' kg).' + (d <= 0 ? ' Not gaining weight should be checked by a health worker.' : ''),
      // WHO: no gain is faltering growth (except the normal weight dip in the first 2 weeks)
      (d <= 0 && !(store.baby && store.baby.ageWeeks < 2)) ? 'watch' : 'ok'));
  }
  return out;
}
