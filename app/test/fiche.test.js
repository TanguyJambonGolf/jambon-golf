import test from 'node:test';
import assert from 'node:assert/strict';
import { avgNote, clubName, ficheHtml } from '../src/fiche.js';

const p = { nickname: 'El Perforator', motto: '« Je vise <le trou> »', fav_club: 'Bois 3 : son outil', general: 'Texte', signature: 'Coup', strength: 'Fort', weakness: 'Faible', ritual: 'R', nineteenth: 'N', goal: 'G',
  stats: [8, 7, 8, 7, 8, 8, 3].map((note, i) => ({ label: 'S' + i, note, comment: 'c' + i })) };

test('note moyenne sur 10 et club favori', () => {
  assert.equal(avgNote(p), 7);
  assert.equal(clubName(p.fav_club), 'Bois 3');
  assert.equal(avgNote({ stats: [] }), null);
});

test('fiche : contenu échappé, note basse en rouge, photo facultative', () => {
  const h = ficheHtml(p, 'Alban P', 'fiches/x.jpg');
  assert.ok(h.includes('7,0<small>/10') && h.includes('&lt;le trou&gt;') && h.includes('fiches/x.jpg'));
  assert.equal((h.match(/class="fi-n low"/g) || []).length, 1);   // seul le 3/10 est en rouge
  assert.ok(!ficheHtml(p, 'Alban P', '').includes('fi-photo'));
  assert.equal(ficheHtml(null, 'x'), '');
});
