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
