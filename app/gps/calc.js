// Calculs du suivi GPS : distances entre deux positions, distance de chaque coup, statistiques par club.
export const CLUBS = ['Driver', 'Bois 3', 'Hybride 4', 'Fer 4', 'Fer 5', 'Fer 6', 'Fer 7', 'Fer 8', 'Fer 9', 'PW', '48', '51', '56', 'Putter'];

export function haversine(a, b) {
  const R = 6371000, rad = d => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Distance de chaque coup = écart entre sa position et celle du coup suivant du même trou (ou la fin de trou).
// Écartés : putter, coups de moins de 15 m (chips/putts) ou plus de 400 m, positions trop imprécises (> 30 m), dernier coup sans suite.
export function shotDistances(shots, { minM = 15, maxM = 400, maxAcc = 30 } = {}) {
  const byHole = new Map();
  for (const s of shots) { const k = s.day + '#' + s.hole; (byHole.get(k) || byHole.set(k, []).get(k)).push(s); }
  const out = [];
  for (const list of byHole.values()) {
    list.sort((a, b) => a.seq - b.seq);
    list.forEach((s, i) => {
      const nx = list[i + 1];
      if (s.kind !== 'shot' || !nx || s.club === 'Putter') return;
      if ((s.accuracy ?? 0) > maxAcc || (nx.accuracy ?? 0) > maxAcc) return;
      const d = haversine(s, nx);
      if (d >= minM && d <= maxM) out.push({ id: s.id, club: s.club, day: s.day, hole: s.hole, dist: Math.round(d) });
    });
  }
  return out;
}

export function clubStats(dists) {
  const by = new Map();
  for (const d of dists) (by.get(d.club) || by.set(d.club, []).get(d.club)).push(d.dist);
  return CLUBS.filter(c => by.has(c)).map(c => {
    const l = by.get(c);
    return { club: c, n: l.length, avg: Math.round(l.reduce((a, b) => a + b, 0) / l.length), max: Math.max(...l) };
  });
}
