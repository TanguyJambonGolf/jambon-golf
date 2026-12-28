// Chouette à trois : sur chaque trou, 6 points répartis selon le classement en net (coups − coups reçus, plus bas = mieux).
// 1er : 4 points, 2e : 2 points, 3e : 0. Égalité : on partage les points des places concernées (à 2 pour la 1re place : 3 chacun ; à 3 : 2 chacun).
// Un trou ramassé compte comme le pire score du trou. Un trou n'est compté que lorsque les trois joueurs l'ont joué.
export const CHOUETTE_POINTS = [4, 2, 0];

export function holePoints3(nets) {
  const order = nets.map((n, i) => ({ n, i })).sort((a, b) => a.n - b.n);
  const pts = Array(nets.length).fill(0);
  for (let k = 0; k < order.length;) {
    let e = k; while (e + 1 < order.length && order[e + 1].n === order[k].n) e++;
    const share = CHOUETTE_POINTS.slice(k, e + 1).reduce((s, x) => s + x, 0) / (e - k + 1);
    for (let j = k; j <= e; j++) pts[order[j].i] = share;
    k = e + 1;
  }
  return pts;
}

/** members : [{ name, perHole }] (perHole de cardTotals). Renvoie les points par trou et les totaux. */
export function chouette(members) {
  if (members.length !== 3) return null;
  const holes = [];
  for (let h = 0; h < 18; h++) {
    const hs = members.map(m => m.perHole[h]);
    if (hs.some(x => !x || !x.done)) { holes.push({ hole: h + 1, par: hs[0]?.par, pts: null }); continue; }
    const nets = hs.map(x => (x.pickup || x.strokes == null ? Infinity : x.strokes - x.received));
    holes.push({ hole: h + 1, par: hs[0].par, nets, pts: holePoints3(nets) });
  }
  const totals = members.map((_, i) => holes.reduce((s, x) => s + (x.pts ? x.pts[i] : 0), 0));
  return { holes, totals, played: holes.filter(x => x.pts).length };
}
