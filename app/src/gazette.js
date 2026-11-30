// La Gazette de la ligue : résumé d'une journée (MVP, lanterne rouge, remontada). Pur, testable avec Node.
import { annualRanking } from '../../engine/engine.js';

const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const pick = (list, seed, salt) => list[(hash(seed) + salt) % list.length];
const names = l => (l.length <= 1 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1]);
const pts = n => `${n} pt${Math.abs(n) > 1 ? 's' : ''}`;

/**
 * year : résultat de buildYear (cartes de l'année, avec status/net/strokes/played/roundId)
 * players : joueurs (id, display_name, is_guest)
 * Renvoie null s'il n'y a pas assez de cartes pour faire une Gazette.
 */
export function computeGazette({ year, players, roundId, topN = year.topN }) {
  const pl = new Map(players.map(p => [p.id, p]));
  const day = year.cards.filter(c => c.roundId === roundId && c.played > 0 && pl.has(c.playerId));
  if (day.length < 2) return null;
  const nameOf = id => pl.get(id).display_name;
  const reg = day.filter(c => !pl.get(c.playerId).is_guest);
  if (!reg.length) return null;
  const unvalidated = day.filter(c => c.status !== 'validee').length;
  const date = day[0].date;

  // MVP : meilleur net du jour parmi les joueurs réguliers (égalité : tous)
  const top = Math.max(...reg.map(c => c.net));
  const mvp = { names: reg.filter(c => c.net === top).map(c => nameOf(c.playerId)), points: top };
  // un invité a-t-il fait mieux ?
  const guestTop = day.filter(c => pl.get(c.playerId).is_guest).sort((a, b) => b.net - a.net)[0];
  const guestBeat = guestTop && guestTop.net > top ? { name: nameOf(guestTop.playerId), points: guestTop.net } : null;

  // Lanterne rouge : plus petit score net parmi les cartes complètes (égalité : celui qui a le plus de coups)
  const done = reg.filter(c => c.played >= 18);
  let lanterne = null;
  if (done.length >= 3) {
    const low = done.slice().sort((a, b) => a.net - b.net || b.strokes - a.strokes)[0];
    if (low.net < top) lanterne = { name: nameOf(low.playerId), points: low.net, strokes: low.strokes };
  }

  // Remontada : plus belle progression au classement annuel grâce à cette journée
  const pp = players.map(p => ({ id: p.id, name: p.display_name, isGuest: p.is_guest }));
  const before = annualRanking(pp, year.cards.filter(c => c.roundId !== roundId), { topN });
  const after = annualRanking(pp, year.cards, { topN });
  const rankBefore = new Map(before.map(r => [r.playerId, r]));
  let remontada = null;
  for (const c of reg) {
    const a = after.find(r => r.playerId === c.playerId), b = rankBefore.get(c.playerId);
    if (!a || !b || b.total <= 0 || a.total <= 0) continue;   // pas de « remontée » sans classement précédent
    const gain = b.rank - a.rank;
    if (gain > 0 && (!remontada || gain > remontada.gain || (gain === remontada.gain && c.net > remontada.dayPoints))) {
      remontada = { name: nameOf(c.playerId), gain, from: b.rank, to: a.rank, dayPoints: c.net };
    }
  }
  const leader = after.find(r => r.rank === 1 && r.total > 0);
  const leaderBefore = before.find(r => r.rank === 1 && r.total > 0);
  const podium = reg.slice().sort((a, b) => b.net - a.net).slice(0, 3).map(c => ({ name: nameOf(c.playerId), points: c.net }));
  const avg = Math.round((reg.reduce((s, c) => s + c.net, 0) / reg.length) * 10) / 10;

  const data = { date, players: day.length, avg, mvp, guestBeat, lanterne, remontada, leader: leader ? { name: leader.name, total: leader.total, changed: !leaderBefore || leaderBefore.playerId !== leader.playerId } : null, podium, unvalidated };
  return { title: titleFor(data, roundId), body: bodyFor(data, roundId), data };
}

function titleFor(d, seed) {
  const w = names(d.mvp.names);
  return pick([`${w} fait la loi`, `Journée signée ${w}`, `${w} au sommet de la journée`, `Tous derrière ${w}`], seed, 0);
}

function bodyFor(d, seed) {
  const L = [];
  const mv = d.mvp.names.length > 1 ? `${names(d.mvp.names)} se partagent la première place avec ${pts(d.mvp.points)}` : `${d.mvp.names[0]} s'impose avec ${pts(d.mvp.points)}`;
  L.push(`🏆 MVP de la journée : ${mv}. ${pick(['Respect.', 'Bravo !', 'Chapeau.', 'Le reste du peloton n\'a rien pu faire.'], seed, 1)}`);
  if (d.guestBeat) L.push(`🎩 Hors classement : notre invité ${d.guestBeat.name} a fait encore mieux (${pts(d.guestBeat.points)}). Les Jambons sont poliment priés de ne pas s'en vexer.`);
  if (d.lanterne) L.push(`🏮 Lanterne rouge : ${d.lanterne.name} (${pts(d.lanterne.points)}, ${d.lanterne.strokes} coups). ${pick(['Au moins, il a rentabilisé son green-fee !', 'Le parcours a gagné cette fois.', 'Il en a eu pour son argent : beaucoup de coups, beaucoup de souvenirs.'], seed, 2)}`);
  if (d.remontada) L.push(`🚀 La remontada : ${d.remontada.name} grimpe de ${d.remontada.from}${d.remontada.from === 1 ? 'er' : 'e'} à la ${d.remontada.to}${d.remontada.to === 1 ? 'ère' : 'e'} place du classement (+${d.remontada.gain} place${d.remontada.gain > 1 ? 's' : ''}).`);
  if (d.leader) L.push(d.leader.changed ? `📈 Changement en tête du classement général : ${d.leader.name} prend les commandes avec ${pts(d.leader.total)}.` : `📈 Au classement général, ${d.leader.name} reste en tête avec ${pts(d.leader.total)}.`);
  L.push(`⛳ ${d.players} joueur${d.players > 1 ? 's' : ''} sur le parcours, moyenne de ${d.avg} pts chez les réguliers.`);
  return L.join('\n\n');
}
