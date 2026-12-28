import test from 'node:test';
import assert from 'node:assert/strict';
import { holePoints3, chouette } from '../src/chouette.js';

test('chouette : 4, 2 et 0 point ; égalités partagées ; 6 points par trou', () => {
  assert.deepEqual(holePoints3([3, 4, 5]), [4, 2, 0]);
  assert.deepEqual(holePoints3([5, 3, 4]), [0, 4, 2]);
  assert.deepEqual(holePoints3([3, 3, 5]), [3, 3, 0]);
  assert.deepEqual(holePoints3([3, 4, 4]), [4, 1, 1]);
  assert.deepEqual(holePoints3([4, 4, 4]), [2, 2, 2]);
  assert.deepEqual(holePoints3([Infinity, 4, 5]), [0, 4, 2]);
  for (const n of [[3, 4, 5], [3, 3, 5], [4, 4, 4], [Infinity, Infinity, 4]]) assert.equal(holePoints3(n).reduce((a, b) => a + b), 6);
});

test('chouette : net = coups moins coups reçus, trous non joués par tous ignorés', () => {
  const ph = (arr) => arr.map((a, i) => ({ hole: i + 1, par: 4, received: a.r || 0, strokes: a.s ?? null, pickup: !!a.p, done: a.s != null || !!a.p }));
  const A = { name: 'A', perHole: ph([{ s: 5, r: 1 }, { s: 4 }, {}]) }, B = { name: 'B', perHole: ph([{ s: 4 }, { s: 5 }, {}]) }, C = { name: 'C', perHole: ph([{ s: 6, r: 1 }, { p: true }, { s: 4 }]) };
  const r = chouette([A, B, C].map(m => ({ ...m, perHole: [...m.perHole, ...Array(15).fill({ done: false })] })));
  assert.equal(r.played, 2);
  assert.deepEqual(r.holes[0].pts, [3, 3, 0]);   // nets 4, 4, 5
  assert.deepEqual(r.holes[1].pts, [4, 2, 0]);   // 4, 5, ramassé
  assert.deepEqual(r.totals, [7, 5, 0]);
  assert.equal(chouette([A, B]), null);
});
