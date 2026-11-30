import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGazette } from '../src/gazette.js';

const players = ['A', 'B', 'C', 'D', 'E'].map(n => ({ id: n, display_name: n + ' X', is_guest: false })).concat([{ id: 'G', display_name: 'Invité Y', is_guest: true }]);
const card = (id, playerId, roundId, date, net, strokes = 90, extra = {}) => ({ id, playerId, roundId, date, status: 'validee', mode: 'net', excludedFromNet: false, replaced: false, net, gross: 0, strokes, played: 18, ...extra });
const mk = cards => ({ year: { topN: 9, cards }, players, roundId: 'r2' });

// r1 : A 40, B 35, C 30, D 25, E 20 ; r2 : E 41 (gros bond), A 36, B 34, C 30, D 22
const base = [
  card('1', 'A', 'r1', '2027-01-14', 40), card('2', 'B', 'r1', '2027-01-14', 35), card('3', 'C', 'r1', '2027-01-14', 30), card('4', 'D', 'r1', '2027-01-14', 25), card('5', 'E', 'r1', '2027-01-14', 20),
  card('6', 'E', 'r2', '2027-01-21', 41, 80), card('7', 'A', 'r2', '2027-01-21', 36), card('8', 'B', 'r2', '2027-01-21', 34), card('9', 'C', 'r2', '2027-01-21', 30), card('10', 'D', 'r2', '2027-01-21', 22, 105),
];

test('gazette : MVP, lanterne rouge et remontada', () => {
  const g = computeGazette(mk(base));
  assert.deepEqual(g.data.mvp, { names: ['E X'], points: 41 });
  assert.equal(g.data.lanterne.name, 'D X');
  assert.equal(g.data.lanterne.strokes, 105);
  // E passe de la 5e place (20) à la 4e (61 contre 47 pour D... E=61, D=47, C=60) : E dépasse C et D et B(69)? A=76, B=69, E=61, C=60, D=47
  assert.equal(g.data.remontada.name, 'E X');
  assert.equal(g.data.remontada.from, 5); assert.equal(g.data.remontada.to, 3); assert.equal(g.data.remontada.gain, 2);
  assert.equal(g.data.leader.name, 'A X'); assert.equal(g.data.leader.changed, false);
  assert.match(g.body, /MVP/); assert.match(g.body, /Lanterne/); assert.match(g.body, /remontada/);
  assert.ok(g.title.includes('E X'));
});

test('gazette : égalité en tête, invité meilleur, cartes non validées signalées', () => {
  const cards = base.map(c => (c.id === '7' ? { ...c, net: 41 } : c)).concat([card('11', 'G', 'r2', '2027-01-21', 44, 78)]);
  cards[9] = { ...cards[9], status: 'a_verifier' };
  const g = computeGazette(mk(cards));
  assert.deepEqual(g.data.mvp.names, ['E X', 'A X']);
  assert.equal(g.data.guestBeat.name, 'Invité Y');
  assert.equal(g.data.unvalidated, 1);
  assert.match(g.body, /se partagent/);
});

test('gazette : pas de remontada sans classement précédent, pas de gazette sans assez de cartes', () => {
  const g = computeGazette({ year: { topN: 9, cards: base.filter(c => c.roundId === 'r2') }, players, roundId: 'r2' });
  assert.equal(g.data.remontada, null);
  assert.equal(computeGazette({ year: { topN: 9, cards: [base[5]] }, players, roundId: 'r2' }), null);
  assert.equal(computeGazette({ year: { topN: 9, cards: base }, players, roundId: 'inconnue' }), null);
});

test('gazette : texte stable pour une même journée', () => {
  assert.equal(computeGazette(mk(base)).body, computeGazette(mk(base)).body);
});
