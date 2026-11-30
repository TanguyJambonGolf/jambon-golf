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
export const HOURS = [7, 9, 11, 13];   // créneaux affichés (matinée de golf)

/** Adresse de la requête (vitesses en km/h, heure de Maurice). */
export function weatherUrl(lat, lon) {
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: TZ, wind_speed_unit: 'kmh', forecast_days: '1',
    current: 'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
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

/** Réduit la réponse de l'API à ce qu'affiche l'accueil. Renvoie null si la réponse est inexploitable. */
export function parseWeather(j) {
  const c = j && j.current, h = j && j.hourly;
  if (!c || typeof c.temperature_2m !== 'number' || typeof c.wind_speed_10m !== 'number') return null;
  const now = { temp: Math.round(c.temperature_2m), code: c.weather_code, speed: Math.round(c.wind_speed_10m), dir: c.wind_direction_10m, gust: Math.round(c.wind_gusts_10m ?? c.wind_speed_10m) };
  const slots = [];
  if (h && Array.isArray(h.time)) {
    for (const hour of HOURS) {
      const i = h.time.findIndex(t => Number(String(t).slice(11, 13)) === hour);
      if (i < 0) continue;
      slots.push({ hour, temp: Math.round(h.temperature_2m[i]), code: h.weather_code[i], rain: h.precipitation_probability?.[i] ?? null, speed: Math.round(h.wind_speed_10m[i]), dir: h.wind_direction_10m[i], gust: Math.round(h.wind_gusts_10m?.[i] ?? h.wind_speed_10m[i]) });
    }
  }
  return { now, slots };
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
