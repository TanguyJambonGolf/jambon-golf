// Données de l'année : classement annuel, fiches joueur, nearest annuel, suivi des invités. Pur, testable avec Node.
import { cardTotals, annualRanking, nearestRanking, guestStatus, DEFAULTS } from '../../engine/engine.js?v=20270102d';

/**
 * data : { rounds[], participations[], cards[], hole_scores[], holes[], tees[], nearest[], settings[] }
 * players : liste des joueurs (réguliers et invités)
 */
export function buildYear(data, players, year) {
  const pl = new Map(players.map(p => [p.id, p]));
  const holesBy = new Map();
  for (const h of data.holes) { if (!holesBy.has(h.course_id)) holesBy.set(h.course_id, []); holesBy.get(h.course_id).push(h); }
  for (const [, l] of holesBy) l.sort((a, b) => a.hole_no - b.hole_no);
  const roundOf = new Map(data.rounds.map(r => [r.id, r]));
  const partOf = new Map(data.participations.map(p => [p.id, p]));
  const scoresBy = new Map();
  for (const s of data.hole_scores) {
    if (!scoresBy.has(s.card_id)) scoresBy.set(s.card_id, Array.from({ length: 18 }, () => ({ strokes: null, pickup: false })));
    scoresBy.get(s.card_id)[s.hole_no - 1] = { strokes: s.strokes, pickup: !!s.pickup };
  }
  const set = Object.fromEntries((data.settings || []).map(s => [s.key, s.value]));
  const topN = Number(set.top_n ?? DEFAULTS.topN), guestLimit = Number(set.guest_limit ?? DEFAULTS.guestLimit);
  const finaleDates = (set.finale && Array.isArray(set.finale.dates) ? set.finale.dates : []).map(String);

  const cards = [];
  for (const c of data.cards) {
    const pa = partOf.get(c.participation_id); if (!pa) continue;
    const r = roundOf.get(pa.round_id); if (!r || String(r.played_on).slice(0, 4) !== String(year)) continue;
    const course = holesBy.get(r.course_id) || [];
    const t = cardTotals({ holes: course.map(h => ({ par: h.par, si: h.si })), scores: scoresBy.get(c.id) || [], playingHandicap: pa.playing_handicap });
    cards.push({
      id: c.id, playerId: pa.player_id, roundId: r.id, courseId: r.course_id, date: r.played_on, status: c.status, mode: c.mode,
      excludedFromNet: !!c.excluded_from_net, replaced: !!c.replaced, net: t.net, gross: t.gross, strokes: t.strokesTotal, played: t.played, perHole: t.perHole,
      hj: pa.playing_handicap, index: pa.handicap_index, double: false, doubleChoice: !!c.double_pts,
      finale: finaleDates.includes(String(r.played_on).slice(0, 10)), test: !!r.is_test,
    });
  }
  markDoubles(cards);
  // Historique importé de l'ancienne appli : un score Stableford par joueur et par journée, sans détail trou par trou
  for (const h of data.history_scores || []) {
    if (String(h.played_on).slice(0, 4) !== String(year)) continue;
    const net = h.kind === 'net';
    cards.push({
      id: 'h-' + h.id, playerId: h.player_id, roundId: null, courseId: null, date: h.played_on, status: 'validee', mode: net ? 'net' : 'gross',
      excludedFromNet: !net, replaced: false, net: net ? h.points : 0, gross: net ? 0 : h.points, strokes: 0, played: 18, hj: null, index: null, imported: true,
    });
  }
  // Journée test (is_test) : visible dans les fiches, mais hors classement annuel, nearest annuel et plafond des invités
  const ranking = annualRanking(players.map(p => ({ id: p.id, name: p.display_name, isGuest: p.is_guest })), cards.filter(c => !c.test), { topN });

  // Progression depuis la journée précédente : classement avant la dernière journée validée, comparé au classement actuel
  const doneDates = [...new Set(cards.filter(c => !c.test && c.status === 'validee').map(c => String(c.date).slice(0, 10)))].sort();
  if (doneDates.length >= 2) {
    const last = doneDates[doneDates.length - 1];
    const before = annualRanking(players.map(p => ({ id: p.id, name: p.display_name, isGuest: p.is_guest })), cards.filter(c => !c.test && String(c.date).slice(0, 10) < last), { topN });
    const prevRank = new Map(before.filter(r => r.total > 0).map(r => [r.playerId, r.rank]));
    for (const r of ranking) r.move = r.total > 0 && prevRank.has(r.playerId) ? prevRank.get(r.playerId) - r.rank : null;
  }

  const nearestEntries = data.nearest.filter(n => roundOf.has(n.round_id) && !roundOf.get(n.round_id).is_test && String(roundOf.get(n.round_id).played_on).slice(0, 4) === String(year))
    .map(n => ({ roundId: n.round_id, holeNo: n.hole_no, playerId: n.player_id, isGuest: !!pl.get(n.player_id)?.is_guest }))
    .concat((data.history_nearest || []).filter(n => String(n.played_on).slice(0, 4) === String(year))
      .map(n => ({ roundId: 'h-' + n.played_on, holeNo: n.seq, playerId: n.player_id, isGuest: false })));
  const nearest = nearestRanking(nearestEntries).map(r => ({ ...r, name: pl.get(r.playerId)?.display_name }));

  const guestParts = data.participations.filter(p => pl.get(p.player_id)?.is_guest && roundOf.has(p.round_id) && !roundOf.get(p.round_id).is_test)
    .map(p => ({ guestId: p.player_id, roundId: p.round_id, date: roundOf.get(p.round_id).played_on }));
  const guests = players.filter(p => p.is_guest).map(g => ({ player: g, ...guestStatus(guestParts, g.id, year, guestLimit) })).filter(g => g.count > 0);

  return { year, topN, guestLimit, cards, ranking, nearest, guests, finale: finaleDates.length ? { dates: finaleDates, applied: !!set.finale?.applied, windowMinutes: Number(set.finale?.window_minutes ?? 30) } : null };
}

/** Fiche d'un joueur : cartes de l'année (les plus récentes d'abord), cartes retenues, moyenne, meilleure carte. */
export function playerSheet(year, playerId) {
  const mine = year.cards.filter(c => c.playerId === playerId).sort((a, b) => (a.date < b.date ? 1 : -1));
  const row = year.ranking.find(r => r.playerId === playerId);
  const counted = new Set((row?.netCards || []).map(c => c.id));
  const valid = mine.filter(c => c.status === 'validee' && !c.test);
  const netCards = valid.filter(c => c.mode === 'net' && !c.excludedFromNet && !c.replaced);
  return {
    row, counted, cards: mine,
    average: netCards.length ? Math.round((netCards.reduce((s, c) => s + c.net, 0) / netCards.length) * 10) / 10 : null,
    best: netCards.length ? Math.max(...netCards.map(c => c.net)) : null,
    // plus bas score retenu = la carte à battre pour progresser (seulement quand les N cartes retenues sont complètes)
    lowestCounted: row && row.netCards.length >= year.topN ? Math.min(...row.netCards.map(c => c.net)) : null,
    topN: year.topN,
    pending: mine.filter(c => c.status !== 'validee' && c.played > 0).length,
  };
}

/**
 * Météo du joueur : forme sur ses 3 dernières cartes net validées, comparée à sa moyenne sur les cartes précédentes.
 * Il faut au moins 3 cartes précédentes (6 au total), sinon pas de météo. Écart : +3 et plus 🔥, +1 à +3 ☀️, de -3 à +1 ⛅, -3 et moins ⛈️.
 */
export function playerForm(year, playerId, { last = 3, minBefore = 3 } = {}) {
  const net = [...year.cards, ...(year.prevCards || [])]   // la saison précédente complète l'historique en début d'année
    .filter(c => c.playerId === playerId && c.status === 'validee' && c.mode === 'net' && !c.excludedFromNet && !c.replaced)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  if (net.length < last + minBefore) return null;
  const avg = l => l.reduce((s, c) => s + c.net, 0) / l.length;
  const recent = avg(net.slice(0, last)), before = avg(net.slice(last));
  const diff = Math.round((recent - before) * 10) / 10;
  const [icon, label] = diff >= 3 ? ['🔥', 'En feu'] : diff >= 1 ? ['☀️', 'Beau fixe'] : diff > -3 ? ['⛅', 'Variable'] : ['⛈️', 'Orageux'];
  return { icon, label, diff, recent: Math.round(recent * 10) / 10, before: Math.round(before * 10) / 10 };
}

/**
 * Finale : pour chaque joueur, une carte net validée de la finale compte double (une seule).
 * C'est celle que le joueur a choisie ; sans choix, la meilleure carte net (à égalité, la plus récente).
 */
export function markDoubles(cards) {
  const by = new Map();
  for (const c of cards) {
    if (!c.finale || c.status !== 'validee' || c.mode !== 'net' || c.excludedFromNet || c.replaced) continue;
    if (!by.has(c.playerId)) by.set(c.playerId, []);
    by.get(c.playerId).push(c);
  }
  for (const list of by.values()) {
    const chosen = list.find(c => c.doubleChoice) || list.slice().sort((a, b) => b.net - a.net || (a.date < b.date ? 1 : -1))[0];
    chosen.double = true;
  }
}
