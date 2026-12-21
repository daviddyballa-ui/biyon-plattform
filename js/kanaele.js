// Social Media: eine Seite je Kanal (Instagram, TikTok, Facebook, YouTube, Threads) und eine für Storys.
// Jede Seite zeigt, was geplant, als Entwurf gespeichert, fehlgeschlagen und gepostet ist, dazu den Knopf zum Planen.
// Jeder Kanal zeigt auch seine Zahlen: Instagram in js/instagram.js, YouTube hier (Google-Login über die Edge Function "youtube"),
// Facebook, Threads und TikTok in js/kanalzahlen.js.
import { addDays, today, berlinDay, berlinTime, dmy, dm, nf, esc, icon, toast, weekday, TAGE, previewHtml, $ } from './util.js';
import { appIcon, holeKonten, kontoName, berlinISO, STATUS, FEHLER, WEG, vorschauHtml } from './planen.js';
import { saeulenDiagramm, DIAGRAMM_FARBEN } from './diagramm.js';
import { zugang } from './rechte.js';
import { initThreads, ladeThreads } from './threads.js';
import { MIT_ZAHLEN, initKanalZahlen, ladeZahlen, zahlenKlick } from './kanalzahlen.js';

export const KANAELE = {
  instagram: { name: 'Instagram', knopf: 'Beitrag planen', url: 'https://www.instagram.com/biyon/' },
  tiktok: { name: 'TikTok', knopf: 'Beitrag planen', url: 'https://www.tiktok.com/@biyon' },
  facebook: { name: 'Facebook', knopf: 'Beitrag planen', url: 'https://www.facebook.com/biyon/' },
  youtube: { name: 'YouTube', url: 'https://www.youtube.com/@biyon' }, // nur Zahlen, geplant wird hier nicht
  threads: { name: 'Threads', knopf: 'Beitrag planen', url: 'https://www.threads.com/@biyon' },
  stories: { name: 'Storys', knopf: 'Story planen', url: 'https://www.instagram.com/biyon/', ziel: 'Instagram' },
};
let sb;
const Y = { tage: 28, sort: 'neu', art: 'alle', daten: null };

export function initKanaele(client) {
  sb = client;
  for (const [k, v] of Object.entries(KANAELE)) {
    const el = $(`#view-${k}`);
    const kopf = `<div class="page-head">${k === 'stories' ? '' : appIcon(k)}<h1>${v.name}</h1><span class="sub" id="kn-${k}"></span><span class="spacer"></span>
      <a class="btn" href="${v.url}" target="_blank" rel="noopener">${icon('ext')}${v.ziel || v.name} öffnen</a>
      ${v.knopf ? `<button type="button" class="btn primary" ${k === 'stories' ? 'data-story-neu' : `data-gp-neu="" data-gp-pf="${k}"`}>${icon('plus')}${v.knopf}</button>` : ''}</div>`;
    // Instagram bringt seine Auswertung und den Platz für das Geplante schon in index.html mit
    if (k === 'instagram') el.insertAdjacentHTML('afterbegin', kopf);
    else el.innerHTML = kopf + (MIT_ZAHLEN.has(k) ? `<div class="kz" id="kz-${k}"></div><div id="kb-${k}"></div><div id="kzb-${k}"></div>` : `<div id="kb-${k}"></div>`);
    el.addEventListener('click', onClick);
    if (k === 'stories') el.addEventListener('submit', terminSpeichern);
  }
  initThreads(sb); initKanalZahlen(sb);
  const neu = () => { const k = offen(); if (k) loadKanal(k, true); };
  window.addEventListener('geplant:geaendert', neu);
  sb.channel('kanaele').on('postgres_changes', { event: '*', schema: 'public', table: 'geplante_posts' }, neu).subscribe();
  // Rückkehr vom Google-Login
  const q = new URLSearchParams(location.search), erg = q.get('youtube');
  if (erg) {
    q.delete('youtube');
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
    toast({ ok: 'YouTube ist verbunden', teilweise: 'YouTube ist verbunden, aber noch nicht alle Zahlen sind da', abgebrochen: 'Der YouTube-Login wurde abgebrochen', abgelaufen: 'Der Login hat zu lange gedauert. Bitte noch einmal starten.', rechte: 'Bitte beim Google-Login beide Häkchen setzen' }[erg] || 'Der YouTube-Login hat nicht geklappt');
  }
}
const offen = () => Object.keys(KANAELE).find((k) => !$(`#view-${k}`).hidden);

async function onClick(e) {
  if (zahlenKlick(e, offen())) return;
  const z = e.target.closest('[data-yz]'); if (z) { Y.tage = Number(z.dataset.yz); zeichneYoutube(); return; }
  const s = e.target.closest('[data-ys]'); if (s) { Y.sort = s.dataset.ys; zeichneYoutube(); return; }
  const a = e.target.closest('[data-ya]'); if (a) { Y.art = a.dataset.ya; zeichneYoutube(); return; }
  const t = e.target.closest('[data-st-termin]'); if (t) { terminForm(t); return; }
  if (e.target.closest('[data-st-zu]')) { loadKanal('stories', true); return; }
  const v = e.target.closest('[data-yt-verbinden]');
  if (v) {
    v.disabled = true;
    const r = await youtube('verbinden');
    if (r.ok && /^https:\/\/accounts\.google\.com\//.test(r.url)) { location.href = r.url; return; }
    v.disabled = false;
    toast(r.reason || 'Der Login konnte nicht gestartet werden');
  }
}
async function youtube(action) {
  const { data, error } = await sb.functions.invoke('youtube', { body: { action } });
  if (!error) return data || { ok: false };
  let reason = error.message;
  try { reason = (await error.context?.json?.())?.reason || reason; } catch { /* egal */ }
  return { ok: false, reason };
}

/* ---------- Seite laden ---------- */
/** Platzhalter in der Form der späteren Seite, damit beim Laden nichts springt. */
function ladeAnsicht(k) {
  const karten = (n) => `<div class="panel-b"><div class="posts kn-posts">${'<div class="post kn-lade"><div class="post-img sk"></div><div class="post-b"><i class="sk"></i><i class="sk kurz"></i></div></div>'.repeat(n)}</div></div>`;
  const zeilen = (n) => `<div class="kn-liste">${'<div class="kn-zeile kn-lade"><span class="kn-bild sk"></span><span class="kn-text"><i class="sk"></i><i class="sk kurz"></i></span></div>'.repeat(n)}</div>`;
  const teil = (titel, inhalt) => `<section class="panel"><div class="panel-h"><h2>${titel}</h2></div>${inhalt}</section>`;
  const inhalt = k === 'youtube' ? `<div class="kpis vier">${'<div class="kpi kn-lade"><i class="sk kurz"></i><i class="sk gross"></i><i class="sk"></i></div>'.repeat(4)}</div>${teil('Aufrufe pro Tag', '<div class="panel-b"><div class="sk kn-lade-bild"></div></div>')}`
    : k === 'stories' ? teil('Geplant', karten(2)) + teil('Zuletzt gepostet', karten(5))
    : teil('Geplant', zeilen(3));
  return `<div aria-busy="true"><span class="sr">Wird geladen</span><div aria-hidden="true">${inhalt}</div></div>`;
}

export async function loadKanal(k, quiet) {
  const box = $(`#kb-${k}`);
  if (!quiet && !(k === 'threads' && $('#th-woche'))) box.innerHTML = ladeAnsicht(k);
  if (MIT_ZAHLEN.has(k)) ladeZahlen(k, quiet);
  if (k === 'youtube') {
    await ladeYoutube();
    box.innerHTML = '<div id="yt-zahlen"></div>'; zeichneYoutube();
    return;
  }
  const [posts, extra, fremd] = await Promise.all([
    sb.from('geplante_posts').select('id,art,trial_reel,caption,geplant_fuer,status,permalink,fehler,vorschau_url,storrito_id,plattformen:daten->connections,assets:daten->post->assets')
      .or(`geplant_fuer.gte.${addDays(today(), -60)},geplant_fuer.is.null`).order('geplant_fuer', { ascending: true }).limit(500),
    k === 'stories' ? sb.from('ig_stories').select('*').order('zeit', { ascending: false }).limit(10) : null,
    k === 'stories' ? sb.from('storrito_stories').select('*').eq('status', 'scheduled').limit(40) : null,
  ]);
  if (posts.error) { box.innerHTML = `<div class="note">${icon('info')}<span>Konnte nicht geladen werden: ${esc(posts.error.message)}</span></div>`; return; }
  const meine = posts.data.filter((r) => !WEG.has(r.status) && (k === 'stories' ? r.art === 'story' : r.art !== 'story' && (r.plattformen || []).some((c) => c?.plattform === k)));
  // Was schon raus soll (Sofort posten oder Termin vorbei), ist nicht mehr „geplant“, sondern wird gerade gepostet
  const jetzt = Date.now() + 60e3;
  const plan = meine.filter((r) => r.status === 'scheduled' && (!r.geplant_fuer || Date.parse(r.geplant_fuer) > jetzt));
  const unterwegs = meine.filter((r) => r.status === 'scheduled' && r.geplant_fuer && Date.parse(r.geplant_fuer) <= jetzt).map((r) => ({ ...r, unterwegs: true }));
  const entwurf = meine.filter((r) => r.status === 'draft');
  const fehler = meine.filter((r) => FEHLER.has(r.status)).reverse(), fertig = meine.filter((r) => r.status === 'published').reverse();
  const eigene = new Set(posts.data.map((r) => r.storrito_id).filter(Boolean));
  const direkt = (fremd?.data || []).filter((x) => !eigene.has(x.id)).sort((x, y) => String(x.geplant_fuer || '9').localeCompare(String(y.geplant_fuer || '9')));
  const alle = k === 'stories' ? [...plan, ...direkt.map((x) => ({ ...x, fremd: true }))].sort((x, y) => String(x.geplant_fuer || '9').localeCompare(String(y.geplant_fuer || '9'))) : plan;
  const planung = `<div id="kn-hinweis-${k}"></div>
    ${fehler.length ? gruppe('Fehlgeschlagen', fehler, k) : ''}
    ${unterwegs.length ? gruppe('Wird gerade gepostet', unterwegs, k) : ''}
    <section class="panel"><div class="panel-h"><h2>Geplant</h2><span class="sub">${alle.length ? `${alle.length} ${k === 'stories' ? (alle.length === 1 ? 'Story' : 'Storys') : alle.length === 1 ? 'Eintrag' : 'Einträge'}` : ''}</span>${direkt.length ? `<span class="spacer"></span><a class="btn ghost" href="${esc(storritoLink(direkt))}" target="_blank" rel="noopener">Storrito öffnen</a>` : ''}</div>
      ${alle.length ? (k === 'stories' ? storyKarten(alle) : liste(alle, k)) : `<div class="empty">${k === 'stories' ? 'Noch keine Story geplant.' : `Für ${KANAELE[k].name} ist noch nichts geplant.`}</div>`}</section>
    ${entwurf.length ? gruppe('Entwürfe', entwurf, k) : ''}
    ${zuletzt(k, extra?.data, fertig)}`;
  if (k === 'threads') {
    // Die Woche bleibt stehen, damit angefangene Texte nicht neu gezeichnet werden
    if (!$('#th-woche')) box.innerHTML = '<section class="panel" id="th-woche" aria-label="Threads-Woche"></section><section class="panel" id="th-ideen" aria-label="Ideen"></section><div id="th-rest"></div>';
    $('#th-rest').innerHTML = planung;
    if (!document.activeElement?.matches?.('.th-tag textarea, .th-tag input')) ladeThreads();
  } else box.innerHTML = planung;
  verbindung(k);
}

const gruppe = (titel, rows, k) => `<section class="panel"><div class="panel-h"><h2>${titel}</h2></div>${k === 'stories' ? storyKarten(rows) : liste(rows, k)}</section>`;

/** Storys, die jemand direkt in Storrito geplant hat. Storrito meldet den Termin nicht mit, deshalb lässt er sich hier eintragen. */
const storritoLink = (l) => { try { const u = new URL(l.find((x) => x.vorschau_url)?.vorschau_url); return u.protocol === 'https:' && u.hostname.endsWith('.storrito.com') ? u.origin + '/' : 'https://storrito.com/'; } catch { return 'https://storrito.com/'; } };
/** Storys groß im Hochformat. Eigene öffnen beim Klick das Planen-Fenster, direkt in Storrito geplante (fremd) bekommen hier nur ihren Termin. */
const storyKarten = (l) => `<div class="panel-b"><div class="posts kn-posts">${l.map((x) => {
  const d = x.geplant_fuer ? berlinDay(x.geplant_fuer) : '', zeit = d ? berlinTime(x.geplant_fuer) : '';
  const bild = `<div class="post-img">${x.vorschau_url ? previewHtml({ media_url: x.vorschau_url, media_type: 'IMAGE' }) : `<div class="ph">${icon('story')}<span>Vorschau folgt</span></div>`}</div>`;
  const kopf = `<b class="kn-wann">${d ? `${TAGE[weekday(d)].slice(0, 2)}, ${dmy(d)}` : 'Ohne Termin'}</b>${d ? `<span class="kn-zeit">${zeit} Uhr</span>` : ''}`;
  if (x.fremd) return `<div class="post kn-fremd">${bild}<div class="post-b">${kopf}<span class="t-sub">Direkt in Storrito geplant</span>
    <button type="button" class="btn ghost" data-st-termin="${esc(x.id)}" data-tag="${d}" data-zeit="${zeit}">${d ? 'Termin ändern' : 'Termin eintragen'}</button></div></div>`;
  return `<button type="button" class="post" data-gp="${esc(x.id)}">${bild}<div class="post-b">${kopf}${x.caption ? `<span class="t-sub">${esc(x.caption.split('\n')[0])}</span>` : ''}${x.fehler ? `<span class="t-sub kn-fehler">${esc(x.fehler)}</span>` : ''}</div></button>`;
}).join('')}</div></div>`;

function terminForm(b) {
  const box = b.closest('.post-b');
  box.classList.add('kn-termin');
  box.innerHTML = `<form data-id="${esc(b.dataset.stTermin)}"><label><span>Tag</span><input class="input num" type="date" name="tag" required value="${esc(b.dataset.tag || addDays(today(), 1))}"></label>
    <label><span>Uhrzeit</span><input class="input num" type="time" name="zeit" required value="${esc(b.dataset.zeit)}"></label>
    <p>Gilt nur für die Anzeige hier und im Redaktionsplan, nicht in Storrito.</p>
    <button type="submit" class="btn primary">Speichern</button><button type="button" class="btn ghost" data-st-zu>Abbrechen</button></form>`;
  box.querySelector(b.dataset.zeit ? '[name=tag]' : '[name=zeit]').focus();
}
async function terminSpeichern(e) {
  const f = e.target.closest('.kn-termin form'); if (!f) return;
  e.preventDefault();
  const knopf = f.querySelector('[type=submit]'); knopf.disabled = true;
  const { data, error } = await sb.from('storrito_stories').update({ geplant_fuer: berlinISO(f.elements.tag.value, f.elements.zeit.value) }).eq('id', f.dataset.id).select('id');
  if (error || !data?.length) { knopf.disabled = false; toast('Der Termin konnte nicht gespeichert werden'); return; }
  toast('Termin gespeichert, die Story steht jetzt im Redaktionsplan');
  loadKanal('stories', true);
}

function liste(rows, k) {
  return `<ul class="kn-liste">${rows.map((r) => {
    const tag = r.geplant_fuer ? berlinDay(r.geplant_fuer) : null;
    const art = r.art === 'text' ? 'Text' : r.art === 'story' ? 'Story' : r.art === 'karussell' ? 'Karussell' : r.art === 'reel' ? (k === 'threads' ? 'Video' : r.trial_reel && k === 'instagram' ? 'Trial-Reel' : 'Reel') : 'Beitrag';
    // Alle Kanäle des Beitrags zeigen, nicht nur die anderen: sonst wirkt ein Instagram+Facebook-Reel wie ein reiner Facebook-Beitrag
    const andere = [...new Set((r.plattformen || []).map((c) => c?.plattform).filter(Boolean))];
    return `<li><button type="button" class="kn-zeile" data-gp="${esc(r.id)}">
      <span class="kn-bild">${vorschauHtml(r) || (r.storrito_id && r.vorschau_url ? `<img src="${esc(r.vorschau_url)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ersatz="${r.art === 'reel' ? 'reel' : 'bild'}">` : '') || icon(r.art === 'story' ? 'story' : r.art === 'reel' ? 'reel' : 'bild')}</span>
      <span class="kn-text"><b>${esc((r.caption || '').split('\n')[0] || `${art} ohne Text`)}</b>
        <span class="t-sub">${tag ? `${TAGE[weekday(tag)].slice(0, 2)}, ${dmy(tag)}, ${berlinTime(r.geplant_fuer)} Uhr` : 'ohne Termin'}${r.fehler ? ` · <span class="kn-fehler">${esc(r.fehler)}</span>` : ''}</span></span>
      ${andere.length ? `<span class="kn-apps">${andere.map((p) => appIcon(p, 'mini')).join('')}</span>` : ''}
      <span class="chip">${art}</span>${r.unterwegs ? '<span class="chip kn-chip-u">wird gepostet</span>' : r.status === 'scheduled' ? '' : `<span class="chip${FEHLER.has(r.status) ? ' kn-chip-f' : ''}">${esc(STATUS[r.status] || r.status)}</span>`}
    </button></li>`;
  }).join('')}</ul>`;
}

function zuletzt(k, extern, fertig) {
  if (k === 'instagram') return ''; // steht mit Zahlen unter „Beiträge“
  if (k === 'stories') {
    if (!extern?.length) return fertig.length ? gruppe('Zuletzt gepostet', fertig, k) : '';
    return `<section class="panel"><div class="panel-h"><h2>Zuletzt gepostet</h2></div>
      <div class="panel-b"><div class="posts kn-posts">${extern.map((p) => `<a class="post" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener"><div class="post-img">${previewHtml(p)}</div>
        <div class="post-b"><div class="post-t">${esc((p.caption || '').split('\n')[0] || 'Story')}</div><div class="t-sub">${dmy(berlinDay(p.zeit))}, ${berlinTime(p.zeit)}</div></div></a>`).join('')}</div></div></section>`;
  }
  return fertig.length ? gruppe('Zuletzt gepostet', fertig.slice(0, 20), k) : '';
}

/** Kontoname im Kopf und Hinweis, wenn der Kanal fehlt. */
async function verbindung(k) {
  const pf = k === 'stories' ? 'instagram' : k;
  const r = await holeKonten();
  const kopf = $(`#kn-${k}`), box = $(`#kn-hinweis-${k}`);
  if (!box) return;
  const name = kontoName(pf, k === 'stories');
  if (name) { kopf.textContent = k === 'stories' ? `${name}, über Storrito` : name; box.innerHTML = ''; return; }
  const beiStorrito = k === 'threads' || k === 'stories';
  const grund = beiStorrito ? r.storritoFehler : r.scheduledFehler;
  const wo = beiStorrito ? ['Storrito', 'https://storrito.com/'] : ['scheduled.so', 'https://app.scheduled.so'];
  box.innerHTML = `<div class="note kn-note">${icon('info')}<span>${grund ? esc(grund) : `${KANAELE[k].name} ist bei ${wo[0]} noch nicht verbunden. Sobald das Konto dort hinzugefügt ist, könnt ihr hier planen.`}</span><a class="btn" href="${wo[1]}" target="_blank" rel="noopener">${wo[0]} öffnen</a></div>`;
}

/* ---------- YouTube-Zahlen ---------- */
async function ladeYoutube() {
  const [k, t, v, s, ta] = await Promise.all([
    sb.from('youtube_kanal').select('*').limit(1),
    sb.from('youtube_tage').select('*').gte('datum', addDays(today(), -400)).order('datum'),
    sb.from('youtube_videos').select('*').order('veroeffentlicht_am', { ascending: false }).limit(300),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'youtube').maybeSingle(),
    sb.from('youtube_tage_art').select('*').gte('datum', addDays(today(), -400)).order('datum').limit(1000),
  ]);
  Y.daten = { kanal: k.data?.[0] || null, tage: t.data || [], videos: v.data || [], sync: s.data, proArt: ta.data || [] };
}
const summe = (l, f) => l.reduce((s, x) => s + (Number(x[f]) || 0), 0);
const minSek = (s) => (s == null ? '–' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

function zeichneYoutube() {
  const box = $('#yt-zahlen'); if (!box || !Y.daten) return;
  const { kanal, sync, proArt } = Y.daten;
  const nur = Y.art === 'alle' ? null : Y.art; // 'short', 'video' oder beides
  const videos = Y.daten.videos.filter((v) => !nur || v.art === nur);
  // Tageswerte mit Aufteilung in Shorts und Videos; bei einer Auswahl zählen nur deren Aufrufe und Wiedergabezeit
  const teil = new Map(proArt.map((x) => [`${x.datum}|${x.art}`, x]));
  const tage = Y.daten.tage.map((t) => {
    const s = teil.get(`${t.datum}|short`), v = teil.get(`${t.datum}|video`), x = nur === 'short' ? s : v;
    return { ...t, shorts: s?.aufrufe || 0, lang: v?.aufrufe || 0, ...(nur ? { aufrufe: x?.aufrufe || 0, minuten: x?.minuten || 0 } : {}) };
  });
  const wort = nur === 'short' ? 'Shorts' : 'Videos';
  $('#kn-youtube').textContent = kanal?.handle || kanal?.name || '';
  const admin = zugang().admin;
  const knopf = (l, cls = '') => (admin ? `<button type="button" class="btn ${cls}" data-yt-verbinden>${l}</button>` : '');
  if (!kanal) {
    box.innerHTML = `<section class="panel kn-start">${appIcon('youtube')}<h2>YouTube-Zahlen anzeigen</h2>
      <p>Meldet euch einmal mit dem Google-Konto des Kanals an. Danach stehen hier Abonnenten, Aufrufe, Wiedergabezeit und die Zahlen je Video. Die Plattform darf nur lesen, nichts ändern.</p>
      ${knopf('YouTube verbinden', 'primary') || '<p class="t-sub">Verbinden kann nur ein Admin.</p>'}</section>`;
    return;
  }
  const abgelaufen = /abgelaufen/.test(sync?.info || '');
  // Google liefert die letzten zwei bis drei Tage erst später
  const bis = tage.at(-1)?.datum || today(), von = addDays(bis, -(Y.tage - 1)), vorVon = addDays(von, -Y.tage);
  const jetzt = tage.filter((t) => t.datum >= von), vor = tage.filter((t) => t.datum >= vorVon && t.datum < von);
  const delta = (f) => { const a = summe(jetzt, f), b = summe(vor, f); return b ? `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))} %</span> ggü. ${Y.tage} Tagen davor` : '&nbsp;'; };
  const netto = summe(jetzt, 'abos_neu') - summe(jetzt, 'abos_weg');
  const kpi = (l, v, d) => `<div class="kpi"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${d}</div></div>`;
  const neue = videos.filter((v) => v.veroeffentlicht_am && berlinDay(v.veroeffentlicht_am) >= von), seit = neue.length;
  const neuVon = (art) => neue.filter((v) => v.art === art).length;
  const gesamt = nur === 'short' ? kanal.shorts_anzahl : kanal.videos_anzahl;
  const sortiert = [...videos].sort(Y.sort === 'beliebt' ? (a, b) => (b.aufrufe || 0) - (a.aufrufe || 0) : (a, b) => String(b.veroeffentlicht_am).localeCompare(String(a.veroeffentlicht_am))).slice(0, 50);
  box.innerHTML = `
    ${abgelaufen ? `<div class="note kn-note">${icon('info')}<span>Der YouTube-Login ist abgelaufen. Die Zahlen sind von ${dmy(berlinDay(kanal.updated_at))}.</span>${knopf('Neu verbinden')}</div>` : ''}
    <div class="board-bar"><div class="seg" role="group" aria-label="Zeitraum">${[[7, '7 Tage'], [28, '28 Tage'], [90, '90 Tage']].map(([n, l]) => `<button type="button" data-yz="${n}" aria-pressed="${Y.tage === n}">${l}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Shorts oder Videos">${[['alle', 'Alle'], ['short', 'Shorts'], ['video', 'Videos']].map(([n, l]) => `<button type="button" data-ya="${n}" aria-pressed="${Y.art === n}">${l}</button>`).join('')}</div></div>
    <div class="kpis vier">
      ${kpi('Abonnenten', kanal.abos != null ? nf.format(kanal.abos) : '–', `${netto >= 0 ? '+' : '−'}${nf.format(Math.abs(netto))} in ${Y.tage} Tagen${nur ? ', ganzer Kanal' : ''}`)}
      ${kpi('Aufrufe', nf.format(summe(jetzt, 'aufrufe')), delta('aufrufe'))}
      ${kpi('Wiedergabezeit', `${nf.format(Math.round(summe(jetzt, 'minuten') / 60))} <small>Std.</small>`, delta('minuten'))}
      ${kpi(nur ? `Neue ${wort}` : 'Neu veröffentlicht', nf.format(seit), nur ? (gesamt != null ? `${nf.format(gesamt)} insgesamt` : '&nbsp;') : `${nf.format(neuVon('short'))} Shorts, ${nf.format(neuVon('video'))} Videos`)}
    </div>
    <section class="panel"><div class="panel-h"><h2>Aufrufe pro Tag</h2><span class="chart-leg">${nur ? '' : `<span><i style="background:${DIAGRAMM_FARBEN.rose}"></i>Shorts</span><span><i style="background:${DIAGRAMM_FARBEN.salbei}"></i>Videos</span>`}<span><i style="background:#e09a5f"></i>${nur === 'short' ? 'Neuer Short' : nur ? 'Neues Video' : 'Neu veröffentlicht'}</span><span><i class="strich"></i>Ø <b data-avg></b></span></span></div>
      <div class="panel-b">${jetzt.length ? '<div class="chart" id="yt-chart"></div>' : '<div class="empty">Noch keine Tageswerte.</div>'}</div></section>
    <section class="panel"><div class="panel-h"><h2>${nur ? wort : 'Shorts und Videos'}</h2><span class="spacer"></span><div class="seg" role="group" aria-label="Sortierung">${[['neu', 'Neueste'], ['beliebt', 'Meiste Aufrufe']].map(([n, l]) => `<button type="button" data-ys="${n}" aria-pressed="${Y.sort === n}">${l}</button>`).join('')}</div></div>
      ${sortiert.length ? `<div class="yt-tab"><table class="t"><thead><tr><th>${nur === 'short' ? 'Short' : 'Video'}</th><th class="r">Aufrufe</th><th class="r">Likes</th><th class="r">Kommentare</th><th class="r">Ø angesehen</th></tr></thead><tbody>${sortiert.map((v) => `<tr>
        <td><a class="yt-video" href="https://www.youtube.com/${v.art === 'short' ? 'shorts/' : 'watch?v='}${esc(v.id)}" target="_blank" rel="noopener">${v.bild_url ? `<img src="${esc(v.bild_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span><b>${esc(v.titel)}</b><span class="t-sub">${nur ? '' : `<span class="chip${v.art === 'short' ? ' reel' : ''}">${v.art === 'short' ? 'Short' : 'Video'}</span> `}${v.veroeffentlicht_am ? dmy(berlinDay(v.veroeffentlicht_am)) : ''}${v.dauer_s ? ` · ${minSek(v.dauer_s)} Min.` : ''}</span></span></a></td>
        <td class="r num">${v.aufrufe != null ? nf.format(v.aufrufe) : '–'}</td><td class="r num">${v.likes != null ? nf.format(v.likes) : '–'}</td><td class="r num">${v.kommentare != null ? nf.format(v.kommentare) : '–'}</td>
        <td class="r num">${v.schnitt_prozent != null ? `${nf.format(Math.round(v.schnitt_prozent))} % <span class="t-sub">${minSek(v.schnitt_s)}</span>` : '–'}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">Noch keine öffentlichen ${wort}.</div>`}</section>
    <p class="tour-hinweis">Stand ${dmy(berlinDay(kanal.updated_at))}, ${berlinTime(kanal.updated_at)} Uhr. Tageswerte liefert YouTube zwei bis drei Tage später nach. Die Aufteilung in Shorts und Videos kommt von YouTube selbst, Livestreams zählen zu den Videos. In der Liste stehen die neuesten 100 Shorts und 100 Videos.</p>`;
  if (jetzt.length) {
    const neu = new Map(videos.filter((v) => v.veroeffentlicht_am).map((v) => [berlinDay(v.veroeffentlicht_am), v.titel]));
    saeulenDiagramm($('#yt-chart'), {
      label: 'YouTube-Aufrufe pro Tag', durchschnitt: true, einheit: 'Aufrufe',
      punkte: jetzt.map((t) => ({ d: t.datum, t, werte: nur ? { a: t.aufrufe || 0 } : teil.size ? { s: t.shorts, v: t.lang } : { a: t.aufrufe || 0 }, markiert: neu.has(t.datum) })),
      reihen: nur || !teil.size ? [{ k: 'a', name: 'Aufrufe', farbe: nur === 'video' ? DIAGRAMM_FARBEN.salbei : DIAGRAMM_FARBEN.rose }] : [{ k: 's', name: 'Shorts', farbe: DIAGRAMM_FARBEN.rose }, { k: 'v', name: 'Videos', farbe: DIAGRAMM_FARBEN.salbei }],
      achse: (d) => dm(d),
      titel: (p) => `<b>${TAGE[weekday(p.d)]}, ${dmy(p.d)}</b><br>${nf.format(p.t.aufrufe)} Aufrufe${!nur && teil.size ? `<br>${nf.format(p.t.shorts)} Shorts, ${nf.format(p.t.lang)} Videos` : ''}<br>${nf.format(Math.round(p.t.minuten / 60))} Std. angesehen${nur ? '' : `<br>+${nf.format(p.t.abos_neu)} / −${nf.format(p.t.abos_weg)} Abos`}${p.markiert ? `<br>Neu: ${esc(neu.get(p.d))}` : ''}`,
    });
  }
}
