import test from 'node:test';
import assert from 'node:assert/strict';
import { windFrom, arrowRotation, windForce, sky, parseWeather, loadWeather, weatherUrl, playWindow, windowForecast, DEFAULT_WINDOW, COURSE_POS } from '../src/weather.js';

const sample = {
  hourly: {
    time: Array.from({ length: 24 }, (_, h) => `2027-01-14T${String(h).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, h) => 20 + h / 2), weather_code: Array.from({ length: 24 }, (_, h) => (h >= 11 ? 61 : 1)),
    precipitation_probability: Array.from({ length: 24 }, (_, h) => h * 3),
    wind_speed_10m: Array.from({ length: 24 }, (_, h) => 10 + h), wind_direction_10m: Array(24).fill(90), wind_gusts_10m: Array.from({ length: 24 }, (_, h) => 20 + h),
  },
};

test('météo : direction d\'où vient le vent et sens de la flèche', () => {
  assert.deepEqual(windFrom(0), { name: 'nord', short: 'N' });
  assert.equal(windFrom(135).name, 'sud-est');
  assert.equal(windFrom(225).short, 'SO');
  assert.equal(windFrom(350).short, 'N');
  assert.equal(windFrom(-10).short, 'N');
  assert.equal(arrowRotation(0), 180);   // vent du nord : la flèche pointe vers le sud
  assert.equal(arrowRotation(270), 90);  // vent d'ouest : la flèche pointe vers l'est
  assert.equal(arrowRotation(180), 0);
});

test('météo : force du vent et ciel', () => {
  assert.equal(windForce(5), 'faible'); assert.equal(windForce(15), 'modéré'); assert.equal(windForce(25), 'soutenu'); assert.equal(windForce(35), 'fort'); assert.equal(windForce(60), 'très fort');
  assert.equal(sky(0)[0], '☀️'); assert.equal(sky(63)[1], 'Pluie'); assert.equal(sky(95)[1], 'Orage');
});

test('météo : lecture de la réponse heure par heure', () => {
  const w = parseWeather(sample);
  assert.equal(w.hours.length, 24);
  assert.deepEqual(w.hours[7], { date: '2027-01-14', hour: 7, temp: 24, code: 1, rain: 21, speed: 17, dir: 90, gust: 27 });
  assert.equal(parseWeather({}), null);
  assert.equal(parseWeather({ hourly: { time: ['2027-01-14T07:00'], temperature_2m: ['x'], wind_speed_10m: [1] } }), null);
});

test('météo : heures de jeu selon les départs du tirage', () => {
  assert.deepEqual(playWindow([]), DEFAULT_WINDOW);
  assert.deepEqual(playWindow(null), DEFAULT_WINDOW);
  assert.deepEqual(playWindow(['07:30:00', '07:38:00', '08:00:00']), { from: 7, to: 13 });   // dernier départ 8h + 4h30 = 12h30 -> 13h
  assert.deepEqual(playWindow(['13:00:00']), { from: 13, to: 18 });                            // départ de l'après-midi
  assert.deepEqual(playWindow(['07:00:00']).from, 7);
});

test('météo : seules les heures de jeu sont retenues et résumées', () => {
  const f = windowForecast(parseWeather(sample), { from: 7, to: 12 });
  assert.deepEqual(f.slots.map(s => s.hour), [7, 8, 9, 10, 11, 12]);
  assert.deepEqual(f.temp, [24, 26]);
  assert.equal(f.speed, 20); assert.equal(f.speedMax, 22); assert.equal(f.gust, 32);
  assert.equal(Math.round(f.dir), 90); assert.equal(f.rain, 36); assert.equal(f.code, 61);   // pire ciel = pluie (à partir de 11h)
  assert.equal(windowForecast(parseWeather(sample), { from: 7, to: 9 }).code, 1);            // avant la pluie : ciel dégagé
  assert.equal(windowForecast({ hours: [] }, { from: 7, to: 12 }), null);
});

test('météo : la date visée est celle de la prochaine partie, pas celle d'aujourd'hui', () => {
  const w = parseWeather(sample);
  const other = { hours: [...w.hours, ...w.hours.map(h => ({ ...h, date: '2027-01-15', temp: h.temp + 5 }))] };
  assert.deepEqual(windowForecast(other, { from: 7, to: 12 }, '2027-01-14').temp, [24, 26]);
  assert.deepEqual(windowForecast(other, { from: 7, to: 12 }, '2027-01-15').temp, [29, 31]);
  assert.equal(windowForecast(other, { from: 7, to: 12 }, '2027-02-01'), null);
});

test('météo : récupération, adresse et échec silencieux', async () => {
  let url = '';
  const ok = await loadWeather('anahita', async u => { url = u; return { ok: true, json: async () => sample }; });
  assert.equal(ok.place, 'Anahita'); assert.equal(ok.courseId, 'anahita');
  assert.ok(url.startsWith('https://api.open-meteo.com/v1/forecast?') && url.includes('wind_speed_unit=kmh') && url.includes('latitude=-20.259'));
  assert.equal((await loadWeather('inconnu', async () => ({ ok: true, json: async () => sample }))).place, 'Mont Choisy');
  assert.equal(await loadWeather('anahita', async () => { throw new Error('réseau'); }), null);
  assert.equal(await loadWeather('anahita', async () => ({ ok: false })), null);
  assert.ok(Object.keys(COURSE_POS).length >= 11);
  assert.ok(weatherUrl(-20, 57).includes('Indian%2FMauritius'));
});
