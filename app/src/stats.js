// Statistiques de la saison : birdies, eagles, pars, bogeys, doubles et trous ramassés, d'après les cartes jouées dans l'appli (score réel face au par).
export function holeKind(h) {
  if (!h || h.pickup) return h?.pickup ? 'pickup' : null;
  if (h.strokes == null) return null;
  const d = h.strokes - h.par;
  return d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double';
}

export function seasonStats(cards, players) {
  const by = new Map();
  for (const c of cards) {
    if (c.status !== 'validee' || c.imported || c.test || !c.perHole) continue;
    const p = players.find(x => x.id === c.playerId); if (!p || p.is_guest) continue;
    if (!by.has(p.id)) by.set(p.id, { playerId: p.id, name: p.display_name, cards: 0, eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0, pickup: 0 });
    const s = by.get(p.id); s.cards++;
    for (const h of c.perHole) { const k = holeKind(h); if (k) s[k]++; }
  }
  const rows = [...by.values()].sort((a, b) => b.eagle - a.eagle || b.birdie - a.birdie || b.par - a.par || a.name.localeCompare(b.name));
  const leader = key => { const m = Math.max(0, ...rows.map(r => r[key])); return m > 0 ? { value: m, names: rows.filter(r => r[key] === m).map(r => r.name) } : null; };
  return { rows, leaders: { eagle: leader('eagle'), birdie: leader('birdie'), par: leader('par'), double: leader('double'), pickup: leader('pickup') } };
}

/**
 * Résumé de saison d'un joueur d'après les résultats réels de l'année (hors test, hors invités pour les victoires de journée).
 * year : résultat de buildYear. Renvoie null si le joueur n'a aucune carte validée.
 */
export function playerSeason(year, playerId) {
  const mine = year.cards.filter(c => c.playerId === playerId && c.status === 'validee' && !c.test && !c.replaced);
  if (!mine.length) return null;
  const net = mine.filter(c => c.mode === 'net' && !c.excludedFromNet);
  const real = mine.filter(c => !c.imported && c.perHole && c.played > 0);
  // victoires de journée : meilleur net de la journée parmi les joueurs réguliers (égalités partagées)
  const guests = new Set((year.guests || []).map(g => g.player.id));
  const byDay = new Map();
  for (const c of year.cards) {
    if (c.status !== 'validee' || c.test || c.replaced || c.mode !== 'net' || c.excludedFromNet || guests.has(c.playerId)) continue;
    const k = c.roundId || c.date; if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(c);
  }
  let wins = 0, podiums = 0;
  for (const list of byDay.values()) {
    const sorted = [...new Set(list.map(c => c.net))].sort((a, b) => b - a);
    const rank = c => sorted.indexOf(c.net);
    const m = list.find(c => c.playerId === playerId);
    if (m && list.length > 1) { if (rank(m) === 0) wins++; if (rank(m) <= 2) podiums++; }
  }
  const avg = a => a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null;
  const kinds = { eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0, pickup: 0 };
  for (const c of real) for (const h of c.perHole) { const k = holeKind(h); if (k) kinds[k]++; }
  const full = real.filter(c => c.played === 18 && c.strokes > 0);
  return {
    days: mine.length, wins, podiums,
    avgNet: avg(net.map(c => c.net)), bestNet: net.length ? Math.max(...net.map(c => c.net)) : null,
    avgGross: avg(full.map(c => c.strokes)), bestGross: full.length ? Math.min(...full.map(c => c.strokes)) : null,
    nearest: (year.nearest.find(n => n.playerId === playerId) || {}).wins || 0,
    holes: real.reduce((s, c) => s + c.perHole.filter(h => h.done).length, 0), ...kinds,
  };
}
