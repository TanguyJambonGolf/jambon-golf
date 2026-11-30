import test from 'node:test';
import assert from 'node:assert/strict';
import { photosOfDay, photoStamp } from '../src/photos.js';

test('photosOfDay : filtre par jour de jeu (heure de Maurice), ordre chronologique, option Gazette', () => {
  const ps = [
    { id: 'a', taken_at: '2026-12-03T12:00:00Z', in_gazette: true },
    { id: 'b', taken_at: '2026-12-03T11:00:00Z', in_gazette: false },
    { id: 'c', taken_at: '2026-12-10T11:00:00Z', in_gazette: true },
    { id: 'd', taken_at: '2026-12-03T21:00:00Z', in_gazette: true },   // 01h à Maurice le 4
  ];
  assert.deepEqual(photosOfDay(ps, '2026-12-03').map(p => p.id), ['b', 'a']);
  assert.deepEqual(photosOfDay(ps, '2026-12-03', true).map(p => p.id), ['a']);
  assert.deepEqual(photosOfDay(null, '2026-12-03'), []);
  assert.deepEqual(photosOfDay(ps, undefined), []);
});

test('photoStamp : date et heure de Maurice', () => {
  assert.match(photoStamp('2026-12-03T12:42:00Z'), /3 décembre · 16:42/);
});
