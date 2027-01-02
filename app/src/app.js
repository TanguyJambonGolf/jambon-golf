// Interface téléphone : lien -> choix du nom -> journées / saisie / classements / admin (tirage, gross, corrections).
import { CONFIG } from '../config.js';
import { createApi } from './api.js?v=20270102a';
import { createDemoApi } from './demo.js?v=20270102a';
import { createQueue } from './queue.js';
import { buildRoundView, canEdit, canValidate, inDraw, stepScore, strokesReceived, crossScore } from './model.js';
import { buildYear, playerSheet, playerForm } from './year.js?v=20270102a';
import { computeGazette } from './gazette.js';
import { ficheHtml } from './fiche.js';
import { seasonStats, holeKind, playerSeason } from './stats.js?v=20270102a';
import { compressPhoto, photosOfDay, photoStamp, photoDay } from './photos.js?v=20270102a';
import { loadWeather, windowForecast, playWindow, DEFAULT_WINDOW, windFrom, arrowRotation, windForce, sky, DEFAULT_COURSE } from './weather.js';
import { matchplay } from './matchplay.js?v=20270102a';
import { chouette } from './chouette.js?v=20270102a';
import { makeGroups, pairHistory, diversityReport, groupSizes, teeTimes, whatsappText, whatsappLink, whatsappToLink, golfMail, mailtoLink, montChoisyStart, nextGuestCode } from './draw.js';
import { holePoints, playingHandicap } from '../../engine/engine.js';
import { prepDay, prepNearestDay, prepNearestAnnual, prepAnnual, prepDraw } from './sharedata.js';
import { draw as drawImage, toBlob, shareFiles, loadLogo, loadFonts } from './share.js';

const $app = document.getElementById('app');
const ls = window.localStorage;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const FIRST_YEAR = 2026;   // saison 2026 = historique importé de l'ancienne appli
const SEASON_START = 2027;   // saison ouverte à partir du lancement : le classement arrive directement sur 2027 (2026 reste consultable avec ‹)
const seasonNow = () => Math.max(FIRST_YEAR, SEASON_START, new Date().getFullYear());
const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const STATUS = { en_cours: 'En cours', a_verifier: 'À vérifier', validee: 'Validée ✔' };

const S = {
  screen: 'loading', code: ls.getItem('golf.code') || '', actor: ls.getItem('golf.actor') || '',
  players: [], rounds: [], roundId: null, data: null, view: null, groupIdx: 0, hole: 1, online: true, toast: '', error: '',
  push: { state: 'unknown' }, contacts: {}, polls: [], poll: null, gazettes: [], profileIds: new Set(), profiles: {}, profilePublic: false, sheetFrom: 'ranking', photos: [], photoView: null, photoList: [], comments: [], draft: '', gaz: null, weather: null, weatherWin: null, pollAnswers: [], year: seasonNow(), yearData: null, sheetId: null, courses: [], tees: [], draw: null, guestsOpen: false, newCode: '',
};
let api, queue;
const isAdmin = () => !!api && api.isAdmin();
// Journée privée (partie de test) : visible seulement par les joueurs listés et par l'admin
const canSeeRound = r => !r.visible_to || isAdmin() || r.visible_to.includes(S.actor);
const visibleRounds = rs => rs.filter(canSeeRound);

// ------------------------------------------------------------------ démarrage
async function boot() {
  const m = /[#&]c=([^&]+)/.exec(location.hash);   // le code est dans le fragment : jamais envoyé à un serveur
  if (m) { S.code = decodeURIComponent(m[1]); ls.setItem('golf.code', S.code); history.replaceState(null, '', location.pathname + location.search); }
  if (!S.code && CONFIG.groupCode) S.code = CONFIG.groupCode;
  const demo = !CONFIG.supabaseUrl || /[?&]demo/.test(location.search);
  api = demo ? await createDemoApi(ls) : createApi(CONFIG, ls);
  queue = createQueue({ getItem: () => null, setItem() {} });   // en mémoire seulement : sert à réessayer si la connexion saute une seconde
  if (!api.demo && !S.code && !isAdmin()) return go('nocode');
  try {
    S.players = await api.players();
    if (!api.demo && !isAdmin() && !(await api.checkCode(S.code))) { ls.removeItem('golf.code'); S.code = ''; return go('nocode', 'Ce lien n\'est plus valable. Demande le nouveau lien dans le groupe WhatsApp.'); }
  } catch { return go('offline'); }
  if (!S.players.length) return go('offline');
  if (!S.actor || !S.players.some(p => p.id === S.actor)) return go('who');
  await openHome();
}

function go(screen, error = '') { S.screen = screen; S.error = error; render(); window.scrollTo(0, 0); }

async function loadPoll() {
  try {
    S.polls = await api.polls();
    const today = localDate();
    S.poll = S.polls.filter(p => p.play_date >= today).sort((a, b) => (a.play_date < b.play_date ? -1 : 1))[0] || null;
    S.pollAnswers = S.poll ? await api.pollAnswers(S.poll.id) : [];
  } catch { /* le sondage n'est pas essentiel */ }
}

async function loadProfiles() {
  try {
    S.profileIds = new Set((await api.profileIds()).map(r => r.player_id));
    if (isAdmin()) S.profilePublic = await api.publicSetting();
  } catch { /* les fiches ne sont pas essentielles */ }
}
async function loadProfile(id) {
  if (!S.profileIds.has(id) || S.profiles[id]) return;
  try { S.profiles[id] = await api.profile(id); render(); } catch { /* fiche indisponible */ }
}
async function loadPhotos() { try { S.photos = await api.photos(); } catch { /* les photos ne sont pas essentielles */ } }
async function loadComments() { try { S.comments = await api.comments(); } catch { /* les commentaires ne sont pas essentiels */ } }
async function loadGazettes() { try { S.gazettes = await api.gazettes(); } catch { /* la Gazette n'est pas essentielle */ } }

async function openHome() {
  S.roundId = null;
  try { S.rounds = visibleRounds(await api.rounds()); S.online = true; }
  catch { S.online = false; }
  await loadPoll();
  await loadGazettes();
  await loadPhotos();
  await loadComments();
  await loadProfiles();
  await refreshPush();
  go('home');
  loadWeatherCard();
  flush();
}

async function openRound(id) {
  S.roundId = id; S.data = null; S.view = null;
  go('round');
  if (isAdmin()) { try { await loadContacts(); } catch { /* sans contacts */ } }
  if (!S.yearData) loadYear(seasonNow()).then(render);   // pour la météo du joueur
  await refresh();
  if (S.view) S.groupIdx = Math.max(0, S.view.groups.findIndex(g => g.members.some(m => m.playerId === S.actor)));
  render();
}

async function loadYear(y = S.year) {
  S.year = y;
  try {
    const d = await api.year(y);
    // les journées privées disparaissent aussi du classement pour les joueurs non concernés
    const hidden = new Set(d.rounds.filter(r => !canSeeRound(r)).map(r => r.id));
    if (hidden.size) {
      d.rounds = d.rounds.filter(r => !hidden.has(r.id));
      const parts = new Set(d.participations.filter(p => !hidden.has(p.round_id)).map(p => p.id));
      d.participations = d.participations.filter(p => parts.has(p.id));
      const cards = new Set(d.cards.filter(c => parts.has(c.participation_id)).map(c => c.id));
      d.cards = d.cards.filter(c => cards.has(c.id));
      d.hole_scores = d.hole_scores.filter(h => cards.has(h.card_id));
      d.nearest = d.nearest.filter(n => !hidden.has(n.round_id));
    }
    S.yearData = buildYear(d, S.players, y); S.online = true;
    // saison précédente : sert à la météo du joueur en début d'année (pas assez de cartes la nouvelle saison)
    if (y > FIRST_YEAR) { try { S.yearData.prevCards = buildYear(await api.year(y - 1), S.players, y - 1).cards; } catch { /* facultatif */ } }
  } catch { S.online = false; }
}

async function loadAllProfiles() {
  try { for (const r of await api.profilesLight()) if (!S.profiles[r.player_id]) S.profiles[r.player_id] = { ...(S.profiles[r.player_id] || {}), ...r, light: true }; } catch { /* photos facultatives */ }
}
async function openPlayers() {
  go('players');
  if (!S.yearData || S.year !== seasonNow()) await loadYear(seasonNow());
  await loadAllProfiles(); render();
}
async function openRanking(y = S.year) { S.yearData = null; go('ranking'); await loadYear(y); render(); }

// ------------------------------------------------------------------ données et synchronisation
async function refresh() {
  if (!S.roundId) return;
  try { S.data = await api.round(S.roundId); S.online = true; }
  catch { S.online = false; }
  rebuild();
  render();
}

function rebuild() { if (S.data) S.view = buildRoundView({ ...S.data, players: [...S.players, ...(S.data.players || []).filter(x => !S.players.some(y => y.id === x.id))] }, queue.ops); }

async function flush() {
  if (!queue.size) return;
  const before = queue.rejected.length;
  const r = await queue.flush(op => api.send(op, S.code, S.actor));
  S.online = !(r.pending > 0 && !r.busy);
  if (queue.rejected.length > before) {
    toast('Refusé : ' + queue.rejected[queue.rejected.length - 1].message);
    queue.clearRejected();
  }
  if (S.roundId) await refresh(); else render();
}

function toast(msg) { S.toast = msg; render(); setTimeout(() => { if (S.toast === msg) { S.toast = ''; render(); } }, 6000); }
function addOp(op) { queue.add(op); rebuild(); render(); flush(); }

/** Action admin : envoyée tout de suite (pas de file hors ligne), erreur affichée. */
// Fenêtre de choix net/brut : 24 h à partir de la notification de fin de journée, ensuite seul l'admin peut modifier
const GROSS_WINDOW_MS = 24 * 3600 * 1000;
function grossWindow(round) {
  const t = round?.gross_choice_notified_at ? Date.parse(round.gross_choice_notified_at) : NaN;
  if (!Number.isFinite(t)) return { open: false, until: null };
  const until = new Date(t + GROSS_WINDOW_MS);
  const label = until.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Mauritius' }).replace(':', 'h');
  return { open: Date.now() < until.getTime(), until: label };
}

async function adminDo(fn, after) {
  try { await fn(); if (after) await after(); }
  catch (e) { toast(e.network ? 'Pas de réseau : action admin impossible hors ligne.' : e.message); }
}

window.addEventListener('online', () => flush());
setInterval(() => { if (['round', 'hole', 'recap'].includes(S.screen)) (queue.size ? flush() : refresh()); }, 10000);
// Finale : dès qu'une carte est validée, on recharge le classement de l'année pour ouvrir les choix (brut, partie double) sans attendre
setInterval(() => {
  if (S.screen !== 'recap' || !finaleInfo() || !S.view) return;
  const stale = S.view.groups.some(g => g.members.some(m => m.status === 'validee' && S.yearData?.cards.some(c => c.id === m.cardId && c.status !== 'validee')));
  if (stale) loadYear(seasonNow()).then(render);
}, 5000);

// ------------------------------------------------------------------ affichage
function render() {
  xmasDecor();
  document.body?.classList.toggle('noz', ['hole', 'recap'].includes(S.screen));
  const y = window.scrollY;
  const fn = { loading: () => '<p class="center">Chargement…</p>', offline: screenOffline, nocode: screenNoCode, who: screenWho, home: screenHome, round: screenRound, hole: screenHole, recap: screenRecap,
    ranking: screenRanking, players: screenPlayers, sheet: screenSheet, share: screenShare, adminLogin: screenAdminLogin, admin: screenAdmin, draw: screenDraw, adminRound: screenAdminRound, guests: screenGuests, settings: screenSettings, code: screenCode, pollAdmin: screenPollAdmin, contacts: screenContacts, gazette: screenGazette, gazEdit: screenGazEdit, card: screenCard, stats: screenStats }[S.screen];
  const showNav = !['loading', 'nocode', 'offline', 'who', 'hole', 'recap'].includes(S.screen);
  $app.innerHTML = header() + `<main class="${showNav ? 'withnav' : ''}">${fn()}</main>` + (showNav ? nav() : '') + (S.toast ? `<div class="toast">${esc(S.toast)}</div>` : '') + photoViewer();
  window.scrollTo(0, y);
}

function header() {
  if (['loading', 'nocode', 'offline', 'who'].includes(S.screen)) return '<header><img class="hlogo" src="logo.png" alt=""><b>Jambon Golf</b></header>';
  const me = S.players.find(p => p.id === S.actor);
  const n = queue.size;
  const chip = !S.online ? `<span class="chip warn">Connexion perdue${n ? ' · ' + n + ' en attente' : ''}</span>` : n ? `<span class="chip">Envoi… ${n}</span>` : '<span class="chip ok">À jour</span>';
  return `<header><img class="hlogo" src="logo.png" alt=""><b>Jambon Golf</b>${api.demo ? '<span class="chip demo">DÉMO</span>' : ''}${isAdmin() ? '<span class="chip">Admin</span>' : ''}${chip}<button class="link" data-act="who">${esc(me?.display_name || '')}</button></header>`;
}

function nav() {
  const tab = ['home', 'round'].includes(S.screen) ? 'rounds' : ['sheet', 'card'].includes(S.screen) && S.sheetFrom === 'players' ? 'players' : ['players'].includes(S.screen) ? 'players' : ['ranking', 'sheet', 'card', 'stats'].includes(S.screen) ? 'ranking' : ['gazette', 'gazEdit'].includes(S.screen) ? 'gazette' : S.screen === 'share' ? (S.share?.from === 'ranking' ? 'ranking' : 'rounds') : 'admin';
  const b = (id, label, act) => `<button class="${tab === id ? 'sel' : ''}" data-act="${act}">${label}</button>`;
  return `<nav>${b('rounds', 'Journées', 'home')}${b('ranking', 'Classement', 'ranking')}${b('players', 'Joueurs', 'players')}${b('gazette', 'Gazette', 'gaz-list')}${isAdmin() ? b('admin', 'Admin', 'admin') : ''}</nav>`;
}

function screenOffline() {
  return `<div class="card center"><img class="biglogo" src="logo.png" alt="Jambon Golf"><h2>Connexion requise</h2><p>L'appli a besoin d'internet pour fonctionner. Vérifie ta connexion puis réessaie.</p><button class="primary" data-act="retry">Réessayer</button></div>`;
}

function screenNoCode() {
  return `<div class="card"><img class="biglogo" src="logo.png" alt="Jambon Golf"><h2 class="center">Lien d'accès</h2>${S.error ? `<p class="err">${esc(S.error)}</p>` : ''}
    <p>Ouvre le lien que Tanguy a envoyé dans le groupe WhatsApp. Il suffit de le faire une fois sur ce téléphone.</p>
    <label class="fld">Ou colle ici ton code d'accès (ou le lien complet)<input type="text" id="code-in" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="jambon-…"></label>
    <button class="primary" data-act="code-enter">Valider le code</button>
    <button class="secondary" data-act="admin-direct">Je suis l'admin</button></div>`;
}

function screenWho() {
  const reg = S.players.filter(p => !p.is_guest), gst = S.players.filter(p => p.is_guest);
  const btn = p => `<button class="who ${p.id === S.actor ? 'sel' : ''}" data-act="pick" data-id="${esc(p.id)}">${esc(p.display_name)}</button>`;
  return `<div class="hero"><img class="biglogo" src="logo.png" alt="Jambon Golf"><p>Since 2019</p></div><div class="card"><h2>Qui es-tu ?</h2><p>Choisis ton nom, une seule fois. Il sera retenu sur ce téléphone.</p>
    <div class="grid2">${reg.map(btn).join('')}</div>${gst.length ? `<h3>Invités</h3><div class="grid2">${gst.map(btn).join('')}</div>` : ''}</div>
    <p class="center"><button class="link" data-act="admin">Accès admin</button></p>`;
}

// ---- Décor de fêtes TEMPORAIRE : s'éteint tout seul le 10/01/2027, avant la reprise de la ligue (14/01/2027).
// À supprimer ensuite : cette section, l'appel xmasDecor() dans render(), festiveCard() dans screenHome() et le bloc « fêtes » de style.css.
const festiveOn = () => { const t = localDate(); return t >= '2026-12-01' && t < '2027-01-10'; };
function xmasDecor() {
  const on = festiveOn();
  document.body?.classList.toggle('xmas', on);
  if (!document.body || !on || document.getElementById('snow')) return;
  const snow = document.createElement('div'); snow.id = 'snow'; snow.setAttribute('aria-hidden', 'true');
  snow.innerHTML = Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 37 + 7) % 100}%;animation-duration:${9 + (i * 5) % 8}s;animation-delay:-${(i * 3) % 11}s;font-size:${14 + (i * 7) % 12}px">${i % 4 ? '☀️' : '🌞'}</i>`).join('');
  document.body.appendChild(snow);
}
function festiveCard() {
  const t = localDate();
  if (t === '2026-12-25') return `<div class="card festive"><h2>🎅 Joyeux Noël, les Jambons !</h2>
    <p>Aujourd'hui, le Père Noël ne joue pas au golf : il a déjà assez de mal à rentrer par la cheminée, et son handicap est de 54 depuis qu'il dépend des rennes pour les distances.</p>
    <p>Mangez du jambon (évidemment), buvez avec modération, et surtout : <b>aucun mulligan sur la dinde</b>. Les cartes de score sont fermées, les coupes de champagne ouvertes. 🥂</p>
    <p class="small">Que 2027 vous apporte des birdies, des fairways droits et zéro bunker. Rendez-vous le 14 janvier !</p></div>`;
  if (t === '2027-01-01') return `<div class="card festive"><h2>🎆 Bonne année 2027 !</h2>
    <p>Nouvelle année, nouveau compteur : tout le monde repart à 0 point, y compris Rodolphe (409 pts à battre, mais qui compte ?). Les bonnes résolutions du jour : jouer plus vite, ratisser les bunkers, et ne plus jamais dire « c'était juste un swing d'essai ».</p>
    <p>Que cette année soit remplie de santé, de rires, de putts qui rentrent et de balles qui retombent sur le fairway. À vous tous, <b>bonne année</b> ! 🥂</p>
    <p class="small">Le prochain rendez-vous : la reprise de la ligue le 14 janvier.</p></div>`;
  return '';
}
function screenHome() {
  const today = localDate();
  // À venir et du jour d'abord (la plus proche en premier), puis les journées passées (la plus récente en premier)
  const upcoming = S.rounds.filter(r => r.played_on >= today).sort((a, b) => (a.played_on < b.played_on ? -1 : 1));
  const list = upcoming.map(r => `<button class="row big ${r.played_on === today ? 'today' : ''}" data-act="round" data-id="${esc(r.id)}">
      <span><b>${esc(fmtDate(r.played_on))}</b><br><small>${finaleInfo()?.dates.includes(r.played_on) ? '🏆 Finale · ' : ''}${r.is_test ? '🧪 Journée test · ' : ''}${esc(r.courses?.name || '')} · ${{ preparation: 'tirage', en_cours: 'en cours', terminee: 'terminée' }[r.status] || ''}</small></span><span>${r.played_on === today ? 'Aujourd\'hui ›' : '›'}</span></button>`).join('');
  const off = today < '2027-01-14';
  const next7 = upcoming.some(r => r.is_test);
  const recap = `<div class="card"><h2>🏁 Saison 2026 terminée</h2>
    <p>Merci à tous : la saison est bouclée, la nouvelle saison démarre officiellement le <b>14 janvier 2027</b>. ${next7 ? 'Première partie le <b>jeudi 7 janvier</b> : une <b>journée test</b>, pour essayer l\'appli en vrai. Elle ne compte pas dans le classement annuel.' : 'Le premier sondage arrive le samedi 9 janvier.'}</p>
    <h3>Récap 2026</h3>
    <p>🥇 <b>Rodolphe G</b> · 409 pts<br>🥈 Guillaume de G · 403 pts<br>🥉 Tanguy L T · 396 pts</p>
    <p class="goal">🎯 Score à battre en 2027 : <b>409 points</b></p>
    <p class="small">Le classement final 2026 reste consultable dans l'onglet Classement (flèche ‹ pour revenir à 2026). Les statistiques repartent à zéro en 2027.</p></div>`;
  return `${festiveCard()}${pollCard()}${finaleCard()}${off ? recap : ''}${list || !off ? `<div class="card"><h2>Journées</h2>${list || '<p>Aucune journée à venir pour le moment.</p>'}</div>` : ''}
    ${weatherCard()}${photoHome()}${commentCard()}${pushCard()}
    ${api.demo ? '<p class="note">Mode démo : données fictives, uniquement dans ce téléphone. <button class="link" data-act="demoreset">Remettre à zéro</button></p>' : ''}`;
}


// ------------------------------------------------------------------ Finale : une carte brut obligatoire, une carte net qui compte double
const finaleInfo = () => S.yearData?.finale || null;
// Le choix est ouvert dès que les cartes du joueur sont validées, jusqu'à l'attribution (automatique peu après la dernière validation, ou par l'admin)
const finaleOpen = cards => { const f = finaleInfo(); return !!f && !f.applied && cards.length > 0 && cards.every(c => c.status === 'validee'); };
const hasGrossCard = pid => !!S.yearData?.cards.some(c => c.playerId === pid && c.mode === 'gross' && !c.replaced && c.status === 'validee');

/** Les parties de finale d'un joueur, avec ce qui compte en brut / double et, si possible, les boutons de choix. */
function finaleBlock(pid, adm = false) {
  const f = finaleInfo(), p = S.players.find(x => x.id === pid);
  if (!f || !p || p.is_guest) return '';
  const mine = S.yearData.cards.filter(c => c.finale && c.playerId === pid && !c.replaced).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!mine.length) return '';
  const open = finaleOpen(mine), own = pid === S.actor && !adm, canAct = adm || (own && open);
  const gross = hasGrossCard(pid);
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const rows = mine.map(c => {
    const ok = c.status === 'validee';
    const tag = !ok ? `<span class="tag warn">${STATUS[c.status]}</span>` : c.mode === 'gross' ? '<span class="tag gross">Compte en brut</span>' : c.double ? `<span class="tag ok">Compte double · ${c.net * 2} pts</span>` : '<span class="tag">Net</span>';
    const gAct = adm ? 'setgross' : 'my-gross', dAct = adm ? 'admin-double' : 'my-double';
    const btns = canAct && ok && c.mode !== 'gross'
      ? `<div class="btnrow"><button class="link" data-act="${gAct}" data-card="${esc(c.id)}">Compter en brut (${c.gross} pts)</button>${c.double ? '' : `<button class="link" data-act="${dAct}" data-card="${esc(c.id)}" data-player="${esc(pid)}">Faire compter double</button>`}</div>` : '';
    return `<div class="row col"><div class="rowtop"><span><b>${esc(day(c.date))}</b></span><span class="pts">${c.net}<small> net</small><br><small>${c.gross} brut</small></span></div><div>${tag}</div>${btns}</div>`;
  }).join('');
  const done = mine.every(c => c.status === 'validee');
  const msg = !done ? 'Les choix s\'ouvrent dès que tes deux cartes sont validées.'
    : !gross ? (open ? 'Il te faut une carte brut : choisis maintenant la partie qui compte en brut, l\'autre compte double. Les choix ferment avant la remise des prix ; sans choix, l\'appli prend la combinaison la plus favorable.' : f.applied ? 'Une carte brut a été attribuée automatiquement (combinaison la plus favorable).' : 'Une carte brut sera attribuée automatiquement (combinaison la plus favorable).')
    : (open ? 'Une de tes parties en net compte double (la meilleure par défaut). Tu peux choisir laquelle maintenant, avant la remise des prix.' : 'Une de tes parties en net compte double.');
  return `${rows}<p class="small">${msg}</p>`;
}

function finaleCard() {
  const f = finaleInfo(); if (!f) return '';
  const last = f.dates[f.dates.length - 1];
  if (localDate(new Date(Date.now() - 14 * 86400000)) > last) return '';   // la finale est loin derrière
  const dd = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="card"><h2>🏆 Finale</h2>
    <p class="small">${f.dates.map(dd).map(esc).join(' et ')}. <b>Une des deux parties doit compter en brut</b> (si tu n'as pas encore de carte brut) et <b>une partie en net compte double</b> au classement annuel.</p>${finaleBlock(S.actor)}</div>${finaleRankingCard(f)}`;
}

// Classement de la finale : points des deux journées additionnés, en net puis en brut
function finaleRankingCard(f) {
  const cards = (S.yearData?.cards || []).filter(c => c.finale && !c.replaced && c.played > 0 && f.dates.includes(c.date));
  const byP = new Map();
  for (const c of cards) {
    const pl = S.players.find(x => x.id === c.playerId); if (!pl || pl.is_guest) continue;
    if (!byP.has(c.playerId)) byP.set(c.playerId, { name: pl.display_name, days: {} });
    byP.get(c.playerId).days[c.date] = c;
  }
  if (!byP.size) return '';
  const lab = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  const table = (title, key) => {
    const rows = [...byP.values()].map(r => {
      const cs = f.dates.map(d => r.days[d]).filter(Boolean);
      return { ...r, total: cs.reduce((t, c) => t + c[key], 0), best: Math.max(...cs.map(c => c[key])), n: cs.length };
    }).sort((a, b) => b.total - a.total || b.best - a.best || a.name.localeCompare(b.name));
    rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].total === r.total && rows[i - 1].best === r.best ? rows[i - 1].rank : i + 1; });
    const cell = (r, d) => { const c = r.days[d]; return c ? `${c[key]}${c.status !== 'validee' ? '*' : ''}` : '–'; };
    return `<h3>${title}</h3><table class="sc"><thead><tr><th>#</th><th style="text-align:left">Joueur</th>${f.dates.map(d => `<th>${esc(lab(d))}</th>`).join('')}<th>Total</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${r.rank}</td><td style="text-align:left"><b>${esc(r.name)}</b></td>${f.dates.map(d => `<td>${cell(r, d)}</td>`).join('')}<td><b>${r.total}</b></td></tr>`).join('')}
    </tbody></table>`;
  };
  const twoDays = [...byP.values()].some(r => Object.keys(r.days).length === 2);
  return `<div class="card"><h2>🏆 Classement de la finale</h2>
    ${table('Net', 'net')}${table('Brut', 'gross')}
    <p class="small">Points des deux journées additionnés${twoDays ? '' : ' (une seule journée jouée pour l\'instant)'}. Brut = points sans les coups reçus. * = carte pas encore validée. Le classement annuel, lui, ne compte qu'une carte doublée.</p></div>`;
}

function finaleAdminCard() {
  const f = finaleInfo(); if (!f) return '';
  const ids = [...new Set(S.yearData.cards.filter(c => c.finale).map(c => c.playerId))].filter(id => !S.players.find(p => p.id === id)?.is_guest);
  const lines = ids.map(id => {
    const mine = S.yearData.cards.filter(c => c.finale && c.playerId === id && !c.replaced);
    const g = hasGrossCard(id) ? (mine.some(c => c.mode === 'gross') ? 'brut choisi' : 'brut déjà acquis') : 'brut à choisir';
    return `<li><b>${esc(S.players.find(p => p.id === id)?.display_name || '')}</b> : ${esc(g)}${mine.some(c => c.double) ? ' · double ✓' : ''}</li>`;
  }).join('');
  return `<div class="card"><h3>🏆 Finale</h3><ul class="small">${lines || '<li>Aucune carte pour le moment.</li>'}</ul>
    <p class="small">Les joueurs sans carte brut la reçoivent automatiquement ${f.windowMinutes} min après la dernière validation (${f.applied ? 'déjà fait : les choix des joueurs sont fermés' : 'pas encore fait'}). Appuie sur le bouton pour fermer les choix tout de suite, juste avant la remise des prix.</p>
    <button class="secondary" data-act="finale-apply">Attribuer les cartes brut maintenant</button></div>`;
}

// ------------------------------------------------------------------ Météo du jour (Open-Meteo), limitée aux heures de jeu
// Journée visée par la météo : la prochaine partie (journée tirée, sinon sondage en cours, sinon prochain jeudi).
// Le jour même, la météo reste visible jusqu'à 18h, ensuite on passe à la partie suivante.
const nextGameDate = () => {
  const now = new Date(), today = localDate(now), from = now.getHours() >= 18 ? localDate(new Date(now.getTime() + 86400000)) : today;
  const rounds = S.rounds.filter(r => r.played_on >= from).sort((a, b) => (a.played_on < b.played_on ? -1 : 1));
  const poll = S.poll && S.poll.play_date >= from ? S.poll : null;
  if (rounds[0] && (!poll || rounds[0].played_on <= poll.play_date)) return { date: rounds[0].played_on, round: rounds[0] };
  if (poll) return { date: poll.play_date, round: null, poll };
  return { date: nextThursday(), round: null };
};
const weatherCourse = t => t.round?.course_id || t.poll?.course_id || S.poll?.course_id || DEFAULT_COURSE;
async function loadWeatherCard() {
  const t = nextGameDate(), cid = weatherCourse(t), w = S.weather;
  S.weatherDate = t.date;
  // heures de jeu = départs du tirage (sinon créneau habituel)
  try { S.weatherWin = t.round ? playWindow(await api.teeTimes(t.round.id)) : DEFAULT_WINDOW; } catch { S.weatherWin = DEFAULT_WINDOW; }
  if (!(w && w.courseId === cid && Date.now() - w.at < 20 * 60000)) { const next = await loadWeather(cid); if (next) S.weather = next; }
  if (S.screen === 'home') render();
}

function weatherCard() {
  const w = S.weather; if (!w) return '';
  const date = S.weatherDate || nextGameDate().date;
  const f = windowForecast(w, S.weatherWin || DEFAULT_WINDOW, date); if (!f) return '';
  const arrow = (dir, cls = '') => `<span class="arr ${cls}" style="transform:rotate(${arrowRotation(dir)}deg)" aria-hidden="true">↑</span>`;
  const [ico, label] = sky(f.code), from = windFrom(f.dir);
  const step = f.slots.length > 6 ? 2 : 1;
  const slots = f.slots.filter((_, i) => i % step === 0).map(x => `<div class="wxs"><small>${x.hour}h</small><span class="wxi">${sky(x.code)[0]}</span><b>${x.temp}°</b><span class="wxw">${arrow(x.dir, 'sm')}${x.speed}</span>${x.rain != null && x.rain >= 30 ? `<small class="rain">💧${x.rain}%</small>` : '<small>&nbsp;</small>'}</div>`).join('');
  const t = f.temp[0] === f.temp[1] ? `${f.temp[0]}°C` : `${f.temp[0]}–${f.temp[1]}°C`;
  const spd = f.speedMax - f.speed >= 4 ? `${f.speed}–${f.speedMax}` : `${f.speed}`;
  return `<div class="card wx"><h3>Météo de la prochaine partie · ${esc(w.place)}</h3><p class="small wxwin">${esc(fmtDate(date).replace(/^./, c => c.toUpperCase()))} · pendant la partie, de ${f.win.from}h à ${f.win.to}h</p>
    <div class="wxnow"><span class="wxbig">${ico}</span><span><b class="wxt">${t}</b><br><small>${esc(label)}${f.rain >= 30 ? ` · pluie possible (${f.rain}%)` : ''}</small></span>
      <span class="wxwind">${arrow(f.dir, 'big')}<span><b>${spd} km/h</b><br><small>vent ${windForce(f.speed)} · du ${esc(from.name)} (${from.short})<br>rafales jusqu'à ${f.gust} km/h</small></span></span></div>
    <div class="wxrow">${slots}</div>
    <p class="small">La flèche indique où souffle le vent. Prévision pour la zone du golf (vitesses en km/h). Données Open-Meteo</p></div>`;
}

// ------------------------------------------------------------------ Photos du 19e trou
const photoGrid = (list, all = false) => list.length ? `<div class="pgrid"${all ? ' data-ctx="all"' : ''}>${list.map(p => `<img loading="lazy" src="${esc(api.photoUrl(p.path))}" alt="" data-act="photo-view" data-id="${esc(p.id)}">`).join('')}</div>` : '';

function photoCard(roundId, title, list) {
  return `<div class="card"><h3>${title}</h3>${photoGrid(list, true) || '<p class="small">Pas encore de photo. Poste la première !</p>'}
    <label class="secondary filebtn">${S.photoBusy ? 'Envoi en cours… ' + (typeof S.photoBusy === 'string' ? S.photoBusy : '') : 'Ajouter des photos'}<input type="file" accept="image/*" multiple class="file-in" data-act="photo-add" data-round="${esc(roundId || '')}" ${S.photoBusy ? 'disabled' : ''}></label>
    <p class="small">Les photos restent dans l'appli. Celles du jour de jeu peuvent finir dans la Gazette.</p></div>`;
}

// Accueil : photos du groupe, datées ; celles du jour de jeu sont reprises dans la Gazette de la journée
function photoHome() { return photoCard('', '📷 Photos du groupe', S.photos.slice(0, 9)); }

function photoViewer() {
  const p = S.photoView && S.photos.find(x => x.id === S.photoView);
  if (!p) return '';
  const who = S.players.find(x => x.id === p.player_id)?.display_name || '';
  const can = isAdmin() || p.player_id === S.actor;
  const list = S.photoList.length ? S.photoList : S.photos.map(x => x.id), i = Math.max(0, list.indexOf(p.id)), many = list.length > 1;
  const url = id => { const q = S.photos.find(x => x.id === id); return q ? api.photoUrl(q.path) : ''; };
  const near = [list[(i + 1) % list.length], list[(i - 1 + list.length) % list.length]].map(url).filter(Boolean);
  return `<div class="pview" data-act="photo-close"><img src="${esc(api.photoUrl(p.path))}" alt="">
    ${many ? '<button class="pnav prev" data-act="photo-prev" aria-label="Photo précédente">‹</button><button class="pnav next" data-act="photo-next" aria-label="Photo suivante">›</button>' : ''}
    <div class="pcap">${many ? `<small>${i + 1} / ${list.length}</small><br>` : ''}<b>${esc(who)}</b> · ${esc(photoStamp(p.taken_at))}${p.caption ? '<br>' + esc(p.caption) : ''}
    <div class="pbtns">${isAdmin() ? `<button data-act="photo-gaz" data-id="${esc(p.id)}">${p.in_gazette === false ? 'Remettre dans la Gazette' : 'Retirer de la Gazette'}</button>` : ''}${can ? `<button data-act="photo-del" data-id="${esc(p.id)}">Supprimer</button>` : ''}<button data-act="photo-close">Fermer</button></div></div>
    <div class="pre-load">${near.map(u => `<img src="${esc(u)}" alt="">`).join('')}</div></div>`;
}

// Photo suivante (+1) ou précédente (-1) dans la liste où on a ouvert la photo
function photoStep(d) {
  if (!S.photoView) return;
  const list = S.photoList.length ? S.photoList : S.photos.map(x => x.id);
  if (list.length < 2) return;
  const i = list.indexOf(S.photoView);
  S.photoView = list[(i + d + list.length) % list.length]; render();
}
document.addEventListener('keydown', e => { if (!S.photoView) return; if (e.key === 'ArrowRight') photoStep(1); else if (e.key === 'ArrowLeft') photoStep(-1); else if (e.key === 'Escape') { S.photoView = null; render(); } });
let swipe0 = null;
document.addEventListener('touchstart', e => { swipe0 = S.photoView && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (!swipe0 || !S.photoView) return;
  const t = e.changedTouches[0], dx = t.clientX - swipe0.x, dy = t.clientY - swipe0.y; swipe0 = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { e.preventDefault(); photoStep(dx < 0 ? 1 : -1); }
}, { passive: false });

// ------------------------------------------------------------------ Commentaires (écrits ou vocaux)
const commentsOfDay = (list, day) => !day ? [] : (list || []).filter(c => photoDay(c.taken_at) === String(day).slice(0, 10)).sort((a, b) => (a.taken_at < b.taken_at ? -1 : 1));

function commentItem(c) {
  const who = S.players.find(x => x.id === c.player_id)?.display_name || '';
  const can = isAdmin() || c.player_id === S.actor;
  return `<div class="cmt"><div class="rowtop"><span><b>${esc(who)}</b> <small>${esc(photoStamp(c.taken_at))}</small></span>${can ? `<button class="link" data-act="cmt-del" data-id="${esc(c.id)}">Supprimer</button>` : ''}</div>
    ${c.body ? `<p>${esc(c.body)}</p>` : ''}</div>`;
}

function commentCard() {
  return `<div class="card"><h3>💬 Commentaires du groupe</h3>
    <p class="small">Raconte ta partie : un coup, une anecdote, un chambrage. Les meilleurs passages peuvent finir dans la Gazette. Tu peux dicter avec le micro du clavier.</p>
    <textarea id="cmt-text" rows="3" placeholder="Écris ton commentaire…">${esc(S.draft)}</textarea>
    <button class="primary" data-act="cmt-send" ${S.commentBusy ? 'disabled' : ''}>${S.commentBusy ? 'Envoi en cours…' : 'Publier'}</button>
    ${S.comments.slice(0, 15).map(commentItem).join('') || '<p class="small">Pas encore de commentaire.</p>'}</div>`;
}

// ------------------------------------------------------------------ La Gazette
const gazDate = g => (g.rounds?.played_on ? fmtDate(g.rounds.played_on) : '');
const published = () => S.gazettes.filter(g => g.status === 'publiee').sort((a, b) => ((a.published_at || '') < (b.published_at || '') ? 1 : -1));

function gazetteTeaser() {
  const g = published()[0];
  if (!g) return '';
  const first = String(g.body).split('\n\n')[0];
  return `<div class="card gaz"><h3>📰 La Gazette</h3><b>${esc(g.title)}</b><br><small>${esc(gazDate(g))}${g.rounds?.courses?.name ? ' · ' + esc(g.rounds.courses.name) : ''}</small>
    <p class="pre">${esc(first)}</p>${photoGrid(photosOfDay(S.photos, g.rounds?.played_on, true).slice(0, 3))}<button class="secondary" data-act="gaz-list">Lire la Gazette</button></div>`;
}

function screenGazette() {
  const adm = isAdmin();
  const list = (adm ? S.gazettes.slice() : published()).map(g => `<div class="card gaz"><h3>${esc(g.title || 'Gazette')}</h3>
      <small>${esc(gazDate(g))}${g.rounds?.courses?.name ? ' · ' + esc(g.rounds.courses.name) : ''}${g.status === 'publiee' ? '' : ' · <span class="tag warn">Brouillon</span>'}</small>
      <p class="pre">${esc(g.body)}</p>${photoGrid(photosOfDay(S.photos, g.rounds?.played_on, true))}${adm ? `<button class="secondary" data-act="gaz-edit" data-id="${esc(g.round_id)}">Modifier</button>` : ''}</div>`).join('');
  return `<h2>La Gazette de la ligue</h2>${list || '<div class="card"><p>Pas encore de Gazette. La première paraîtra après la prochaine journée.</p></div>'}
    ${adm ? '<p class="note">La Gazette est publiée automatiquement, avec une notification, dès que toutes les cartes de la journée sont validées. Tu peux la modifier ou la retirer ici. Si une carte reste bloquée, tu peux la créer à la main : Journées, ouvrir la journée, « Gérer la journée (admin) », « Gazette de cette journée ».</p>' : ''}`;
}

function screenGazEdit() {
  if (!isAdmin()) return screenAdminLogin();
  const G = S.gaz; if (!G) return '<p class="center">Chargement…</p>';
  const d = G.data || {}, pub = G.status === 'publiee';
  return `<button class="link" data-act="gaz-list">‹ Gazette</button><h2>Gazette${G.date ? ' · ' + esc(fmtDate(G.date)) : ''}</h2>
    ${d.unvalidated ? `<p class="err">⚠ ${d.unvalidated} carte(s) pas encore validée(s) : elles ne comptent pas encore au classement général. Valide-les, puis « Régénérer le texte ».</p>` : ''}
    <div class="card"><p class="small">Texte écrit automatiquement à partir des résultats. Tu peux le modifier librement avant de publier. ${pub ? '<b>Cette Gazette est publiée.</b>' : 'Elle n\'est visible que par toi tant qu\'elle n\'est pas publiée.'}</p>
      ${(() => { const l = photosOfDay(S.photos, G.date); return l.length ? `<p class="small">Photos du jour de jeu (${l.length}). Touche une photo pour la retirer de la Gazette ou la remettre. Les photos grisées ne sont pas dans la Gazette.</p><div class="pgrid">${l.map(p => `<img loading="lazy" class="${p.in_gazette === false ? 'off' : ''}" src="${esc(api.photoUrl(p.path))}" alt="" data-act="photo-view" data-id="${esc(p.id)}">`).join('')}</div>` : ''; })()}
      ${(() => { const l = commentsOfDay(S.comments, G.date); return l.length ? `<p class="small">Commentaires du groupe ce jour-là (${l.length}) :</p>${l.map(commentItem).join('')}` : ''; })()}
      <label class="fld">Titre<input type="text" id="gaz-title" data-act="gaz-field" value="${esc(G.title)}"></label>
      <label class="fld">Texte<textarea id="gaz-body" data-act="gaz-field" rows="14">${esc(G.body)}</textarea></label>
      ${pub ? `<button class="primary" data-act="gaz-save">Enregistrer les modifications</button><button class="secondary" data-act="gaz-renotify">Renvoyer la notification à tous</button><button class="secondary" data-act="gaz-unpublish">Retirer (repasser en brouillon)</button>`
        : `<button class="primary" data-act="gaz-publish">Publier et prévenir tout le monde</button><button class="secondary" data-act="gaz-save">Enregistrer le brouillon</button>`}
      <button class="secondary" data-act="gaz-regen">Régénérer le texte automatique</button>
      ${G.saved ? '<button class="link" data-act="gaz-delete">Supprimer cette Gazette</button>' : ''}</div>`;
}

async function makeGazette(roundId, playedOn) {
  const y = +String(playedOn).slice(0, 4);
  const year = buildYear(await api.year(y), S.players, y);
  return computeGazette({ year, players: S.players, roundId });
}

const syncGaz = () => {
  if (!S.gaz) return;
  const t = document.getElementById('gaz-title'), b = document.getElementById('gaz-body');
  if (t) S.gaz.title = t.value; if (b) S.gaz.body = b.value;
};

const formIcon = id => { const f = S.yearData && playerForm(S.yearData, id); return f ? ` <span title="${f.label}">${f.icon}</span>` : ''; };

function memberLine(m) {
  return `<span>${S.profileIds.has(m.playerId) ? `<button class="nameb" data-act="sheet" data-id="${esc(m.playerId)}">${esc(m.name)}</button>` : `<b>${esc(m.name)}</b>`}${formIcon(m.playerId)}${m.isGuest ? ' <small>(invité)</small>' : ''}<br><small>HJ ${m.hj} · ${m.tee ? esc(m.tee.name) : ''} · ${STATUS[m.status]}</small></span>
    <span class="pts">${m.totals.net}<small> pts</small><br><small>${m.totals.played}/18</small></span>`;
}

function screenRound() {
  const v = S.view;
  if (!v) return '<p class="center">Chargement…</p>';
  const mine = inDraw(v, S.actor), adm = isAdmin();
  const tabs = v.groups.map((g, i) => `<button class="tab ${i === S.groupIdx ? 'sel' : ''}" data-act="group" data-i="${i}">Groupe ${g.number}${g.teeTime ? ' · ' + g.teeTime.slice(0, 5) : ''}</button>`).join('');
  const g = v.groups[S.groupIdx] || { members: [] };
  const done = v.round.status === 'terminee';
  const rank = v.ranking.rows.map(r => `<div class="rk"><span>${r.rank}</span><span>${esc(r.name)}${r.isGuest ? ' <small>(invité)</small>' : ''}${done && r.rank === 1 ? ' 🏆' : ''}</span><span>${r.net} pts <small>· ${r.played}/18</small></span></div>`).join('');
  const regs = v.members.filter(m => !m.isGuest);
  const nearest = v.par3.map(h => `<label class="ne">Trou ${h}<select data-act="nearest" data-hole="${h}" ${adm ? '' : 'disabled'}>
      <option value="">—</option>${regs.map(m => `<option value="${esc(m.playerId)}" ${v.nearest.get(h) === m.playerId ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`).join('');
  const par = v.holes.reduce((a, h) => a + h.par, 0);
  const idx = g.members.map(m => {
    const ed = canEdit(v, S.actor, m, adm);
    return `<label class="ne"><span>${esc(m.name)}<br><small>${m.index > 0 ? 'HJ ' + m.hj : (adm ? '⚠ index à saisir' : '⚠ index manquant : voir l\'admin')}</small></span>
      <input type="number" inputmode="decimal" step="0.1" min="-10" max="54" value="${m.index > 0 ? m.index : ''}" placeholder="index" data-act="index" data-part="${esc(m.participationId)}" data-par="${par}" ${ed && adm ? '' : 'disabled'}></label>`;
  }).join('');
  return `<button class="link" data-act="home">‹ Journées</button>
    <div class="card"><h2>${esc(v.course.name)}</h2><p>${esc(fmtDate(v.round.played_on))}</p>
    ${mine || adm ? '' : '<p class="note">Tu ne fais pas partie du tirage de cette journée : consultation seulement.</p>'}
    <div class="tabs">${tabs}</div>
    ${g.members.map(m => `<div class="row">${memberLine(m)}</div>`).join('')}
    <button class="primary" data-act="open-hole">${mine || adm ? 'Saisir les scores' : 'Voir les scores'}</button>
    <button class="secondary" data-act="recap">Récap et validation</button>
    ${adm ? '<button class="secondary" data-act="admin-round">Gérer la journée (admin)</button>' : ''}</div>
    <div class="card"><h3>Tirage du jour</h3>${v.groups.map(gr => `<div class="dl ${gr.members.some(m => m.playerId === S.actor) ? 'mine' : ''}"><b>${esc(gr.teeTime ? String(gr.teeTime).slice(0, 5) : '--:--')}</b> <span>Groupe ${gr.number}</span><br><small>${gr.members.map(m => esc(m.name) + (m.isGuest ? ' (invité)' : '')).join(' · ')}</small></div>`).join('')}
      ${adm ? `<button class="secondary" data-act="share-open">Partager en images (WhatsApp)</button>${golfSendBlock(v)}` : ''}</div>
    ${mine || adm ? `<div class="card"><h3>Index officiel du jour (groupe ${g.number})</h3><p class="small">${adm ? 'Index MGF, mis à jour automatiquement chaque jeudi matin. Tu peux le corriger ici (admin). Le handicap de jeu se recalcule tout seul.' : 'Index officiel MGF, mis à jour automatiquement chaque jeudi matin. Il n\'est pas modifiable ici.'}</p>${idx}</div>` : ''}
    <div class="card"><h3>Classement du jour ${done ? '' : '(provisoire)'}</h3>${rank || '<p>Pas encore de score.</p>'}</div>
    ${v.par3.length ? `<div class="card"><h3>Nearest</h3>${nearest}</div>` : ''}
    ${v.round.game === 'chouette' ? chouetteCard(v) : v.round.game === 'matchplay' ? matchCard(v) : ''}`;
}

// Chouette à trois (partie privée) : 6 points par trou selon le classement en net (4 / 2 / 0, égalités partagées)
function chouetteCard(v) {
  const ms = v.members.slice(0, 3), r = chouette(ms.map(m => ({ name: m.name, perHole: m.totals.perHole })));
  if (!r) return '';
  const lead = Math.max(...r.totals);
  const rows = r.holes.map(h => `<tr><td>${h.hole}</td>${ms.map((_, i) => `<td>${h.pts ? h.pts[i] : '–'}</td>`).join('')}</tr>`).join('');
  return `<div class="card"><h3>🦉 Chouette</h3><p class="small">${r.played}/18 trous comptés · 6 points par trou : 4 au meilleur net, 2 au deuxième, 0 au troisième, égalités partagées. Handicap aux ¾.</p>
    <table class="sc"><thead><tr><th>Trou</th>${ms.map(m => `<th>${esc(m.name)}</th>`).join('')}</tr></thead><tbody>${rows}
    <tr><td><b>Total</b></td>${r.totals.map(t => `<td><b>${t}</b>${r.played && t === lead ? ' 🏆' : ''}</td>`).join('')}</tr></tbody></table></div>`;
}

// Match play par équipe, meilleure balle en net (partie privée du 28/12/2026) : équipes fixées par noms
const MATCH_TEAMS = [['Rodolphe G', 'Tanguy L T'], ['Guillaume de G', 'Clément de G']];
function matchCard(v) {
  const find = n => v.members.find(m => m.name === n);
  const teams = MATCH_TEAMS.map(t => t.map(find));
  if (teams.flat().some(m => !m)) return '';
  const r = matchplay(teams.map(t => t.map(m => m.totals.perHole)));
  const lab = teams.map(t => t.map(m => m.name.split(' ')[0] + (m.name.includes(' de ') ? ' dG' : '')).join(' + '));
  const head = r.leader == null ? r.status : `${lab[r.leader]} · ${r.status}`;
  const rows = r.holes.map(h => `<tr><td>${h.hole}</td><td>${h.winner == null ? '–' : h.winner === 0 ? '＝' : h.winner === 1 ? '◀' : '▶'}</td><td>${h.winner == null ? '' : h.diff === 0 ? 'AS' : (h.diff > 0 ? '◀ ' : '▶ ') + Math.abs(h.diff) + ' UP'}</td></tr>`).join('');
  return `<div class="card"><h3>⚔️ Match play</h3><p><b>${esc(head)}</b></p>
    <p class="small">◀ ${esc(lab[0])}<br>▶ ${esc(lab[1])}<br>Meilleure balle en net, ${r.played}/18 trous joués. ＝ trou partagé.</p>
    <table class="sc"><thead><tr><th>Trou</th><th>Trou gagné par</th><th>Score du match</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function curGroup() { return S.view.groups[S.groupIdx] || { members: [] }; }

function firstOpenHole(g) {
  for (let h = 1; h <= 18; h++) if (g.members.some(m => !m.scores[h - 1].pickup && m.scores[h - 1].strokes == null)) return h;
  return 18;
}

function screenHole() {
  const v = S.view, g = curGroup(), h = S.hole, hole = v.holes[h - 1], adm = isAdmin();
  const dots = Array.from({ length: 18 }, (_, i) => {
    const done = g.members.every(m => m.scores[i].pickup || m.scores[i].strokes != null);
    return `<button class="dot ${done ? 'done' : ''} ${i + 1 === h ? 'cur' : ''}" data-act="goto" data-h="${i + 1}">${i + 1}</button>`;
  }).join('');
  const rows = g.members.map(m => {
    const sc = m.scores[h - 1], rec = strokesReceived(m.hj, hole.si), cross = crossScore(hole.par, rec);
    const ed = canEdit(v, S.actor, m, adm);
    const empty = !sc.pickup && sc.strokes == null;
    const label = sc.pickup ? '✗' : empty ? hole.par : sc.strokes;
    const pts = empty ? '' : holePoints({ par: hole.par, strokes: sc.strokes, pickup: sc.pickup, received: rec });
    const recTxt = rec > 0 ? ' · ' + '●'.repeat(Math.min(rec, 4)) + ' ' + rec + ' coup' + (rec > 1 ? 's' : '') : rec < 0 ? ' · rend ' + (-rec) : '';
    return `<div class="player ${m.status === 'validee' ? 'locked' : ''}">
      <div class="pl-top"><b>${esc(m.name)}${formIcon(m.playerId)}</b><small>HJ ${m.hj}${recTxt}</small><span class="hp">${pts === '' ? '' : pts + ' pt' + (pts > 1 ? 's' : '')}</span></div>
      ${ed ? `<div class="step"><button class="pm" data-act="step" data-card="${esc(m.cardId)}" data-dir="-1">−</button>
        <button class="val ${empty ? 'proposed' : ''} ${sc.pickup ? 'pick' : ''}" data-act="confirm" data-card="${esc(m.cardId)}">${label}</button>
        <button class="pm" data-act="step" data-card="${esc(m.cardId)}" data-dir="1">+</button></div>
        <div class="hint">${empty ? 'Touche le chiffre pour valider le par' : (sc.pickup ? 'Ramassé (0 point) · ' : sc.strokes + 1 >= cross ? 'Prochain + = ✗ ramassé · ' : '') + `<button class="link" data-act="clear" data-card="${esc(m.cardId)}">Effacer</button>`}</div>`
      : `<div class="step ro"><span class="val ${empty ? 'proposed' : ''}">${empty ? '–' : label}</span></div>`}
    </div>`;
  }).join('');
  const allDone = g.members.every(m => m.scores[h - 1].pickup || m.scores[h - 1].strokes != null);
  return `<button class="link" data-act="round-back">‹ Groupe ${g.number}</button>
    <div class="holebar"><div><b>Trou ${h}</b></div><div>Par ${hole.par} · Index ${hole.si}</div></div>
    ${rows}
    <div class="nav"><button class="secondary" data-act="prev" ${h === 1 ? 'disabled' : ''}>‹ Précédent</button>
      <button class="${allDone ? 'primary pulse' : 'secondary'}" data-act="next" ${h === 18 ? 'disabled' : ''}>Suivant ›</button></div>
    <div class="dots">${dots}</div><button class="secondary" data-act="recap">Récap et validation</button>`;
}

/** Signalétique standard du golf sur le score brut : cercle = birdie, double cercle = eagle, triple = albatros, carré = bogey, double carré = double bogey. */
const scoreMark = d => (d <= -3 ? 'm-alb' : d === -2 ? 'm-eag' : d === -1 ? 'm-bir' : d === 1 ? 'm-bog' : d === 2 ? 'm-dbl' : '');

function screenRecap() {
  const v = S.view, g = curGroup(), adm = isAdmin();
  const blocks = g.members.map(m => {
    const t = m.totals;
    const cells = t.perHole.map(p => `<span class="cell ${p.done ? '' : 'empty'}"><i>${p.hole}</i>${p.pickup ? '✗' : p.strokes == null ? '·' : `<span class="sc ${scoreMark(p.strokes - p.par)}">${p.strokes}</span>`}</span>`).join('');
    const ed = canEdit(v, S.actor, m, adm);
    let act = '';
    if (m.status === 'validee') {
      act = `<p class="note">Validée${m.validatedBy ? ' par ' + esc(m.validatedBy) : ''}. Scores verrouillés.</p>`;
      if (m.playerId === S.actor && !S.players.find(x => x.id === m.playerId)?.is_guest) {
        const gw = grossWindow(v.round), fin = !!finaleInfo()?.dates.includes(v.round?.played_on);
        if (fin) act += `<h3>🏆 Finale : tes choix</h3>${finaleBlock(m.playerId)}`;
        else act += m.mode === 'gross' ? '<p class="note"><b>Cette carte compte en brut</b> (ta carte gross).</p>'
          : gw.open ? `<p class="note">Cette carte compte en <b>net</b> (${t.net} pts net · ${t.gross} pts brut). Tu peux choisir le brut jusqu'au ${esc(gw.until)}, ensuite c'est verrouillé.</p><button class="secondary" data-act="my-gross" data-card="${esc(m.cardId)}">Compter cette carte en brut</button>`
          : '<p class="note">Cette carte compte en <b>net</b> (choix verrouillé : seul l\'admin peut modifier).</p>';
      }
    }
    else {
      if (m.status === 'en_cours' && ed) act = `<button class="primary" data-act="status" data-card="${esc(m.cardId)}" data-st="a_verifier" ${t.complete ? '' : 'disabled'}>${t.complete ? 'Passer à vérifier' : 'Il manque ' + (18 - t.played) + ' trou(s)'}</button>`;
      if (m.status === 'a_verifier') {
        if (canValidate(v, S.actor, m)) act += `<button class="primary" data-act="status" data-card="${esc(m.cardId)}" data-st="validee">Valider (conforme à la carte papier)</button>`;
        else if (m.playerId === S.actor) act += '<p class="note">Un autre joueur du groupe doit valider ta carte.</p>';
        if (ed) act += `<button class="secondary" data-act="status" data-card="${esc(m.cardId)}" data-st="en_cours">Rouvrir pour corriger</button>`;
      }
    }
    return `<div class="card"><div class="pl-top"><b>${esc(m.name)}</b><small>${STATUS[m.status]}</small></div>
      <div class="cells">${cells}</div>
      <p class="tot"><b>${t.net}</b> pts net · ${t.gross} pts brut · ${t.strokesTotal} coups</p>${act}</div>`;
  }).join('');
  return `<button class="link" data-act="round-back">‹ Groupe ${g.number}</button><h2>Récap du groupe ${g.number}</h2>${blocks}
    <p class="legend"><span class="sc m-bir">3</span> birdie · <span class="sc m-eag">2</span> eagle · <span class="sc m-alb">1</span> albatros · <span class="sc m-bog">5</span> bogey · <span class="sc m-dbl">6</span> double bogey<br>Signes sur le score brut, par rapport au par du trou.</p>`;
}

// ------------------------------------------------------------------ classement annuel et fiches
function screenRanking() {
  const Y = S.yearData;
  const head = `<div class="yearbar"><button data-act="year" data-d="-1" ${S.year <= FIRST_YEAR ? 'disabled' : ''}>‹</button><b>Saison ${S.year}</b><button data-act="year" data-d="1" ${S.year >= seasonNow() ? 'disabled' : ''}>›</button></div>`;
  if (!Y) return head + (S.online ? '<p class="center">Chargement…</p>' : '<div class="card"><p>Connexion requise pour afficher le classement.</p><button class="primary" data-act="ranking">Réessayer</button></div>');
  const rows = Y.ranking.filter(r => r.total > 0 || r.netCards.length || r.grossCard).map(r => `<button class="rkrow" data-act="sheet" data-id="${esc(r.playerId)}"><span class="rkn">${r.rank}</span><span class="rkname">${esc(r.name)}${(() => { const f = playerForm(Y, r.playerId); return f ? ' <span title="' + f.label + '">' + f.icon + '</span>' : ''; })()}<br><small>net ${r.netTotal} (${r.netCards.length} carte${r.netCards.length > 1 ? 's' : ''}) · brut ${r.grossPoints}</small></span><span class="rkt">${r.total}</span></button>`).join('');
  const ne = Y.nearest.map(r => `<div class="rk"><span>${r.rank}</span><span>${esc(r.name)}</span><span>${r.wins} nearest</span></div>`).join('');
  const gs = Y.guests.map(g => `<div class="rk"><span></span><span>${esc(g.player.display_name)}</span><span class="${g.atLimit ? 'err' : ''}">${g.count}/${g.limit} parties${g.exceeded ? ' · plafond dépassé' : g.atLimit ? ' · plafond atteint' : ''}</span></div>`).join('');
  const text = `🏆 Classement Les Jambons ${S.year}\n` + Y.ranking.filter(r => r.total > 0).map(r => `${r.rank}. ${r.name} : ${r.total} pts`).join('\n');
  return `${head}<div class="card"><h2>Classement annuel</h2>
    <p class="small">Total = ${Y.topN} meilleures cartes net validées + points brut de la carte gross. Seules les cartes validées comptent.</p>
    ${rows || '<p>Aucune carte validée pour le moment.</p>'}
    ${isAdmin() ? `<button class="secondary" data-act="share-annual">Partager en images (WhatsApp)</button>
    <a class="btn" href="${esc(whatsappLink(text))}" target="_blank" rel="noopener">Partager en texte</a>` : ''}</div>
    <div class="card"><button class="secondary" data-act="stats">📊 Statistiques de la saison ${seasonNow()}</button></div>
    <div class="card"><h3>Nearest (annuel)</h3>${ne || '<p>Aucun nearest pour le moment.</p>'}</div>
    ${gs ? `<div class="card"><h3>Invités</h3>${gs}</div>` : ''}`;
}

function screenPlayers() {
  const Y = S.yearData;
  if (!Y) return '<p class="center">Chargement…</p>';
  const list = S.players.filter(p => !p.is_guest).slice().sort((a, b) => a.display_name.localeCompare(b.display_name, 'fr'));
  const rows = list.map(p => {
    const fp = S.profiles[p.id], row = Y.ranking.find(r => r.playerId === p.id), b = playerSeason(Y, p.id);
    const line = b ? `${b.days} partie${b.days > 1 ? 's' : ''} · ${b.wins} victoire${b.wins > 1 ? 's' : ''}${row && row.total > 0 ? ` · rang ${row.rank}` : ''}` : 'Pas encore de carte cette saison';
    return `<button class="plrow" data-act="sheet" data-id="${esc(p.id)}"><span class="plph">${fp?.photo ? `<img src="${esc(fp.photo)}" alt="" loading="lazy">` : esc(p.display_name.slice(0, 1))}</span>
      <span class="plname">${esc(p.display_name)}${fp?.nickname ? ` <small>« ${esc(fp.nickname)} »</small>` : ''}<br><small>${line}</small></span><span class="rkt">${row && row.total > 0 ? row.total : ''}</span></button>`;
  }).join('');
  return `<div class="card"><h2>Joueurs</h2><p class="small">Saison ${Y.year} · touche un joueur pour voir sa fiche et ses statistiques.</p>${rows}</div>`;
}

function screenSheet() {
  const Y = S.yearData, p = S.players.find(x => x.id === S.sheetId);
  if (!Y || !p) return '<p class="center">Chargement…</p>';
  const sh = playerSheet(Y, p.id), adm = isAdmin();
  const roundName = c => { const r = S.rounds.find(x => x.id === c.roundId); return r?.courses?.name || ''; };
  const list = sh.cards.map(c => {
    const tags = [c.test ? '<span class="tag">🧪 Test · hors classement</span>' : '', c.mode === 'gross' && !c.replaced ? '<span class="tag gross">Gross</span>' : '', c.replaced ? '<span class="tag">Remplacée</span>' : '', sh.counted.has(c.id) ? '<span class="tag ok">Retenue</span>' : '',
      c.status !== 'validee' ? `<span class="tag warn">${STATUS[c.status]}</span>` : ''].join('');
    const act = adm && !c.imported && c.status === 'validee' && !p.is_guest && !(c.mode === 'gross' && !c.replaced) && !c.replaced ? `<button class="link" data-act="setgross" data-card="${esc(c.id)}">Définir comme carte gross</button>` : '';
    const gwS = grossWindow(S.rounds.find(x => x.id === c.roundId));
    const mine = !adm && !c.imported && !c.test && p.id === S.actor && c.status === 'validee' && !p.is_guest && c.mode !== 'gross' && !c.replaced && !c.finale && gwS.open ? `<button class="link" data-act="my-gross" data-card="${esc(c.id)}">Compter en brut (${c.gross} pts brut · jusqu'au ${esc(gwS.until)})</button>` : '';
    const det = !c.imported && c.perHole && c.played > 0;
    return `<div class="row col${det ? ' tap' : ''}"${det ? ` data-act="card-open" data-card="${esc(c.id)}"` : ''}><div class="rowtop"><span><b>${esc(fmtDate(c.date).replace(/^\w+ /, ''))}</b><br><small>${c.imported ? (c.mode === 'gross' ? 'Points brut (historique)' : 'Historique importé') : `${esc(roundName(c))} · HJ ${c.hj}`}</small></span><span class="pts">${c.imported && c.mode === 'gross' ? `${c.gross}<small> brut</small>` : `${c.net}<small> net</small>${c.imported ? '' : `<br><small>${c.gross} brut</small>`}`}</span></div><div>${tags}${det ? '<small class="more">Voir la carte ›</small>' : ''}</div>${act}${mine}</div>`;
  }).join('');
  const fp = S.profiles[p.id];
  return `${S.sheetFrom === 'round' && S.view ? '<button class="link" data-act="back-round">‹ Journée</button>' : S.sheetFrom === 'players' ? '<button class="link" data-act="players">‹ Joueurs</button>' : '<button class="link" data-act="ranking">‹ Classement</button>'}
    ${fp ? ficheHtml(fp, p.display_name, fp.photo) : ''}
    <div class="card">${fp ? '' : `<h2>${esc(p.display_name)}</h2>`}${p.is_guest ? '<p class="note">Invité : pas de classement annuel.</p>' : `<p><b>${sh.row ? sh.row.total : 0} pts</b> · rang ${sh.row ? sh.row.rank : '-'}</p>
    <p class="small">Parties jouées : <b>${sh.cards.filter(c => c.status === 'validee' && !c.test).length}</b> · Moyenne net : ${sh.average ?? '–'} · meilleure carte : ${sh.best ?? '–'}</p>
    ${(() => { const f = playerForm(Y, p.id); return f ? `<p class="goal">${f.icon} Forme : <b>${f.label}</b> <small>(${f.recent} pts de moyenne sur les 3 dernières cartes, contre ${f.before} avant)</small></p>` : ''; })()}
    <p class="goal">🎯 Score à battre : <b>${sh.lowestCounted ?? '–'}</b> <small>${sh.lowestCounted != null ? `(plus bas des ${sh.topN} cartes retenues)` : `(moins de ${sh.topN} cartes : tout score compte)`}</small></p>
    ${sh.pending ? `<p class="small">${sh.pending} carte(s) pas encore validée(s)</p>` : ''}`}</div>
    ${(() => { const b = finaleBlock(p.id, adm); return b ? `<div class="card"><h3>🏆 Finale</h3>${b}</div>` : ''; })()}
    ${(() => {
      const b = p.is_guest ? null : playerSeason(Y, p.id);
      if (!b) return '';
      const cell = (v, l) => `<span><b>${v ?? '–'}</b><small>${l}</small></span>`;
      return `<div class="card"><h3>🏌️ Bilan ${S.year}</h3><p class="small">D'après les cartes validées de la saison (hors journée test).</p>
        <div class="stline s4">${cell(b.days, 'Parties')}${cell(b.wins, 'Victoires')}${cell(b.podiums, 'Podiums')}${cell(b.nearest, 'Nearest')}</div>
        <div class="stline s4">${cell(b.avgNet, 'Net moy.')}${cell(b.bestNet, 'Meilleur net')}${cell(b.avgGross, 'Coups moy.')}${cell(b.bestGross, 'Meilleur brut')}</div></div>`;
    })()}
    ${(() => {
      if (p.is_guest || S.year < SEASON_START) return '';
      const r = seasonStats(Y.cards.filter(c => c.playerId === p.id), [p]).rows[0];
      return `<div class="card"><h3>📊 Statistiques ${S.year}</h3>${r ? `<div class="stline"><span><b>${r.eagle}</b><small>Eagle${r.eagle > 1 ? 's' : ''}</small></span><span><b>${r.birdie}</b><small>Birdie${r.birdie > 1 ? 's' : ''}</small></span><span><b>${r.par}</b><small>Par${r.par > 1 ? 's' : ''}</small></span><span><b>${r.bogey}</b><small>Bogey${r.bogey > 1 ? 's' : ''}</small></span><span><b>${r.double}</b><small>Double ou pire</small></span></div><p class="small">Sur ${r.cards} carte${r.cards > 1 ? 's' : ''} validée${r.cards > 1 ? 's' : ''} de la saison, score réel face au par.</p>` : '<p class="small">Pas encore de statistiques : elles démarrent avec les premières cartes validées de la saison.</p>'}</div>`;
    })()}
    <div class="card"><h3>Cartes ${S.year}</h3>${list || '<p>Aucune carte.</p>'}</div>`;
}

// Détail d'une carte : trou par trou, sur deux lignes (trous 1 à 9 puis 10 à 18) avec le code couleur des scores
const MARK = { eagle: 'eagle', birdie: 'birdie', bogey: 'bogey', double: 'dbl', pickup: 'dbl' };
function screenCard() {
  const Y = S.yearData, c = Y?.cards.find(x => x.id === S.cardId), p = c && S.players.find(x => x.id === c.playerId);
  const back = '<button class="link" data-act="card-back">‹ Retour</button>';
  if (!c || !p || !c.perHole) return `${back}<p class="center">Carte indisponible.</p>`;
  const r = S.rounds.find(x => x.id === c.roundId);
  const sum = (hs, f) => hs.reduce((t, h) => t + f(h), 0);
  const block = (hs, label) => `<div class="sg">
    ${hs.map(h => `<span class="sgn">${h.hole}</span>`).join('')}<span class="sgn">${label}</span>
    ${hs.map(h => `<span class="sgp">${h.par}</span>`).join('')}<span class="sgp"><b>${sum(hs, h => h.par)}</b></span>
    ${hs.map(h => `<span class="sgs">${h.received > 0 ? `<em class="rc">${'•'.repeat(Math.min(h.received, 3))}</em>` : ''}<i class="${MARK[holeKind(h)] || ''}">${h.pickup ? '✕' : h.strokes == null ? '–' : h.strokes}</i></span>`).join('')}<span class="sgs"><b>${sum(hs, h => (!h.pickup && h.strokes != null ? h.strokes : 0))}</b></span>
    ${hs.map(h => `<span class="sgq">${h.done ? h.net : ''}</span>`).join('')}<span class="sgq"><b>${sum(hs, h => h.net)}</b></span></div>`;
  return `${back}
    <div class="card"><h2>${esc(p.display_name)}</h2>
    <p class="small">${esc(fmtDate(c.date))}${r?.courses?.name ? ' · ' + esc(r.courses.name) : ''} · HJ ${c.hj ?? '–'}</p>
    <p><b>${c.net} pts net</b> · ${c.gross} pts brut · ${c.strokes} coups</p>
    ${c.status !== 'validee' ? `<p class="note">${STATUS[c.status]}${c.played < 18 ? ` · ${c.played} trous joués` : ''}</p>` : ''}</div>
    <div class="card"><p class="small">Trou, par, score, puis points net (ligne grise). Un point • = un coup reçu sur le trou, deux = deux coups.</p>${block(c.perHole.slice(0, 9), 'Aller')}${block(c.perHole.slice(9), 'Retour')}
      <p class="small legend"><i class="birdie">3</i> birdie · <i class="eagle">2</i> eagle ou mieux · <i class="bogey">5</i> bogey · <i class="dbl">6</i> double bogey ou pire, ✕ ramassé</p></div>`;
}

// Statistiques de la saison en cours (les statistiques repartent à zéro avec 2027 ; l'historique 2026 reste en base)
function screenStats() {
  const Y = S.yearData;
  const head = '<button class="link" data-act="ranking">‹ Classement</button>';
  if (!Y) return head + '<p class="center">Chargement…</p>';
  const st = seasonStats(Y.cards, S.players);
  const lead = (label, l) => l ? `<p class="goal">${label} : <b>${l.names.map(esc).join(', ')}</b> <small>(${l.value})</small></p>` : '';
  return `${head}<div class="card"><h2>Statistiques ${S.year}</h2>
    <p class="small">Calculées sur les cartes validées jouées dans l'appli, score réel face au par.</p>
    ${st.rows.length ? `${lead('🦅 Roi des eagles', st.leaders.eagle)}${lead('🐦 Roi des birdies', st.leaders.birdie)}${lead('⛳ Roi des pars', st.leaders.par)}${lead('💥 Roi du double (ou pire)', st.leaders.double)}${lead('🧤 Roi du ramassage', st.leaders.pickup)}`
      : '<p>Pas encore de statistiques : elles démarrent avec les premières cartes validées de la saison.</p>'}</div>
    ${st.rows.length ? `<div class="card"><table class="sc"><thead><tr><th style="text-align:left">Joueur</th><th>Car.</th><th>🦅</th><th>🐦</th><th>Par</th><th>Bog.</th><th>Dbl+</th><th>✕</th></tr></thead><tbody>
      ${st.rows.map(r => `<tr><td style="text-align:left"><b>${esc(r.name)}</b></td><td>${r.cards}</td><td>${r.eagle}</td><td>${r.birdie}</td><td>${r.par}</td><td>${r.bogey}</td><td>${r.double}</td><td>${r.pickup}</td></tr>`).join('')}</tbody></table>
      <p class="small">Car. = cartes · 🦅 eagles (ou mieux) · 🐦 birdies · Dbl+ = double bogey ou pire · ✕ = trous ramassés.</p></div>` : ''}`;
}

// ------------------------------------------------------------------ partage en images
async function buildShare(from) {
  const logo = await loadLogo();
  await loadFonts();
  let sets;
  if (from === 'ranking') {
    sets = [{ label: 'Classements de la saison', specs: [prepAnnual(S.yearData), prepNearestAnnual(S.yearData)] }];
  } else {
    const v = S.view, dl = fmtDate(v.round.played_on), o = { dateLabel: dl };
    sets = [{ label: 'Avant la partie', specs: [prepDraw(v, o)] },
      { label: 'Après la partie', specs: [prepDay(v, o), prepNearestDay(v, o), prepNearestAnnual(S.yearData), prepAnnual(S.yearData)] }];
  }
  const date = (S.view?.round.played_on || localDate());
  for (const set of sets) {
    set.items = await Promise.all(set.specs.map(async spec => {
      const blob = await toBlob(drawImage(spec, logo));
      return { spec, url: URL.createObjectURL(blob), file: new File([blob], `${spec.file}-${date}.png`, { type: 'image/png' }) };
    }));
  }
  (S.share?.sets || []).forEach(st => st.items.forEach(i => URL.revokeObjectURL(i.url)));
  S.share = { from, sets, text: from === 'ranking' ? `Classements ${S.year}` : `Jambon Golf · ${fmtDate(S.view.round.played_on)}` };
}

function screenShare() {
  if (!isAdmin()) return '<div class="card"><p>Réservé à l\'administrateur.</p><button class="primary" data-act="home">Retour</button></div>';
  const sh = S.share;
  if (!sh) return '<p class="center">Préparation des images…</p>';
  const back = sh.from === 'ranking' ? 'ranking' : 'round-back';
  const sets = sh.sets.map((set, si) => `<div class="card"><h3>${esc(set.label)}</h3>
    ${set.items.map((it, ii) => `<div class="shareimg"><img src="${it.url}" alt="${esc(it.spec.title)}"><button class="link" data-act="share-one" data-s="${si}" data-i="${ii}">Partager cette image</button></div>`).join('')}
    <button class="primary" data-act="share-set" data-s="${si}">${set.items.length > 1 ? `Partager les ${set.items.length} images` : 'Partager l\'image'}</button></div>`).join('');
  return `<button class="link" data-act="${back}">‹ Retour</button><h2>Partager</h2>
    <p class="small">Le bouton ouvre la feuille de partage du téléphone : choisis WhatsApp et le groupe. Sur ordinateur, les images sont téléchargées.</p>${sets}`;
}

async function doShare(files) {
  const r = await shareFiles(files, S.share.text);
  if (r === 'telechargement') toast('Images téléchargées : joins-les dans WhatsApp.');
}

// ------------------------------------------------------------------ administration
function screenAdminLogin() {
  return `<div class="card"><h2>Connexion admin</h2>${S.error ? `<p class="err">${esc(S.error)}</p>` : ''}
    <input id="a-mail" type="email" placeholder="E-mail" autocomplete="username"><input id="a-pass" type="password" placeholder="Mot de passe" autocomplete="current-password">
    <button class="primary" data-act="admin-login">Se connecter</button>${api.demo ? '<p class="small">Démo : n\'importe quel e-mail.</p>' : ''}</div>`;
}

// ------------------------------------------------------------------ notifications (Web Push)
// Zoom bloqué uniquement sur les écrans de saisie de score ; bip quand une notification arrive appli ouverte
const noZoom = () => ['hole', 'recap'].includes(S.screen);
['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => { if (noZoom()) e.preventDefault(); }));
let lastTap = 0;
document.addEventListener('touchend', e => { const n = Date.now(); if (noZoom() && n - lastTap < 350) e.preventDefault(); lastTap = n; }, { passive: false });
let audioCtx = null;
const unlockAudio = () => { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch { /* pas de son */ } };
document.addEventListener('click', unlockAudio); document.addEventListener('touchstart', unlockAudio, { passive: true });
function beep() {
  try {
    unlockAudio(); if (!audioCtx) return;
    [0, 0.22].forEach((at, i) => { const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.frequency.value = i ? 1175 : 880; o.connect(g); g.connect(audioCtx.destination);
      const t = audioCtx.currentTime + at; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.start(t); o.stop(t + 0.2); });
  } catch { /* pas de son */ }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'push-sound' && document.visibilityState === 'visible') beep(); });

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64ToBytes = b => { const p = '='.repeat((4 - (b.length % 4)) % 4), s = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };

async function refreshPush() {
  if (api.demo) { S.push = { state: 'demo' }; return; }
  if (!pushSupported()) { S.push = { state: isIos() && !isStandalone() ? 'ios-install' : 'unsupported' }; return; }
  if (Notification.permission === 'denied') { S.push = { state: 'denied' }; return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    S.push = { state: sub && ls.getItem('golf.pushActor') === S.actor ? 'on' : 'off' };
  } catch { S.push = { state: 'off' }; }
}

async function enablePush() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { S.push = { state: perm === 'denied' ? 'denied' : 'off' }; return render(); }
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    const key = await api.vapidKey();
    if (!key) throw new Error('Notifications non disponibles pour le moment');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    const j = sub.toJSON();
    await api.savePush({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, S.code, S.actor);
    ls.setItem('golf.pushActor', S.actor);
    S.push = { state: 'on', soundTip: true }; toast('Notifications activées sur ce téléphone.'); render();
  } catch (e) { toast('Activation impossible : ' + (e.message || e)); await refreshPush(); render(); }
}

async function disablePush() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { await api.deletePush(sub.endpoint, S.code, S.actor).catch(() => {}); await sub.unsubscribe(); }
    ls.removeItem('golf.pushActor'); S.push = { state: 'off' }; toast('Notifications désactivées sur ce téléphone.');
  } catch (e) { toast(e.message || String(e)); }
}

function pushCard() {
  const st = S.push.state;
  if (st === 'on' && S.push.soundTip) return `<div class="card"><h3>🔔 Notifications activées</h3><p class="small">Pour les entendre sonner, active aussi le son : Réglages du téléphone, Notifications, Jambon Golf, puis « Sons » (et autorise « Alertes » et « Bannières »). Vérifie aussi que le mode silencieux ou Concentration n'est pas actif.</p><div class="btnrow"><button class="secondary" data-act="push-beep">Tester le son</button><button class="primary" data-act="push-tip-ok">C'est fait</button></div></div>`;
  if (st === 'on' || st === 'demo' || st === 'unknown' || st === 'unsupported') return st === 'on' ? '<p class="note">🔔 Notifications activées. <button class="link" data-act="push-off">Désactiver</button></p>' : '';
  if (st === 'ios-install') return `<div class="card"><h3>🔔 Notifications</h3><p class="small">Sur iPhone, ajoute d'abord l'appli à l'écran d'accueil : bouton Partager, puis « Sur l'écran d'accueil ». Ouvre-la ensuite depuis l'icône pour activer les notifications.</p></div>`;
  if (st === 'denied') return `<div class="card"><h3>🔔 Notifications</h3><p class="small">Les notifications sont bloquées pour cette appli. Autorise-les dans les réglages du téléphone (Notifications), puis reviens ici.</p></div>`;
  return `<div class="card"><h3>🔔 Notifications</h3><p class="small">Sois prévenu à l'ouverture du sondage, au rappel du lundi et quand le tirage est publié.</p><button class="primary" data-act="push-on">Activer les notifications</button></div>`;
}

async function sendNotify(type, extra = {}) {
  try {
    const r = await api.notify(type, extra);
    toast(r.note || `${r.sent ?? 0} notification(s) envoyée(s)${r.failed ? ', ' + r.failed + ' en échec' : ''}.`);
  } catch (e) { toast(e.network ? 'Pas de réseau.' : e.message); }
}

// Mise à jour des index depuis l'annuaire MGF (même traitement que le passage automatique du jeudi)
async function syncIndex() {
  toast('Lecture de l\'annuaire MGF…');
  try {
    const r = await api.syncIndex();
    const ch = r.changes || [];
    const f = v => (v == null ? '?' : v < 0 ? '+' + Math.abs(v) : v);
    const txt = ch.length ? `${ch.length} index mis à jour : ${ch.map(c => `${c.name} ${f(c.from)} → ${f(c.to)}`).join(', ')}.` : `${r.checked} joueurs vérifiés, aucun changement.`;
    const extra = (r.today?.length ? ` Journée du jour recalculée (${r.today.length}).` : '') + (r.skipped?.length ? ` À vérifier : ${r.skipped.map(x => `${x.name} (${x.why})`).join(' ; ')}.` : '');
    window.alert(txt + extra);
    try { S.players = await api.players(); } catch { /* rechargé à la prochaine ouverture */ }
  } catch (e) {
    window.alert((e.network ? 'Pas de réseau.' : e.message) + '\n\nSi l\'annuaire MGF reste inaccessible : corrige l\'index à la main dans l\'écran de la journée, ou demande-moi de relever les index depuis ton ordinateur.');
  }
}

// ------------------------------------------------------------------ envoi du tirage au golf
async function loadContacts() {
  S.contacts = Object.fromEntries((await api.settings()).filter(x => x.key.startsWith('contact_')).map(x => [x.key.slice(8), x.value]));
}

const splitMailsView = x => String(x || '').split(/[,;\s]+/).filter(Boolean).join(', ');
function golfSendBlock(v) {
  const c = S.contacts[v.round.course_id] || {};
  const { subject, body } = golfMail({ dateLabel: fmtDate(v.round.played_on), courseName: v.course.name,
    groups: v.groups.map(g => ({ time: g.teeTime ? String(g.teeTime).slice(0, 5) : '', players: g.members.map(m => m.name + (m.isGuest ? ' (invité)' : '')) })) });
  const mail = mailtoLink({ to: c.email, cc: c.cc, subject, body });
  const wa = whatsappToLink(c.whatsapp, body);
  return `<h3>Envoyer le tirage au golf</h3>
    <p class="small">${c.email ? 'E-mail : ' + esc(c.email) + (c.cc ? '<br>En copie : ' + esc(splitMailsView(c.cc)) : '') : 'Pas d\'e-mail enregistré pour ce golf : ton application mail s\'ouvrira sans destinataire.'}</p>
    <a class="btn mail" href="${esc(mail)}">Envoyer par e-mail</a>
    ${c.whatsapp ? `<a class="btn secondary" href="${esc(wa)}" target="_blank" rel="noopener">Envoyer par WhatsApp (${esc(c.whatsapp)})</a>` : ''}
    <button class="link" data-act="contacts">Modifier les contacts des golfs</button>
    <h3>Notifications</h3><button class="secondary" data-act="notify-draw">Notifier les joueurs du tirage</button>`;
}

function screenContacts() {
  if (!isAdmin()) return screenAdminLogin();
  const rows = S.courses.map(c => { const k = S.contacts[c.id] || {}; return `<div class="card"><b>${esc(c.name)}</b>
    <label class="fld">E-mail<input type="email" value="${esc(k.email || '')}" data-act="contact-set" data-c="${esc(c.id)}" data-f="email" placeholder="reservation@golf.mu"></label>
    <label class="fld">En copie (CC), séparés par des virgules<input type="text" value="${esc(k.cc || '')}" data-act="contact-set" data-c="${esc(c.id)}" data-f="cc" placeholder="autre@golf.mu, autre2@golf.mu"></label>
    <label class="fld">WhatsApp (avec indicatif)<input type="tel" value="${esc(k.whatsapp || '')}" data-act="contact-set" data-c="${esc(c.id)}" data-f="whatsapp" placeholder="230 5xxx xxxx"></label></div>`; }).join('');
  return `<button class="link" data-act="admin">‹ Admin</button><h2>Contacts des golfs</h2>
    <p class="small">Utilisés par le bouton « Envoyer le tirage au golf » de l'écran de la journée. L'envoi se fait depuis ton application mail ou WhatsApp : tu vérifies et tu appuies sur envoyer.</p>${rows}`;
}

// ------------------------------------------------------------------ sondage hebdomadaire
const fmtClose = iso => new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Mauritius' }).replace(':', 'h');
const pollOpen = p => Date.now() >= Date.parse(p.opens_at) && Date.now() <= Date.parse(p.closes_at);
const nextThursday = () => { const d = new Date(); d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7 || 7)); return localDate(d); };
const closeInput = iso => new Date(Date.parse(iso) + 4 * 3600000).toISOString().slice(0, 16);   // heure de Maurice (UTC+4)

function pollLists() {
  const ans = new Map(S.pollAnswers.map(a => [a.player_id, a.answer]));
  const regs = S.players.filter(p => !p.is_guest);
  const pick = f => regs.filter(p => f(ans.get(p.id))).map(p => esc(p.display_name));
  return { ans, oui: pick(a => a === 'oui'), non: pick(a => a === 'non'), sans: pick(a => !a) };
}

function pollCard() {
  const p = S.poll;
  if (!p) return '';
  // Plus d'inscription une fois la clôture passée ou le tirage fait : la carte disparaît de l'accueil (l'admin garde l'écran Sondage)
  if (Date.now() > Date.parse(p.closes_at) || S.rounds.some(r => r.played_on === p.play_date)) return '';
  const L = pollLists(), open = pollOpen(p), mine = L.ans.get(S.actor);
  const btn = (a, t) => `<button class="${mine === a ? 'primary' : 'secondary'}" data-act="poll-answer" data-a="${a}" ${open ? '' : 'disabled'}>${t}</button>`;
  return `<div class="card poll"><h2>${esc(fmtDate(p.play_date).replace(/^./, c => c.toUpperCase()))}</h2>
    <p>${p.courses?.name ? esc(p.courses.name) : '<small>Golf à confirmer</small>'}</p>
    <p class="small">${open ? 'Réponds avant ' + esc(fmtClose(p.closes_at)) + ' (heure de Maurice).' : 'Sondage clos depuis ' + esc(fmtClose(p.closes_at)) + '.'}</p>
    <div class="pollbtns">${btn('oui', 'Je joue')}${btn('non', 'Je ne joue pas')}</div>
    ${mine ? `<p class="small">Ta réponse : <b>${mine === 'oui' ? 'tu joues' : 'tu ne joues pas'}</b>${open ? ' · <button class="link" data-act="poll-answer" data-a="">effacer</button>' : ''}</p>` : (open ? '<p class="small">Tu n\'as pas encore répondu.</p>' : '')}
    <p><b>${L.oui.length}</b> jouent · <b>${L.non.length}</b> ne jouent pas · <b>${L.sans.length}</b> sans réponse</p>
    <details><summary>Qui joue (${L.oui.length})</summary><p>${L.oui.join(', ') || '—'}</p></details>
    <details><summary>Ne jouent pas (${L.non.length})</summary><p>${L.non.join(', ') || '—'}</p></details>
    <details><summary>Sans réponse (${L.sans.length})</summary><p>${L.sans.join(', ') || '—'}</p></details></div>`;
}

function screenPollAdmin() {
  if (!isAdmin()) return screenAdminLogin();
  const p = S.poll;
  if (!p) return `<button class="link" data-act="admin">‹ Admin</button><div class="card"><h2>Sondage de la semaine</h2><p>Aucun sondage ouvert. Il s'ouvre tout seul le samedi à 8h00 (heure de Maurice) pour le jeudi suivant.</p>
    <label class="fld">Jeudi de jeu<input type="date" id="poll-date" value="${nextThursday()}"></label>
    <button class="primary" data-act="poll-create">Ouvrir le sondage maintenant</button></div>`;
  const L = pollLists();
  const courses = `<option value="">— à confirmer —</option>` + S.courses.map(c => `<option value="${esc(c.id)}" ${c.id === p.course_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  const rows = S.players.filter(x => !x.is_guest).map(x => { const a = L.ans.get(x.id) || ''; return `<label class="ne"><span>${esc(x.display_name)}</span>
    <select data-act="poll-set" data-p="${esc(x.id)}"><option value="" ${a === '' ? 'selected' : ''}>—</option><option value="oui" ${a === 'oui' ? 'selected' : ''}>Joue</option><option value="non" ${a === 'non' ? 'selected' : ''}>Ne joue pas</option></select></label>`; }).join('');
  return `<button class="link" data-act="admin">‹ Admin</button><div class="card"><h2>Sondage · ${esc(fmtDate(p.play_date))}</h2>
    <label class="ne"><span>Golf</span><select data-act="poll-course">${courses}</select></label>
    <label class="ne"><span>Clôture (heure de Maurice)</span><input type="datetime-local" data-act="poll-close" value="${closeInput(p.closes_at)}"></label>
    <p class="small">${L.oui.length} jouent · ${L.non.length} ne jouent pas · ${L.sans.length} sans réponse. Le tirage coche automatiquement ceux qui jouent.</p>
    <button class="secondary" data-act="notify-poll" data-t="poll_open">Annoncer l'ouverture maintenant (notification)</button>
    <button class="secondary" data-act="notify-poll" data-t="poll_reminder">Relancer ceux qui n'ont pas répondu (notification)</button></div>
    <div class="card"><h3>Réponses (correction par l'admin)</h3>${rows}</div>`;
}

function screenAdmin() {
  if (!isAdmin()) return screenAdminLogin();
  return `<div class="card"><h2>Admin</h2>
    <button class="primary" data-act="draw-new">Nouvelle journée · tirage</button>
    <button class="secondary" data-act="poll-admin">Sondage de la semaine</button>
    <button class="secondary" data-act="contacts">Contacts des golfs (envoi du tirage)</button>
    <button class="secondary" data-act="sync-index">Mettre à jour les index MGF maintenant</button>
    <button class="secondary" data-act="notify-test">Tester les notifications (sur mon téléphone)</button>
    <button class="secondary" data-act="profiles-toggle">${S.profilePublic ? '🎭 Fiches joueurs : visibles par tous (cacher)' : '🎭 Fiches joueurs : visibles par toi seul (publier)'}</button>
    <button class="secondary" data-act="guests">Invités</button>
    <button class="secondary" data-act="settings">Réglages du classement</button>
    <button class="secondary" data-act="code">Lien d'accès WhatsApp</button>
    <button class="secondary" data-act="admin-logout">Se déconnecter</button></div>
    ${finaleAdminCard()}
    <p class="note">Pour corriger une journée : Journées, ouvrir la journée, « Gérer la journée (admin) ». Pour la carte gross : Classement, ouvrir le joueur.</p>`;
}

const teesOf = cid => S.tees.filter(t => t.course_id === cid);
const defTee = cid => teesOf(cid).find(t => t.is_default || t.default) || teesOf(cid)[0];
const hjFor = (tee, idx) => (tee && Number.isFinite(idx) ? playingHandicap({ index: idx, slope: tee.slope, cr: Number(tee.cr), par: tee.par_total }) : 0);

async function startDraw() {
  go('draw');
  try { [S.courses, S.tees] = await Promise.all([api.courses(), api.tees()]); } catch (e) { return toast(e.message); }
  await loadYear(seasonNow());
  const last = {};   // dernier index connu de chaque joueur (cette saison)
  try { const d = await api.year(S.year); const rd = new Map(d.rounds.map(r => [r.id, r.played_on])); d.participations.slice().sort((a, b) => (rd.get(a.round_id) < rd.get(b.round_id) ? -1 : 1)).forEach(p => { last[p.player_id] = p.handicap_index; }); } catch { /* sans historique */ }
  S.players.forEach(p => { const h = p.handicap_index; if (h !== null && h !== undefined && Number.isFinite(Number(h))) last[p.id] = Number(h); });   // l'index actuel du joueur prime
  const course = S.courses.find(c => c.id === 'mont_choisy') || S.courses[0];
  let cfg = {};
  try { cfg = Object.fromEntries((await api.settings()).filter(x => x.key.startsWith('draw_')).map(x => [x.key.slice(5), x.value])); } catch { /* valeurs par défaut */ }
  S.drawCfg = cfg;
  const c0 = cfg[course.id] || {};
  await loadPoll();
  const pl = S.poll;
  const yes = new Set(S.pollAnswers.filter(a => a.answer === 'oui').map(a => a.player_id));
  S.draw = { date: pl ? pl.play_date : localDate(), courseId: pl && pl.course_id ? pl.course_id : course.id, pollYes: yes.size, start: c0.start || '13:00', interval: c0.interval || 8, format: 'auto', present: new Set(yes), last, groups: null, times: [], sel: null, forced: [], together: [[]], isTest: false };
  S.draw.isTest = S.draw.date === TEST_ROUND_DATE;
  seasonTee(S.draw);
  render();
}

// Mont Choisy : horaire de départ réservé selon la date (calendrier 2027 du golf) ; ailleurs, horaire mémorisé
const TEST_ROUND_DATE = '2027-01-07';   // première partie de la saison : test grandeur nature, hors classement
function seasonTee(D) {
  const st = D.courseId === 'mont_choisy' ? montChoisyStart(D.date) : null;
  if (st) { D.start = st; D.interval = 8; }
}

function sizesNow() { try { return groupSizes(S.draw.present.size, S.draw.format); } catch { return []; } }

function forceCards() {
  const D = S.draw, sizes = sizesNow();
  if (!sizes.length) return '<div class="card"><h3>Imposer des groupes ou des paires</h3><p class="small">Coche au moins 3 présents (6 ou plus s\'il y a 5 ou 6 joueurs hors format) pour afficher les groupes.</p></div>';
  const pres = S.players.filter(p => D.present.has(p.id));
  const opts = sel => `<option value="">—</option>` + pres.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.display_name)}</option>`).join('');
  const groups = sizes.map((size, gi) => `<div class="forcerow"><span>Groupe ${gi + 1}<br><small>${size} joueurs</small></span>${Array.from({ length: size }, (_, si) =>
    `<select data-act="force-slot" data-g="${gi}" data-s="${si}">${opts((D.forced[gi] || [])[si] || '')}</select>`).join('')}</div>`).join('');
  const pairs = D.together.map((row, ri) => `<div class="forcerow"><span>Ensemble<br><small>même groupe</small></span>${[0, 1, 2].map(si => `<select data-act="together-slot" data-r="${ri}" data-s="${si}">${opts(row[si] || '')}</select>`).join('')}</div>`).join('');
  return `<div class="card"><h3>Imposer des groupes</h3><p class="small">Les petits groupes partent en premier, les groupes de 4 en dernier. Les cases vides sont tirées au sort.</p>${groups}
    <h3>Joueurs à mettre ensemble</h3><p class="small">Ils seront dans le même groupe, le tirage choisit lequel.</p>${pairs}<button class="link" data-act="add-together">+ Ajouter une paire</button></div>`;
}

function drawPresentIds() { return [...S.draw.present]; }

async function loadPairHist() {
  try { S.pairHist = pairHistory(await api.pairHistory()); } catch { S.pairHist = pairHistory([]); }
  return S.pairHist;
}

async function generateDraw() {
  const D = S.draw, ids = drawPresentIds();
  try {
    const hist = await loadPairHist();
    const groups = makeGroups(ids, { format: D.format, forced: D.forced, together: D.together.map(r => r.filter(Boolean)), pairCost: hist.cost });
    D.times = teeTimes(D.start, groups.length, D.interval);
    D.groups = groups.map(g => ({ markerId: g[0], players: g.map(id => ({ id, teeId: defTee(D.courseId)?.id, index: D.last[id] ?? NaN })) }));
    D.sel = null;
  } catch (e) { toast(e.message); }
  render();
}

function drawTexts() {
  const D = S.draw, times = D.times;
  const name = id => S.players.find(p => p.id === id)?.display_name || '?';
  const text = whatsappText({ dateLabel: fmtDate(D.date), courseName: S.courses.find(c => c.id === D.courseId)?.name, groups: D.groups.map(g => g.players.map(p => name(p.id))), times });
  return { times, text };
}

function screenDraw() {
  if (!isAdmin()) return screenAdminLogin();
  const D = S.draw;
  if (!D) return '<p class="center">Chargement…</p>';
  const regs = S.players.filter(p => !p.is_guest), gst = S.players.filter(p => p.is_guest);
  const gInfo = id => S.yearData?.guests.find(g => g.player.id === id);
  const tile = p => { const gi = p.is_guest ? gInfo(p.id) : null; return `<label class="tile"><input type="checkbox" data-act="present" data-id="${esc(p.id)}" ${D.present.has(p.id) ? 'checked' : ''}><span>${esc(p.display_name)}${gi ? `<br><small class="${gi.atLimit ? 'err' : ''}">${gi.count}/${gi.limit} parties</small>` : ''}</span></label>`; };
  const form = `<div class="card"><h2>Nouvelle journée</h2>
    <label class="fld">Date<input type="date" data-act="draw-field" data-f="date" value="${esc(D.date)}"></label>
    <label class="tile"><input type="checkbox" data-act="draw-test" ${D.isTest ? 'checked' : ''}><span>🧪 Journée test<br><small>Ne compte pas au classement annuel</small></span></label>
    <label class="fld">Parcours<select data-act="draw-field" data-f="courseId">${S.courses.map(c => `<option value="${esc(c.id)}" ${c.id === D.courseId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="fld">1er départ<input type="time" data-act="draw-field" data-f="start" value="${esc(D.start)}"></label>
    <label class="fld">Intervalle entre départs (minutes)<input type="number" min="1" max="60" inputmode="numeric" data-act="draw-field" data-f="interval" value="${esc(D.interval)}"></label>
    <button class="link" data-act="draw-memo">Mémoriser ces horaires pour ce golf</button>
    <label class="fld">Groupes<select data-act="draw-field" data-f="format"><option value="auto" ${D.format === 'auto' ? 'selected' : ''}>Automatique (3 ou 4)</option><option value="four" ${D.format === 'four' ? 'selected' : ''}>Que des 4</option><option value="three" ${D.format === 'three' ? 'selected' : ''}>Que des 3</option></select></label></div>
    <div class="card"><h3>Présents (${D.present.size})</h3><div class="tiles">${regs.map(tile).join('')}</div>
    <h3>Invités</h3><div class="tiles">${gst.map(tile).join('') || '<small>Aucun invité enregistré.</small>'}</div>
    <div class="addrow"><input id="g-name" placeholder="Nouvel invité (nom)"><button data-act="add-guest">Ajouter</button></div>
    </div>${forceCards()}
    <button class="primary" data-act="draw-go" ${D.present.size >= 3 ? '' : 'disabled'}>${D.groups ? 'Relancer le tirage' : 'Tirer les groupes'}</button>`;
  if (!D.groups) return form;
  const { times, text } = drawTexts();
  const name = id => esc(S.players.find(p => p.id === id)?.display_name || '?');
  const groups = D.groups.map((g, gi) => `<div class="card"><div class="gh"><h3>Groupe ${gi + 1} · ${g.players.length} joueurs</h3><input type="time" data-act="draw-time" data-g="${gi}" value="${esc(times[gi])}"></div>
    ${g.players.map((p, pi) => { const tee = teesOf(D.courseId).find(t => t.id === p.teeId); const sel = D.sel && D.sel.g === gi && D.sel.i === pi;
      return `<div class="dp ${sel ? 'sel' : ''}"><button class="swap" data-act="swap" data-g="${gi}" data-i="${pi}">${name(p.id)}${S.players.find(x => x.id === p.id)?.is_guest ? ' <small>(invité)</small>' : ''}</button>
        <select data-act="draw-tee" data-g="${gi}" data-i="${pi}">${teesOf(D.courseId).map(t => `<option value="${esc(t.id)}" ${t.id === p.teeId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        <input type="number" step="0.1" inputmode="decimal" placeholder="index" value="${Number.isFinite(p.index) ? p.index : ''}" data-act="draw-index" data-g="${gi}" data-i="${pi}">
        <span class="hjv">HJ ${Number.isFinite(p.index) ? hjFor(tee, p.index) : '–'}</span></div>`; }).join('')}
    <label class="fld">Marqueur<select data-act="draw-marker" data-g="${gi}">${g.players.map(p => `<option value="${esc(p.id)}" ${p.id === g.markerId ? 'selected' : ''}>${name(p.id)}</option>`).join('')}</select></label></div>`).join('');
  const missing = D.groups.flatMap(g => g.players).filter(p => !Number.isFinite(p.index)).length;
  const div = S.pairHist && S.pairHist.draws ? diversityReport(D.groups.map(g => g.players.map(p => p.id)), S.pairHist) : null;
  const divTxt = div ? `<p class="goal">🔀 Diversité : <b>${div.fresh}</b> paires sur ${div.pairs} ne se sont jamais croisées${div.max > 1 ? ` · paire la plus répétée : ${div.max} fois` : ''}.</p>` : '';
  return form + `<h2>Tirage</h2>${divTxt}<p class="small">Touche un joueur puis un autre pour les échanger de groupe. Index : le dernier connu est proposé, à vérifier.</p>${groups}
    <div class="card"><h3>Texte WhatsApp</h3><pre class="wa">${esc(text)}</pre><a class="btn" href="${esc(whatsappLink(text))}" target="_blank" rel="noopener">Partager sur WhatsApp</a>
    ${missing ? `<p class="note">${missing} index manquant(s) : ils seront à saisir avant le départ (la journée affichera « index à saisir »).</p>` : ''}
    <button class="primary" data-act="draw-save">Valider et créer la journée</button></div>`;
}

async function saveDraw() {
  const D = S.draw, times = D.times;
  await adminDo(async () => {
    const round = await api.createRound({ played_on: D.date, course_id: D.courseId, is_test: !!D.isTest });
    await api.saveDraw({ round_id: round.id, groups: D.groups.map((g, i) => ({ number: i + 1, tee_time: times[i], marker_player_id: g.markerId,
      members: g.players.map(p => { const tee = teesOf(D.courseId).find(t => t.id === p.teeId); const idx = Number.isFinite(p.index) ? p.index : 0; return { player_id: p.id, tee_id: p.teeId, index: idx, playing: hjFor(tee, idx) }; }) })) });
    await api.setRoundStatus(round.id, 'en_cours');
    S.draw = null; S.rounds = visibleRounds(await api.rounds()); await openRound(round.id);
    toast('Journée créée. Envoie le tirage dans WhatsApp.');
  });
}

function screenAdminRound() {
  if (!isAdmin()) return screenAdminLogin();
  const v = S.view; if (!v) return '<p class="center">Chargement…</p>';
  const cid = v.round.course_id;
  const blocks = v.members.map(m => {
    const tees = teesOf(cid);
    const st = m.status;
    return `<div class="card"><div class="pl-top"><b>${esc(m.name)}</b><small>${STATUS[st]}${m.mode === 'gross' ? ' · carte gross' : ''}</small></div>
      <label class="fld">Tee<select data-act="adm-tee" data-part="${esc(m.participationId)}" data-index="${m.index}" data-par="${v.holes.reduce((a, h) => a + h.par, 0)}">${tees.map(t => `<option value="${esc(t.id)}" ${m.tee?.id === t.id ? 'selected' : ''}>${esc(t.name)} (${t.cr}/${t.slope})</option>`).join('')}</select></label>
      <p class="small">HJ ${m.hj} · ${m.totals.net} pts net · ${m.totals.played}/18</p>
      ${st === 'validee' ? `<button class="secondary" data-act="adm-status" data-card="${esc(m.cardId)}" data-st="en_cours">Rouvrir la carte (correction)</button>` : ''}
      ${st === 'a_verifier' ? `<button class="secondary" data-act="adm-status" data-card="${esc(m.cardId)}" data-st="validee">Valider (admin)</button>` : ''}
      ${st === 'en_cours' && m.totals.complete ? `<button class="secondary" data-act="adm-status" data-card="${esc(m.cardId)}" data-st="validee">Valider directement (admin)</button>` : ''}
      ${m.mode === 'gross' ? `<button class="link" data-act="reset-gross" data-card="${esc(m.cardId)}">Remettre au net (erreur de manipulation)</button>` : ''}
      <button class="link" data-act="remove-part" data-id="${esc(m.participationId)}" ${m.totals.played ? 'disabled' : ''}>Retirer du tirage${m.totals.played ? ' (des scores existent)' : ''}</button></div>`;
  }).join('');
  return `<button class="link" data-act="round-back">‹ Journée</button><h2>Gérer la journée</h2><p class="small">${esc(fmtDate(v.round.played_on))} · ${esc(v.course.name)}</p>${blocks}
    <div class="card"><label class="tile"><input type="checkbox" data-act="round-test" ${v.round.is_test ? 'checked' : ''}><span>🧪 Journée test<br><small>Ne compte pas au classement annuel ni aux statistiques</small></span></label></div>
    <div class="card"><button class="secondary" data-act="gaz-open">📰 Gazette de cette journée</button></div>
    <div class="card">${v.round.status === 'terminee' ? '<button class="secondary" data-act="round-status" data-st="en_cours">Rouvrir la journée</button>' : '<button class="primary" data-act="round-status" data-st="terminee">Terminer la journée</button>'}</div>`;
}

function screenGuests() {
  if (!isAdmin()) return screenAdminLogin();
  const Y = S.yearData;
  const list = S.players.filter(p => p.is_guest).map(p => { const g = Y?.guests.find(x => x.player.id === p.id); return `<div class="rk"><span></span><span>${esc(p.display_name)} <small>${esc(p.code)}</small></span><span>${g ? g.count : 0}/${Y?.guestLimit ?? 4} parties</span></div>`; }).join('');
  return `<button class="link" data-act="admin">‹ Admin</button><div class="card"><h2>Invités</h2>${list || '<p>Aucun invité.</p>'}
    <div class="addrow"><input id="g-name" placeholder="Nom de l'invité"><button data-act="add-guest">Ajouter</button></div>
    <p class="small">Les invités peuvent gagner la journée, mais pas le classement annuel ni les nearest. Plafond par an : voir Réglages.</p></div>`;
}

function screenSettings() {
  if (!isAdmin()) return screenAdminLogin();
  const Y = S.yearData;
  return `<button class="link" data-act="admin">‹ Admin</button><div class="card"><h2>Réglages du classement</h2>
    <label class="fld">Cartes net retenues<input type="number" min="1" max="30" value="${Y?.topN ?? 9}" data-act="setting" data-key="top_n"></label>
    <label class="fld">Parties max par invité et par an<input type="number" min="1" max="30" value="${Y?.guestLimit ?? 4}" data-act="setting" data-key="guest_limit"></label>
    <p class="small">Le changement s'applique tout de suite au classement.</p></div>`;
}

function screenCode() {
  if (!isAdmin()) return screenAdminLogin();
  const link = `${location.origin}${location.pathname.replace(/[^/]*$/, '')}index.html`;
  const msg = `Voici le lien de l'appli de scores des Jambons. Ouvre-le, choisis ton nom, et c'est tout :\n${link}`;
  return `<button class="link" data-act="admin">‹ Admin</button><div class="card"><h2>Lien d'accès WhatsApp</h2>
    <p>Le code du groupe est intégré à l'appli : le lien simple suffit, sans rien coller.</p>
    <pre class="wa">${esc(link)}</pre><a class="btn" href="${esc(whatsappLink(msg))}" target="_blank" rel="noopener">Envoyer dans WhatsApp</a></div>`;
}

// ------------------------------------------------------------------ actions
const find = id => S.view.members.find(m => m.cardId === id);
const setScore = (m, sc) => addOp({ type: 'score', card: m.cardId, hole: S.hole, strokes: sc.strokes, pickup: sc.pickup });
const reloadRound = async () => { await refresh(); };

const actions = {
  'photo-view': el => {
    const g = el.closest?.('.pgrid');
    S.photoList = g && g.dataset.ctx !== 'all' ? [...g.querySelectorAll('[data-id]')].map(x => x.dataset.id) : S.photos.map(x => x.id);
    S.photoView = el.dataset.id; render();
  },
  'photo-prev': () => photoStep(-1),
  'photo-next': () => photoStep(1),
  'cmt-send': async () => {
    const text = S.draft.trim();
    if (!text) return toast('Écris quelque chose avant de publier.');
    S.commentBusy = true; render();
    try { await api.addComment(text, S.code, S.actor, null); S.draft = ''; await loadComments(); toast('Commentaire publié, merci !'); }
    catch (e) { toast(e.network ? 'Pas de réseau : le commentaire n\'est pas parti.' : e.message); }
    finally { S.commentBusy = false; render(); }
  },
  'cmt-del': async el => {
    if (!window.confirm('Supprimer ce commentaire ?')) return;
    try { await api.deleteComment(el.dataset.id, S.code, S.actor); await loadComments(); render(); toast('Commentaire supprimé'); }
    catch (e) { toast(e.message); }
  },
  'photo-close': () => { S.photoView = null; render(); },
  'photo-gaz': el => { const p = S.photos.find(x => x.id === el.dataset.id); if (p) adminDo(() => api.setPhotoGazette(p.id, p.in_gazette === false), async () => { await loadPhotos(); toast(p.in_gazette === false ? 'Photo dans la Gazette' : 'Photo retirée de la Gazette'); }); },
  'photo-del': async el => {
    if (!window.confirm('Supprimer cette photo ?')) return;
    try { await api.deletePhoto(el.dataset.id, S.code, S.actor); S.photoView = null; await loadPhotos(); render(); toast('Photo supprimée'); }
    catch (e) { toast(e.message); }
  },
  'gaz-list': async () => { await loadGazettes(); go('gazette'); },
  'gaz-open': () => adminDo(async () => {
    const v = S.view, ex = S.gazettes.find(g => g.round_id === v.round.id);
    if (ex) { S.gaz = { ...ex, date: v.round.played_on, saved: true }; return; }
    const g = await makeGazette(v.round.id, v.round.played_on);
    if (!g) throw new Error('Pas assez de cartes pour faire une Gazette (il faut au moins 2 joueurs avec des scores).');
    S.gaz = { round_id: v.round.id, status: 'brouillon', title: g.title, body: g.body, data: g.data, date: v.round.played_on, saved: false };
  }, async () => { if (S.gaz) go('gazEdit'); }),
  'gaz-edit': el => { const g = S.gazettes.find(x => x.round_id === el.dataset.id); if (!g) return; S.gaz = { ...g, date: g.rounds?.played_on, saved: true }; go('gazEdit'); },
  'gaz-save': () => { syncGaz(); return adminDo(async () => { await api.saveGazette(S.gaz); S.gaz.saved = true; await loadGazettes(); }, async () => { toast(S.gaz.status === 'publiee' ? 'Modifications enregistrées' : 'Brouillon enregistré'); }); },
  'gaz-publish': () => {
    syncGaz();
    if (!S.gaz.body.trim()) return toast('Le texte est vide.');
    if (!window.confirm('Publier la Gazette et envoyer une notification à tous les joueurs abonnés ?')) return;
    return adminDo(async () => {
      await api.saveGazette(S.gaz); await api.setGazetteStatus(S.gaz.round_id, 'publiee'); S.gaz.status = 'publiee'; S.gaz.saved = true;
      await loadGazettes();
    }, async () => { await sendNotify('gazette', { round_id: S.gaz.round_id }); go('gazette'); });
  },
  'gaz-renotify': () => { if (window.confirm('Renvoyer la notification à tous les joueurs abonnés ?')) sendNotify('gazette', { round_id: S.gaz.round_id }); },
  'gaz-unpublish': () => adminDo(async () => { await api.setGazetteStatus(S.gaz.round_id, 'brouillon'); S.gaz.status = 'brouillon'; await loadGazettes(); }, async () => { toast('Gazette retirée : elle est repassée en brouillon.'); }),
  'gaz-regen': () => {
    if (!window.confirm('Remplacer le titre et le texte par une nouvelle version automatique ? Tes modifications seront perdues.')) return;
    return adminDo(async () => {
      const g = await makeGazette(S.gaz.round_id, S.gaz.date);
      if (!g) throw new Error('Pas assez de cartes pour faire une Gazette.');
      Object.assign(S.gaz, { title: g.title, body: g.body, data: g.data });
    }, async () => { render(); toast('Texte régénéré (pense à enregistrer).'); });
  },
  'gaz-delete': () => { if (window.confirm('Supprimer définitivement cette Gazette ?')) adminDo(async () => { await api.deleteGazette(S.gaz.round_id); S.gaz = null; await loadGazettes(); }, async () => go('gazette')); },
  'push-on': () => enablePush(),
  'push-off': () => disablePush(),
  'push-beep': () => beep(),
  'push-tip-ok': () => { S.push = { state: 'on' }; render(); },
  'notify-test': () => sendNotify('test'),
  'sync-index': () => syncIndex(),
  'my-gross': el => {
    if (!window.confirm('Cette carte devient ta carte brut : elle sort définitivement du classement net. Ta carte brut actuelle, s\'il y en a une, est remplacée et ne revient jamais au net. Confirmer ?')) return;
    adminDo(() => api.setMyGross(el.dataset.card, S.code, S.actor), async () => { toast('Carte comptée en brut.'); await loadYear(); if (S.roundId) await reloadRound?.(); render(); });
  },
  'my-double': el => {
    if (!window.confirm('Cette partie compte double au classement annuel (une seule partie peut compter double). Confirmer ?')) return;
    adminDo(() => api.setMyDouble(el.dataset.card, S.code, S.actor), async () => { toast('Partie comptée double.'); await loadYear(); render(); });
  },
  'admin-double': el => {
    const all = S.yearData.cards.filter(c => c.finale && c.playerId === el.dataset.player).map(c => c.id);
    adminDo(() => api.setDouble(all, el.dataset.card), async () => { toast('Partie comptée double.'); await loadYear(); render(); });
  },
  'finale-apply': () => { if (window.confirm('Attribuer maintenant une carte brut aux joueurs qui n\'en ont pas (combinaison la plus favorable) ?')) adminDo(() => api.finaleApply(true), async () => { toast('Cartes brut attribuées.'); await loadYear(); render(); }); },
  'notify-draw': () => sendNotify('draw', { round_id: S.roundId }),
  'notify-poll': el => sendNotify(el.dataset.t),
  contacts: async () => { try { S.courses = await api.courses(); await loadContacts(); } catch (e) { return toast(e.message); } go('contacts'); },
  'poll-answer': async el => {
    const a = el.dataset.a || null;
    try { await api.send({ type: 'poll', poll: S.poll.id, answer: a }, S.code, S.actor); S.pollAnswers = await api.pollAnswers(S.poll.id); render(); }
    catch (e) { toast(e.network ? 'Pas de réseau : réessaie dans un instant.' : e.message); }
  },
  'poll-admin': async () => { await loadPoll(); try { if (!S.courses.length) S.courses = await api.courses(); } catch { /* liste des golfs facultative */ } go('pollAdmin'); },
  'poll-create': () => adminDo(async () => {
    const play = document.getElementById('poll-date')?.value || nextThursday();
    const d = new Date(play + 'T12:00:00Z');
    if (d.getUTCDay() !== 4) throw new Error('Choisis un jeudi.');
    const c = new Date(d); c.setUTCDate(c.getUTCDate() - 3);
    await api.createPoll({ play_date: play, closes_at: `${c.toISOString().slice(0, 10)}T17:30:00+04:00` });
  }, async () => { await loadPoll(); render(); }),
  'code-enter': async () => {
    const raw = (document.getElementById('code-in')?.value || '').trim();
    const m = /[#&]c=([^&\s]+)/.exec(raw);
    const code = decodeURIComponent(m ? m[1] : raw);
    if (!code) return toast('Colle ton code d\'accès.');
    try {
      if (!(await api.checkCode(code))) return go('nocode', 'Code incorrect : vérifie-le ou redemande le lien dans le groupe WhatsApp.');
    } catch { return toast('Pas de réseau : réessaie dans un instant.'); }
    S.code = code; ls.setItem('golf.code', code); await boot();
  },
  pick: async el => { S.actor = el.dataset.id; ls.setItem('golf.actor', S.actor); await openHome(); },
  who: () => go('who'),
  home: () => openHome(),
  round: el => openRound(el.dataset.id),
  group: el => { S.groupIdx = +el.dataset.i; render(); },
  'open-hole': () => { S.hole = firstOpenHole(curGroup()); go('hole'); },
  'round-back': () => go('round'),
  recap: () => go('recap'),
  goto: el => { S.hole = +el.dataset.h; render(); },
  prev: () => { S.hole = Math.max(1, S.hole - 1); render(); window.scrollTo(0, 0); },
  next: () => { S.hole = Math.min(18, S.hole + 1); render(); window.scrollTo(0, 0); },
  step: el => {
    const m = find(el.dataset.card), hole = S.view.holes[S.hole - 1];
    const next = stepScore(m.scores[S.hole - 1], hole.par, strokesReceived(m.hj, hole.si), +el.dataset.dir);
    if (next) setScore(m, next);
  },
  confirm: el => {
    const m = find(el.dataset.card), sc = m.scores[S.hole - 1];
    if (!sc.pickup && sc.strokes == null) setScore(m, { strokes: S.view.holes[S.hole - 1].par, pickup: false });
  },
  clear: el => setScore(find(el.dataset.card), { strokes: null, pickup: false }),
  status: el => addOp({ type: 'status', card: el.dataset.card, status: el.dataset.st }),
  retry: () => location.reload(),
  demoreset: () => { api.reset(); ls.removeItem('golf.queue.demo'); location.reload(); },
  // partage en images
  'share-open': async () => { S.share = null; go('share'); if (!S.yearData || S.yearData.year !== +S.view.round.played_on.slice(0, 4)) await loadYear(+S.view.round.played_on.slice(0, 4)); try { await buildShare('round'); } catch (e) { toast('Impossible de créer les images : ' + e.message); } render(); },
  'share-annual': async () => { S.share = null; go('share'); try { await buildShare('ranking'); } catch (e) { toast('Impossible de créer les images : ' + e.message); } render(); },
  'share-set': el => doShare(S.share.sets[+el.dataset.s].items.map(i => i.file)),
  'share-one': el => doShare([S.share.sets[+el.dataset.s].items[+el.dataset.i].file]),
  // classement
  ranking: () => openRanking(),
  players: () => openPlayers(),
  year: el => { const y = S.year + +el.dataset.d; if (y >= FIRST_YEAR && y <= seasonNow()) openRanking(y); },
  sheet: async el => { S.sheetId = el.dataset.id; S.sheetFrom = S.screen === 'round' ? 'round' : S.screen === 'players' ? 'players' : 'ranking'; if (!S.rounds.length) S.rounds = visibleRounds(await api.rounds().catch(() => [])); go('sheet'); loadProfile(S.sheetId); },
  'back-round': () => go('round'),
  'card-open': el => { S.cardId = el.dataset.card; go('card'); },
  'card-back': () => go('sheet'),
  stats: async () => { await loadYear(seasonNow()); go('stats'); },
  'profiles-toggle': () => {
    const on = !S.profilePublic;
    if (!window.confirm(on ? 'Rendre les fiches joueurs visibles par TOUS les joueurs ?' : 'Cacher de nouveau les fiches aux joueurs (tu les gardes de ton côté) ?')) return;
    adminDo(() => api.setSetting('profiles_public', on), async () => { S.profilePublic = on; toast(on ? 'Fiches visibles par tous.' : 'Fiches cachées aux joueurs.'); render(); });
  },
  // admin
  admin: () => { go('admin'); },
  'admin-direct': () => go('adminLogin'),
  'admin-login': async () => {
    const mail = document.getElementById('a-mail').value.trim(), pass = document.getElementById('a-pass').value;
    try { await api.adminLogin(mail, pass); S.error = ''; if (!S.players.length) return location.reload(); go('admin'); } catch (e) { go('adminLogin', e.message); }
  },
  'admin-logout': () => { api.adminLogout(); go('admin'); },
  'draw-new': () => startDraw(),
  guests: async () => { await loadYear(seasonNow()); go('guests'); },
  settings: async () => { await loadYear(seasonNow()); go('settings'); },
  code: () => { S.newCode = ''; go('code'); },
  'add-guest': () => {
    const name = document.getElementById('g-name').value.trim(); if (!name) return;
    adminDo(async () => {
      const code = nextGuestCode(S.players.map(p => p.code));
      const g = await api.addGuest(name, code); S.players = await api.players(); if (S.draw) S.draw.present.add(g.id);
      render();
    });
  },
  'draw-go': () => generateDraw(),
  'add-together': () => { S.draw.together.push([]); render(); },
  'draw-memo': () => { const D = S.draw; adminDo(() => api.setSetting('draw_' + D.courseId, { start: D.start, interval: +D.interval }), async () => { S.drawCfg[D.courseId] = { start: D.start, interval: +D.interval }; toast('Horaires mémorisés pour ce golf.'); }); },
  swap: el => {
    const D = S.draw, g = +el.dataset.g, i = +el.dataset.i;
    if (!D.sel) D.sel = { g, i };
    else if (D.sel.g === g && D.sel.i === i) D.sel = null;
    else { const a = D.groups[D.sel.g].players, b = D.groups[g].players; [a[D.sel.i], b[i]] = [b[i], a[D.sel.i]]; D.groups.forEach(x => { if (!x.players.some(p => p.id === x.markerId)) x.markerId = x.players[0].id; }); D.sel = null; }
    render();
  },
  'draw-save': () => saveDraw(),
  'admin-round': async () => { await Promise.all([api.tees().then(t => { S.tees = t; }).catch(() => {})]); go('adminRound'); },
  'adm-status': el => adminDo(() => api.adminCardStatus(el.dataset.card, el.dataset.st), reloadRound),
  'reset-gross': el => { const why = window.prompt('Motif de la remise au net (obligatoire) :'); if (why) adminDo(() => api.resetGross(el.dataset.card, why), reloadRound); },
  'remove-part': el => { if (window.confirm('Retirer ce joueur du tirage ?')) adminDo(() => api.removeParticipation(el.dataset.id), reloadRound); },
  'round-status': el => adminDo(() => api.setRoundStatus(S.roundId, el.dataset.st), async () => { await reloadRound(); }),
  setgross: el => { if (window.confirm('Cette carte devient la carte gross : elle sort définitivement du Stableford net, et l\'ancienne carte gross ne revient jamais au net. Confirmer ?')) adminDo(() => api.setGross(el.dataset.card), async () => { await loadYear(); render(); }); },
};

// champs (select / input / case) : déclenchés au changement
const changes = {
  'photo-add': async el => {
    const files = [...(el.files || [])]; if (!files.length) return;
    const round = el.dataset.round; let ok = 0, fail = 0;
    S.photoBusy = `1/${files.length}`; render();
    for (const [i, f] of files.entries()) {
      S.photoBusy = `${i + 1}/${files.length}`; render();
      try { await api.uploadPhoto(await compressPhoto(f), S.code, S.actor, round); ok++; } catch (e) { fail++; if (e.network && fail === 1) toast('Pas de réseau : certaines photos ne sont pas parties.'); }
    }
    try { el.value = ''; } catch { /* rien */ }
    await loadPhotos(); S.photoBusy = false; render();
    toast(fail ? `${ok} photo(s) ajoutée(s), ${fail} en échec.` : ok > 1 ? `${ok} photos ajoutées, merci !` : 'Photo ajoutée, merci !');
  },
  'gaz-field': () => syncGaz(),
  'contact-set': el => adminDo(async () => {
    const id = el.dataset.c, cur = S.contacts[id] || {};
    const val = { ...cur, [el.dataset.f]: el.value.trim() };
    await api.setSetting('contact_' + id, val); S.contacts[id] = val;
  }, async () => { toast('Enregistré'); }),
  'poll-course': el => adminDo(() => api.patchPoll(S.poll.id, { course_id: el.value || null }), async () => { await loadPoll(); render(); }),
  'poll-close': el => adminDo(() => api.patchPoll(S.poll.id, { closes_at: el.value + ':00+04:00' }), async () => { await loadPoll(); render(); }),
  'poll-set': el => adminDo(() => api.setPollAnswer(S.poll.id, el.dataset.p, el.value || null), async () => { S.pollAnswers = await api.pollAnswers(S.poll.id); render(); }),
  nearest: el => addOp({ type: 'nearest', round: S.roundId, hole: +el.dataset.hole, player: el.value || null }),
  index: el => {
    const idx = parseFloat(String(el.value).replace(',', '.')); if (!Number.isFinite(idx)) return;
    const m = S.view.members.find(x => x.participationId === el.dataset.part);
    const hj = playingHandicap({ index: idx, slope: m.tee.slope, cr: Number(m.tee.cr), par: +el.dataset.par });
    addOp({ type: 'handicap', participation: m.participationId, index: idx, playing: hj });
  },
  'round-test': el => adminDo(() => api.setRoundTest(S.roundId, el.checked), async () => { await reloadRound(); await loadYear(seasonNow()); render(); }),
  'draw-test': el => { S.draw.isTest = el.checked; render(); },
  present: el => {
    const D = S.draw; if (el.checked) D.present.add(el.dataset.id); else D.present.delete(el.dataset.id);
    D.groups = null;
    const keep = id => (D.present.has(id) ? id : '');
    D.forced = D.forced.map(g => g.map(keep)); D.together = D.together.map(r => r.map(keep));
    render();
  },
  'draw-field': el => {
    const D = S.draw, f = el.dataset.f; D[f] = el.value;
    if (f === 'courseId') { const c = S.drawCfg[D.courseId] || {}; D.start = c.start || '13:00'; D.interval = c.interval || 8; D.groups = null; D.forced = []; }
    if (f === 'date') D.isTest = D.date === TEST_ROUND_DATE;
    if (f === 'courseId' || f === 'date') { const b = D.start; seasonTee(D); if (D.start !== b && D.groups) { try { D.times = teeTimes(D.start, D.groups.length, D.interval); } catch { /* horaires inchangés */ } } }
    if (f === 'format') { D.groups = null; D.forced = []; }
    if (D.groups && ['start', 'interval'].includes(f)) { try { D.times = teeTimes(D.start, D.groups.length, D.interval); } catch (e) { toast(e.message); } }
    render();
  },
  'draw-time': el => { S.draw.times[+el.dataset.g] = el.value; render(); },
  'force-slot': el => { const D = S.draw, g = +el.dataset.g; D.forced[g] = D.forced[g] || []; D.forced[g][+el.dataset.s] = el.value; },
  'together-slot': el => { S.draw.together[+el.dataset.r][+el.dataset.s] = el.value; },
  'draw-tee': el => { S.draw.groups[+el.dataset.g].players[+el.dataset.i].teeId = el.value; render(); },
  'draw-index': el => { const v = parseFloat(String(el.value).replace(',', '.')); S.draw.groups[+el.dataset.g].players[+el.dataset.i].index = Number.isFinite(v) ? v : NaN; render(); },
  'draw-marker': el => { S.draw.groups[+el.dataset.g].markerId = el.value; },
  'adm-tee': el => { const m = S.view.members.find(x => x.participationId === el.dataset.part), tee = S.tees.find(t => t.id === el.value); adminDo(() => api.patchParticipation(m.participationId, { tee_id: tee.id, playing_handicap: hjFor(tee, +el.dataset.index) }), reloadRound); },
  setting: el => { const v = Math.max(1, Math.round(+el.value)); adminDo(() => api.setSetting(el.dataset.key, v), async () => { await loadYear(seasonNow()); render(); }); },
};

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.matches('select,input,textarea') || el.disabled) return;
  if (actions[el.dataset.act]) actions[el.dataset.act](el);
});
$app.addEventListener('input', e => { if (e.target && e.target.id === 'cmt-text') S.draft = e.target.value; });
$app.addEventListener('change', e => {
  const el = e.target.closest('[data-act]');
  if (el && el.matches('select,input,textarea') && changes[el.dataset.act]) changes[el.dataset.act](el);
});

window.__golf = { S, render, get api() { return api; }, get queue() { return queue; } };   // utile pour les tests
boot().catch(e => { S.screen = 'nocode'; S.error = 'Erreur de démarrage : ' + e.message; render(); });
