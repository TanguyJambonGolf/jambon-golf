// Messages vocaux : enregistrement sur le téléphone (micro) et, quand le navigateur sait le faire, texte reconnu en même temps.
export const voiceSupported = () => !!(navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined');
const pickMime = () => ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
export const MAX_VOICE_SECONDS = 90;

export async function startVoice() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const t0 = Date.now();
  let live = true, said = '', sr = null;
  // La reconnaissance vocale tourne en parallèle ailleurs que sur iPhone, où elle perturbe l'enregistrement
  const SR = !/iPhone|iPad|iPod/.test(navigator.userAgent) && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (SR) {
    try {
      sr = new SR(); sr.lang = 'fr-FR'; sr.continuous = true; sr.interimResults = false;
      sr.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said += e.results[i][0].transcript + ' '; };
      sr.onend = () => { if (live) { try { sr.start(); } catch { /* déjà relancée */ } } };
      sr.start();
    } catch { sr = null; }
  }
  rec.start();
  const end = () => { live = false; try { sr?.stop(); } catch { /* rien */ } stream.getTracks().forEach(t => t.stop()); };
  return {
    seconds: () => Math.round((Date.now() - t0) / 1000),
    stop: () => new Promise(res => {
      rec.onstop = () => {
        end();
        const type = (rec.mimeType || mime || 'audio/mp4').split(';')[0];
        res({ blob: new Blob(chunks, { type }), seconds: Math.max(1, Math.round((Date.now() - t0) / 1000)), transcript: said.trim() });
      };
      try { rec.stop(); } catch { end(); res(null); }
    }),
    cancel: () => { rec.onstop = null; try { rec.stop(); } catch { /* rien */ } end(); },
  };
}

export const fmtSeconds = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
