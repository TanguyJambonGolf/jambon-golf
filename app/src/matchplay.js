// Match play par équipe, meilleure balle en net (four-ball) : sur chaque trou, le meilleur net de chaque équipe est comparé.
// Net = coups − coups reçus (handicap propre à chaque joueur). Un trou ramassé ne compte pas. Un trou n'est décidé que lorsque
// chaque équipe a au moins un score ou que tous ses joueurs ont ramassé. Trou gagné = 1 UP ; égalité = trou partagé.
export function matchplay(teams) {
  // teams : [[perHole, perHole], [perHole, perHole]] (perHole de cardTotals)
  const best = (team, h) => {
    const hs = team.map(p => p[h]);
    if (hs.some(x => !x || !x.done)) return null;           // trou pas fini par tous les joueurs de l'équipe
    const nets = hs.filter(x => !x.pickup && x.strokes != null).map(x => x.strokes - x.received);
    return nets.length ? Math.min(...nets) : Infinity;
  };
  const holes = []; let diff = 0, played = 0, over = null;
  for (let h = 0; h < 18; h++) {
    const a = best(teams[0], h), b = best(teams[1], h);
    if (a == null || b == null) { holes.push({ hole: h + 1, winner: null }); continue; }
    const w = a === b ? 0 : a < b ? 1 : 2;
    played++; diff += w === 1 ? 1 : w === 2 ? -1 : 0;
    holes.push({ hole: h + 1, winner: w, a, b, diff });
    if (over == null && Math.abs(diff) > 18 - played) over = { diff, played, left: 18 - played };
  }
  const lead = Math.abs(diff), who = diff > 0 ? 0 : 1;
  let status;
  if (!played) status = 'Pas encore de trou joué';
  else if (!diff) status = played === 18 ? 'Match nul' : 'Égalité (AS)';
  else if (over) status = `Match gagné ${lead}&${over.left}`;
  else if (played === 18) status = `Gagné ${lead} UP`;
  else status = `${lead} UP`;
  return { holes, diff, played, leader: diff ? who : null, status, over: !!over };
}
