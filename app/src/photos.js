// Photos du 19e trou : réduction avant envoi (téléphone) et petits utilitaires d'affichage.
export async function compressPhoto(file, max = 1280, quality = 0.78) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error('Photo illisible'))), 'image/jpeg', quality));
}

// Date (jour) d'une photo à Maurice, AAAA-MM-JJ
export const photoDay = takenAt => new Date(new Date(takenAt).getTime() + 4 * 3600e3).toISOString().slice(0, 10);

// Photos prises le jour de jeu donné, de la plus ancienne à la plus récente ; onlyGazette = seulement celles gardées pour la Gazette
export const photosOfDay = (photos, day, onlyGazette = false) =>
  !day ? [] : (photos || []).filter(p => photoDay(p.taken_at) === String(day).slice(0, 10) && (!onlyGazette || p.in_gazette !== false)).sort((a, b) => (a.taken_at < b.taken_at ? -1 : 1));

// « jeudi 3 décembre · 16:42 » (heure de Maurice)
export function photoStamp(takenAt) {
  const d = new Date(takenAt);
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Indian/Mauritius' });
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Indian/Mauritius' });
  return `${day} · ${hm}`;
}
