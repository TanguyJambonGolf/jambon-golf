// Fiche joueur humoristique (rendu HTML, testable). Les textes viennent de la table player_profiles.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const avgNote = p => { const l = (p.stats || []).map(s => +s.note).filter(Number.isFinite); return l.length ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : null; };
const fr = n => Number(n).toFixed(1).replace('.', ',');
// Nom du club en tête de la phrase « Bois 3 : son outil… » (affiché dans la puce « Club favori »)
export const clubName = t => String(t || '').split(/\s*:\s*/)[0].trim();

export function ficheHtml(p, name, photoUrl) {
  if (!p) return '';
  const avg = avgNote(p);
  const row = (label, text) => (text ? `<div class="fi-row"><div class="fi-lab">${label}</div><div>${esc(text)}</div></div>` : '');
  const stats = (p.stats || []).map(s => `<div class="fi-st"><div class="fi-sth"><b>${esc(s.label)}</b><span class="fi-n ${+s.note <= 4 ? 'low' : ''}">${esc(s.note)}<small>/10</small></span></div>
    <div class="fi-bar"><i class="${+s.note <= 4 ? 'low' : ''}" style="width:${Math.max(0, Math.min(10, +s.note)) * 10}%"></i></div>
    <div class="fi-c">${esc(s.comment)}</div></div>`).join('');
  return `<div class="fiche">
    ${photoUrl ? `<img class="fi-photo" src="${esc(photoUrl)}" alt="${esc(name)}">` : ''}
    <div class="fi-hero"><div class="fi-name">${esc(name)}</div>${p.nickname ? `<div class="fi-nick">« ${esc(p.nickname)} »</div>` : ''}${p.motto ? `<div class="fi-motto">${esc(p.motto)}</div>` : ''}
      <div class="fi-chips">${avg != null ? `<div><span>NOTE MOYENNE</span><b>${fr(avg)}<small>/10</small></b></div>` : ''}${p.fav_club ? `<div><span>CLUB FAVORI</span><b>${esc(clubName(p.fav_club))}</b></div>` : ''}</div></div>
    <div class="fi-body">
      ${p.general ? `<div class="fi-card"><h3>L'impression générale</h3><p>${esc(p.general)}</p></div>` : ''}
      <div class="fi-card"><h3>Profil golfique</h3>${row('CLUB PRÉFÉRÉ', p.fav_club)}${row('COUP SIGNATURE', p.signature)}${row('POINT FORT', p.strength)}${row('POINT FAIBLE', p.weakness)}</div>
      ${stats ? `<div class="fi-card"><h3>Les stats sur 10</h3>${stats}</div>` : ''}
      ${p.ritual ? `<div class="fi-tag"><div class="fi-lab">LE RITUEL AVANT LE DÉPART</div>${esc(p.ritual)}</div>` : ''}
      ${p.nineteenth ? `<div class="fi-tag"><div class="fi-lab">LA SPÉCIALITÉ DU 19E TROU</div>${esc(p.nineteenth)}</div>` : ''}
      ${p.goal ? `<div class="fi-goal"><div class="fi-lab">OBJECTIF DE L'ANNÉE</div><b>${esc(p.goal)}</b></div>` : ''}
    </div></div>`;
}
