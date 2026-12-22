// Reels, Beiträge und Videos planen: Instagram, TikTok und Facebook über scheduled.so (Edge Function "scheduled-api"),
// Threads (nur Text) direkt über die eigene Threads-App (Edge Function "threads-api"). Storys plant js/stories.js. Die API-Schlüssel liegen nur in den Functions.
// Exporte: initPlanen(sb), openPlanen(datumISO?), ladeGeplante(sb, lo, hi), geplanteChips(liste)
import { $, esc, icon, toast, today, berlinDay, berlinTime, dmy } from './util.js';
import { captionVorschlag } from './caption.js';

const FN = 'scheduled-api';
const MAX = 2200, MAX_THREADS = 500;
const BUCKET = 'geplante-medien';
const LS_PF = 'biyon.gp.plattformen';
// Reihenfolge der App-Schalter oben im Dialog
const PF = {
  instagram: { name: 'Instagram', svg: '<rect x="5" y="5" width="14" height="14" rx="4.2" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" stroke-width="1.9"/><circle cx="16.1" cy="7.9" r="1.05" fill="#fff"/>' },
  tiktok: { name: 'TikTok', svg: '<path fill="#fff" d="M16.4 5.6a4 4 0 0 1-.9-2.6h-2.9v11.6a2.45 2.45 0 1 1-2.45-2.45c.25 0 .5.04.73.1V9.3a5.4 5.4 0 1 0 4.62 5.34V8.83a6.9 6.9 0 0 0 4.05 1.3V7.25a4 4 0 0 1-3.15-1.65z"/>' },
  facebook: { name: 'Facebook', svg: '<path fill="#fff" d="M13.3 20v-7h2.35l.36-2.75h-2.7V8.5c0-.8.22-1.33 1.36-1.33h1.45V4.72a19 19 0 0 0-2.1-.11c-2.08 0-3.5 1.27-3.5 3.6v2.04H8.15V13h2.37v7z"/>' },
  youtube: { name: 'YouTube', svg: '<path fill="#fff" d="M9.2 7.4v9.2l8-4.6z"/>' },
  threads: { name: 'Threads', svg: '<path fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" d="M17.6 8.4C16.9 5.6 15 4.2 12.2 4.2c-4 0-6.2 2.9-6.2 7.8s2.2 7.8 6.2 7.8c3.3 0 5.6-1.8 5.6-4.4 0-2.7-2.3-4-5-4-2.3 0-3.7 1-3.7 2.6 0 1.4 1.1 2.3 2.6 2.3 2.1 0 3.2-1.4 3.2-3.8 0-2.3-1-3.5-2.9-3.5-1.2 0-2 .4-2.6 1.3"/>' },
};
export const appIcon = (k, cls = '') => PF[k] ? `<span class="gp-app gp-app-${k} ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24">${PF[k].svg}</svg></span>` : '';
/** Dateien eines Eintrags, wie scheduled.so sie zurückmeldet: [{url, type: 'video'|'image'}]. */
export const medienVon = (row) => (row?.daten?.post?.assets || row?.assets || []).filter((a) => /^https:\/\//.test(a?.url || ''));
/** Kleines Vorschaubild für Listen: erstes Bild oder erstes Videobild. */
export const vorschauHtml = (row, art = row?.art) => {
  const a = medienVon(row)[0];
  const ersatz = art === 'reel' ? 'reel' : 'bild';
  if (!a) return '';
  return a.type === 'video'
    ? `<video src="${esc(a.url)}#t=0.5" muted playsinline preload="metadata" data-ersatz="${ersatz}" aria-hidden="true"></video>`
    : `<img src="${esc(a.url)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ersatz="${ersatz}">`;
};
const PF_NAME = { instagram: 'Instagram', facebook_page: 'Facebook', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', threads: 'Threads' };
const handle = (k) => (k?.label || '').replace(/^[A-Z]{2}@/, '@') || k?.name || '';
const kontoFuer = (pf) => (pf === 'threads' ? [threadsKonto].filter(Boolean) : konten || [])?.find((k) => k.plattform === pf && !k.getrennt);
/** Threads läuft direkt über die eigene Threads-App (Edge Function "threads-api"), nur Text. */
const vonThreads = (row) => row?.quelle === 'threads' || row?.daten?.quelle === 'threads';
/** Kontoname für die Kanalseiten, null wenn nicht verbunden. Storys laufen über das Instagram-Konto bei Storrito. */
export const kontoName = (pf, story) => { const k = story ? storrito.find((x) => x.plattform === 'instagram' && !x.getrennt) : kontoFuer(pf); return k ? handle(k) : null; };
const MB = 1024 * 1024;
const TYPEN = {
  reel: { accept: 'video/mp4,video/quicktime', mimes: ['video/mp4', 'video/quicktime'], max: 500 * MB, hint: 'Ein Video (MP4 oder MOV, bis 500 MB, mehr nimmt scheduled.so nicht an). Hochformat 9:16 passt am besten.' },
  beitrag: { accept: 'image/jpeg,image/png', mimes: ['image/jpeg', 'image/png'], max: 30 * MB, hint: 'Ein Bild (JPG oder PNG, bis 30 MB). Am sichersten ist JPG.' },
  karussell: { accept: 'image/jpeg,image/png,video/mp4,video/quicktime', mimes: ['image/jpeg', 'image/png', 'video/mp4', 'video/quicktime'], max: 500 * MB, hint: '2 bis 10 Bilder oder Videos, in der Reihenfolge, in der sie erscheinen sollen. Bilder bis 30 MB, Videos bis 500 MB.' },
};
const KARUSSELL_MAX = 10;
// Arten im Dialog: Trial-Reel ist ein Reel mit Schalter, nur mit Instagram
const ARTEN = [['reel', 'Reel/Video', 'reel'], ['trial', 'Trial-Reel', 'reel'], ['beitrag', 'Bild', 'bild'], ['karussell', 'Karussell', 'bild']];
export const STATUS = { draft: 'Entwurf', scheduled: 'geplant', publishing: 'wird gepostet', published: 'gepostet', failed: 'fehlgeschlagen', validation_failed: 'fehlgeschlagen', linkedin_limit_exceeded: 'fehlgeschlagen' };
export const WEG = new Set(['deleted', 'soft_deleted', 'cancelled', 'canceled']);
export const FEHLER = new Set(['failed', 'validation_failed', 'linkedin_limit_exceeded']);

let sb, dlg;
let konten = null; // scheduled.so: [{id,label,platform,plattform,name,instagram}]
let storrito = []; // Storrito: [{id,plattform,name,getrennt,facebook,…}]
let threadsKonto = null; // {id:'threads', plattform:'threads', name:'@…'} sobald die Threads-App verbunden ist
let kontenLauf = null;
let s = null;      // Zustand des offenen Dialogs

/* ---------- Start ---------- */
export function initPlanen(client) {
  sb = client;
  if (dlg) return;
  sprite();
  dlg = document.createElement('dialog');
  dlg.className = 'gp-dlg';
  dlg.setAttribute('aria-labelledby', 'gp-title');
  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (e) => { if (s?.busy) e.preventDefault(); });
  dlg.addEventListener('close', () => { if (s?.preview) URL.revokeObjectURL(s.preview); s?.dateien?.forEach((d) => URL.revokeObjectURL(d.preview)); s = null; dlg.innerHTML = ''; });
  dlg.addEventListener('click', onClick);
  dlg.addEventListener('input', onInput);
  dlg.addEventListener('change', onChange);
  dlg.addEventListener('dragover', (e) => { if (e.target.closest('.gp-drop')) { e.preventDefault(); e.target.closest('.gp-drop').classList.add('over'); } });
  dlg.addEventListener('dragleave', (e) => e.target.closest?.('.gp-drop')?.classList.remove('over'));
  dlg.addEventListener('drop', (e) => {
    const z = e.target.closest('.gp-drop'); if (!z) return;
    e.preventDefault(); z.classList.remove('over');
    const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return;
    if (s?.art === 'karussell') dateienDazu(fs); else waehleDatei(fs[0]);
  });
  // Chips im Redaktionsplan und "Planen"-Knöpfe überall
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-gp]');
    if (chip) { e.preventDefault(); openGeplant(chip.dataset.gp); return; }
    const neu = e.target.closest('[data-gp-neu]');
    if (neu) { e.preventDefault(); openPlanen(neu.dataset.gpNeu || undefined, neu.dataset.gpPf); }
  });
}

/** Neuen Reel/Beitrag planen, optional mit vorausgewähltem Tag ('JJJJ-MM-TT') und Kanal. */
export function openPlanen(datumISO, kanal, text = '') {
  if (!dlg) throw new Error('initPlanen(sb) zuerst aufrufen');
  const d = /^\d{4}-\d{2}-\d{2}$/.test(datumISO || '') ? datumISO : today();
  s = neuerZustand({ caption: text, datum: d < today() ? today() : d, zeit: startZeit(d), ...(PF[kanal] ? { plattformen: [kanal], vonKanal: true } : {}) });
  zeichne();
  dlg.showModal();
  ladeKonten();
}

/** Vorhandenen Eintrag öffnen (aus geplante_posts). */
async function openGeplant(id) {
  if (!dlg) return;
  const { data: row, error } = await sb.from('geplante_posts').select('*').eq('id', id).maybeSingle();
  if (error || !row) { toast('Eintrag nicht gefunden'); return; }
  // Storys und Threads-Beiträge zeigt js/stories.js
  if (row.storrito_id || vonThreads(row)) { window.dispatchEvent(new CustomEvent('storrito:oeffnen', { detail: row })); return; }
  const t = row.geplant_fuer ? new Date(row.geplant_fuer) : null;
  s = neuerZustand({
    row,
    art: row.art,
    trial: !!row.trial_reel,
    caption: row.caption || '',
    datum: t ? berlinDay(t) : today(),
    zeit: t ? berlinTime(t) : '18:00',
    plattformen: (row.daten?.connections || (row.daten?.connection ? [{ ...row.daten.connection, plattform: row.daten.connection.plattform || 'instagram' }] : [])).map((c) => c.plattform).filter(Boolean),
    medienName: row.art === 'karussell' ? `${(row.daten?.media || []).length || 'Mehrere'} Dateien` : row.daten?.media?.[0]?.name || '',
    ytTitel: row.daten?.youtube?.titel || '', ytSichtbar: row.daten?.youtube?.sichtbar || 'public',
  });
  zeichne();
  dlg.showModal();
  if (!istFertig()) ladeKonten();
}

function neuerZustand(x) {
  return Object.assign({
    row: null, art: 'reel', trial: false, caption: '', datum: today(), zeit: '18:00', sofort: false,
    plattformen: gemerkt(), medienName: '', vonKanal: false,
    ytTitel: '', ytSichtbar: 'public', threadsText: '', link: null, storritoUrl: null, threadsId: crypto.randomUUID(),
    mediaId: null, datei: null, preview: null, upload: null, busy: false, msg: null, loeschen: false,
    dateien: [], vorschlag: null, capBusy: null,
    key: crypto.randomUUID(),
  }, x);
}
function gemerkt() {
  try { const a = JSON.parse(localStorage.getItem(LS_PF) || 'null'); if (Array.isArray(a) && a.length) return a.filter((x) => PF[x] && x !== 'youtube'); } catch { /* egal */ }
  return ['instagram'];
}
const mitIG = () => s?.plattformen.includes('instagram');
const mitYT = () => s?.plattformen.includes('youtube');
const mitThreads = () => s?.plattformen.includes('threads');
const mitScheduled = () => s?.plattformen.some((p) => p !== 'threads');
const nurThreads = () => mitThreads() && !mitScheduled();
const maxText = () => (nurThreads() ? MAX_THREADS : MAX);
const artName = (art, trial, pfs = []) => (art === 'text' ? 'Text' : art === 'story' ? 'Story' : art === 'karussell' ? 'Karussell' : art === 'reel' ? (trial ? 'Trial-Reel' : pfs.length && pfs.every((p) => p === 'youtube' || p === 'threads') ? 'Video' : 'Reel') : 'Beitrag');
const istFertig = () => s?.row?.status === 'published';
const istEntwurf = () => s?.row?.status === 'draft';

/* ---------- Daten für den Redaktionsplan ---------- */
/** Geplante Reels/Beiträge im Zeitraum (lo/hi als 'JJJJ-MM-TT' oder ISO). Ohne gelöschte. */
export async function ladeGeplante(client, lo, hi) {
  const c = client || sb;
  const { data, error } = await c.from('geplante_posts')
    .select('id,art,trial_reel,caption,geplant_fuer,status,permalink,fehler,storrito_id,quelle:daten->>quelle,plattformen:daten->connections')
    .gte('geplant_fuer', lo).lte('geplant_fuer', hi).order('geplant_fuer');
  if (error) return [];
  return data.filter((r) => !WEG.has(r.status));
}
/** Kurzform für den Redaktionsplan: lädt und gruppiert nach Berliner Kalendertag. */
export async function renderGeplante(client, lo, hi) {
  const m = new Map();
  for (const r of await ladeGeplante(client, lo, hi)) { const d = berlinDay(r.geplant_fuer); if (!m.has(d)) m.set(d, []); m.get(d).push(r); }
  return m;
}
/** HTML-Chips für einen Tag (Liste aus ladeGeplante). Klick öffnet den Dialog. */
/** Geplanten Eintrag auf einen anderen Termin legen, auch beim jeweiligen Dienst. Liefert {ok, reason, dienst}. */
export async function umplanen(row, tag, zeit) {
  const wann = berlinISO(tag, zeit);
  if (row.status === 'draft') {
    const { error } = await sb.from('geplante_posts').update({ geplant_fuer: wann }).eq('id', row.id);
    return error ? { ok: false, reason: error.message } : { ok: true };
  }
  if (Date.parse(wann) < Date.now() + 3 * 60e3) return { ok: false, reason: `${zeit} Uhr ist an diesem Tag schon vorbei. Bitte im Eintrag eine spätere Uhrzeit wählen.` };
  if (vonThreads(row)) return { ...(await rufe('threads-api', 'umplanen', { id: row.id, wann })), dienst: 'Threads' };
  const r = row.storrito_id ? await rufe('storrito-api', 'umplanen', { id: row.id, wann }) : await call('post_update', { id: row.id, scheduled_for: wann });
  return { ...r, dienst: row.storrito_id ? 'Storrito' : 'scheduled.so' };
}
/** Verschieben geht, solange der Beitrag noch nicht raus ist. */
const ziehbar = (r) => !r.laeuft && (r.status === 'draft' || (r.status === 'scheduled' && Date.parse(r.geplant_fuer) > Date.now() + 60e3));
export function geplanteChips(list) {
  if (!list?.length) return '';
  return `<div class="ext gp-ext">${list.map((r) => {
    const st = STATUS[r.status] || r.status || '';
    const cls = r.status === 'scheduled' ? 'geplant' : FEHLER.has(r.status) ? 'fehler' : r.status === 'draft' ? 'entwurf' : '';
    const titel = (r.caption || '').split('\n')[0].slice(0, 90);
    const pfs = Array.isArray(r.plattformen) ? r.plattformen.map((c) => c?.plattform).filter((x) => PF[x]) : [];
    const name = artName(r.art, r.trial_reel, pfs);
    return `<button type="button" class="x gp-chip ${cls}${r.laeuft ? ' laeuft' : ''}" ${ziehbar(r) ? 'draggable="true" ' : ''}data-gp="${esc(r.id)}" title="${esc(titel || name)}${pfs.length ? ' · ' + pfs.map((x) => PF[x].name).join(', ') : ''}${r.fehler ? ' · ' + esc(r.fehler) : ''}">${icon(r.art === 'story' ? 'story' : r.art === 'reel' ? 'reel' : 'bild')}<span>${name} <small>${r.laeuft ? 'wird umgeplant' : esc(st)} ${r.geplant_fuer ? berlinTime(r.geplant_fuer) : ''}</small></span>${pfs.length ? `<span class="gp-chip-apps">${pfs.map((x) => appIcon(x, 'mini')).join('')}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

/* ---------- Server ---------- */
const call = (action, payload) => rufe(FN, action, payload);
/** Edge Function aufrufen, Antwort immer als {ok, reason, …}. */
export async function rufe(fn, action, payload = {}) {
  try {
    const { data, error } = await sb.functions.invoke(fn, { body: { action, ...payload } });
    if (error) {
      let reason = error.message || 'Unbekannter Fehler';
      try { const b = await error.context?.json?.(); if (b?.reason) reason = b.reason; } catch { /* egal */ }
      return { ok: false, reason };
    }
    return data || { ok: false, reason: 'Keine Antwort vom Server' };
  } catch (e) { return { ok: false, reason: e.message || String(e) }; }
}
const ohneToken = (r) => /SCHEDULED_API_TOKEN/.test(r?.reason || '');

/** Verbundene Konten beider Dienste, einmal je Sitzung. Fehlgeschlagenes wird beim nächsten Mal neu versucht. */
export function holeKonten() {
  kontenLauf ||= Promise.all([rufe(FN, 'connections'), rufe('storrito-api', 'konten'), rufe('threads-api', 'status')]).then(([a, b, t]) => {
    if (a.ok) konten = a.connections || [];
    if (b.ok) storrito = b.konten || [];
    threadsKonto = t.ok && t.verbunden ? { id: 'threads', plattform: 'threads', name: t.name ? '@' + t.name : 'Threads' } : null;
    if (!a.ok || !b.ok) kontenLauf = null;
    return {
      scheduledFehler: a.ok ? null : ohneToken(a) ? 'Scheduled ist noch nicht verbunden. Es fehlt der API-Schlüssel in Supabase (Secret SCHEDULED_API_TOKEN).' : 'Konten konnten nicht geladen werden: ' + a.reason,
      storritoFehler: b.ok ? null : 'Storrito antwortet nicht: ' + b.reason,
      storrito, stickerJs: b.sticker_js || null,
    };
  });
  return kontenLauf;
}
async function ladeKonten() {
  const r = await holeKonten();
  if (!s) return;
  if (r.scheduledFehler) {
    s.msg = { art: 'err', text: r.scheduledFehler };
    s.keinZugang = !threadsKonto;
    konten ||= [];
    zeichne();
    return;
  }
  // Nicht verbundene Kanäle nicht vorauswählen
  if (!s.row) s.plattformen = s.plattformen.filter(kontoFuer);
  zeichne();
}

/* ---------- Upload ---------- */
async function waehleDatei(file) {
  if (!s || istFertig()) return;
  const t = TYPEN[s.art];
  if (!t.mimes.includes(file.type)) { setMsg('err', s.art === 'reel' ? 'Bitte ein Video im Format MP4 oder MOV wählen.' : 'Bitte ein Bild im Format JPG oder PNG wählen.'); return; }
  if (file.size > t.max) { setMsg('err', s.art === 'reel' ? 'Das Video ist größer als 500 MB. Bitte kleiner exportieren (z. B. 1080 × 1920, H.264).' : `Die Datei ist zu groß (höchstens ${Math.round(t.max / MB)} MB).`); return; }
  if (s.preview) URL.revokeObjectURL(s.preview);
  Object.assign(s, { datei: file, preview: URL.createObjectURL(file), mediaId: null, link: null, storritoUrl: null, medienName: file.name, msg: null });
  // Nur Threads gewählt: hochgeladen wird erst beim Planen, direkt zu Storrito
  zeichneVorschlag();
  if (!mitScheduled()) { s.upload = null; zeichneMedium(); zeichneMsg(); zeichneKnoepfe(); return; }
  try { await zuScheduled(); } catch (e) { setMsg('err', 'Hochladen fehlgeschlagen: ' + (e.message || e)); }
}

/** Karussell: Dateien prüfen, anhängen und gleich zu scheduled.so laden. */
async function dateienDazu(files) {
  if (!s || istFertig() || s.row) return;
  const t = TYPEN.karussell;
  const frei = KARUSSELL_MAX - s.dateien.length;
  if (frei <= 0) { setMsg('err', `Ein Karussell hat höchstens ${KARUSSELL_MAX} Bilder oder Videos.`); return; }
  const neu = [];
  for (const f of files) {
    if (!t.mimes.includes(f.type)) { setMsg('err', `${f.name}: Bitte nur JPG, PNG, MP4 oder MOV.`); continue; }
    const video = f.type.startsWith('video/');
    if (f.size > (video ? 500 : 30) * MB) { setMsg('err', `${f.name} ist zu groß (${video ? 'Videos bis 500 MB' : 'Bilder bis 30 MB'}).`); continue; }
    neu.push({ key: crypto.randomUUID(), datei: f, preview: URL.createObjectURL(f), video, mediaId: null, name: f.name });
  }
  if (neu.length > frei) { neu.splice(frei).forEach((d) => URL.revokeObjectURL(d.preview)); setMsg('err', `Es passen nur noch ${frei} Dateien hinein, höchstens ${KARUSSELL_MAX}.`); }
  if (!neu.length) return;
  s.dateien.push(...neu);
  zeichneMedium(); zeichneKnoepfe();
  if (mitScheduled()) { try { await karussellHochladen(); } catch (e) { setMsg('err', 'Hochladen fehlgeschlagen: ' + (e.message || e)); } }
}
/** Noch nicht hochgeladene Karussell-Dateien nacheinander zu scheduled.so laden. */
async function karussellHochladen() {
  const meins = s;
  const offen = s.dateien.filter((d) => !d.mediaId);
  if (!offen.length || s.busy) return;
  s.busy = true; s.msg = null; zeichneKnoepfe(); zeichneMsg();
  try {
    for (const [i, d] of offen.entries()) {
      const text = offen.length > 1 ? `Datei ${i + 1} von ${offen.length} wird hochgeladen …` : 'Wird hochgeladen …';
      s.upload = { p: 0, text }; zeichneFortschritt();
      d.mediaId = await hochladen(d.datei, (p, t2) => { if (s !== meins) return; s.upload = { p, text: t2 || text }; zeichneFortschritt(); });
      if (s !== meins) return;
    }
    s.upload = { p: 1, text: 'Hochgeladen' };
  } catch (e) { if (s === meins) s.upload = null; throw e; }
  finally { if (s === meins) { s.busy = false; zeichneMedium(); zeichneKnoepfe(); } }
}

/** Gewählte Datei zu scheduled.so laden (setzt s.mediaId). */
async function zuScheduled() {
  const file = s.datei;
  Object.assign(s, { upload: { p: 0, text: 'Wird hochgeladen …' }, msg: null, busy: true });
  zeichneMedium(); zeichneKnoepfe(); zeichneMsg();
  const meins = s;
  try {
    const id = await hochladen(file, (p, text) => { if (s !== meins) return; s.upload = { p, text: text || s.upload?.text }; zeichneFortschritt(); });
    if (s !== meins) return;
    s.mediaId = id;
    s.upload = { p: 1, text: 'Hochgeladen' };
  } catch (e) {
    if (s !== meins) return;
    s.upload = null;
    throw e;
  } finally {
    if (s === meins) { s.busy = false; zeichneMedium(); zeichneKnoepfe(); }
  }
}

// Video per Freigabelink: scheduled.so lädt die Datei selbst herunter (kein Upload aus dem Browser nötig)
async function nimmLink() {
  if (!s || s.busy || istFertig()) return;
  const url = $('#gp-link', dlg)?.value.trim();
  if (!url) { setMsg('err', 'Bitte einen Dropbox- oder Google-Drive-Link einfügen.'); $('#gp-link', dlg)?.focus(); return; }
  if (s.preview) URL.revokeObjectURL(s.preview);
  Object.assign(s, { datei: null, preview: null, mediaId: null, storritoUrl: null, link: url, medienName: 'Video aus dem Link', upload: null, msg: null });
  if (!mitScheduled()) { zeichneMedium(); zeichneMsg(); zeichneKnoepfe(); return; }
  Object.assign(s, { upload: { p: 0.05, text: 'Link wird geprüft …' }, busy: true });
  zeichneMedium(); zeichneKnoepfe();
  const meins = s;
  try {
    const r = await call('media_from_url', { url });
    if (!r.ok) throw new Error(r.reason);
    if (s !== meins) return;
    s.upload = { p: 0.3, text: 'scheduled.so lädt das Video …' }; zeichneFortschritt();
    // bis zu 3 Minuten auf die Verarbeitung warten
    for (let i = 0; i < 60; i++) {
      const st = await call('media_status', { media_id: r.media_id });
      if (st.ok && /fail|error|reject/i.test(st.status || '')) throw new Error('scheduled.so konnte das Video nicht laden (' + st.status + ')');
      if (st.ok && /ready|done|complete|processed|uploaded|available|active/i.test(st.status || '')) break;
      if (s !== meins) return;
      s.upload = { p: Math.min(0.95, 0.3 + i * 0.012), text: 'scheduled.so lädt das Video …' }; zeichneFortschritt();
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    if (s !== meins) return;
    const mb = r.size_bytes ? ` (${Math.round(r.size_bytes / MB)} MB)` : '';
    Object.assign(s, { mediaId: r.media_id, medienName: (r.filename || 'Video') + mb, upload: { p: 1, text: 'Übernommen' } });
  } catch (e) {
    if (s !== meins) return;
    s.upload = null; s.link = null; s.medienName = '';
    setMsg('err', 'Link konnte nicht übernommen werden: ' + (e.message || e));
  } finally {
    if (s === meins) { s.busy = false; zeichneMedium(); zeichneKnoepfe(); }
  }
}

async function hochladen(file, onP) {
  const c = await call('media_create', { filename: file.name, mime_type: file.type, size_bytes: file.size });
  if (!c.ok) throw new Error(c.reason);
  try {
    // Direkt in den Speicher von scheduled.so. Nur Content-Type schicken, sonst lehnt der Link ab.
    await xhr('PUT', c.upload_url, file, { 'Content-Type': file.type }, (p) => onP(p * 0.98));
  } catch (e) {
    if (e.status !== 0) throw e;
    // Status 0 = Browser blockiert (CORS) oder Netz weg: Umweg über Supabase Storage + source_url
    onP(0, 'Wird über Supabase hochgeladen …');
    const path = await inStorage(file, (p) => onP(p * 0.9));
    onP(0.95, 'scheduled.so holt die Datei ab …');
    const r = await call('media_from_storage', { path, filename: file.name });
    if (!r.ok) throw new Error(r.reason);
    return r.media_id;
  }
  const st = await call('media_status', { media_id: c.media_id });
  if (st.ok && /fail|error|reject/i.test(st.status || '')) throw new Error('scheduled.so hat die Datei nicht angenommen (' + st.status + ')');
  return c.media_id;
}

/** Datei zu Storrito laden, liefert das Medium für storrito-api. Blockiert der Browser den Weg, geht es über Supabase. */
export async function zuStorrito(file, onP) {
  const r = await rufe('storrito-api', 'hochladen', { mime: file.type, groesse: file.size });
  if (!r.ok) throw new Error(r.reason);
  const video = file.type.startsWith('video/');
  try { await xhr('PUT', r.upload_url, file, { 'Content-Type': file.type }, onP); return { url: r.url, video, name: file.name }; } catch (e) {
    if (e.status !== 0) throw e;
    return { pfad: await inStorage(file, onP), video, name: file.name };
  }
}

function xhr(method, url, body, headers, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve(x.responseText) : reject(Object.assign(new Error(`HTTP ${x.status}`), { status: x.status })));
    x.onerror = () => reject(Object.assign(new Error('Netzwerkfehler'), { status: 0 }));
    x.send(body);
  });
}

async function inStorage(file, onP) {
  const sauber = file.name.normalize('NFKD').replace(/[^\w.-]+/g, '-').slice(-80);
  const path = `${today()}/${crypto.randomUUID()}-${sauber}`;
  const base = sb.storage?.url;
  const apikey = sb.storage?.headers?.apikey;
  const { data: { session } } = await sb.auth.getSession();
  if (base && apikey && session?.access_token) {
    await xhr('POST', `${base}/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, file,
      { Authorization: `Bearer ${session.access_token}`, apikey, 'Content-Type': file.type, 'x-upsert': 'false' }, onP);
  } else {
    const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
  }
  return path;
}

/* ---------- Absenden ---------- */
async function absenden(modus) { // 'entwurf' | 'planen' | 'retry'
  if (!s || s.busy) return;
  const caption = s.caption;
  if (caption.length > maxText()) return setMsg('err', `Der Text ist ${caption.length - maxText()} Zeichen zu lang.`);
  const neu = !s.row;
  const conns = s.plattformen.filter((p) => p !== 'threads').map((p) => { const k = kontoFuer(p); return k ? { id: k.id, label: k.label || k.name, plattform: p } : null; }).filter(Boolean);
  const karussell = s.art === 'karussell';
  if (neu && !conns.length && !mitThreads()) return setMsg('err', 'Bitte oben mindestens eine Plattform wählen.');
  if (neu && conns.length && !karussell && !s.mediaId && !s.datei && !s.link) return setMsg('err', s.art === 'reel' ? 'Bitte zuerst ein Video wählen.' : 'Bitte zuerst ein Bild wählen.');
  if (neu && modus === 'entwurf' && mitThreads()) return setMsg('err', 'Threads kennt keine Entwürfe. Bitte Threads abwählen oder gleich planen.');
  if (neu && nurThreads() && !caption.trim()) return setMsg('err', 'Bitte einen Text für Threads schreiben.');
  if (neu && karussell && conns.length && s.dateien.length < 2) return setMsg('err', 'Ein Karussell braucht mindestens 2 Bilder oder Videos.');
  if (mitYT() && modus === 'planen' && !s.ytTitel.trim()) { setMsg('err', 'Bitte einen Titel für YouTube eintragen.'); $('#gp-yt-titel', dlg)?.focus(); return; }
  const threadsText = (s.threadsText.trim() || caption).trim();
  if (neu && mitThreads() && threadsText.length > MAX_THREADS) { setMsg('err', `Threads erlaubt höchstens ${MAX_THREADS} Zeichen. Bitte unten einen kürzeren Text für Threads eintragen.`); return; }
  let when = null;
  if (modus === 'planen' && !s.sofort) {
    if (!s.datum || !s.zeit) return setMsg('err', 'Bitte Datum und Uhrzeit wählen.');
    when = berlinISO(s.datum, s.zeit);
    if (Date.parse(when) < Date.now() + 3 * 60e3) return setMsg('err', 'Der Zeitpunkt muss mindestens 3 Minuten in der Zukunft liegen. Für sofort nehmt „Sofort posten“.');
  }
  const wunsch = s.datum && s.zeit ? berlinISO(s.datum, s.zeit) : null;
  try {
    if (neu && karussell && conns.length) { await karussellHochladen(); if (s.dateien.some((d) => !d.mediaId)) throw new Error('Nicht alle Dateien sind hochgeladen. Bitte noch einmal versuchen.'); }
    else if (neu && conns.length && !s.mediaId && s.datei) await zuScheduled();
    if (neu && !karussell && conns.length && !s.mediaId) throw new Error('Bitte den Link noch einmal mit „Übernehmen“ bestätigen.');
  } catch (e) { setMsg('err', e.message || String(e)); return; }
  s.busy = true; s.msg = null; zeichneKnoepfe(modus); zeichneMsg();
  const pfs = [...s.plattformen];
  let teil = false; // scheduled.so ist durch, Threads noch nicht
  try {
    let r = { ok: true };
    if (modus === 'retry') {
      r = await call('post_retry', { id: s.row.id });
    } else if (neu) {
      if (conns.length) {
      const base = {
        art: s.art, trial_reel: s.art === 'reel' && s.trial && mitIG(), caption, connections: conns,
        ...(karussell
          ? { media_ids: s.dateien.map((d) => d.mediaId), media: s.dateien.map((d) => ({ id: d.mediaId, name: d.name, type: d.datei.type })) }
          : { media_ids: [s.mediaId], media: [{ id: s.mediaId, name: s.medienName, type: s.datei?.type || '' }] }),
        ...(mitYT() ? { video_title: s.ytTitel.trim(), visibility: s.ytSichtbar } : {}),
      };
      if (modus === 'entwurf') Object.assign(base, { draft: true, scheduled_for: wunsch });
      else if (s.sofort) base.publish_now = true;
      else base.scheduled_for = when;
      if (modus === 'planen') {
        const dry = await call('post_create', { ...base, dry_run: true });
        if (!dry.ok) throw new Error(dry.reason);
        if (dry.valid === false) throw new Error(dry.reason || 'scheduled.so lehnt den Beitrag ab' + (dry.code ? ` (${dry.code})` : ''));
      }
      r = await call('post_create', { ...base, idempotency_key: s.key });
      if (!r.ok) { s.key = crypto.randomUUID(); throw new Error(r.reason + (r.code ? ` (${r.code})` : '')); }
      }
      if (mitThreads()) {
        teil = conns.length > 0;
        // Threads bekommt nur den Text, direkt über die eigene Threads-App
        const th = await rufe('threads-api', 'planen', { id: s.threadsId, ...(s.sofort ? { sofort: true } : { wann: when }), text: threadsText });
        if (!th.ok) throw new Error(th.reason);
        r = r.row ? r : th;
      }
    } else {
      const upd = { id: s.row.id, caption, trial_reel: s.art === 'reel' && mitIG() ? s.trial : undefined, ...(mitYT() ? { video_title: s.ytTitel.trim(), visibility: s.ytSichtbar } : {}) };
      if (s.mediaId) Object.assign(upd, { media_ids: [s.mediaId], media: [{ id: s.mediaId, name: s.medienName, type: s.datei?.type || '' }] });
      if (modus === 'planen') { if (s.sofort) upd.publish_now = true; else upd.scheduled_for = when; }
      r = await call('post_update', upd);
    }
    if (!r.ok) throw new Error(r.reason + (r.code ? ` (${r.code})` : ''));
    if (modus === 'entwurf' && !neu) {
      // Entwurf bleibt Entwurf; gewünschten Tag lokal merken
      if (wunsch) await sb.from('geplante_posts').update({ geplant_fuer: wunsch }).eq('id', s.row.id);
    }
    const name = (nurThreads() ? 'Threads-Beitrag' : artName(s.art, s.trial && mitIG(), pfs)) + (pfs.length > 1 ? ` (${pfs.map((p) => PF[p]?.name).join(', ')})` : '');
    const row = r.row || s.row;
    const sofort = s.sofort;
    s.busy = false;
    dlg.close();
    if (modus === 'retry') toast(`${name} wird noch einmal versucht`);
    else if (modus === 'entwurf') toast(`${name} als Entwurf gespeichert`);
    else if (sofort || row?.status === 'published') toast(`${name} wird jetzt gepostet`);
    else toast(`${name} ist geplant für ${row?.geplant_fuer ? `${dmy(berlinDay(row.geplant_fuer))}, ${berlinTime(row.geplant_fuer)} Uhr` : 'den gewählten Zeitpunkt'}`);
    window.dispatchEvent(new CustomEvent('geplant:geaendert'));
  } catch (e) {
    if (!s) return;
    s.busy = false;
    if (teil) {
      // Der erste Teil steht schon: nur Threads bleibt zum erneuten Versuch gewählt
      s.plattformen = ['threads']; s.vonKanal = true;
      if (s.caption.length > MAX_THREADS) s.caption = threadsText;
      zeichne();
      setMsg('err', `${pfs.filter((p) => p !== 'threads').map((p) => PF[p].name).join(', ')} ist geplant. Nur Threads hat nicht geklappt: ${e.message || e}`);
      window.dispatchEvent(new CustomEvent('geplant:geaendert'));
      return;
    }
    setMsg('err', e.message || String(e));
    zeichneKnoepfe();
  }
}

async function loeschen() {
  if (!s?.row || s.busy) return;
  if (!s.loeschen) { s.loeschen = true; zeichneKnoepfe(); return; }
  s.busy = true; zeichneKnoepfe('loeschen');
  const r = await call('post_delete', { id: s.row.id });
  if (!s) return;
  s.busy = false;
  if (!r.ok) { s.loeschen = false; setMsg('err', 'Löschen fehlgeschlagen: ' + r.reason); zeichneKnoepfe(); return; }
  dlg.close();
  toast('Gelöscht');
  window.dispatchEvent(new CustomEvent('geplant:geaendert'));
}

/* ---------- Ereignisse ---------- */
function onClick(e) {
  const b = e.target.closest('button, [data-act]');
  if (!b || !s) return;
  if (b.dataset.art && !s.row && !s.busy) {
    const wahl = b.dataset.art, art = wahl === 'trial' ? 'reel' : wahl;
    s.msg = null; zeichneMsg();
    if (art === s.art) { s.trial = wahl === 'trial'; zeichneArt(); zeichneTrial(); return; }
    s.art = art; s.trial = wahl === 'trial';
    if (s.art !== 'reel') s.plattformen = s.plattformen.filter((p) => p !== 'youtube');
    if (s.preview) URL.revokeObjectURL(s.preview);
    s.dateien.forEach((d) => URL.revokeObjectURL(d.preview));
    Object.assign(s, { mediaId: null, datei: null, preview: null, upload: null, medienName: '', link: null, storritoUrl: null, dateien: [], vorschlag: null });
    zeichne();
    return;
  }
  if (b.dataset.pf && !s.row && !s.busy) {
    const p = b.dataset.pf;
    s.plattformen = s.plattformen.includes(p) ? s.plattformen.filter((x) => x !== p) : Object.keys(PF).filter((x) => x === p || s.plattformen.includes(x));
    if (!s.vonKanal) localStorage.setItem(LS_PF, JSON.stringify(s.plattformen));
    if (!mitIG()) s.trial = false;
    s.msg = null; zeichneMsg();
    zeichnePlattformen(); zeichneNurText(); zeichneArt(); zeichneTrial(); zeichneExtra(); zeichneZaehler(); zeichneKnoepfe();
    return;
  }
  if (b.dataset.wann) { s.sofort = b.dataset.wann === 'sofort'; zeichneWann(); zeichneKnoepfe(); return; }
  const act = b.dataset.act;
  if (act === 'abbrechen') { if (!s.busy) dlg.close(); }
  else if (act === 'datei') $('#gp-file', dlg)?.click();
  else if (act === 'link') nimmLink();
  else if (act === 'entwurf') absenden('entwurf');
  else if (act === 'planen') absenden('planen');
  else if (act === 'retry') absenden('retry');
  else if (act === 'loeschen') loeschen();
  else if (act === 'nicht-loeschen') { s.loeschen = false; zeichneKnoepfe(); }
  else if (act === 'weg' && !s.busy) {
    const d = s.dateien.find((x) => x.key === b.dataset.key);
    if (d) { URL.revokeObjectURL(d.preview); s.dateien = s.dateien.filter((x) => x !== d); zeichneMedium(); zeichneKnoepfe(); }
  }
  else if (act === 'caption') vorschlagHolen();
  else if (act === 'vorschlag-ok' && s.vorschlag) {
    s.caption = s.vorschlag.slice(0, MAX); s.vorschlag = null;
    const ta = $('#gp-caption', dlg); if (ta) ta.value = s.caption;
    zeichneZaehler(); zeichneVorschlag();
  }
  else if (act === 'vorschlag-weg') { s.vorschlag = null; zeichneVorschlag(); }
}
function onInput(e) {
  if (!s) return;
  if (e.target.id === 'gp-caption') { s.caption = e.target.value; zeichneZaehler(); }
  else if (e.target.id === 'gp-yt-titel') s.ytTitel = e.target.value;
  else if (e.target.id === 'gp-th-text') { s.threadsText = e.target.value; const z = $('#gp-th-n', dlg); z.textContent = `${s.threadsText.length} / ${MAX_THREADS}`; }
}
function onChange(e) {
  if (!s) return;
  const t = e.target;
  if (t.id === 'gp-trial') s.trial = t.checked;
  else if (t.id === 'gp-yt-sicht') s.ytSichtbar = t.value;
  else if (t.id === 'gp-datum') s.datum = t.value;
  else if (t.id === 'gp-zeit') s.zeit = t.value;
  else if (t.id === 'gp-file' && t.files?.length) { if (s.art === 'karussell') dateienDazu([...t.files]); else waehleDatei(t.files[0]); t.value = ''; }
}
function setMsg(art, text) { if (!s) return; s.msg = { art, text }; zeichneMsg(); }

/* ---------- Zeichnen ---------- */
function zeichne() {
  if (!s) return;
  const r = s.row;
  const fertig = istFertig();
  const titel = !r ? (s.vonKanal && s.plattformen.length === 1 ? `Für ${PF[s.plattformen[0]].name} planen` : 'Beitrag planen') : fertig ? 'Gepostet' : istEntwurf() ? 'Entwurf bearbeiten' : 'Geplanten Beitrag bearbeiten';
  dlg.innerHTML = `
  <form method="dialog" class="gp-form" novalidate>
    <header class="gp-h">
      <h2 id="gp-title">${titel}</h2>
      ${r ? `<span class="chip gp-st ${FEHLER.has(r.status) ? 'fehler' : ''}">${esc(STATUS[r.status] || r.status)}</span>` : ''}
      <span class="spacer"></span>
      <button type="button" class="btn ghost icon" data-act="abbrechen" aria-label="Schließen">${icon('x')}</button>
    </header>
    <div class="gp-body">
      <div id="gp-msg" aria-live="polite"></div>
      ${r?.fehler ? `<div class="note gp-fehler">${icon('info')}<span><b>Fehler bei scheduled.so:</b> ${esc(r.fehler)}</span></div>` : ''}
      ${fertig ? (() => {
        const links = (r.daten?.post?.published_urls || []).filter((u) => u?.url && !u.removed_at);
        return `<p class="gp-fertig">${links.length ? links.map((u) => `<a href="${esc(u.url)}" target="_blank" rel="noopener">Auf ${esc(PF_NAME[u.platform] || u.platform || 'der Plattform')} ansehen ${icon('ext')}</a>`).join('')
          : r.permalink ? `<a href="${esc(r.permalink)}" target="_blank" rel="noopener">Beitrag ansehen ${icon('ext')}</a>` : 'Der Link zum Beitrag kommt, sobald scheduled.so ihn meldet.'}</p>`;
      })() : ''}

      <div class="gp-row gp-voll">
        <span class="gp-l" id="gp-pf-l">Posten auf</span>
        <div id="gp-pf"></div>
      </div>

      <div class="gp-row" id="gp-art-row">
        <span class="gp-l" id="gp-art-l">Art</span>
        <div id="gp-art"></div>
      </div>

      <div id="gp-trial-box"></div>

      <div class="gp-row gp-top" id="gp-medium-row">
        <span class="gp-l">${s.art === 'reel' ? 'Video' : s.art === 'karussell' ? 'Dateien' : 'Bild'}</span>
        <div id="gp-medium"></div>
      </div>

      <div class="gp-row gp-top">
        <label class="gp-l" for="gp-caption">Text</label>
        <div class="gp-cap">
          <textarea id="gp-caption" class="input" rows="5" maxlength="${MAX + 500}" aria-describedby="gp-count" placeholder="Caption mit Hashtags" ${fertig ? 'readonly' : ''}>${esc(s.caption)}</textarea>
          <div class="gp-cap-fuss"><div id="gp-ki"></div><div class="gp-count num" id="gp-count" aria-live="polite"></div></div>
          <div id="gp-vorschlag" aria-live="polite"></div>
        </div>
      </div>
      <div id="gp-extra"></div>

      ${fertig ? '' : `
      <div class="gp-row gp-top">
        <span class="gp-l" id="gp-wann-l">Wann</span>
        <div id="gp-wann"></div>
      </div>`}
    </div>
    <footer class="gp-f" id="gp-f"></footer>
  </form>`;
  zeichneMsg(); zeichnePlattformen(); zeichneNurText(); zeichneArt(); zeichneTrial(); zeichneMedium(); zeichneExtra(); zeichneZaehler(); zeichneVorschlag(); zeichneWann(); zeichneKnoepfe();
}

/** Nur Threads gewählt: dann gibt es nur Text, ohne Art und ohne Datei. */
function zeichneNurText() {
  if (!s) return;
  const nur = nurThreads() && !s.row;
  ['#gp-art-row', '#gp-medium-row', '#gp-trial-box'].forEach((id) => { const el = $(id, dlg); if (el) el.hidden = nur; });
  const ta = $('#gp-caption', dlg); if (ta) ta.placeholder = nur ? 'Text für Threads, höchstens 500 Zeichen' : 'Caption mit Hashtags';
}

/** Art: Reel/Video, Trial-Reel (nur mit Instagram), Bild, Karussell. */
function zeichneArt() {
  const box = $('#gp-art', dlg); if (!box || !s) return;
  const fix = !!s.row;
  const an = (a) => (a === 'trial' ? s.art === 'reel' && s.trial : a === 'reel' ? s.art === 'reel' && !s.trial : s.art === a);
  const arten = ARTEN.filter(([a]) => (a !== 'trial' || mitIG() || an(a)) && (!fix || an(a) || (a === 'reel' && s.art === 'reel')));
  box.innerHTML = `<div class="seg gp-arten" role="group" aria-labelledby="gp-art-l">${arten.map(([a, l, i]) =>
    `<button type="button" data-art="${a}" aria-pressed="${an(a)}" ${fix && a !== 'trial' ? 'disabled' : ''}>${icon(i)}${l}</button>`).join('')}</div>`;
}

/** Knopf „Caption vorschlagen“, sobald ein Video aus dem Rechner gewählt ist. */
function zeichneVorschlag() {
  const ki = $('#gp-ki', dlg), box = $('#gp-vorschlag', dlg); if (!ki || !box || !s) return;
  const video = s.art === 'reel' && s.datei?.type?.startsWith('video/');
  ki.innerHTML = video && !istFertig() ? `<button type="button" class="btn ghost gp-ki" data-act="caption" ${s.capBusy ? 'disabled aria-busy="true"' : ''}>${icon('spark')}${s.capBusy || 'Caption aus dem Video vorschlagen'}</button>` : '';
  box.innerHTML = s.vorschlag ? `<div class="gp-vor"><div class="gp-vor-k"><b>Vorschlag</b><span>aus dem gesprochenen Text im Video</span></div>
    <p>${esc(s.vorschlag)}</p>
    <div class="gp-vor-f"><button type="button" class="btn primary" data-act="vorschlag-ok">${s.caption.trim() ? 'Text oben ersetzen' : 'Übernehmen'}</button><button type="button" class="btn ghost" data-act="vorschlag-weg">Verwerfen</button></div></div>` : '';
}
async function vorschlagHolen() {
  if (!s?.datei || s.capBusy) return;
  const meins = s;
  s.capBusy = 'Hört zu …'; zeichneVorschlag();
  const r = await captionVorschlag(sb, s.datei, s.plattformen, (t) => { if (s === meins) { s.capBusy = t; zeichneVorschlag(); } });
  if (s !== meins) return;
  s.capBusy = null;
  if (!r.ok) { zeichneVorschlag(); setMsg('err', r.reason); return; }
  if (!s.caption.trim()) {
    s.caption = r.caption.slice(0, MAX);
    const ta = $('#gp-caption', dlg); if (ta) ta.value = s.caption;
    zeichneZaehler(); zeichneVorschlag();
    toast('Caption vorgeschlagen. Bitte gegenlesen.');
  } else { s.vorschlag = r.caption; zeichneVorschlag(); }
}

/** Zusatzfelder: Titel und Sichtbarkeit für YouTube, eigener kurzer Text für Threads. */
function zeichneExtra() {
  const box = $('#gp-extra', dlg); if (!box || !s) return;
  const fest = istFertig() ? 'disabled' : '';
  box.innerHTML = `${mitYT() ? `<div class="gp-row gp-top"><label class="gp-l" for="gp-yt-titel">YouTube</label><div class="gp-felder">
      <input class="input" id="gp-yt-titel" maxlength="100" value="${esc(s.ytTitel)}" placeholder="Titel des Videos" ${fest}>
      <label class="sr" for="gp-yt-sicht">Sichtbarkeit</label>
      <select class="select" id="gp-yt-sicht" ${fest}>${[['public', 'Öffentlich'], ['unlisted', 'Nicht gelistet'], ['private', 'Privat']].map(([k, l]) => `<option value="${k}"${s.ytSichtbar === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <span class="gp-hint">Der Text oben wird zur Beschreibung.</span></div></div>` : ''}
    ${mitThreads() && !s.row ? `<div class="gp-row gp-top"><label class="gp-l" for="gp-th-text">Threads</label><div class="gp-cap">
      ${nurThreads() ? '' : `<textarea class="input gp-kurz" id="gp-th-text" rows="3" maxlength="${MAX_THREADS}" placeholder="Eigener Text für Threads. Leer lassen, dann gilt der Text oben.">${esc(s.threadsText)}</textarea><div class="gp-count num" id="gp-th-n">${s.threadsText.length} / ${MAX_THREADS}</div>`}
      <span class="gp-hint">Threads bekommt nur den Text, ohne Bild oder Video. Nach dem Planen lässt er sich noch verschieben oder löschen.</span></div></div>` : ''}`.trim(); // leer = ausgeblendet, sonst entsteht eine Lücke
}

function zeichnePlattformen() {
  const box = $('#gp-pf', dlg); if (!box || !s) return;
  const fix = !!s.row;
  const geladen = !!konten || !!s.keinZugang;
  const liste = Object.keys(PF).filter((p) => p !== 'youtube' || s.plattformen.includes(p));
  box.innerHTML = `<div class="gp-pf" role="group" aria-labelledby="gp-pf-l" style="--n:${liste.length}">${liste.map((p) => {
    const k = kontoFuer(p);
    const an = s.plattformen.includes(p);
    const fehlt = geladen && !k;
    const nurVideo = p === 'youtube' && s.art !== 'reel';
    const aus = fix || !geladen || fehlt || nurVideo;
    const unter = fehlt ? 'nicht verbunden' : nurVideo ? 'nur Videos' : p === 'threads' ? 'nur Text' : k ? handle(k) : '';
    return `<button type="button" class="gp-pfb ${an && !fehlt ? 'an' : ''}" data-pf="${p}" aria-pressed="${an && !fehlt}" ${aus ? 'disabled' : ''} title="${esc(fehlt ? (p === 'threads' ? 'Threads ist noch nicht verbunden. Ein Admin verbindet es auf der Seite Threads.' : `${PF[p].name} ist bei scheduled.so nicht verbunden`) : PF[p].name)}">
      <span class="gp-pfi">${appIcon(p)}<span class="gp-haken" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3 4.7-5"/></svg></span></span><b>${PF[p].name}</b><small>${esc(unter || '\u00a0')}</small></button>`;
  }).join('')}</div>`;
}

function zeichneTrial() {
  const box = $('#gp-trial-box', dlg); if (!box || !s) return;
  if (s.art !== 'reel' || !s.trial || !mitIG()) { box.innerHTML = ''; return; }
  const andere = s.plattformen.filter((p) => p !== 'instagram');
  box.innerHTML = `<div class="gp-row"><span class="gp-l"></span><p class="gp-hint gp-trial-h">Trial-Reel: Instagram zeigt es zuerst nur Nicht-Followern. Ob es danach alle sehen, entscheidet ihr in der Instagram-App.${andere.length ? ` Auf ${andere.map((p) => PF[p].name).join(', ')} erscheint es als normales Video.` : ''}</p></div>`;
}

function zeichneMedium() {
  const box = $('#gp-medium', dlg); if (!box || !s) return;
  const t = TYPEN[s.art];
  const fertig = istFertig();
  if (s.art === 'karussell') {
    if (s.row) {
      const m = medienVon(s.row);
      box.innerHTML = m.length ? `<ol class="gp-kar">${m.map((a, i) => `<li>${a.type === 'video' ? `<video src="${esc(a.url)}#t=0.5" muted playsinline preload="metadata" controls></video>` : `<img src="${esc(a.url)}" alt="Bild ${i + 1}">`}<span class="gp-kar-n num">${i + 1}</span></li>`).join('')}</ol>`
        : `<div class="gp-vorhanden">${icon('bild')}<span>${esc(s.medienName)} sind bei scheduled.so hinterlegt</span></div>`;
      return;
    }
    const voll = s.dateien.length >= KARUSSELL_MAX;
    box.innerHTML = `${s.dateien.length ? `<ol class="gp-kar">${s.dateien.map((d, i) => `<li>
        ${d.video ? `<video src="${esc(d.preview)}" muted playsinline preload="metadata"></video>` : `<img src="${esc(d.preview)}" alt="">`}
        <span class="gp-kar-n num">${i + 1}</span>${d.mediaId ? '' : '<span class="gp-kar-w" aria-label="noch nicht hochgeladen"></span>'}
        <button type="button" class="gp-kar-x" data-act="weg" data-key="${esc(d.key)}" aria-label="${esc(d.name)} entfernen" ${s.busy ? 'disabled' : ''}>${icon('x')}</button></li>`).join('')}</ol>` : ''}
      <div class="gp-drop ${s.dateien.length ? 'klein' : ''}">
        <input type="file" id="gp-file" accept="${t.accept}" class="sr" tabindex="-1" aria-hidden="true" multiple>
        <button type="button" class="btn" data-act="datei" ${s.busy || s.keinZugang || voll ? 'disabled' : ''}>${icon('upload')}${s.dateien.length ? 'Weitere hinzufügen' : 'Bilder oder Videos wählen'}</button>
        <span class="gp-hint">${s.dateien.length ? `${s.dateien.length} von höchstens ${KARUSSELL_MAX}. ` : 'oder hierher ziehen. '}${t.hint}</span>
      </div>
      <div id="gp-prog"></div>`;
    zeichneFortschritt();
    return;
  }
  let inhalt;
  if (s.preview) {
    inhalt = s.art === 'reel'
      ? `<video class="gp-pv" src="${esc(s.preview)}" muted playsinline controls preload="metadata"></video>`
      : `<img class="gp-pv" src="${esc(s.preview)}" alt="Vorschau">`;
  } else if (s.row && medienVon(s.row).length) {
    // Gespeicherten Eintrag mit Video oder Bild direkt zeigen
    inhalt = `<div class="gp-medien">${medienVon(s.row).map((a) => a.type === 'video'
      ? `<video class="gp-pv" src="${esc(a.url)}" controls playsinline preload="metadata" data-ersatz="reel"></video>`
      : `<img class="gp-pv" src="${esc(a.url)}" alt="Bild des Beitrags" data-ersatz="bild">`).join('')}</div>`;
  } else if (s.row || s.mediaId || s.link) {
    inhalt = `<div class="gp-vorhanden">${icon(s.art === 'reel' ? 'reel' : 'bild')}<span>${esc(s.medienName || (s.art === 'reel' ? 'Video' : 'Bild'))}${s.row || s.mediaId ? ' ist bei scheduled.so hinterlegt' : ''}</span></div>`;
  } else inhalt = '';
  box.innerHTML = `
    ${inhalt}
    ${fertig ? '' : `
    <div class="gp-drop ${s.preview || s.row ? 'klein' : ''}">
      <input type="file" id="gp-file" accept="${t.accept}" class="sr" tabindex="-1" aria-hidden="true">
      <button type="button" class="btn" data-act="datei" ${s.busy || s.keinZugang ? 'disabled' : ''}>${icon('upload')}${s.preview || s.row ? 'Andere Datei wählen' : (s.art === 'reel' ? 'Video wählen' : 'Bild wählen')}</button>
      <span class="gp-hint">${s.preview || s.row ? '' : 'oder hierher ziehen. '}${t.hint}</span>
    </div>
    ${s.art === 'reel' ? `<div class="gp-link">
      <label class="sr" for="gp-link">Link zum Video</label>
      <input class="input" id="gp-link" type="url" inputmode="url" placeholder="oder Dropbox- / Google-Drive-Link einfügen" autocomplete="off" ${s.busy || s.keinZugang ? 'disabled' : ''}>
      <button type="button" class="btn" data-act="link" ${s.busy || s.keinZugang ? 'disabled' : ''}>Übernehmen</button>
    </div>` : ''}
    <div id="gp-prog"></div>`}`;
  zeichneFortschritt();
}

function zeichneFortschritt() {
  const box = $('#gp-prog', dlg); if (!box || !s) return;
  if (!s.upload) { box.innerHTML = ''; return; }
  const pct = Math.round((s.upload.p || 0) * 100);
  const fertig = s.mediaId && !s.busy;
  box.innerHTML = `<div class="gp-prog ${fertig ? 'ok' : ''}">
    <div class="gp-bar" role="progressbar" aria-label="Upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
    <span class="num">${fertig ? 'Hochgeladen' : `${esc(s.upload.text || '')} ${pct} %`}</span></div>`;
}

function zeichneZaehler() {
  const el = $('#gp-count', dlg); if (!el || !s) return;
  const n = s.caption.length, MAX = maxText();
  el.textContent = `${n.toLocaleString('de-DE')} / ${MAX.toLocaleString('de-DE')}`;
  el.classList.toggle('over', n > MAX);
  el.classList.toggle('nah', n > MAX - 100 && n <= MAX);
}

function zeichneWann() {
  const box = $('#gp-wann', dlg); if (!box || !s) return;
  box.className = 'gp-wann';
  box.innerHTML = `
    <div class="seg" role="group" aria-labelledby="gp-wann-l">
      <button type="button" data-wann="zeit" aria-pressed="${!s.sofort}">Zeitpunkt</button>
      <button type="button" data-wann="sofort" aria-pressed="${s.sofort}">Sofort posten</button>
    </div>
    ${s.sofort ? '<p class="gp-hint">Geht direkt nach dem Klick auf „Jetzt posten“ raus.</p>' : `
    <div class="gp-when">
      <label class="sr" for="gp-datum">Datum</label>
      <input type="date" class="input num" id="gp-datum" value="${esc(s.datum)}" min="${today()}">
      <label class="sr" for="gp-zeit">Uhrzeit</label>
      <input type="time" class="input num" id="gp-zeit" value="${esc(s.zeit)}" step="300">
      <span class="gp-hint">Uhrzeit in Deutschland</span>
    </div>`}`;
}

function zeichneMsg() {
  const box = $('#gp-msg', dlg); if (!box || !s) return;
  box.innerHTML = s.msg ? `<div class="note gp-note ${s.msg.art === 'err' ? 'err' : ''}">${icon('info')}<span>${esc(s.msg.text)}</span></div>` : '';
  if (s.msg) box.scrollIntoView({ block: 'nearest' });
}

function zeichneKnoepfe(laeuft) {
  const f = $('#gp-f', dlg); if (!f || !s) return;
  const r = s.row;
  const aus = s.busy || s.keinZugang ? 'disabled' : '';
  const warte = (k, text, normal) => (s.busy && laeuft === k ? text : normal);
  if (istFertig()) { f.innerHTML = '<span class="spacer"></span><button type="button" class="btn" data-act="abbrechen">Schließen</button>'; return; }
  const loesch = r ? (s.loeschen
    ? `<span class="gp-confirm">Wirklich löschen? Das lässt sich nicht rückgängig machen.</span>
       <button type="button" class="btn gp-danger" data-act="loeschen" ${s.busy ? 'disabled' : ''}>${warte('loeschen', 'Wird gelöscht …', 'Ja, löschen')}</button>
       <button type="button" class="btn ghost" data-act="nicht-loeschen" ${s.busy ? 'disabled' : ''}>Nein</button>`
    : `<button type="button" class="btn ghost gp-danger-text" data-act="loeschen" ${s.busy ? 'disabled' : ''}>Löschen</button>`) : '';
  const retry = r && FEHLER.has(r.status) ? `<button type="button" class="btn" data-act="retry" ${aus}>${warte('retry', 'Wird versucht …', 'Erneut versuchen')}</button>` : '';
  const entwurf = (!r && !nurThreads()) || istEntwurf() ? `<button type="button" class="btn" data-act="entwurf" ${aus}>${warte('entwurf', 'Wird gespeichert …', 'Als Entwurf speichern')}</button>` : '';
  const planLabel = s.sofort ? 'Jetzt posten' : r && !istEntwurf() ? 'Änderungen speichern' : 'Planen';
  f.innerHTML = `${loesch}<span class="spacer"></span>
    ${s.loeschen ? '' : `<button type="button" class="btn ghost" data-act="abbrechen" ${s.busy ? 'disabled' : ''}>Abbrechen</button>${retry}${entwurf}
    <button type="button" class="btn primary" data-act="planen" ${aus}>${warte('planen', s.sofort ? 'Wird gepostet …' : 'Wird geplant …', planLabel)}</button>`}`;
}

/* ---------- Helfer ---------- */
/** Vorschlag: 18 Uhr, heute aber nie in der Vergangenheit (mindestens 10 Minuten voraus, auf 5 Minuten gerundet). */
export function startZeit(d) {
  if (d !== today()) return '18:00';
  const [h, m] = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
  const min = Math.max(18 * 60, Math.ceil((h * 60 + m + 10) / 5) * 5);
  if (min >= 24 * 60) return '23:55';
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** 'JJJJ-MM-TT' + 'HH:MM' in Berliner Zeit → ISO mit Offset, z. B. 2026-11-20T09:00:00+01:00 */
export function berlinISO(d, t) {
  const [y, m, dd] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, dd, h, mi);
  const off = offsetMin(guess - offsetMin(guess) * 60e3);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${d}T${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}
function offsetMin(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(ms).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60e3) * 60e3) / 60e3);
}

function sprite() {
  if (document.getElementById('i-reel')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">
    <symbol id="i-reel" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 8h18M8 3l3 5M14 3l3 5M10 12v5l4.5-2.5z"/></symbol>
    <symbol id="i-bild" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/></symbol>
    <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></symbol>
    <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>
  </svg>`;
  document.body.appendChild(wrap.firstElementChild);
}

