// Instagram-Storys mit Stickern über Storrito planen (Edge Function "storrito-api").
// Die Vorschau zeichnet Storritos eigenes Sticker-Skript in einem abgeschotteten Rahmen (iframe ohne Zugriff auf die App).
// Auch der Detail-Dialog für alles, was über Storrito läuft (Storys und Threads-Beiträge), liegt hier.
import { $, esc, icon, toast, today, addDays, berlinDay, berlinTime, dmy } from './util.js';
import { appIcon, berlinISO, holeKonten, rufe, umplanen, zuStorrito, STATUS, FEHLER } from './planen.js';

const MB = 1024 * 1024;
const POS = { oben: 'Oben', mitte: 'Mitte', unten: 'Unten' };
const F = {
  pille: [['default', 'Weiß'], ['gray', 'Milchglas'], ['rainbow', 'Regenbogen']],
  link: [['default', 'Weiß'], ['gray', 'Milchglas'], ['black', 'Schwarz'], ['rainbow', 'Regenbogen']],
  farbe: [['black', 'Schwarz'], ['pink', 'Pink'], ['lavender', 'Lavendel'], ['purple', 'Lila'], ['orange', 'Orange'], ['green', 'Grün'], ['blue', 'Blau']],
  schrift: [['#ffffff', 'Weiß'], ['#1b1512', 'Schwarz'], ['#f6d9c0', 'Creme'], ['#a8436a', 'Beere']],
  groesse: [['70', 'Klein'], ['100', 'Mittel'], ['140', 'Groß']],
  musik: [['simple', 'Schlicht'], ['album-art', 'Mit Cover'], ['vinyl', 'Schallplatte']],
};
const weiss = [['white', 'Weiß'], ...F.farbe];
const antworten = (n) => Array.from({ length: 4 }, (_, i) => ({ k: 'o' + (i + 1), l: `Antwort ${i + 1}${i > 1 ? ' (optional)' : ''}`, max: 25, pflicht: i < n }));
const optionen = (w) => [w.o1, w.o2, w.o3, w.o4].map((x) => (x || '').trim()).filter(Boolean);
const G = 'size="instagram"';

// Felder: k = Schlüssel, l = Beschriftung, wahl = Auswahlliste, pflicht, breit
const STICKER = {
  text: { name: 'Text', felder: [{ k: 'text', l: 'Text', breit: 1, pflicht: 1, max: 200, lang: 1 }, { k: 'farbe', l: 'Farbe', wahl: F.schrift }, { k: 'groesse', l: 'Größe', wahl: F.groesse }], start: { farbe: '#ffffff', groesse: '100' },
    html: (w) => `<p style="margin:0;font-family:'Instagram Sans Condensed';font-size:${Number(w.groesse) || 100}px;line-height:1.12;color:${esc(w.farbe)};font-weight:bold;text-align:center;white-space:pre-line">${esc(w.text)}</p>` },
  link: { name: 'Link', felder: [{ k: 'url', l: 'Adresse', breit: 1, pflicht: 1, typ: 'url' }, { k: 'text', l: 'Beschriftung', max: 30 }, { k: 'design', l: 'Aussehen', wahl: F.link }], start: { design: 'default' },
    html: (w) => `<insta-link url="${esc(adresse(w.url))}" text="${esc((w.text || '').trim() || 'Mehr dazu')}" design="${esc(w.design)}" ${G}></insta-link>` },
  poll: { name: 'Umfrage', felder: [{ k: 'frage', l: 'Frage', breit: 1, max: 80 }, ...antworten(2), { k: 'farbe', l: 'Farbe', wahl: F.farbe }], start: { o1: 'Ja', o2: 'Nein', farbe: 'black' },
    html: (w) => `<insta-poll question="${esc(w.frage)}" options="${esc(JSON.stringify(optionen(w)))}" color="${esc(w.farbe)}" ${G}></insta-poll>` },
  question: { name: 'Fragebox', felder: [{ k: 'frage', l: 'Überschrift', breit: 1, max: 80 }, { k: 'farbe', l: 'Farbe', wahl: weiss }], start: { frage: 'Stell mir eine Frage', farbe: 'white' },
    html: (w) => `<insta-question question="${esc(w.frage)}" color="${esc(w.farbe)}" lang="de" ${G}></insta-question>` },
  quiz: { name: 'Quiz', felder: [{ k: 'frage', l: 'Frage', breit: 1, pflicht: 1, max: 80 }, ...antworten(2), { k: 'richtig', l: 'Richtig ist', wahl: [['0', 'Antwort 1'], ['1', 'Antwort 2'], ['2', 'Antwort 3'], ['3', 'Antwort 4']] }], start: { richtig: '0' },
    html: (w) => `<insta-quiz question="${esc(w.frage)}" options="${esc(JSON.stringify(optionen(w)))}" correct-answer="${Math.min(Number(w.richtig) || 0, Math.max(0, optionen(w).length - 1))}" ${G}></insta-quiz>` },
  countdown: { name: 'Countdown', felder: [{ k: 'titel', l: 'Titel', breit: 1, pflicht: 1, max: 40 }, { k: 'tag', l: 'Tag', typ: 'date', pflicht: 1 }, { k: 'zeit', l: 'Uhrzeit', typ: 'time', pflicht: 1 }, { k: 'farbe', l: 'Farbe', wahl: F.farbe }], start: () => ({ tag: addDays(today(), 7), zeit: '20:00', farbe: 'black' }),
    html: (w) => `<insta-countdown title="${esc(w.titel)}" end-time="${w.tag && w.zeit ? new Date(berlinISO(w.tag, w.zeit)).toISOString().slice(0, 19) : ''}" color="${esc(w.farbe)}" ${G}></insta-countdown>` },
  mention: { name: 'Erwähnung', felder: [{ k: 'name', l: 'Instagram-Name', pflicht: 1, max: 40 }, { k: 'design', l: 'Aussehen', wahl: F.pille }], start: { design: 'default' },
    html: (w) => `<insta-mention username="${esc((w.name || '').trim().replace(/^@/, ''))}" design="${esc(w.design)}" ${G}></insta-mention>` },
  hashtag: { name: 'Hashtag', felder: [{ k: 'tag', l: 'Hashtag', pflicht: 1, max: 60 }, { k: 'design', l: 'Aussehen', wahl: F.pille }], start: { design: 'default' },
    html: (w) => `<insta-hashtag hashtag="${esc((w.tag || '').trim().replace(/^#/, ''))}" design="${esc(w.design)}" ${G}></insta-hashtag>` },
  location: { name: 'Ort', felder: [{ k: 'ort', l: 'Ort', pflicht: 1, max: 80 }, { k: 'design', l: 'Aussehen', wahl: F.pille }], start: { design: 'default' },
    html: (w) => `<insta-location location="${esc(w.ort)}" design="${esc(w.design)}" ${G}></insta-location>` },
  'emoji-slider': { name: 'Emoji-Regler', felder: [{ k: 'frage', l: 'Frage', breit: 1, max: 80 }, { k: 'emoji', l: 'Emoji', max: 8, pflicht: 1 }], start: { emoji: '😍' },
    html: (w) => `<insta-emoji-slider question="${esc(w.frage)}" emoji="${esc((w.emoji || '').trim())}" ${G}></insta-emoji-slider>` },
  music: { name: 'Musik', felder: [{ k: 'suche', l: 'Titel und Interpret', breit: 1, pflicht: 1, max: 100 }, { k: 'design', l: 'Aussehen', wahl: F.musik }], start: { design: 'simple' }, einmal: 1,
    html: (w) => `<insta-music search-term="${esc(w.suche)}" design="${esc(w.design)}"></insta-music>` },
};
function adresse(u) { const x = (u || '').trim(); return !x || /^https?:\/\//i.test(x) ? x : 'https://' + x; }

let sb, dlg, s = null, stickerJs = null, konto = null;

export function initStories(client) {
  sb = client;
  dlg = document.createElement('dialog');
  dlg.className = 'gp-dlg st-dlg';
  dlg.setAttribute('aria-labelledby', 'st-title');
  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (e) => { if (s?.busy) e.preventDefault(); });
  dlg.addEventListener('close', () => { s = null; dlg.innerHTML = ''; });
  dlg.addEventListener('click', onClick);
  dlg.addEventListener('input', onInput);
  dlg.addEventListener('change', onChange);
  dlg.addEventListener('dragover', (e) => { const z = e.target.closest('.gp-drop'); if (z) { e.preventDefault(); z.classList.add('over'); } });
  dlg.addEventListener('dragleave', (e) => e.target.closest?.('.gp-drop')?.classList.remove('over'));
  dlg.addEventListener('drop', (e) => { const z = e.target.closest('.gp-drop'); if (!z) return; e.preventDefault(); z.classList.remove('over'); const f = e.dataTransfer?.files?.[0]; if (f) datei(f); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-story-neu]'); if (b) { e.preventDefault(); openStory(b.dataset.storyNeu); } });
  window.addEventListener('storrito:oeffnen', (e) => openDetail(e.detail));
  window.addEventListener('message', (e) => {
    const f = $('#st-frame', dlg);
    if (!f || e.source !== f.contentWindow || !e.data?.story || !s) return;
    if (e.data.bereit) { s.rahmen = true; vorschau(); return; }
    if (s.voll !== !!e.data.voll) { s.voll = !!e.data.voll; zeichneVoll(); }
  });
}

/* ---------- Neue Story ---------- */
export function openStory(tag) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(tag || '') && tag > today() ? tag : today();
  const std = Number(berlinTime(new Date().toISOString()).slice(0, 2));
  s = { id: crypto.randomUUID(), bild: null, datei: null, link: null, video: false, name: '', medium: null, passform: 'fuellen', sticker: [], facebook: false, datum: d, zeit: d === today() && std >= 17 ? `${String(Math.min(std + 1, 23)).padStart(2, '0')}:00` : '18:00', sofort: false, busy: false, msg: null, rahmen: false, voll: false };
  zeichne();
  dlg.showModal();
  holeKonten().then((r) => {
    if (!s || s.row) return;
    konto = r.storrito.find((k) => k.plattform === 'instagram') || null;
    stickerJs = r.stickerJs;
    if (r.storritoFehler) s.msg = r.storritoFehler;
    else if (!konto || konto.getrennt) s.msg = 'Instagram ist bei Storrito nicht verbunden. Bitte dort neu verbinden.';
    zeichneMsg(); zeichneWahl(); zeichneFuss(); zeichneZiel(); rahmen();
  });
}

function zeichne() {
  dlg.innerHTML = `<form method="dialog" class="gp-form" novalidate>
    <header class="gp-h"><h2 id="st-title">Story planen</h2><span class="spacer"></span>
      <button type="button" class="btn ghost icon" data-act="zu" aria-label="Schließen">${icon('close')}</button></header>
    <div class="st-body">
      <div class="st-links">
        <div id="st-msg" aria-live="polite"></div>
        <div class="gp-row gp-top"><span class="gp-l">Medium</span><div id="st-medium"></div></div>
        <div class="gp-row gp-top"><span class="gp-l">Sticker</span><div><div class="st-stickerwahl" id="st-wahl"></div><div class="st-stliste" id="st-liste"></div><div id="st-voll" aria-live="polite"></div></div></div>
        <div class="gp-row gp-top"><span class="gp-l" id="st-wann-l">Wann</span><div id="st-wann"></div></div>
        <div id="st-ziel"></div>
      </div>
      <div class="st-vorschau"><div class="st-rahmen" id="st-rahmen"><div class="st-leer">Die Vorschau erscheint, sobald ein Bild oder Video gewählt ist.</div></div><small>Vorschau. Oben und unten liegt bei Instagram die Bedienleiste, deshalb bleiben die Sticker in der Mitte.</small></div>
    </div>
    <footer class="gp-f" id="st-f"></footer></form>`;
  zeichneMsg(); zeichneMedium(); zeichneWahl(); zeichneListe(); zeichneWann(); zeichneFuss(); zeichneZiel();
}
function melde(t) { if (!s) return; s.msg = t; zeichneMsg(); }
function zeichneMsg() {
  const b = $('#st-msg', dlg); if (!b || !s) return;
  b.innerHTML = s.msg ? `<div class="note gp-note err">${icon('info')}<span>${esc(s.msg)}</span></div>` : '';
  if (s.msg) b.scrollIntoView({ block: 'nearest' });
}
function zeichneMedium() {
  const b = $('#st-medium', dlg); if (!b || !s) return;
  const da = s.datei || s.link;
  b.innerHTML = `${da ? `<div class="gp-vorhanden">${icon(s.video ? 'reel' : 'bild')}<span>${esc(s.name)}</span></div>` : ''}
    <div class="gp-drop ${da ? 'klein' : ''}"><input type="file" id="st-file" accept="image/jpeg,image/png,video/mp4,video/quicktime" class="sr" tabindex="-1" aria-hidden="true">
      <button type="button" class="btn" data-act="datei" ${s.busy ? 'disabled' : ''}>${icon('upload')}${da ? 'Andere Datei wählen' : 'Bild oder Video wählen'}</button>
      <span class="gp-hint">${da ? '' : 'oder hierher ziehen. '}Bild als JPG oder PNG. Video 1080 × 1920, H.264, höchstens 60 Sekunden.</span></div>
    <div class="gp-link"><label class="sr" for="st-link">Link zum Video</label><input class="input" id="st-link" type="url" placeholder="oder Dropbox- / Google-Drive-Link zum Video" autocomplete="off" ${s.busy ? 'disabled' : ''}><button type="button" class="btn" data-act="link" ${s.busy ? 'disabled' : ''}>Übernehmen</button></div>
    ${s.bild && !s.video ? `<div class="gp-when"><div class="seg" role="group" aria-label="Bildausschnitt">${[['fuellen', 'Bild füllen'], ['ganz', 'Ganzes Bild zeigen']].map(([k, l]) => `<button type="button" data-pass="${k}" aria-pressed="${s.passform === k}">${l}</button>`).join('')}</div></div>` : ''}
    <div id="st-prog"></div>`;
}
function fortschritt(p) {
  const b = $('#st-prog', dlg); if (!b) return;
  const n = Math.round(p * 100);
  b.innerHTML = p == null ? '' : `<div class="gp-prog"><div class="gp-bar" role="progressbar" aria-label="Upload" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}"><i style="width:${n}%"></i></div><span class="num">Wird hochgeladen … ${n} %</span></div>`;
}
function zeichneWahl() {
  const b = $('#st-wahl', dlg); if (!b || !s) return;
  const ohne = (konto?.ohne_sticker || []).map((x) => String(x).toLowerCase());
  b.innerHTML = Object.entries(STICKER).filter(([k]) => !ohne.some((o) => o.replace(/^insta-/, '') === k)).map(([k, v]) => `<button type="button" class="btn" data-plus="${k}" ${v.einmal && s.sticker.some((x) => x.typ === k) ? 'disabled' : ''}>${icon('plus')}${v.name}</button>`).join('');
}
function zeichneListe() {
  const b = $('#st-liste', dlg); if (!b || !s) return;
  b.innerHTML = s.sticker.map((x, i) => {
    const t = STICKER[x.typ], id = (k) => `st-${x.id}-${k}`;
    const auswahl = (k, l, liste, wert) => `<label for="${id(k)}">${l}<select class="select" id="${id(k)}" data-i="${i}" data-k="${k}">${liste.map(([w, n]) => `<option value="${esc(w)}"${w === wert ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
    return `<section class="st-sticker" aria-label="${t.name}"><header><span>${t.name}</span><button type="button" class="btn ghost icon" data-weg="${i}" aria-label="${t.name} entfernen" title="Entfernen">${icon('close')}</button></header>
      <div class="st-felder">${t.felder.map((f) => (f.wahl ? auswahl(f.k, f.l, f.wahl, x.w[f.k]) : `<label for="${id(f.k)}"${f.breit ? ' class="breit"' : ''}>${f.l}${f.lang ? `<textarea class="input" rows="2" id="${id(f.k)}" data-i="${i}" data-k="${f.k}" maxlength="${f.max}">${esc(x.w[f.k] || '')}</textarea>` : `<input class="input" id="${id(f.k)}" type="${f.typ || 'text'}" data-i="${i}" data-k="${f.k}" value="${esc(x.w[f.k] || '')}"${f.max ? ` maxlength="${f.max}"` : ''} autocomplete="off">`}</label>`)).join('')}
        ${auswahl('_pos', 'Position', Object.entries(POS), x.pos)}</div></section>`;
  }).join('');
}
function zeichneVoll() { const b = $('#st-voll', dlg); if (b && s) b.innerHTML = s.voll ? `<div class="note gp-note err" style="margin-top:10px">${icon('info')}<span>So viele Sticker passen nicht untereinander. Bitte einen entfernen oder den Text kleiner machen.</span></div>` : ''; }
function zeichneWann() {
  const b = $('#st-wann', dlg); if (!b || !s) return;
  b.innerHTML = `<div class="seg" role="group" aria-labelledby="st-wann-l"><button type="button" data-wann="zeit" aria-pressed="${!s.sofort}">Zeitpunkt</button><button type="button" data-wann="sofort" aria-pressed="${s.sofort}">Sofort posten</button></div>
    ${s.sofort ? '<p class="gp-hint">Geht direkt nach dem Klick auf „Jetzt posten“ raus.</p>' : `<div class="gp-when"><label class="sr" for="st-datum">Datum</label><input type="date" class="input num" id="st-datum" value="${esc(s.datum)}" min="${today()}"><label class="sr" for="st-zeit">Uhrzeit</label><input type="time" class="input num" id="st-zeit" value="${esc(s.zeit)}" step="300"><span class="gp-hint">Uhrzeit in Deutschland</span></div>`}`;
}
function zeichneZiel() {
  const b = $('#st-ziel', dlg); if (!b || !s) return;
  b.innerHTML = konto?.facebook ? `<div class="gp-row"><span class="gp-l"></span><label class="gp-switch"><input type="checkbox" role="switch" id="st-fb" ${s.facebook ? 'checked' : ''}><span class="gp-track" aria-hidden="true"></span><span><b>Auch auf Facebook</b><small>Erscheint zusätzlich als Story auf der Seite „${esc(konto.facebook)}“.</small></span></label></div>` : '';
}
function zeichneFuss() {
  const f = $('#st-f', dlg); if (!f || !s) return;
  const aus = s.busy || !konto || konto.getrennt ? 'disabled' : '';
  f.innerHTML = `<span class="gp-hint">Nach dem Planen könnt ihr die Story noch verschieben oder löschen, aber nicht mehr bearbeiten.</span><span class="spacer"></span>
    <button type="button" class="btn ghost" data-act="zu" ${s.busy ? 'disabled' : ''}>Abbrechen</button>
    <button type="button" class="btn primary" data-act="planen" ${aus}>${s.busy ? (s.sofort ? 'Wird gepostet …' : 'Wird geplant …') : s.sofort ? 'Jetzt posten' : 'Planen'}</button>`;
}

/* ---------- Medium ---------- */
async function datei(f) {
  if (!s || s.busy) return;
  const video = f.type === 'video/mp4' || f.type === 'video/quicktime';
  if (!video && !['image/jpeg', 'image/png'].includes(f.type)) return melde('Bitte ein Bild (JPG, PNG) oder ein Video (MP4, MOV) wählen.');
  if (f.size > (video ? 500 : 30) * MB) return melde(`Die Datei ist zu groß (höchstens ${video ? 500 : 30} MB).`);
  const meins = s;
  const url = URL.createObjectURL(f);
  try {
    const bild = video ? await pruefeVideo(url, f) : await kleinesBild(url);
    if (s !== meins) return;
    Object.assign(s, { datei: f, link: null, video, name: f.name, bild, medium: null, msg: null });
  } catch (e) { if (s === meins) melde(e.message || String(e)); return; } finally { URL.revokeObjectURL(url); }
  zeichneMsg(); zeichneMedium(); rahmen(); vorschau();
}
function aufLeinwand(q, w, h) {
  const k = Math.min(1, 1080 / w), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(q, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}
async function kleinesBild(url) {
  const i = new Image(); i.src = url;
  try { await i.decode(); } catch { throw new Error('Das Bild lässt sich nicht öffnen.'); }
  return aufLeinwand(i, i.naturalWidth, i.naturalHeight);
}
/** Storrito nimmt nur 1080 × 1920 mit H.264 und höchstens 60 Sekunden. Liefert das erste Bild für die Vorschau. */
async function pruefeVideo(url, f) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  const warte = (ev) => new Promise((ok, nein) => { const t = setTimeout(() => nein(new Error('Das Video lässt sich hier nicht öffnen. Bitte als MP4 mit H.264 exportieren.')), 15000); v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); nein(new Error('Das Video lässt sich hier nicht öffnen. Bitte als MP4 mit H.264 exportieren.')); }, { once: true }); });
  await warte('loadeddata');
  if (v.videoWidth !== 1080 || v.videoHeight !== 1920) throw new Error(`Das Video hat ${v.videoWidth} × ${v.videoHeight}. Storys brauchen genau 1080 × 1920.`);
  if (v.duration > 60.5) throw new Error(`Das Video dauert ${Math.round(v.duration)} Sekunden. Eine Story darf höchstens 60 Sekunden lang sein.`);
  const teile = await Promise.all([f.slice(0, 2 * MB), f.slice(Math.max(0, f.size - 4 * MB))].map((b) => b.arrayBuffer()));
  if (teile.some((t) => /hvc1|hev1/.test(new TextDecoder('latin1').decode(t)))) throw new Error('Das Video ist im iPhone-Format HEVC gespeichert. Bitte mit H.264 exportieren.');
  const da = warte('seeked'); v.currentTime = Math.min(0.5, v.duration / 2);
  await da.catch(() => {});
  return aufLeinwand(v, v.videoWidth, v.videoHeight);
}
function nimmLink() {
  const u = $('#st-link', dlg).value.trim();
  let h = ''; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch { /* ungültig */ }
  if (!['dropbox.com', 'dl.dropboxusercontent.com', 'drive.google.com', 'docs.google.com', 'drive.usercontent.google.com'].includes(h)) return melde('Bitte einen Dropbox- oder Google-Drive-Link einfügen.');
  Object.assign(s, { datei: null, link: u, video: true, name: 'Video aus dem Link', bild: null, medium: null, msg: null });
  zeichneMsg(); zeichneMedium(); rahmen(); vorschau();
}

/* ---------- Story-HTML und Vorschau ---------- */
const VOLL = 'position:absolute;top:0;left:0;width:100%;height:100%;';
function storyHtml(src, alsVideo) {
  const spalte = `box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:40px;`;
  const teil = (p) => s.sticker.filter((x) => x.pos === p).map((x) => STICKER[x.typ].html(x.w)).join('');
  const belegt = Object.keys(POS).filter((p) => s.sticker.some((x) => x.pos === p));
  const ort = { oben: 'flex-start', mitte: 'center', unten: 'flex-end' };
  const inhalt = !belegt.length ? '' : `<div data-spalte style="${VOLL}${spalte}padding:300px 60px;justify-content:${belegt.length === 1 ? ort[belegt[0]] : 'space-between'}">${belegt.length === 1 ? teil(belegt[0]) : Object.keys(POS).map((p) => `<div style="${spalte}max-width:100%">${teil(p)}</div>`).join('')}</div>`;
  if (alsVideo) return `<insta-story src="${src}" lang="de">${inhalt}</insta-story>`;
  const bild = !src ? `<div style="${VOLL}background:#3a312b"></div>` : s.passform === 'ganz' && !s.video
    ? `<img src="${src}" style="${VOLL}object-fit:cover;filter:blur(40px);transform:scale(1.1)"><img src="${src}" style="${VOLL}object-fit:contain">`
    : `<img src="${src}" style="${VOLL}object-fit:cover">`;
  return `<insta-story lang="de">${bild}${inhalt}</insta-story>`;
}
/** Rahmen einmal anlegen, danach nur noch den Inhalt schicken. */
function rahmen() {
  const b = $('#st-rahmen', dlg);
  if (!b || !s || !stickerJs || !(s.bild || s.link || s.sticker.length) || $('#st-frame', b)) return;
  b.innerHTML = '<iframe id="st-frame" title="Vorschau der Story" sandbox="allow-scripts" tabindex="-1"></iframe>';
  s.rahmen = false;
  $('#st-frame', b).srcdoc = `<!doctype html><html lang="de"><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><body><div id="w"></div>
<script src="${esc(stickerJs)}"></` + `script><script>
addEventListener('message', function (e) { if (e.source !== parent) return; document.getElementById('w').innerHTML = e.data; setTimeout(function () { var c = document.querySelector('[data-spalte]'), h = 0; if (c) { h = c.scrollHeight > c.clientHeight + 2; } parent.postMessage({ story: 1, voll: h }, '*'); }, 350); });
parent.postMessage({ story: 1, bereit: 1 }, '*');</` + 'script></body></html>';
}
let takt;
function vorschau() {
  clearTimeout(takt);
  takt = setTimeout(() => { const f = $('#st-frame', dlg); if (f && s?.rahmen) f.contentWindow.postMessage(storyHtml(s.bild || '', false), '*'); }, 120);
}

/* ---------- Planen ---------- */
function fehlt() {
  for (const x of s.sticker) {
    const t = STICKER[x.typ];
    const f = t.felder.find((y) => y.pflicht && !String(x.w[y.k] || '').trim());
    if (f) return { text: `Beim Sticker „${t.name}“ fehlt: ${f.l}.`, feld: `st-${x.id}-${f.k}` };
    if (x.typ === 'link') { try { if (!new URL(adresse(x.w.url)).hostname.includes('.')) throw 0; } catch { return { text: 'Die Adresse im Link-Sticker stimmt nicht.', feld: `st-${x.id}-url` }; } }
  }
  return null;
}
async function planen() {
  if (!s || s.busy) return;
  if (!s.datei && !s.link) return melde('Bitte zuerst ein Bild oder Video wählen.');
  const f = fehlt(); if (f) { melde(f.text); document.getElementById(f.feld)?.focus(); return; }
  if (s.voll) return melde('So viele Sticker passen nicht auf die Story. Bitte einen entfernen.');
  let wann = null;
  if (!s.sofort) {
    if (!s.datum || !s.zeit) return melde('Bitte Datum und Uhrzeit wählen.');
    wann = berlinISO(s.datum, s.zeit);
    if (Date.parse(wann) < Date.now() + 3 * 60e3) return melde('Der Zeitpunkt muss mindestens 3 Minuten in der Zukunft liegen.');
  }
  s.busy = true; s.msg = null; zeichneMsg(); zeichneMedium(); zeichneFuss();
  try {
    if (!s.medium) s.medium = s.link ? { link: s.link, video: true, name: s.name } : await zuStorrito(s.datei, fortschritt);
    fortschritt(1);
    const titel = s.sticker.map((x) => x.w.text || x.w.frage || x.w.titel).find(Boolean) || s.name;
    const r = await rufe('storrito-api', 'story_planen', { id: s.id, ...(s.sofort ? { sofort: true } : { wann }), html: storyHtml('{{MEDIUM}}', s.video), medium: s.medium, facebook: s.facebook, titel, sticker: s.sticker.map((x) => x.typ) });
    if (!r.ok) throw new Error(r.reason);
    const sofort = s.sofort, tag = s.datum, zeit = s.zeit;
    s.busy = false; dlg.close();
    toast(sofort ? 'Die Story wird jetzt gepostet' : `Die Story ist geplant für ${dmy(tag)}, ${zeit} Uhr`);
    if (r.hinweise?.length) toast('Hinweis von Storrito: ' + r.hinweise.map((h) => (typeof h === 'string' ? h : h.message || '')).filter(Boolean).join(' '));
    window.dispatchEvent(new CustomEvent('geplant:geaendert'));
  } catch (e) {
    if (!s) return;
    s.busy = false; zeichneMedium(); zeichneFuss();
    melde(e.message || String(e));
  }
}

/* ---------- Geplante Story oder Threads-Beitrag ansehen ---------- */
function openDetail(row) {
  s = { row, busy: false, sicher: false, msg: null };
  zeichneDetail();
  if (!dlg.open) dlg.showModal();
  if (row.status !== 'scheduled' && row.vorschau_url) return;
  rufe('storrito-api', 'status', { id: row.id }).then((r) => {
    if (!s?.row || s.row.id !== row.id || !r.ok || !r.row) return;
    const neu = r.row.status !== row.status;
    s.row = r.row; if (!s.busy) zeichneDetail();
    if (neu) window.dispatchEvent(new CustomEvent('geplant:geaendert'));
  });
}
function zeichneDetail() {
  const r = s.row, story = r.art === 'story', pfs = (r.daten?.connections || []).map((c) => c.plattform);
  const wann = r.geplant_fuer ? `${dmy(berlinDay(r.geplant_fuer))}, ${berlinTime(r.geplant_fuer)} Uhr` : '';
  dlg.innerHTML = `<form method="dialog" class="gp-form" novalidate>
    <header class="gp-h">${pfs.map((p) => appIcon(p)).join('')}<h2 id="st-title">${story ? 'Story' : 'Threads-Beitrag'}</h2><span class="chip gp-st ${FEHLER.has(r.status) ? 'fehler' : ''}">${esc(STATUS[r.status] || r.status)}</span><span class="spacer"></span>
      <button type="button" class="btn ghost icon" data-act="zu" aria-label="Schließen">${icon('close')}</button></header>
    <div class="st-detail"><div id="st-msg"></div>
      ${r.fehler ? `<div class="note gp-note err">${icon('info')}<span>${esc(r.fehler)}</span></div>` : ''}
      ${r.vorschau_url ? `<img class="st-fertig-bild" src="${esc(r.vorschau_url)}" alt="Vorschau" referrerpolicy="no-referrer">` : r.status === 'scheduled' ? '<p>Storrito erstellt die Vorschau, das dauert ein paar Minuten.</p>' : ''}
      ${r.caption ? `<p>${esc(r.caption)}</p>` : ''}<p><b>${r.status === 'published' ? 'Gepostet' : 'Geplant für'}</b> ${wann}</p>
      ${verschiebbar(r) ? `<div class="gp-when"><label class="sr" for="st-datum">Neuer Tag</label><input type="date" class="input num" id="st-datum" value="${berlinDay(r.geplant_fuer)}" min="${today()}"><label class="sr" for="st-zeit">Neue Uhrzeit</label><input type="time" class="input num" id="st-zeit" value="${berlinTime(r.geplant_fuer)}" step="300"><button type="button" class="btn" data-act="umplanen" ${s.busy ? 'disabled' : ''}>${s.zieht ? 'Wird umgeplant …' : 'Umplanen'}</button></div>` : ''}
      ${r.permalink ? `<p><a href="${esc(r.permalink)}" target="_blank" rel="noopener">Auf ${story ? 'Instagram' : 'Threads'} ansehen</a></p>` : ''}</div>
    <footer class="gp-f">${r.status === 'published' ? '' : s.sicher ? `<span class="gp-confirm">Wirklich löschen? Das lässt sich nicht rückgängig machen.</span><button type="button" class="btn gp-danger" data-act="loeschen" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Wird gelöscht …' : 'Ja, löschen'}</button><button type="button" class="btn ghost" data-act="nein" ${s.busy ? 'disabled' : ''}>Nein</button>` : '<button type="button" class="btn ghost gp-danger-text" data-act="loeschen">Löschen</button>'}
      <span class="spacer"></span>${s.sicher ? '' : '<button type="button" class="btn" data-act="zu">Schließen</button>'}</footer></form>`;
  zeichneMsg();
}
const verschiebbar = (r) => r.status === 'scheduled' && r.daten?.vorlage && Date.parse(r.geplant_fuer) > Date.now() + 60e3;
async function neuerTermin() {
  const tag = $('#st-datum', dlg).value, zeit = $('#st-zeit', dlg).value;
  if (s.busy) return;
  if (!tag || !zeit) return melde('Bitte Datum und Uhrzeit wählen.');
  Object.assign(s, { busy: true, zieht: true, msg: null }); zeichneDetail();
  $('#st-datum', dlg).value = tag; $('#st-zeit', dlg).value = zeit;
  const r = await umplanen(s.row, tag, zeit);
  if (!s) return;
  Object.assign(s, { busy: false, zieht: false });
  if (!r.ok) { s.msg = r.reason; zeichneDetail(); return; }
  dlg.close(); toast(`Umgeplant auf ${dmy(tag)}, ${zeit} Uhr`);
  window.dispatchEvent(new CustomEvent('geplant:geaendert'));
}
async function loeschen() {
  if (s.busy) return;
  if (!s.sicher) { s.sicher = true; zeichneDetail(); return; }
  s.busy = true; s.msg = null; zeichneDetail();
  const r = await rufe('storrito-api', 'loeschen', { id: s.row.id });
  if (!s) return;
  s.busy = false;
  if (!r.ok) { s.sicher = false; s.msg = 'Löschen fehlgeschlagen: ' + r.reason; zeichneDetail(); return; }
  dlg.close(); toast('Gelöscht');
  window.dispatchEvent(new CustomEvent('geplant:geaendert'));
}

/* ---------- Ereignisse ---------- */
function onClick(e) {
  const b = e.target.closest('button'); if (!b || !s) return;
  const act = b.dataset.act;
  if (act === 'zu') { if (!s.busy) dlg.close(); return; }
  if (act === 'loeschen') { loeschen(); return; }
  if (act === 'umplanen') { neuerTermin(); return; }
  if (act === 'nein') { s.sicher = false; zeichneDetail(); return; }
  if (s.row || s.busy) return;
  if (act === 'datei') $('#st-file', dlg).click();
  else if (act === 'link') nimmLink();
  else if (act === 'planen') planen();
  else if (b.dataset.pass) { s.passform = b.dataset.pass; zeichneMedium(); vorschau(); }
  else if (b.dataset.wann) { s.sofort = b.dataset.wann === 'sofort'; zeichneWann(); zeichneFuss(); }
  else if (b.dataset.plus) {
    const t = STICKER[b.dataset.plus], x = { id: crypto.randomUUID().slice(0, 8), typ: b.dataset.plus, pos: b.dataset.plus === 'text' ? 'oben' : 'unten', w: { ...(typeof t.start === 'function' ? t.start() : t.start) } };
    s.sticker.push(x); zeichneWahl(); zeichneListe(); rahmen(); vorschau();
    document.getElementById(`st-${x.id}-${t.felder[0].k}`)?.focus();
  } else if (b.dataset.weg) { s.sticker.splice(Number(b.dataset.weg), 1); zeichneWahl(); zeichneListe(); vorschau(); }
}
function setze(t) { const x = s?.sticker?.[Number(t.dataset.i)]; if (!x) return; if (t.dataset.k === '_pos') x.pos = t.value; else x.w[t.dataset.k] = t.value; vorschau(); }
function onInput(e) { if (e.target.dataset.k) setze(e.target); }
function onChange(e) {
  if (!s) return;
  const t = e.target;
  if (t.dataset.k) setze(t);
  else if (t.id === 'st-file' && t.files?.[0]) { datei(t.files[0]); t.value = ''; }
  else if (t.id === 'st-datum') s.datum = t.value;
  else if (t.id === 'st-zeit') s.zeit = t.value;
  else if (t.id === 'st-fb') s.facebook = t.checked;
}
