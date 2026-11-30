// Météo du jour (Open-Meteo : service gratuit, sans clé). Pur côté calcul, la récupération prend un fetch en paramètre.
// Positions approximatives des golfs (suffisant pour une prévision météo, précise à quelques kilomètres près).
export const COURSE_POS = {
  mont_choisy: { name: 'Mont Choisy', lat: -20.006, lon: 57.560 },
  constance_legend: { name: 'Belle Mare', lat: -20.199, lon: 57.775 },
  constance_links: { name: 'Belle Mare', lat: -20.199, lon: 57.775 },
  anahita: { name: 'Anahita', lat: -20.259, lon: 57.744 },
  ile_aux_cerfs: { name: 'Île aux Cerfs', lat: -20.265, lon: 57.802 },
  heritage_chateau: { name: 'Bel Ombre', lat: -20.503, lon: 57.419 },
  heritage_reserve: { name: 'Bel Ombre', lat: -20.503, lon: 57.419 },
  tamarina: { name: 'Tamarina', lat: -20.347, lon: 57.373 },
  paradis: { name: 'Le Morne', lat: -20.464, lon: 57.312 },
  avalon: { name: 'Avalon', lat: -20.383, lon: 57.700 },
  gymkhana: { name: 'Vacoas', lat: -20.299, lon: 57.495 },
};
export const DEFAULT_COURSE = 'mont_choisy';

export const TZ = 'Indian/Mauritius';
/** Créneau habituel d'une partie (départs vers 13h, fin vers 18h) quand aucune journée n'est prévue. */
export const DEFAULT_WINDOW = { from: 13, to: 18 };

/** Adresse de la requête : prévision heure par heure de la journée (vitesses en km/h, heure de Maurice). */
export function weatherUrl(lat, lon) {
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: TZ, wind_speed_unit: 'kmh', forecast_days: '10',
    hourly: 'temperature_2m,weather_code,precipitation_probability,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
  });
  return 'https://api.open-meteo.com/v1/forecast?' + q;
}

const CARDINALS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const SHORT = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const octant = deg => Math.round((((deg % 360) + 360) % 360) / 45) % 8;
/** Direction d'où vient le vent : « sud-est » et « SE ». */
export const windFrom = deg => ({ name: CARDINALS[octant(deg)], short: SHORT[octant(deg)] });
/** Rotation de la flèche (↑) : elle pointe vers où le vent souffle, à l'opposé de sa provenance. */
export const arrowRotation = deg => (Math.round(deg) + 180) % 360;

/** Force du vent en mots (km/h). */
export function windForce(kmh) {
  if (kmh < 10) return 'faible';
  if (kmh < 20) return 'modéré';
  if (kmh < 30) return 'soutenu';
  if (kmh < 40) return 'fort';
  return 'très fort';
}

/** Code météo WMO -> icône et libellé. */
export function sky(code) {
  if (code === 0) return ['☀️', 'Ensoleillé'];
  if (code === 1) return ['🌤️', 'Plutôt dégagé'];
  if (code === 2) return ['⛅', 'Éclaircies'];
  if (code === 3) return ['☁️', 'Couvert'];
  if (code === 45 || code === 48) return ['🌫️', 'Brouillard'];
  if (code >= 51 && code <= 57) return ['🌦️', 'Bruine'];
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return ['🌧️', 'Pluie'];
  if (code >= 95) return ['⛈️', 'Orage'];
  return ['⛅', 'Variable'];
}

/** Réduit la réponse de l'API : une ligne par heure de la journée. Renvoie null si la réponse est inexploitable. */
export function parseWeather(j) {
  const h = j && j.hourly;
  if (!h || !Array.isArray(h.time) || !Array.isArray(h.temperature_2m) || !Array.isArray(h.wind_speed_10m)) return null;
  const hours = [];
  h.time.forEach((t, i) => {
    if (typeof h.temperature_2m[i] !== 'number' || typeof h.wind_speed_10m[i] !== 'number') return;
    hours.push({ date: String(t).slice(0, 10), hour: Number(String(t).slice(11, 13)), temp: Math.round(h.temperature_2m[i]), code: h.weather_code?.[i] ?? 3, rain: h.precipitation_probability?.[i] ?? null,
      speed: Math.round(h.wind_speed_10m[i]), dir: h.wind_direction_10m?.[i] ?? 0, gust: Math.round(h.wind_gusts_10m?.[i] ?? h.wind_speed_10m[i]) });
  });
  return hours.length ? { hours } : null;
}

/** Heures de jeu : de la première heure de départ à environ 5 h après le dernier départ. teeTimes : ['07:30:00', ...] */
export function playWindow(teeTimes) {
  const hs = (teeTimes || []).map(t => Number(String(t).slice(0, 2)) + Number(String(t).slice(3, 5)) / 60).filter(Number.isFinite);
  if (!hs.length) return DEFAULT_WINDOW;
  const from = Math.floor(Math.min(...hs)), to = Math.min(21, Math.ceil(Math.max(...hs) + 4.5));
  return { from, to: Math.max(to, from + 3) };
}

/** Prévisions des heures de jeu (bornes comprises) et résumé : températures, vent moyen, rafales, provenance dominante, pluie, pire ciel. */
export function windowForecast(w, win = DEFAULT_WINDOW, date = null) {
  const slots = w.hours.filter(x => (!date || x.date === date) && x.hour >= win.from && x.hour <= win.to);
  if (!slots.length) return null;
  const sum = (f) => slots.reduce((a, x) => a + f(x), 0);
  const vx = sum(x => x.speed * Math.sin((x.dir * Math.PI) / 180)), vy = sum(x => x.speed * Math.cos((x.dir * Math.PI) / 180));
  const dir = (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360;   // provenance moyenne, pondérée par la force du vent
  const speeds = slots.map(x => x.speed);
  return {
    win, slots,
    temp: [Math.min(...slots.map(x => x.temp)), Math.max(...slots.map(x => x.temp))],
    speed: Math.round(sum(x => x.speed) / slots.length), speedMax: Math.max(...speeds), gust: Math.max(...slots.map(x => x.gust)), dir,
    rain: Math.max(0, ...slots.map(x => x.rain ?? 0)), code: Math.max(...slots.map(x => x.code)),
  };
}

/** Récupère la météo d'un golf. Renvoie null en cas d'échec (l'accueil n'affiche alors rien). */
export async function loadWeather(courseId, fetchFn = fetch) {
  const pos = COURSE_POS[courseId] || COURSE_POS[DEFAULT_COURSE];
  try {
    const r = await fetchFn(weatherUrl(pos.lat, pos.lon));
    if (!r.ok) return null;
    const w = parseWeather(await r.json());
    return w ? { ...w, place: pos.name, courseId: COURSE_POS[courseId] ? courseId : DEFAULT_COURSE, at: Date.now() } : null;
  } catch { return null; }
}
