// Notizen: einfache gemeinsame Notizen (wie Apple Notizen). Links Liste mit Suche, rechts Titel und Text mit automatischem Speichern.
import { $, esc, debounce, berlinDay, berlinTime, dm, dmy, today, addDays, toast, merkeRueckgaengig } from './util.js';

import { zugang } from './rechte.js';
const KEY = 'biyon.notiz';
const SAVE_MS = 600;
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

// Eigene Symbole im Strichstil der übrigen Icons (svg.i)
const svg = (p) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = {
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  pin: svg('<path d="M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>'),
};

let sb, root, me = '';
let notizen = [];
let aktiv = localStorage.getItem(KEY) || null;
let suche = '';
let geladen = false;
let editorId = null; // welche Notiz gerade im Editor steht
let dirty = false; // seit dem letzten Speichern im Editor getippt
let rendering = false; // beim Austausch des Editors feuert focusout: dann nicht speichern
const frisch = new Set(); // in dieser Sitzung angelegt und noch leer → beim Verlassen still entfernen

// Speichern: nacheinander, nie parallel
let chain = Promise.resolve();
let inflight = 0;
let timer = null;

/* ---------- Helfer ---------- */
function sortieren() {
  notizen.sort((a, b) => (!!b.angeheftet - !!a.angeheftet) || (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0));
}
const cur = () => notizen.find((n) => n.id === aktiv) || null;
const zeilen = (s) => String(s || '').split('\n').map((z) => z.trim()).filter(Boolean);

/** Kurz für die Liste: „heute 14:20“, „gestern“, „12.12.“, „12.12.2025“ */
function wannKurz(ts) {
  if (!ts) return '';
  const d = berlinDay(ts), t = today();
  if (d === t) return 'heute ' + berlinTime(ts);
  if (d === addDays(t, -1)) return 'gestern';
  return d.slice(0, 4) === t.slice(0, 4) ? dm(d) : dmy(d);
}
/** Mit Uhrzeit für die Kopfzeile */
function wannLang(ts) {
  if (!ts) return '';
  const d = berlinDay(ts), t = today(), z = berlinTime(ts);
  if (d === t) return 'heute ' + z;
  if (d === addDays(t, -1)) return 'gestern ' + z;
  return (d.slice(0, 4) === t.slice(0, 4) ? dm(d) : dmy(d)) + ' ' + z;
}

/** Text mit klickbaren Links (nur http/https), sonst unverändert */
function linkify(text) {
  let out = '', last = 0;
  String(text).replace(LINK, (m, off) => {
    let url = m;
    // Satzzeichen am Ende gehören nicht zum Link; schließende Klammer nur, wenn keine öffnende im Link steht
    while (/[.,;:!?'"»“”]$/.test(url) || (url.endsWith(')') && !url.includes('('))) url = url.slice(0, -1);
    if (!url) return m;
    out += esc(text.slice(last, off));
    const href = /^www\./i.test(url) ? 'https://' + url : url;
    out += `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`;
    last = off + url.length;
    return m;
  });
  return out + esc(text.slice(last));
}
const hatLink = (s) => { LINK.lastIndex = 0; const r = LINK.test(s || ''); LINK.lastIndex = 0; return r; };

/* ---------- Editor-Zugriff ---------- */
const el = {
  get title() { return $('.notiz-title', root); },
  get ta() { return $('.notiz-text', root); },
  get view() { return $('.notiz-view', root); },
  get status() { return $('.notiz-status', root); },
};
const liveTitle = () => { const t = el.title; return t ? t.innerText.replace(/\s*\n\s*/g, ' ').trim() : ''; };
const liveText = () => el.ta?.value ?? '';
const fokusImEditor = () => { const a = document.activeElement; return !!a && (a === el.title || a === el.ta); };
const beschaeftigt = () => dirty || timer !== null || inflight > 0;

function status(text, err) {
  const s = el.status; if (!s) return;
  s.textContent = text; s.classList.toggle('err', !!err);
  clearTimeout(s._t);
  if (text === 'Gespeichert') s._t = setTimeout(() => { if (s.textContent === 'Gespeichert') s.textContent = ''; }, 2400);
}

/* ---------- Init ---------- */
export function initNotizen(client) {
  sb = client;
  root = $('#view-notizen');
  root.innerHTML = `<div class="notiz-layout">
      <aside class="proj-side notiz-side">
        <div class="proj-side-h">
          <h2>Notizen</h2>
          <div class="notiz-search">${I.search}<label class="sr" for="notiz-suche">Notizen durchsuchen</label><input class="input" id="notiz-suche" type="search" placeholder="Suchen" autocomplete="off"></div>
        </div>
        <nav class="notiz-list" id="notiz-list" aria-label="Notizen"></nav>
        <button type="button" class="add notiz-new" id="notiz-new">${I.plus}<span>Neue Notiz</span></button>
      </aside>
      <section class="notiz-main" id="notiz-main" aria-live="off"></section>
    </div>`;

  ichBin();

  $('#notiz-list', root).addEventListener('click', (e) => { const b = e.target.closest('[data-notiz]'); if (b) oeffnen(b.dataset.notiz); });
  $('#notiz-new', root).addEventListener('click', neu);
  $('#notiz-suche', root).addEventListener('input', (e) => { suche = e.target.value; renderList(); });
  $('#notiz-suche', root).addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = ''; suche = ''; renderList(); } });

  const main = $('#notiz-main', root);
  main.addEventListener('input', (e) => {
    if (e.target === el.title) { if (!el.title.innerText.trim()) el.title.textContent = ''; }
    else if (e.target === el.ta) grow();
    else return;
    dirty = true;
    status('');
    planen();
    renderList();
  });
  main.addEventListener('keydown', (e) => {
    if (e.target === el.title && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); bearbeiten(0); }
  });
  main.addEventListener('focusout', (e) => {
    if (rendering) return;
    if (e.target === el.title || e.target === el.ta) { jetzt(); setTimeout(nachBlur, 0); }
  });
  main.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="neu"]')) return neu();
    if (e.target.closest('[data-act="pin"]')) return anheften();
    if (e.target.closest('[data-act="del"]')) return loeschen();
    const v = e.target.closest('.notiz-view');
    if (v && !e.target.closest('a')) {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && v.contains(sel.anchorNode)) return; // Text wird markiert, nicht bearbeiten
      bearbeiten(offsetAt(v, e.clientX, e.clientY));
      return;
    }
    // Klick auf die leere Fläche unter dem Text
    if (e.target.classList.contains('notiz-paper')) bearbeiten(null);
  });

  sb.channel('notizen').on('postgres_changes', { event: '*', schema: 'public', table: 'notizen' }, debounce(() => { if (geladen) refresh(); }, 400)).subscribe();

  // Nichts verlieren beim Verlassen
  window.addEventListener('hashchange', jetzt);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') jetzt(); });
  window.addEventListener('beforeunload', (e) => { if (beschaeftigt()) { jetzt(); e.preventDefault(); e.returnValue = ''; } });
}

async function ichBin() {
  me = zugang().name;
}

/* ---------- Laden ---------- */
export async function loadNotizen() {
  if (!geladen) {
    $('#notiz-list', root).innerHTML = '<div class="sk" style="height:44px;margin:6px 8px">.</div>'.repeat(3);
    $('#notiz-main', root).innerHTML = '<div class="notiz-paper"><div class="sk" style="height:28px;width:40%;margin-bottom:16px">.</div><div class="sk" style="height:120px">.</div></div>';
  }
  const { data, error } = await sb.from('notizen').select('*').order('updated_at', { ascending: false });
  if (error) {
    $('#notiz-main', root).innerHTML = `<div class="note"><span>Notizen konnten nicht geladen werden: ${esc(error.message)}</span></div>`;
    $('#notiz-list', root).innerHTML = '';
    return;
  }
  const erstes = !geladen;
  geladen = true;
  if (!erstes && (fokusImEditor() || beschaeftigt())) { merge(data); return; }
  notizen = data; sortieren();
  if (!notizen.some((n) => n.id === aktiv)) aktiv = notizen[0]?.id || null;
  renderList(); renderEditor();
}

/** Nach Änderungen der anderen Person: Liste neu, offene Notiz nur, wenn man gerade nicht darin schreibt */
async function refresh() {
  const { data, error } = await sb.from('notizen').select('*').order('updated_at', { ascending: false });
  if (!error) merge(data);
}
function merge(data) {
  const vorher = cur();
  const lokal = vorher && !data.some((n) => n.id === vorher.id) && (fokusImEditor() || beschaeftigt());
  notizen = data;
  if (lokal) notizen.push(vorher); // jemand hat sie gelöscht, während hier geschrieben wird: behalten, Speichern legt sie neu an
  sortieren();
  const n = cur();
  if (!n) {
    if (vorher) toast('Diese Notiz wurde gerade gelöscht.');
    aktiv = notizen[0]?.id || null;
    renderList(); renderEditor();
    return;
  }
  renderList();
  if (fokusImEditor() || beschaeftigt()) { renderMeta(); return; }
  if (!el.title) { renderEditor(); return; }
  if (n.titel !== liveTitle() || n.inhalt !== liveText() || n.angeheftet !== vorher?.angeheftet) renderEditor();
  else renderMeta();
}

/* ---------- Liste ---------- */
function renderList() {
  const box = $('#notiz-list', root); if (!box) return;
  const words = suche.toLowerCase().split(/\s+/).filter(Boolean);
  const anzeige = (n) => (n.id === editorId && el.title ? { titel: liveTitle(), inhalt: liveText() } : n);
  const passt = (n) => { if (!words.length) return true; const a = anzeige(n); const s = (a.titel + '\n' + a.inhalt).toLowerCase(); return words.every((w) => s.includes(w)); };
  const list = notizen.filter(passt);
  if (!notizen.length) { box.innerHTML = '<div class="notiz-leer">Noch keine Notizen.</div>'; return; }
  if (!list.length) { box.innerHTML = '<div class="notiz-leer">Nichts gefunden.</div>'; return; }
  const item = (n) => {
    const a = anzeige(n); const z = zeilen(a.inhalt);
    const titel = a.titel || z[0] || 'Neue Notiz';
    const vorschau = a.titel ? z[0] : z[1];
    return `<button type="button" class="proj-item notiz-item" data-notiz="${n.id}" aria-current="${n.id === aktiv}">
      <span class="notiz-item-t">${esc(titel)}</span>
      <span class="notiz-item-m"><span class="d">${esc(wannKurz(n.updated_at))}</span>${vorschau ? `<span class="p">${esc(vorschau)}</span>` : ''}</span>
    </button>`;
  };
  const pins = list.filter((n) => n.angeheftet), rest = list.filter((n) => !n.angeheftet);
  box.innerHTML = pins.length
    ? `<div class="proj-group">Angeheftet</div>${pins.map(item).join('')}${rest.length ? `<div class="proj-group">Notizen</div>${rest.map(item).join('')}` : ''}`
    : rest.map(item).join('');
}

/* ---------- Editor ---------- */
function renderEditor() {
  const main = $('#notiz-main', root); if (!main) return;
  rendering = true;
  try { editorAufbauen(main); } finally { rendering = false; }
}
function editorAufbauen(main) {
  const n = cur();
  editorId = n?.id || null;
  dirty = false;
  if (!n) {
    main.innerHTML = `<div class="notiz-paper notiz-empty">
      <p>Schreibt hier Ideen, Gedanken und alles, was ihr nicht vergessen wollt.</p>
      <button type="button" class="btn primary" data-act="neu">${I.plus}Neue Notiz</button>
    </div>`;
    return;
  }
  localStorage.setItem(KEY, n.id);
  main.innerHTML = `<div class="notiz-bar">
      <span class="notiz-meta"></span>
      <span class="saved notiz-status" role="status"></span>
      <span class="spacer"></span>
      <button type="button" class="btn ghost notiz-pin" data-act="pin" aria-pressed="${!!n.angeheftet}">${I.pin}<span>${n.angeheftet ? 'Angeheftet' : 'Anheften'}</span></button>
      <button type="button" class="btn ghost danger-t" data-act="del">${I.trash}<span>Löschen</span></button>
    </div>
    <div class="notiz-paper">
      <h1 class="proj-title notiz-title" contenteditable="plaintext-only" role="textbox" aria-label="Titel" data-ph="Titel" spellcheck="true">${esc(n.titel || '')}</h1>
      <label class="sr" for="notiz-text">Text der Notiz</label>
      <textarea class="notiz-text" id="notiz-text" placeholder="Einfach losschreiben …" spellcheck="true"></textarea>
      <div class="notiz-view" hidden></div>
    </div>`;
  el.ta.value = n.inhalt || '';
  renderMeta();
  ansicht();
}

function renderMeta() {
  const n = cur(); const m = $('.notiz-meta', root); if (!n || !m) return;
  const wann = wannLang(n.updated_at);
  m.textContent = n.geaendert_von ? `Zuletzt geändert von ${n.geaendert_von}, ${wann}` : `Zuletzt geändert ${wann}`;
  const p = $('.notiz-pin', root);
  if (p) { p.setAttribute('aria-pressed', String(!!n.angeheftet)); p.querySelector('span').textContent = n.angeheftet ? 'Angeheftet' : 'Anheften'; }
}

/** Nach dem Verlassen des Editors: inzwischen eingetroffene Änderungen der anderen Person übernehmen */
function nachBlur() {
  if (fokusImEditor()) return;
  const n = cur();
  if (n && n.id === editorId && !beschaeftigt() && (n.titel !== liveTitle() || n.inhalt !== liveText())) renderEditor();
  else ansicht();
}

function grow() {
  const ta = el.ta; if (!ta || ta.hidden) return;
  ta.style.height = 'auto';
  if (ta.scrollHeight) ta.style.height = ta.scrollHeight + 'px'; // 0, solange der Reiter verborgen ist
}

/** Lesemodus mit klickbaren Links, solange nicht im Text geschrieben wird */
function ansicht() {
  const ta = el.ta, v = el.view; if (!ta || !v) return;
  if (document.activeElement === ta) return;
  const zeigen = hatLink(ta.value);
  if (zeigen) v.innerHTML = linkify(ta.value);
  v.hidden = !zeigen; ta.hidden = zeigen;
  grow();
}

/** In den Text wechseln, Cursor an Position (null = Ende) */
function bearbeiten(pos) {
  const ta = el.ta, v = el.view; if (!ta) return;
  ta.hidden = false; if (v) v.hidden = true;
  grow();
  ta.focus({ preventScroll: pos === null ? false : true });
  const p = pos == null ? ta.value.length : Math.min(pos, ta.value.length);
  ta.setSelectionRange(p, p);
}

function offsetAt(view, x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); node = p?.offsetNode; off = p?.offset ?? 0; }
  else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); node = r?.startContainer; off = r?.startOffset ?? 0; }
  if (!node || !view.contains(node)) return null;
  try { const r = document.createRange(); r.setStart(view, 0); r.setEnd(node, off); return r.toString().length; } catch { return null; }
}

/* ---------- Speichern ---------- */
function planen() { clearTimeout(timer); timer = setTimeout(() => { timer = null; speichern(); }, SAVE_MS); }
function jetzt() { if (timer !== null) { clearTimeout(timer); timer = null; } speichern(); }

function speichern() {
  if (!dirty) return chain; // nur speichern, was hier getippt wurde (sonst würde ein alter Stand fremde Änderungen überschreiben)
  const n = notizen.find((x) => x.id === editorId); if (!n || !el.title || !el.ta) return chain;
  dirty = false;
  const snap = { id: n.id, titel: liveTitle(), inhalt: liveText() };
  if (snap.titel || snap.inhalt) frisch.delete(snap.id);
  inflight++;
  chain = chain.then(() => schreiben(snap)).catch(() => {}).finally(() => { inflight--; });
  return chain;
}

async function schreiben(snap) {
  const n = notizen.find((x) => x.id === snap.id);
  if (!n) return;
  if (n.titel === snap.titel && n.inhalt === snap.inhalt) return;
  if (aktiv === snap.id) status('Speichert …');
  const vorher = { titel: n.titel || '', inhalt: n.inhalt || '' };
  const values = { titel: snap.titel, inhalt: snap.inhalt, geaendert_von: me || null };
  let { data, error } = await sb.from('notizen').update(values).eq('id', snap.id).select();
  if (!error && !data?.length) {
    // Inzwischen woanders gelöscht: mit dem aktuellen Stand neu anlegen, damit nichts verloren geht
    const { created_at, updated_at, ...rest } = n;
    ({ data, error } = await sb.from('notizen').insert({ ...rest, ...values }).select());
  }
  if (error) {
    if (editorId === snap.id) { dirty = true; status('Nicht gespeichert', true); }
    toast('Speichern fehlgeschlagen: ' + error.message);
    return;
  }
  const ziel = notizen.find((x) => x.id === snap.id);
  if (ziel) Object.assign(ziel, data?.[0] || values);
  // ⌘Z außerhalb des Textfelds holt den Stand von vor dem Bearbeiten zurück (ein Schritt je Notiz)
  if (vorher.titel || vorher.inhalt) merkeRueckgaengig('Notiz geändert', async () => {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    dirty = false;
    const { data: d2, error: e3 } = await sb.from('notizen').update({ ...vorher, geaendert_von: me || null }).eq('id', snap.id).select();
    if (e3) throw e3;
    const x = notizen.find((y) => y.id === snap.id); if (x) Object.assign(x, d2?.[0] || vorher);
    sortieren(); renderList();
    if (aktiv === snap.id) oeffnen(snap.id, { ohneSpeichern: true });
  }, `notiz:${snap.id}`);
  sortieren();
  renderList();
  if (aktiv === snap.id) { renderMeta(); status('Gespeichert'); }
}

/* ---------- Aktionen ---------- */
function oeffnen(id, { ohneSpeichern = false } = {}) {
  if (id === aktiv && el.title) return;
  const alt = aktiv;
  if (!ohneSpeichern) jetzt();
  aktiv = id;
  if (alt && alt !== id) leereEntfernen(alt);
  renderList(); renderEditor();
}

/** Frisch angelegte, leere Notiz beim Verlassen still entfernen */
function leereEntfernen(id) {
  if (!frisch.has(id)) return;
  frisch.delete(id);
  const n = notizen.find((x) => x.id === id);
  if (!n || n.titel || n.inhalt || n.angeheftet) return;
  notizen = notizen.filter((x) => x.id !== id);
  chain = chain.then(async () => {
    await sb.from('notizen').delete().eq('id', id);
    if (notizen.some((x) => x.id === id) && aktiv !== id) { notizen = notizen.filter((x) => x.id !== id); renderList(); }
  }).catch(() => {});
}

async function neu() {
  jetzt();
  const alt = aktiv;
  const { data, error } = await sb.from('notizen').insert({ titel: '', inhalt: '', geaendert_von: me || null }).select().single();
  if (error) { toast('Neue Notiz ging nicht: ' + error.message); return; }
  jetzt(); // falls während des Anlegens noch getippt wurde
  if (!notizen.some((n) => n.id === data.id)) notizen.push(data);
  frisch.add(data.id);
  sortieren();
  if (suche) { suche = ''; const s = $('#notiz-suche', root); if (s) s.value = ''; }
  aktiv = data.id;
  if (alt && alt !== data.id) leereEntfernen(alt);
  renderList(); renderEditor();
  el.title?.focus();
}

async function anheften() {
  const n = cur(); if (!n) return;
  const wert = !n.angeheftet;
  n.angeheftet = wert; sortieren(); renderList(); renderMeta();
  chain = chain.then(async () => {
    const { data, error } = await sb.from('notizen').update({ angeheftet: wert }).eq('id', n.id).select();
    if (error) { toast('Ging nicht: ' + error.message); n.angeheftet = !wert; }
    else if (data?.[0]) { const z = notizen.find((x) => x.id === n.id); if (z) Object.assign(z, { angeheftet: data[0].angeheftet, updated_at: data[0].updated_at }); }
    sortieren(); renderList(); if (aktiv === n.id) renderMeta();
  }).catch(() => {});
}

function loeschen() {
  const n = cur(); if (!n || n.id !== editorId) return;
  if (timer !== null) { clearTimeout(timer); timer = null; }
  const row = { ...n, titel: liveTitle(), inhalt: liveText() };
  sortieren();
  const idx = notizen.indexOf(n);
  notizen = notizen.filter((x) => x.id !== n.id); frisch.delete(n.id);
  oeffnen((notizen[idx] || notizen[idx - 1])?.id || null, { ohneSpeichern: true });
  const leer = !row.titel && !row.inhalt;
  chain = chain.then(async () => {
    const { error } = await sb.from('notizen').delete().eq('id', row.id);
    if (error) { toast('Löschen fehlgeschlagen: ' + error.message); refresh(); return; }
    if (leer) { toast('Leere Notiz gelöscht'); return; }
    const name = row.titel || zeilen(row.inhalt)[0] || 'Notiz';
    const zurueck = async () => {
      if (notizen.some((x) => x.id === row.id)) return;
      const { data, error: e2 } = await sb.from('notizen').insert(row).select().single();
      if (e2) { toast('Wiederherstellen ging nicht: ' + e2.message); return; }
      if (!notizen.some((x) => x.id === data.id)) notizen.push(data);
      sortieren();
      oeffnen(data.id);
    };
    merkeRueckgaengig('Notiz gelöscht', zurueck);
    toast(`„${name.length > 40 ? name.slice(0, 40) + '…' : name}“ gelöscht`, { label: 'Rückgängig', run: zurueck });
  }).catch(() => {});
}
