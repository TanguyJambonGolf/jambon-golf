import test from 'node:test';
import assert from 'node:assert/strict';
import { holeKind, seasonStats } from '../src/stats.js';

test('type de trou face au par', () => {
  assert.equal(holeKind({ par: 4, strokes: 2 }), 'eagle');
  assert.equal(holeKind({ par: 4, strokes: 3 }), 'birdie');
  assert.equal(holeKind({ par: 4, strokes: 4 }), 'par');
  assert.equal(holeKind({ par: 4, strokes: 5 }), 'bogey');
  assert.equal(holeKind({ par: 4, strokes: 6 }), 'double');
  assert.equal(holeKind({ par: 4, strokes: null, pickup: true }), 'pickup');
  assert.equal(holeKind({ par: 4, strokes: null }), null);
});

test('statistiques : cartes validées jouées dans l\'appli, hors invités et historique', () => {
  const mk = (strokes, extra = {}) => ({ status: 'validee', playerId: 'a', imported: false, perHole: strokes.map(s => (s === 'x' ? { par: 4, strokes: null, pickup: true } : { par: 4, strokes: s })), ...extra });
  const players = [{ id: 'a', display_name: 'A', is_guest: false }, { id: 'g', display_name: 'G', is_guest: true }];
  const s = seasonStats([mk([3, 4, 2, 6, 5, 'x']), mk([3], { status: 'en_cours' }), mk([3], { imported: true }), mk([3], { playerId: 'g' })], players);
  assert.equal(s.rows.length, 1);
  const r = s.rows[0];
  assert.deepEqual([r.cards, r.birdie, r.par, r.eagle, r.double, r.bogey, r.pickup], [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(s.leaders.birdie.names[0], 'A');
});

import { playerSeason } from '../src/stats.js';
test('playerSeason : victoires de journée, moyennes, meilleur score', () => {
  const ph = (k) => Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, strokes: k, pickup: false, done: true, received: 0 }));
  const c = (id, p, r, net, k) => ({ id, playerId: p, roundId: r, date: '2027-01-14', status: 'validee', mode: 'net', net, strokes: 18 * k, played: 18, perHole: ph(k), excludedFromNet: false, replaced: false, test: false });
  const Y = { cards: [c('1', 'a', 'r1', 36, 5), c('2', 'b', 'r1', 30, 5), c('3', 'a', 'r2', 28, 4), c('4', 'b', 'r2', 33, 4), { ...c('5', 'g', 'r2', 40, 4) }], guests: [{ player: { id: 'g' } }], nearest: [{ playerId: 'a', wins: 2 }] };
  const a = playerSeason(Y, 'a');
  assert.equal(a.days, 2); assert.equal(a.wins, 1); assert.equal(a.avgNet, 32); assert.equal(a.bestNet, 36); assert.equal(a.bestGross, 72); assert.equal(a.nearest, 2); assert.equal(a.par, 18); assert.equal(a.bogey, 18);
  assert.equal(playerSeason(Y, 'b').wins, 1); assert.equal(playerSeason(Y, 'zz'), null);
});
