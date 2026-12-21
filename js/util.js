// Gemeinsame Helfer: Datum (Europe/Berlin), Zahlen, Escaping, kleine UI-Bausteine.

export const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const fDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
const fHour = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' });
const fTime = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });

const toDate = (v) => (v instanceof Date ? v : new Date(typeof v === 'string' ? v.replace(' ', 'T') : v));
/** Kalendertag in Berlin als 'JJJJ-MM-TT'. */
export const berlinDay = (v) => fDay.format(toDate(v));
export const berlinHour = (v) => parseInt(fHour.format(toDate(v)), 10);
export const berlinTime = (v) => fTime.format(toDate(v));
export const today = () => berlinDay(Date.now());

function parts(s) { const [y, m, d] = s.split('-').map(Number); return [y, m, d]; }
export function addDays(s, n) { const [y, m, d] = parts(s); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
export function addMonths(s, n) { const [y, m] = parts(s); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); }
export function lastOfMonth(s) { return addDays(addMonths(s, 1), -1); }
/** 0 = Montag … 6 = Sonntag */
export function weekday(s) { const [y, m, d] = parts(s); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; }
export const monday = (s) => addDays(s, -weekday(s));
export const diffDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function dm(s) { const [, m, d] = s.split('-'); return `${d}.${m}.`; }
export function dmy(s) { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; }
export function dayLong(s) { const [y, m, d] = parts(s); return `${d}. ${MONATE[m - 1]} ${y}`; }
export function isoWeek(s) {
  const [y, m, d] = parts(s);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7));
  const w1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t - w1) / 864e5 - 3 + ((w1.getUTCDay() + 6) % 7)) / 7);
}
export function rangeLabel(a, b) {
  const [ya, ma, da] = parts(a); const [yb, mb, db] = parts(b);
  if (ya === yb && ma === mb) return `${da}.–${db}. ${MONATE[mb - 1]} ${yb}`;
  if (ya === yb) return `${da}. ${MONATE[ma - 1]} – ${db}. ${MONATE[mb - 1]} ${yb}`;
  return `${da}. ${MONATE[ma - 1]} ${ya} – ${db}. ${MONATE[mb - 1]} ${yb}`;
}
export function days(a, b) { const out = []; for (let s = a; s <= b; s = addDays(s, 1)) out.push(s); return out; }

export const nf = new Intl.NumberFormat('de-DE');
export const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + nf.format(Math.abs(n));

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const icon = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Instagram-Format aus media_type/product_type */
export function format(p) {
  const t = (p.media_type || '').toUpperCase();
  const pt = (p.product_type || '').toUpperCase();
  if (t === 'CAROUSEL_ALBUM') return 'Karussell';
  if (t === 'VIDEO' || pt === 'REELS') return 'Reel';
  return 'Bild';
}
export const FORMAT_FARBE = { Reel: '#a8436a', Bild: '#e09a5f', Karussell: '#7fa08f' };
export const FORMAT_CLASS = { Reel: 'reel', Bild: 'bild', Karussell: 'karussell' };

/** Vorschau: Thumbnail/Bild, sonst erstes Videobild */
export function preview(p) {
  if (p.thumbnail_url) return { kind: 'img', url: p.thumbnail_url };
  const u = p.media_url || '';
  if (!u) return null;
  const isVideo = /\.mp4(\?|$)/i.test(u) || ((p.media_type || '').toUpperCase() === 'VIDEO');
  return { kind: isVideo ? 'video' : 'img', url: u };
}
const PH = '<div class="ph">Vorschau nicht mehr verfügbar</div>';
export function previewHtml(p, alt = '') {
  const v = preview(p);
  if (!v) return PH;
  if (v.kind === 'video') return `<video class="pv" src="${esc(v.url)}#t=0.5" preload="metadata" muted playsinline tabindex="-1" aria-hidden="true"></video>`;
  return `<img class="pv" src="${esc(v.url)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">`;
}
// Abgelaufene Instagram-CDN-Links durch Platzhalter ersetzen
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t?.classList?.contains('pv')) t.outerHTML = PH;
  // Kaputte Vorschaubilder in Listen: stattdessen das passende Symbol
  else if (t?.dataset?.ersatz) t.outerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${t.dataset.ersatz === 'reel' ? 'reel' : 'bild'}"/></svg>`;
}, true);

/* ---------- Toast ---------- */
/* ---------- Meldungen (nach Sonner: gestapelt unten rechts, wischen zum Schließen) ---------- */
// Aufruf wie bisher: toast('Gespeichert') oder toast('Gelöscht', { label: 'Rückgängig', run() {} })
const SICHTBAR = 3, LUECKE = 14, DAUER = 4000, DAUER_AKTION = 7000;
let meldungen = [], aufgeklappt = false;
function toaster() { return document.querySelector('#toaster ol'); }
function stapeln() {
  let y = 0;
  meldungen.forEach((m, i) => {
    const el = m.el;
    const h = el.offsetHeight;
    if (aufgeklappt) {
      el.style.transform = `translateY(${-y}px)`;
      el.style.opacity = i < 6 ? '1' : '0';
    } else {
      el.style.transform = `translateY(${-i * LUECKE}px) scale(${1 - i * 0.05})`;
      el.style.opacity = i < SICHTBAR ? '1' : '0';
    }
    el.style.zIndex = String(100 - i);
    el.toggleAttribute('data-hinten', i > 0 && !aufgeklappt);
    y += h + 8;
  });
  const ol = toaster(); if (ol) ol.style.height = aufgeklappt ? `${y}px` : `${(meldungen[0]?.el.offsetHeight || 0) + Math.min(meldungen.length - 1, SICHTBAR - 1) * LUECKE}px`;
}
function weg(m, richtung) {
  if (m.weg) return; m.weg = true;
  clearTimeout(m.timer);
  meldungen = meldungen.filter((x) => x !== m);
  m.el.style.transition = 'transform 200ms var(--ease-out), opacity 200ms var(--ease-out)';
  m.el.style.opacity = '0';
  m.el.style.transform = richtung ? `translateX(${richtung}px)` : 'translateY(100%)';
  setTimeout(() => m.el.remove(), 220);
  stapeln();
}
function starten(m) { clearTimeout(m.timer); m.start = Date.now(); m.timer = setTimeout(() => weg(m), m.rest); }
function anhalten(m) { clearTimeout(m.timer); m.rest = Math.max(800, m.rest - (Date.now() - m.start)); }
export function toast(msg, action) {
  const ol = toaster(); if (!ol) return;
  verbinden(ol);
  const el = document.createElement('li');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  const m = { el, rest: action ? DAUER_AKTION : DAUER };
  if (action) el.querySelector('button').onclick = () => { weg(m); action.run(); };
  // Wischen nach rechts schließt; ein schneller Wurf reicht (Geschwindigkeit statt fester Strecke)
  let x0 = null, t0 = 0, dx = 0;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || x0 != null) return; x0 = e.clientX; t0 = Date.now(); dx = 0; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = e.clientX - x0; el.style.transform = `translateX(${dx > 0 ? dx : dx / 6}px)`; });
  const los = () => { if (x0 == null) return; x0 = null; el.style.transition = ''; const v = Math.abs(dx) / Math.max(1, Date.now() - t0); if (dx > 60 || (dx > 8 && v > 0.11)) weg(m, 360); else stapeln(); };
  el.addEventListener('pointerup', los); el.addEventListener('pointercancel', los);
  meldungen.unshift(m);
  ol.prepend(el);
  stapeln();
  if (document.hidden || aufgeklappt) m.start = Date.now(); else starten(m);
  if (meldungen.length > 6) weg(meldungen.at(-1));
}
// Beim Überfahren aufklappen und Zeit anhalten; ebenso, wenn der Tab im Hintergrund ist
function verbinden(ol) {
  if (ol.dataset.an) return; ol.dataset.an = '1';
  ol.addEventListener('pointerenter', () => { aufgeklappt = true; meldungen.forEach(anhalten); stapeln(); });
  ol.addEventListener('pointerleave', () => { aufgeklappt = false; meldungen.forEach(starten); stapeln(); });
}
document.addEventListener('visibilitychange', () => meldungen.forEach(document.hidden ? anhalten : starten));

/* ---------- Popover ---------- */
let openPop = null;
export function closePop() { if (openPop) { openPop.el.remove(); openPop.anchor?.setAttribute('aria-expanded', 'false'); openPop.anchor?.focus({ preventScroll: true }); openPop = null; } }
export function popover(anchor, html, onClick) {
  const keep = openPop?.anchor === anchor;
  closePop();
  if (keep) return null;
  const el = document.createElement('div');
  el.className = 'pop';
  el.setAttribute('role', 'dialog');
  el.innerHTML = html;
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = Math.min(r.right - w, window.innerWidth - w - 8); left = Math.max(8, left);
  let top = r.bottom + 6; const oben = top + h > window.innerHeight - 8; if (oben) top = Math.max(8, r.top - h - 6);
  el.style.left = left + 'px'; el.style.top = top + 'px';
  // vom Auslöser her aufgehen (nicht aus der Mitte)
  el.style.transformOrigin = `${Math.min(w, Math.max(0, r.left + r.width / 2 - left))}px ${oben ? '100%' : '0'}`;
  anchor.setAttribute('aria-expanded', 'true');
  openPop = { el, anchor };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { onClick(b.dataset.v, b, el); } });
  el.addEventListener('change', (e) => onClick(null, e.target, el));
  (el.querySelector('button, select, input') || el).focus({ preventScroll: true });
  return el;
}
document.addEventListener('mousedown', (e) => { if (openPop && !openPop.el.contains(e.target) && !openPop.anchor.contains(e.target)) closePop(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openPop) { e.preventDefault(); closePop(); } });
window.addEventListener('resize', () => closePop());

/* ---------- Tooltip ---------- */
export function tip(html, x, y) {
  const el = document.getElementById('tip');
  if (!html) { el.hidden = true; return; }
  el.innerHTML = html; el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px';
  el.style.top = Math.max(8, y - h - 10) + 'px';
}

export const FARBEN = [
  { name: 'Gelb', farbe: '#FFE45C' }, { name: 'Blau', farbe: '#9CC8FF' }, { name: 'Lila', farbe: '#CDB4F5' },
  { name: 'Grün', farbe: '#9FE0B2' }, { name: 'Salbei', farbe: '#CFE8D2' }, { name: 'Rot', farbe: '#F3C9C4' },
  { name: 'Orange', farbe: '#FCE1C2' }, { name: 'Grau', farbe: '#E7E1D8' },
];

/* ---------- ⌘Z / Strg+Z: Rückgängig in allen Plänen ----------
 * Jede Seite meldet eine Änderung mit merkeRueckgaengig(beschreibung, rueckgaengig).
 * ⌘Z nimmt die letzte zurück. Wird gerade in einem Feld getippt, macht der Browser
 * wie gewohnt das Tippen rückgängig; erst danach greifen die gespeicherten Schritte. */
const rueckStapel = [];
let rueckLaeuft = false;
export function merkeRueckgaengig(beschreibung, rueckgaengig, schluessel) {
  if (rueckLaeuft) return; // Änderungen beim Zurücknehmen selbst nicht wieder merken
  const seite = location.hash.split('/')[0] || '#';
  // Mehrere Speicherungen derselben Sache hintereinander (z. B. beim Tippen) sind ein Schritt: der älteste Stand bleibt
  const letzter = rueckStapel.at(-1);
  if (schluessel && letzter?.schluessel === schluessel && letzter.seite === seite) return;
  rueckStapel.push({ beschreibung, rueckgaengig, seite, schluessel });
  if (rueckStapel.length > 60) rueckStapel.shift();
}
const tippt = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName)) && el.dataset.getippt === '1';
document.addEventListener('input', (e) => { if (e.target?.dataset) e.target.dataset.getippt = '1'; }, true);
document.addEventListener('focusout', (e) => { if (e.target?.dataset?.getippt) delete e.target.dataset.getippt; }, true);
document.addEventListener('keydown', async (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
  if (tippt(document.activeElement) || document.querySelector('dialog[open]')) return;
  const seite = location.hash.split('/')[0] || '#';
  let i = rueckStapel.length - 1;
  while (i >= 0 && rueckStapel[i].seite !== seite) i--;
  if (i < 0) return;
  e.preventDefault();
  const [schritt] = rueckStapel.splice(i, 1);
  rueckLaeuft = true;
  try { await schritt.rueckgaengig(); toast(`Rückgängig: ${schritt.beschreibung}`); }
  catch (err) { toast(`Rückgängig ging nicht: ${err?.message || err}`); }
  finally { rueckLaeuft = false; }
});
