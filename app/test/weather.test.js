import test from 'node:test';
import assert from 'node:assert/strict';
import { windFrom, arrowRotation, windForce, sky, parseWeather, loadWeather, weatherUrl, COURSE_POS } from '../src/weather.js';

const sample = {
  current: { temperature_2m: 27.4, weather_code: 2, wind_speed_10m: 18.6, wind_direction_10m: 135, wind_gusts_10m: 31.2 },
  hourly: {
    time: Array.from({ length: 24 }, (_, h) => `2027-01-14T${String(h).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, h) => 20 + h / 2), weather_code: Array(24).fill(3), precipitation_probability: Array.from({ length: 24 }, (_, h) => h * 3),
    wind_speed_10m: Array.from({ length: 24 }, () => 14), wind_direction_10m: Array(24).fill(90), wind_gusts_10m: Array(24).fill(22),
  },
};

test('météo : direction d\'où vient le vent et sens de la flèche', () => {
  assert.deepEqual(windFrom(0), { name: 'nord', short: 'N' });
  assert.equal(windFrom(135).name, 'sud-est');
  assert.equal(windFrom(225).short, 'SO');
  assert.equal(windFrom(350).short, 'N');            // 350° est presque plein nord
  assert.equal(windFrom(-10).short, 'N');
  assert.equal(arrowRotation(0), 180);               // vent du nord : la flèche pointe vers le sud
  assert.equal(arrowRotation(270), 90);              // vent d'ouest : la flèche pointe vers l'est
  assert.equal(arrowRotation(180), 0);
});

test('météo : force du vent et ciel', () => {
  assert.equal(windForce(5), 'faible'); assert.equal(windForce(15), 'modéré'); assert.equal(windForce(25), 'soutenu'); assert.equal(windForce(35), 'fort'); assert.equal(windForce(60), 'très fort');
  assert.equal(sky(0)[0], '☀️'); assert.equal(sky(63)[1], 'Pluie'); assert.equal(sky(95)[1], 'Orage');
});

test('météo : lecture de la réponse (maintenant + créneaux de la matinée)', () => {
  const w = parseWeather(sample);
  assert.deepEqual(w.now, { temp: 27, code: 2, speed: 19, dir: 135, gust: 31 });
  assert.deepEqual(w.slots.map(s => s.hour), [7, 9, 11, 13]);
  assert.equal(w.slots[0].temp, 24); assert.equal(w.slots[1].rain, 27);
  assert.equal(parseWeather({}), null);
  assert.equal(parseWeather({ current: { temperature_2m: 'x' } }), null);
});

test('météo : récupération, adresse et échec silencieux', async () => {
  let url = '';
  const ok = await loadWeather('anahita', async u => { url = u; return { ok: true, json: async () => sample }; });
  assert.equal(ok.place, 'Anahita'); assert.equal(ok.courseId, 'anahita');
  assert.ok(url.startsWith('https://api.open-meteo.com/v1/forecast?') && url.includes('wind_speed_unit=kmh') && url.includes('latitude=-20.259'));
  assert.equal((await loadWeather('inconnu', async () => ({ ok: true, json: async () => sample }))).place, 'Mont Choisy');   // golf inconnu : Mont Choisy
  assert.equal(await loadWeather('anahita', async () => { throw new Error('réseau'); }), null);
  assert.equal(await loadWeather('anahita', async () => ({ ok: false })), null);
  assert.ok(Object.keys(COURSE_POS).length >= 11);
  assert.ok(weatherUrl(-20, 57).includes('Indian%2FMauritius'));
});
