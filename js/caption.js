// Caption-Vorschlag aus einem Video: Der Ton wird im Browser herausgelöst (16 kHz, mono, höchstens 10 Minuten)
// und an die Edge Function "caption-vorschlag" geschickt. Die schreibt den gesprochenen Text mit und macht daraus
// eine Caption in Biyons Ton. Video und Text werden nirgends gespeichert.
const RATE = 16000, MAX_SEK = 600, MB = 1024 * 1024;

/** Ton aus einer Videodatei als WAV (16 kHz, mono, 16 Bit). */
async function tonAusVideo(file) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx || !window.OfflineAudioContext) throw new Error('Dieser Browser kann den Ton nicht herauslösen. Bitte Chrome oder Safari nehmen.');
  const ctx = new Ctx();
  let audio;
  try { audio = await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('Im Video wurde keine Tonspur gefunden.'); }
  finally { ctx.close?.(); }
  const sek = Math.min(audio.duration, MAX_SEK);
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(sek * RATE)), RATE);
  const src = off.createBufferSource();
  src.buffer = audio; src.connect(off.destination); src.start(0);
  const daten = (await off.startRendering()).getChannelData(0);
  let lautest = 0;
  for (let i = 0; i < daten.length; i += 64) lautest = Math.max(lautest, Math.abs(daten[i]));
  if (lautest < 0.01) throw new Error('Im Video ist nichts Gesprochenes zu hören.');
  return { wav: wav(daten), sek };
}

function wav(d) {
  const buf = new ArrayBuffer(44 + d.length * 2), v = new DataView(buf);
  const txt = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  txt(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  txt(36, 'data'); v.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) { const x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return buf;
}

/** Liefert {ok, caption, reason}. stand(text) meldet den Zwischenschritt für den Knopf. */
export async function captionVorschlag(sb, file, plattformen = [], stand = () => {}) {
  try {
    if (file.size > 700 * MB) throw new Error('Für den Vorschlag ist das Video zu groß. Bis 700 MB geht es.');
    stand('Hört zu …');
    const { wav: ton, sek } = await tonAusVideo(file);
    stand('Schreibt …');
    const fd = new FormData();
    fd.append('ton', new Blob([ton], { type: 'audio/wav' }), 'ton.wav');
    fd.append('plattformen', plattformen.join(','));
    fd.append('sekunden', String(Math.round(sek)));
    const { data, error } = await sb.functions.invoke('caption-vorschlag', { body: fd });
    if (error) {
      let reason = error.message;
      try { reason = (await error.context?.json?.())?.reason || reason; } catch { /* egal */ }
      throw new Error(reason);
    }
    if (!data?.ok) throw new Error(data?.reason || 'Kein Vorschlag bekommen');
    return { ok: true, caption: data.caption };
  } catch (e) {
    return { ok: false, reason: 'Caption-Vorschlag: ' + (e.message || e) };
  }
}
