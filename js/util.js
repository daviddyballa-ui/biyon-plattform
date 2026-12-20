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
export const FORMAT_FARBE = { Reel: '#56112a', Bild: '#b07d4f', Karussell: '#6f8a74' };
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
document.addEventListener('error', (e) => { const t = e.target; if (t?.classList?.contains('pv')) t.outerHTML = PH; }, true);

/* ---------- Toast ---------- */
let toastTimer;
export function toast(msg, action) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.run(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 7000 : 3200);
}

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
  let top = r.bottom + 6; if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
  el.style.left = left + 'px'; el.style.top = top + 'px';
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
