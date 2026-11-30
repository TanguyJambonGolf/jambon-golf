import test from 'node:test';
import assert from 'node:assert/strict';
import { photosOfRound, photoStamp } from '../src/photos.js';

test('photosOfRound : filtre par journée, ordre chronologique, option Gazette', () => {
  const ps = [
    { id: 'a', round_id: 'r1', taken_at: '2026-12-03T12:00:00Z', in_gazette: true },
    { id: 'b', round_id: 'r1', taken_at: '2026-12-03T11:00:00Z', in_gazette: false },
    { id: 'c', round_id: 'r2', taken_at: '2026-12-10T11:00:00Z', in_gazette: true },
  ];
  assert.deepEqual(photosOfRound(ps, 'r1').map(p => p.id), ['b', 'a']);
  assert.deepEqual(photosOfRound(ps, 'r1', true).map(p => p.id), ['a']);
  assert.deepEqual(photosOfRound(null, 'r1'), []);
});

test('photoStamp : date et heure de Maurice', () => {
  assert.match(photoStamp('2026-12-03T12:42:00Z'), /3 décembre · 16:42/);
});
