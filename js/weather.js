/* Local weather + baby-welfare advice. Open-Meteo (free, no key) for the weather,
   BigDataCloud (no key, client-side only) for the place name. All advice is rule-based
   so it works offline once a reading is cached; copy lives in i18n (weather.*). */
const OM = 'https://api.open-meteo.com/v1/forecast';
const BDC = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

const getPos = (opts) => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, opts));
function timedFetch(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
}
export const WEATHER_STALE_MS = 60 * 60 * 1000; // older than an hour → refresh

/* Throws Error('denied') when location permission is off, Error('no-geo') when the phone has
   none, Error('weather-fail') when offline / the service is down. */
export async function fetchWeather() {
  if (!navigator.geolocation) throw new Error('no-geo');
  let pos;
  try {
    // Town-level is enough for weather: network location is fast and works indoors on cheap
    // phones; a fix from the last 10 minutes is fine. Fall back to GPS if that fails.
    pos = await getPos({ enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 })
      .catch((e) => { if (e && e.code === 1) throw e; return getPos({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
  } catch (e) { throw new Error(e && e.code === 1 ? 'denied' : 'no-geo'); }
  // ~1 km is plenty for weather and keeps the mother's exact spot private (never stored or sent at full precision)
  const lat = Math.round(pos.coords.latitude * 100) / 100, lon = Math.round(pos.coords.longitude * 100) / 100;
  const url = OM + '?latitude=' + lat + '&longitude=' + lon
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,uv_index'
    + '&daily=uv_index_max&timezone=auto';
  let d;
  try { const r = await timedFetch(url, 15000); if (!r.ok) throw 0; d = await r.json(); } catch (e) { throw new Error('weather-fail'); }
  const c = d.current || {};
  let place = '';
  try {
    const g = await (await timedFetch(BDC + '?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=en', 8000)).json();
    place = [g.city || g.locality, g.principalSubdivision].filter(Boolean).join(', ');
  } catch (e) {}
  const uvNow = c.uv_index != null ? c.uv_index : ((d.daily && d.daily.uv_index_max) ? d.daily.uv_index_max[0] : 0);
  return {
    ts: Date.now(),
    temp: Math.round(c.temperature_2m),
    feels: Math.round(c.apparent_temperature != null ? c.apparent_temperature : c.temperature_2m),
    humidity: Math.round(c.relative_humidity_2m),
    uv: Math.round(uvNow || 0),
    code: c.weather_code, isDay: c.is_day === 1, precip: c.precipitation || 0, place // no coordinates saved
  };
}

/* Map a reading to a small set of advice cards. First card is the headline; the rest are
   short safety notes. Thresholds + rules verified against WHO/AAP/NHTSA guidance. */
export function weatherAdvice(w, ageWeeks) {
  const cards = [];
  const under6m = ageWeeks == null || ageWeeks < 26; // 'no water' only applies under 6 months
  const f = w.feels, temp = w.temp, rh = w.humidity, uv = w.uv;
  const rain = [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].indexOf(w.code) > -1 || w.precip > 0;
  const dry = rh < 30;
  if (f >= 40) { cards.push({ key: 'weather.extremeBody', vars: { feelsLike: f }, headline: 'weather.extremeHeadline' }); if (under6m) cards.push({ key: 'weather.noWater' }); cards.push({ key: 'weather.overheating' }); }
  else if (f >= 35) { cards.push({ key: 'weather.hotBody', vars: { feelsLike: f } }); if (under6m) cards.push({ key: 'weather.noWater' }); cards.push({ key: 'weather.overheating' }); }
  else if (temp < 18) { cards.push({ key: 'weather.cold', vars: { temp } }); }
  else if (!w.isDay && temp <= 23) { cards.push({ key: 'weather.coolNight', vars: { temp } }); }
  else { cards.push({ key: 'weather.comfortable', vars: { temp } }); }
  if (rh >= 70 && f >= 30) cards.push({ key: 'weather.humidRash', vars: { humidity: rh } });
  if (dry) { cards.push({ key: 'weather.harmattanSkin', vars: { humidity: rh } }); cards.push({ key: 'weather.harmattanDust' }); }
  if (uv >= 3 && w.isDay) { cards.push({ key: 'weather.highUv', vars: { uv } }); cards.push({ key: 'weather.noSunscreen' }); }
  if (rain) { cards.push({ key: 'weather.rainyMalaria' }); cards.push({ key: 'weather.rainyDry' }); }
  if (f >= 30) cards.push({ key: 'weather.parkedCar' });
  return cards;
}
