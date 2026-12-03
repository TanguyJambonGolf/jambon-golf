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

test('buildYear garde le détail trou par trou des cartes jouées', async () => {
  const { buildYear } = await import('../src/year.js');
  const holes = Array.from({ length: 18 }, (_, i) => ({ course_id: 'c', hole_no: i + 1, par: 4, si: i + 1 }));
  const data = { holes, settings: [], nearest: [], history_scores: [],
    rounds: [{ id: 'r', course_id: 'c', played_on: '2026-12-03' }],
    participations: [{ id: 'pa', round_id: 'r', player_id: 'p', playing_handicap: 0, handicap_index: 0 }],
    cards: [{ id: 'k', participation_id: 'pa', status: 'validee', mode: 'net' }],
    hole_scores: [{ card_id: 'k', hole_no: 1, strokes: 4, pickup: false }, { card_id: 'k', hole_no: 2, strokes: null, pickup: true }] };
  const y = buildYear(data, [{ id: 'p', display_name: 'P', is_guest: false }], 2026);
  const c = y.cards[0];
  assert.equal(c.perHole.length, 18);
  assert.equal(c.perHole[0].net, 2); assert.equal(c.perHole[1].pickup, true);
});
