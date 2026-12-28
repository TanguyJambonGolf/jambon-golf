import test from 'node:test';
import assert from 'node:assert/strict';
import { matchplay } from '../src/matchplay.js';

const ph = (list) => Array.from({ length: 18 }, (_, i) => { const x = list[i]; return x ? { done: true, strokes: x.p ? null : x.s, pickup: !!x.p, received: x.r || 0 } : { done: false }; });

test('match play meilleure balle net : trou gagné, partagé, ramassé', () => {
  const A1 = ph([{ s: 5, r: 1 }, { s: 4 }, { s: 6 }, { p: 1 }]), A2 = ph([{ s: 4 }, { s: 6 }, { s: 5 }, { p: 1 }]);
  const B1 = ph([{ s: 5 }, { s: 4 }, { s: 5 }, { s: 5 }]), B2 = ph([{ s: 6, r: 2 }, { s: 5 }, { s: 7 }, { s: 6 }]);
  const r = matchplay([[A1, A2], [B1, B2]]);
  // trou1 : A min(4,4)=4 vs B min(5,4)=4 -> partagé ; trou2 : 4 vs 4 -> partagé ; trou3 : 5 vs 5 -> partagé ; trou4 : A tous ramassés vs 5 -> B gagne
  assert.deepEqual(r.holes.slice(0, 4).map(h => h.winner), [0, 0, 0, 2]);
  assert.equal(r.diff, -1); assert.equal(r.played, 4); assert.equal(r.leader, 1); assert.equal(r.status, '1 UP');
});

test('match play : trou non terminé par tous ignoré, match gagné avant le 18e', () => {
  const A = ph(Array.from({ length: 10 }, () => ({ s: 3 }))), B = ph(Array.from({ length: 10 }, () => ({ s: 5 })));
  const r = matchplay([[A, A], [B, B]]);
  assert.equal(r.diff, 10); assert.equal(r.status, 'Match gagné 10&8');
  const half = ph([{ s: 4 }]); half[1] = { done: false };
  assert.equal(matchplay([[half, half], [half, half]]).played, 1);
});
