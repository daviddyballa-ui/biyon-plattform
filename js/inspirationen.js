// Inspirationen: Links zu Beiträgen, die wir nachmachen wollen, mit Notiz und Status.
// Instagram-Reels werden automatisch transkribiert und in Biyons Worte übertragen (Edge Function reel-transkript);
// Videos lassen sich zusätzlich analysieren (Hook, Aufbau, Schnitte, Tempo).
import { TAGE, berlinDay, berlinTime, weekday, dmy, esc, icon, debounce, $, $$, toast } from './util.js';

let sb;
let list = [];
let filter = localStorage.getItem('biyon.insp.filter') || 'offen';
let pending = false;
const STATUS = { neu: 'Neu', geplant: 'Geplant', umgesetzt: 'Umgesetzt' };
const NAMEN = { 'me@biyon.de': 'Biyon', 'david@biyon.de': 'David' };
const FN = 'reel-transkript';
const VIDEO = ['Instagram', 'TikTok', 'YouTube', 'Facebook'];
const istReel = (url) => /instagram\.com\/(reel|reels|p|share)\//i.test(url);
const uebersetzt = new Set();
const polls = new Map();
let pollT;

export function plattform(url) {
  let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Link'; }
  if (/instagram\.com$/.test(h)) return 'Instagram';
  if (/tiktok\.com$/.test(h)) return 'TikTok';
  if (/youtube\.com$|youtu\.be$/.test(h)) return 'YouTube';
  if (/linkedin\.com$/.test(h)) return 'LinkedIn';
  if (/facebook\.com$|fb\.watch$/.test(h)) return 'Facebook';
  if (/x\.com$|twitter\.com$/.test(h)) return 'X';
  if (/threads\.(net|com)$/.test(h)) return 'Threads';
  if (/pinterest\./.test(h)) return 'Pinterest';
  return h;
}
function normUrl(v) {
  v = v.trim(); if (!v || /\s/.test(v)) return '';
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { const u = new URL(v); return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}$/i.test(u.hostname) ? u.href : ''; } catch { return ''; }
}

export function initInspirationen(client) {
  sb = client;
  $('#insp-form').addEventListener('submit', onAdd);
  $('#insp-url').addEventListener('paste', () => setTimeout(() => $('#insp-notiz').focus(), 0));
  $('#insp-filter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; localStorage.setItem('biyon.insp.filter', filter); render(); });
  const box = $('#insp-list');
  box.addEventListener('change', async (e) => {
    if (!e.target.matches('select[data-status]')) return;
    const id = e.target.closest('[data-id]').dataset.id;
    await patch(id, { status: e.target.value }); render();
  });
  box.addEventListener('focusin', (e) => { if (e.target.matches('.insp-notiz')) e.target.dataset.orig = e.target.innerText; });
  box.addEventListener('focusout', (e) => {
    if (e.target.matches('.insp-notiz')) {
      const id = e.target.closest('[data-id]').dataset.id; const v = e.target.innerText.trim();
      if (v !== (list.find((x) => x.id === id)?.notiz || '')) patch(id, { notiz: v || null });
    }
    setTimeout(() => { if (pending && !document.activeElement?.closest('#insp-list')) { pending = false; loadInspirationen(true); } }, 50);
  });
  box.addEventListener('keydown', (e) => { if (e.target.matches('.insp-notiz') && e.key === 'Escape') { e.target.innerText = e.target.dataset.orig || ''; e.target.blur(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del], [data-ki], [data-copy]'); if (!b) return;
    const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.del !== undefined) remove(id);
    else if (b.dataset.ki) ki(id, b.dataset.ki);
    else kopieren(id, b.dataset.copy, b);
  });
  sb.channel('insp').on('postgres_changes', { event: '*', schema: 'public', table: 'inspirationen' }, debounce(() => {
    if ($('#view-inspirationen').hidden) return;
    if (document.activeElement?.closest('#insp-list, #insp-form')) { pending = true; return; }
    loadInspirationen(true);
  }, 400)).subscribe();
}

export async function loadInspirationen(quiet) {
  if (!quiet) $('#insp-list').innerHTML = Array.from({ length: 3 }, () => '<div class="insp sk" style="height:92px">.</div>').join('');
  const { data, error } = await sb.from('inspirationen').select('*').order('created_at', { ascending: false });
  if (error) { $('#insp-list').innerHTML = `<div class="note">${icon('info')}<span>Inspirationen konnten nicht geladen werden: ${esc(error.message)}</span></div>`; return; }
  list = data; render();
}

function render() {
  const counts = { offen: list.filter((x) => x.status !== 'umgesetzt').length, umgesetzt: list.filter((x) => x.status === 'umgesetzt').length, alle: list.length };
  $$('#insp-filter button').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.f === filter)); b.querySelector('.cnt').textContent = counts[b.dataset.f]; });
  const shown = list.filter((x) => filter === 'alle' || (filter === 'umgesetzt' ? x.status === 'umgesetzt' : x.status !== 'umgesetzt'));
  if (!shown.length) {
    $('#insp-list').innerHTML = `<div class="empty insp-empty">${list.length ? 'Hier ist gerade nichts. Wähle oben einen anderen Filter.' : 'Noch keine Inspirationen. Füge oben den ersten Link ein, zum Beispiel ein Reel, das ihr nachmachen wollt.'}</div>`;
    return;
  }
  const offen = new Set($$('#insp-list details[open]').map((d) => d.closest('[data-id]').dataset.id + ':' + d.dataset.k));
  $('#insp-list').innerHTML = shown.map((x) => {
    const d = berlinDay(x.created_at);
    const p = plattform(x.url);
    return `<article class="insp ${x.status === 'umgesetzt' ? 'done' : ''}" data-id="${x.id}">
      <div class="insp-top">
        <span class="chip">${esc(p)}</span>
        <a class="insp-url" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.url.replace(/^https?:\/\/(www\.)?/, ''))}${icon('ext')}</a>
        <span class="spacer"></span>
        <label class="sr" for="st-${x.id}">Status</label>
        <select class="select st-${x.status}" id="st-${x.id}" data-status>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${k === x.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn ghost" type="button" data-del>Löschen</button>
      </div>
      <div class="insp-notiz" contenteditable="plaintext-only" role="textbox" aria-label="Notiz" data-ph="Notiz hinzufügen: Was gefällt euch daran, was wollt ihr übernehmen?">${esc(x.notiz || '')}</div>
      ${kiHtml(x, p, offen)}
      <div class="insp-meta">${esc(NAMEN[x.erstellt_von] || x.erstellt_von || 'Team')} · ${TAGE[weekday(d)]}, ${dmy(d)}, ${berlinTime(x.created_at)} Uhr</div>
    </article>`;
  }).join('');
  planePoll();
}

// ---------- Transkript, Biyon-Fassung, Analyse ----------
function kiHtml(x, p, offen) {
  const reel = istReel(x.url);
  const video = VIDEO.includes(p);
  const textPost = p === 'X' || p === 'Threads';
  if (!reel && !video && !x.transkript) return '';
  const auf = (k) => (offen.has(x.id + ':' + k) ? ' open' : '');
  const teile = [];
  const tLaeuft = x.transkript_status === 'laeuft';
  const aLaeuft = x.analyse_status === 'laeuft';
  if (tLaeuft) teile.push(`<p class="ki-stand"><span class="ki-dot"></span>Reel wird transkribiert, das dauert meist unter einer Minute.</p>`);
  if (uebersetzt.has(x.id)) teile.push(`<p class="ki-stand"><span class="ki-dot"></span>Wird in Biyons Worte übertragen …</p>`);
  if (aLaeuft) teile.push(`<p class="ki-stand"><span class="ki-dot"></span>Video wird analysiert, das dauert ein bis zwei Minuten.</p>`);
  if (x.transkript_info) teile.push(`<p class="ki-info">${icon('info')}<span>${esc(x.transkript_info)}</span></p>`);
  if (x.analyse_info && x.analyse_status === 'fehler') teile.push(`<p class="ki-info">${icon('info')}<span>Analyse: ${esc(x.analyse_info)}</span></p>`);
  if (x.hook) teile.push(`<p class="ki-hook"><span class="ki-l">Einstieg</span>„${esc(x.hook)}“</p>`);
  if (x.biyon_text) teile.push(`<div class="ki-biyon"><div class="ki-kopf"><span class="ki-l">In Biyons Worten</span><button class="btn ghost sm" type="button" data-copy="biyon_text">${icon('copy')}Kopieren</button></div><p>${esc(x.biyon_text)}</p></div>`);
  if (x.uebersetzung) teile.push(`<details data-k="ue"${auf('ue')}><summary>Übersetzung</summary><div class="ki-text">${esc(x.uebersetzung)}</div></details>`);
  if (x.transkript) teile.push(`<details data-k="tr"${auf('tr')}><summary>${x.transkript_status === 'keine_sprache' ? 'Liedtext' : textPost ? 'Originaltext' : 'Transkript'}${x.sprache ? ` <span class="ki-sp">${esc(x.sprache)}</span>` : ''}</summary><div class="ki-text">${esc(x.transkript)}</div><button class="btn ghost sm" type="button" data-copy="transkript">${icon('copy')}Kopieren</button></details>`);
  if (x.analyse_daten) teile.push(analyseHtml(x.analyse_daten, auf));
  const knoepfe = [];
  if (reel && !tLaeuft && !x.transkript) knoepfe.push(`<button class="btn ghost sm" type="button" data-ki="start">${icon('mic')}Transkribieren</button>`);
  if (x.transkript && !uebersetzt.has(x.id) && x.transkript_status === 'fertig') knoepfe.push(`<button class="btn ghost sm" type="button" data-ki="uebersetzen">${x.biyon_text ? 'Neu in Biyons Worte' : 'In Biyons Worte übertragen'}</button>`);
  if (video && !aLaeuft && !x.analyse_daten) knoepfe.push(`<button class="btn ghost sm" type="button" data-ki="analyse">${icon('chart')}Video analysieren</button>`);
  if (knoepfe.length) teile.push(`<div class="ki-knoepfe">${knoepfe.join('')}${!x.analyse_daten && video ? '<span class="ki-preis">Analyse ca. 3 Cent</span>' : ''}</div>`);
  return teile.length ? `<div class="insp-ki">${teile.join('')}</div>` : '';
}

const LABEL = { text: 'Text', type: 'Art', why_it_works: 'Warum es wirkt', name: 'Name', brand: 'Marke', first_seen: 'Zuerst zu sehen', how_shown: 'Wie gezeigt', time: 'Zeit', start: 'Start', end: 'Ende', beat: 'Abschnitt', description: 'Beschreibung', role: 'Rolle', title: 'Titel', author: 'Von', intent: 'Absicht', evidence: 'Hinweise', label: 'Art' };
const sek = (n) => (typeof n === 'number' ? `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}` : esc(String(n ?? '')));
function wert(v, tiefe = 0) {
  if (v == null || v === '') return '';
  if (typeof v !== 'object') return esc(String(v));
  if (tiefe > 2) return esc(JSON.stringify(v));
  if (Array.isArray(v)) return `<ul>${v.map((i) => `<li>${wert(i, tiefe + 1)}</li>`).join('')}</ul>`;
  return Object.entries(v).filter(([, w]) => w != null && w !== '').map(([k, w]) => `<span class="ki-kv"><b>${esc(LABEL[k] || k.replace(/_/g, ' '))}:</b> ${wert(w, tiefe + 1)}</span>`).join(' ');
}
function analyseHtml(a, auf) {
  const zeilen = [];
  const z = (titel, v) => { const h = wert(v); if (h) zeilen.push(`<div class="ki-z"><span class="ki-l">${titel}</span><div>${h}</div></div>`); };
  z('Worum es geht', a.summary);
  z('Einstieg', a.hook);
  z('Format', a.format);
  z('Aufbau', a.structure);
  const pc = a.pacing;
  if (pc && typeof pc === 'object') z('Tempo', [pc.cutCount != null ? `${pc.cutCount} Schnitte` : '', pc.avgShotSeconds != null ? `Ø ${Number(pc.avgShotSeconds).toLocaleString('de-DE', { maximumFractionDigits: 1 })} s je Einstellung` : '', pc.cutsPerMinute != null ? `${Math.round(pc.cutsPerMinute)} Schnitte pro Minute` : ''].filter(Boolean).join(' · '));
  z('Call to Action', a.cta);
  z('Schnitt und Stil', a.editingNotes);
  z('Ton', a.sound);
  z('Starke Momente', a.keyMoments);
  z('Werbung?', a.commercialIntent);
  const shots = Array.isArray(a.shots) ? a.shots : [];
  const tabelle = shots.length ? `<details data-k="sh"${auf('sh')}><summary>Einstellungen (${shots.length})</summary><div class="ki-shots"><table><thead><tr><th>Zeit</th><th>Bild</th><th>Text im Bild</th><th>Gesprochen</th></tr></thead><tbody>${shots.map((s) => `<tr><td>${sek(s.start)}–${sek(s.end)}</td><td>${esc([s.framing, s.scene, s.action, s.expression].filter(Boolean).join(' · '))}</td><td>${wert(s.onScreenText ?? s.on_screen_text)}</td><td>${wert(s.spoken)}</td></tr>`).join('')}</tbody></table></div></details>` : '';
  const kopf = [a.durationSeconds ? sek(a.durationSeconds) + ' Min.' : '', a.engagementRate != null ? `Interaktionsrate ${(a.engagementRate * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %` : '', a.author ? '@' + String(a.author).replace(/^@/, '') : ''].filter(Boolean).map(esc).join(' · ');
  return `<details class="ki-analyse" data-k="an"${auf('an')}><summary>Analyse${kopf ? ` <span class="ki-sp">${kopf}</span>` : ''}</summary>${zeilen.join('')}${tabelle}</details>`;
}

async function ki(id, aktion) {
  const x = list.find((i) => i.id === id); if (!x) return;
  if (aktion === 'start') Object.assign(x, { transkript_status: 'laeuft', transkript_info: null });
  if (aktion === 'analyse') Object.assign(x, { analyse_status: 'laeuft', analyse_info: null });
  if (aktion === 'uebersetzen') uebersetzt.add(id);
  render();
  const { data, error } = await sb.functions.invoke(FN, { body: { id, aktion } });
  uebersetzt.delete(id);
  let grund = data?.ok === false ? data.reason : null;
  if (error) { grund = error.message; try { grund = (await error.context.json()).reason || grund; } catch { /* Antwort ohne JSON */ } }
  if (grund) toast((aktion === 'analyse' ? 'Analyse' : aktion === 'uebersetzen' ? 'Übertragen' : 'Transkript') + ' fehlgeschlagen: ' + grund);
  await loadInspirationen(true);
}

// Laufende Apify-Läufe alle 8 Sekunden abfragen (höchstens 20 Minuten je Eintrag)
function planePoll() {
  clearTimeout(pollT);
  const laufend = list.filter((x) => (x.transkript_status === 'laeuft' || x.analyse_status === 'laeuft') && (polls.get(x.id) || 0) < 150);
  if (!laufend.length) return;
  pollT = setTimeout(async () => {
    await Promise.all(laufend.map((x) => { polls.set(x.id, (polls.get(x.id) || 0) + 1); return sb.functions.invoke(FN, { body: { id: x.id, aktion: 'stand' } }).catch(() => null); }));
    loadInspirationen(true);
  }, 8000);
}

async function kopieren(id, feld, btn) {
  const x = list.find((i) => i.id === id); if (!x?.[feld]) return;
  try { await navigator.clipboard.writeText(x[feld]); toast('Kopiert'); } catch { toast('Kopieren hat nicht geklappt'); }
  btn.blur();
}

async function onAdd(e) {
  e.preventDefault();
  const url = normUrl($('#insp-url').value);
  if (!url) { $('#insp-msg').textContent = 'Bitte einen gültigen Link einfügen.'; $('#insp-url').focus(); return; }
  const dup = list.find((x) => x.url === url);
  const notiz = $('#insp-notiz').value.trim() || null;
  const btn = $('#insp-form button[type=submit]'); btn.disabled = true;
  const { data, error } = await sb.from('inspirationen').insert({ url, notiz }).select().single();
  btn.disabled = false;
  if (error) { $('#insp-msg').textContent = 'Speichern fehlgeschlagen: ' + error.message; return; }
  list.unshift(data);
  $('#insp-url').value = ''; $('#insp-notiz').value = ''; $('#insp-msg').textContent = dup ? 'Gespeichert. Hinweis: Dieser Link war schon in der Liste.' : '';
  if (filter === 'umgesetzt') filter = 'offen';
  render(); $('#insp-url').focus();
  if (istReel(url)) { toast('Gespeichert, das Reel wird jetzt transkribiert'); ki(data.id, 'start'); }
  else toast('Inspiration gespeichert');
}

async function patch(id, values) {
  const x = list.find((i) => i.id === id); if (x) Object.assign(x, values);
  const { error } = await sb.from('inspirationen').update(values).eq('id', id);
  if (error) { toast('Speichern fehlgeschlagen: ' + error.message); loadInspirationen(true); }
}
async function remove(id) {
  const x = list.find((i) => i.id === id); if (!x) return;
  list = list.filter((i) => i.id !== id); render();
  const { error } = await sb.from('inspirationen').delete().eq('id', id);
  if (error) { toast('Löschen fehlgeschlagen: ' + error.message); loadInspirationen(true); return; }
  toast('Inspiration gelöscht', { label: 'Rückgängig', run: async () => {
    const { data, error: e2 } = await sb.from('inspirationen').insert(x).select().single();
    if (!e2) { list.push(data); list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); render(); }
  } });
}
