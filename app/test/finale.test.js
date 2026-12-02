import test from 'node:test';
import assert from 'node:assert/strict';
import { markDoubles, buildYear } from '../src/year.js';

const c = (id, playerId, date, net, extra = {}) => ({ id, playerId, date, status: 'validee', mode: 'net', excludedFromNet: false, replaced: false, net, finale: true, double: false, doubleChoice: false, ...extra });

test('finale : sans choix, la meilleure carte net compte double', () => {
  const l = [c('j', 'p', '2026-12-03', 30), c('v', 'p', '2026-12-04', 34)];
  markDoubles(l);
  assert.deepEqual(l.map(x => x.double), [false, true]);
});

test('finale : le choix du joueur prime sur la meilleure carte', () => {
  const l = [c('j', 'p', '2026-12-03', 30, { doubleChoice: true }), c('v', 'p', '2026-12-04', 34)];
  markDoubles(l);
  assert.deepEqual(l.map(x => x.double), [true, false]);
});

test('finale : la carte brut ne double pas, l\'autre oui ; hors finale rien', () => {
  const l = [c('j', 'p', '2026-12-03', 0, { mode: 'gross', excludedFromNet: true }), c('v', 'p', '2026-12-04', 28), c('x', 'p', '2026-11-26', 40, { finale: false })];
  markDoubles(l);
  assert.deepEqual(l.map(x => x.double), [false, true, false]);
});

test('finale : une carte non validée ne double pas', () => {
  const l = [c('j', 'p', '2026-12-03', 30, { status: 'a_verifier' })];
  markDoubles(l);
  assert.equal(l[0].double, false);
});
