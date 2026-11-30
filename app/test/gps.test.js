import test from 'node:test';
import assert from 'node:assert/strict';
import { haversine, shotDistances, clubStats } from '../gps/calc.js';

const at = (lat, lon, o) => ({ lat, lon, day: '2026-12-03', hole: 1, kind: 'shot', accuracy: 5, ...o });
// 0,001° de latitude ≈ 111 m
test('haversine : ~111 m pour 0,001° de latitude', () => { assert.ok(Math.abs(haversine({ lat: -20, lon: 57 }, { lat: -19.999, lon: 57 }) - 111.2) < 1); });

test('shotDistances : distance jusqu\'au coup suivant, putter et trop courts écartés', () => {
  const shots = [
    at(-20.0, 57, { id: 'a', seq: 1, club: 'Driver' }),
    at(-19.998, 57, { id: 'b', seq: 2, club: 'Fer 7' }),        // ~222 m après le driver
    at(-19.9972, 57, { id: 'c', seq: 3, club: '56' }),           // ~89 m après le fer 7
    at(-19.99719, 57, { id: 'd', seq: 4, club: 'Putter' }),
    at(-19.99719, 57, { id: 'e', seq: 5, kind: 'end', club: null }),
  ];
  const d = shotDistances(shots);
  assert.deepEqual(d.map(x => [x.club, x.dist]), [['Driver', 222], ['Fer 7', 89]]);   // le 56 finit à ~1 m : écarté ; putter écarté
});

test('shotDistances : position imprécise écartée, trous séparés', () => {
  const shots = [
    at(-20.0, 57, { id: 'a', seq: 1, club: 'Driver', accuracy: 50 }),
    at(-19.998, 57, { id: 'b', seq: 2, club: 'Fer 7' }),
    at(-20.0, 57, { id: 'c', seq: 1, club: 'Driver', hole: 2 }),
  ];
  assert.deepEqual(shotDistances(shots), []);
});

test('clubStats : moyenne, maximum, ordre du sac', () => {
  const s = clubStats([{ club: 'Fer 7', dist: 130 }, { club: 'Driver', dist: 200 }, { club: 'Fer 7', dist: 140 }]);
  assert.deepEqual(s, [{ club: 'Driver', n: 1, avg: 200, max: 200 }, { club: 'Fer 7', n: 2, avg: 135, max: 140 }]);
});
