// Jambon GPS (test) : on choisit son club, on enregistre sa position à chaque coup, la distance est calculée au coup suivant.
// Les coups sont gardés d'abord sur le téléphone (fonctionne sans réseau), puis envoyés à la base quand on le demande ou en fin de trou.
import { CONFIG } from '../config.js';
import { CLUBS, shotDistances, clubStats } from './calc.js?v=1';

const ls = window.localStorage, $app = document.getElementById('app');
const code = ls.getItem('golf.code') || CONFIG.groupCode || '', actor = ls.getItem('golf.actor') || '';
const KEY = 'gps.shots.' + actor;
const day = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);   // jour à Maurice
let shots = []; try { shots = JSON.parse(ls.getItem(KEY) || '[]'); } catch { /* neuf */ }
const save = () => ls.setItem(KEY, JSON.stringify(shots));
const S = { tab: 'play', hole: +ls.getItem('gps.hole') || 1, club: '', msg: '', busy: false, filter: 'today', wake: null, fix: null };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const holeShots = () => shots.filter(s => s.day === day() && s.hole === S.hole).sort((a, b) => a.seq - b.seq);
const unsynced = () => shots.filter(s => !s.synced);

// Meilleure position sur ~4 s (on garde la lecture la plus précise)
function getFix() {
  return new Promise((ok, ko) => {
    if (!navigator.geolocation) return ko(new Error('Localisation indisponible sur ce téléphone'));
    let best = null, done = false;
    const end = () => { if (done) return; done = true; navigator.geolocation.clearWatch(id); clearTimeout(t); best ? ok(best) : ko(new Error('Position introuvable : va à découvert et réessaie')); };
    const id = navigator.geolocation.watchPosition(p => {
      if (!best || p.coords.accuracy < best.accuracy) best = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) };
      S.fix = best.accuracy; if (best.accuracy <= 5) end();
    }, e => { if (!best) { done = true; navigator.geolocation.clearWatch(id); clearTimeout(t); ko(new Error(e.code === 1 ? 'Localisation refusée : autorise-la dans Réglages > Safari > Localisation' : 'Position introuvable')); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    const t = setTimeout(end, 4000);
  });
}

async function record(kind) {
  if (S.busy) return; S.busy = true; S.msg = 'Lecture de la position…'; render();
  try {
    const f = await getFix();
    const seq = holeShots().length + 1;
    shots.push({ id: crypto.randomUUID(), day: day(), hole: S.hole, seq, kind, club: kind === 'shot' ? S.club : null, ...f, taken_at: new Date().toISOString(), synced: false });
    save();
    S.msg = `✓ ${kind === 'end' ? 'Fin de trou' : S.club} enregistré (précision ${f.accuracy} m)`;
    S.club = '';
    if (kind === 'end') { S.hole = Math.min(18, S.hole + 1); ls.setItem('gps.hole', S.hole); sync(true); }
  } catch (e) { S.msg = '⚠ ' + e.message; }
  S.busy = false; render();
}

async function sync(quiet) {
  const todo = unsynced(); if (!todo.length) { if (!quiet) { S.msg = 'Tout est déjà envoyé'; render(); } return; }
  try {
    const r = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/add_shots`, { method: 'POST', headers: { apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: code, p_actor: actor, p_shots: todo.map(({ synced, ...s }) => s) }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Erreur ' + r.status);
    todo.forEach(s => { s.synced = true; }); save();
    if (!quiet) S.msg = `✓ ${todo.length} coup(s) envoyé(s)`;
  } catch (e) { if (!quiet) S.msg = '⚠ Pas envoyé (' + (e.message === 'Failed to fetch' ? 'pas de réseau' : e.message) + '). Les coups restent sur le téléphone.'; }
  render();
}

async function keepAwake() {
  try {
    if (S.wake) { await S.wake.release(); S.wake = null; }
    else if ('wakeLock' in navigator) S.wake = await navigator.wakeLock.request('screen');
    else S.msg = 'Écran toujours allumé non disponible sur ce téléphone';
  } catch { S.msg = 'Impossible de garder l\'écran allumé'; }
  render();
}
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && S.wake) { try { S.wake = await navigator.wakeLock.request('screen'); } catch { S.wake = null; } render(); } });
window.addEventListener('online', () => sync(true));

function screenPlay() {
  const list = holeShots();
  return `<div class="card hole"><button data-a="hole" data-d="-1">‹</button><b>Trou ${S.hole}</b><button data-a="hole" data-d="1">›</button></div>
    <div class="card"><div class="clubs">${CLUBS.map(c => `<button class="${S.club === c ? 'sel' : ''}" data-a="club" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <button class="go" data-a="shot" ${!S.club || S.busy ? 'disabled' : ''}>📍 ${S.club ? 'Je frappe : ' + esc(S.club) : 'Choisis un club'}</button>
      <div class="msg">${esc(S.msg)}</div>
      <button class="sec" data-a="end" ${S.busy ? 'disabled' : ''}>🏁 Fin de trou (position du drapeau)</button>
      ${list.length ? '<button class="sec" data-a="undo">↩ Annuler le dernier enregistrement</button>' : ''}</div>
    ${list.length ? `<div class="card list"><b>Trou ${S.hole}</b>${list.map(s => `<div><span>${s.seq}. ${s.kind === 'end' ? 'Fin de trou' : esc(s.club)}</span><small>±${s.accuracy ?? '?'} m${s.synced ? ' · envoyé' : ''}</small></div>`).join('')}</div>` : ''}
    <p class="small">Place-toi à côté de la balle, choisis le club, puis appuie juste avant de frapper. La distance est calculée au coup suivant. Chips et putts trop courts : non comptés.</p>`;
}

function screenStats() {
  const list = shots.filter(s => S.filter === 'all' || s.day === day());
  const st = clubStats(shotDistances(list));
  return `<div class="tabs"><button class="${S.filter === 'today' ? 'sel' : ''}" data-a="filter" data-f="today">Aujourd'hui</button><button class="${S.filter === 'all' ? 'sel' : ''}" data-a="filter" data-f="all">Tout</button></div>
    <div class="card">${st.length ? `<table><tr><th>Club</th><th>Coups</th><th>Moyenne</th><th>Max</th></tr>${st.map(r => `<tr><td><b>${esc(r.club)}</b></td><td>${r.n}</td><td>${r.avg} m</td><td>${r.max} m</td></tr>`).join('')}</table>` : '<p>Pas encore de distance. Il faut au moins deux enregistrements sur un trou.</p>'}</div>
    <p class="small">${list.length} enregistrement(s). Distances de 15 à 400 m, positions précises à 30 m ou moins.</p>`;
}

function render() {
  if (!code || !actor) { $app.innerHTML = '<main><div class="card"><p>Ouvre d\'abord l\'application Jambon Golf sur ce téléphone et choisis ton nom, puis reviens ici.</p></div></main>'; return; }
  const n = unsynced().length;
  $app.innerHTML = `<header><b>Jambon GPS <small>(test)</small></b><small>${S.fix ? 'GPS ±' + S.fix + ' m' : ''}</small></header>
    <main><div class="tabs"><button class="${S.tab === 'play' ? 'sel' : ''}" data-a="tab" data-t="play">Jouer</button><button class="${S.tab === 'stats' ? 'sel' : ''}" data-a="tab" data-t="stats">Mes distances</button></div>
    ${S.tab === 'play' ? screenPlay() : screenStats()}
    <div class="card"><button class="sec" data-a="sync">☁ Envoyer mes coups ${n ? '(' + n + ' en attente)' : ''}</button><button class="sec" data-a="wake">${S.wake ? '☀ Écran gardé allumé : désactiver' : '☀ Garder l\'écran allumé'}</button>
    ${S.tab === 'stats' ? `<div class="msg">${esc(S.msg)}</div>` : ''}</div></main>`;
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const a = el.dataset.a;
  if (a === 'tab') { S.tab = el.dataset.t; S.msg = ''; }
  else if (a === 'club') S.club = S.club === el.dataset.c ? '' : el.dataset.c;
  else if (a === 'hole') { S.hole = Math.min(18, Math.max(1, S.hole + +el.dataset.d)); ls.setItem('gps.hole', S.hole); S.msg = ''; }
  else if (a === 'shot') return record('shot');
  else if (a === 'end') return record('end');
  else if (a === 'undo') { const l = holeShots().reverse().find(s => !s.synced); if (l) { shots = shots.filter(s => s.id !== l.id); save(); S.msg = 'Dernier enregistrement annulé'; } else S.msg = 'Déjà envoyé : impossible d\'annuler'; }
  else if (a === 'filter') S.filter = el.dataset.f;
  else if (a === 'sync') return sync(false);
  else if (a === 'wake') return keepAwake();
  render();
});
render();
