// Rahmen der App: Seitenleiste (auf schmalen Bildschirmen als Schublade) und Schnellsuche mit ⌘K.
// Die Schnellsuche öffnet ohne Animation: sie wird oft und per Tastatur benutzt (wie Raycast).
import { esc, $, $$ } from './util.js';

const slug = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
const ZULETZT = 'biyon.zuletzt';
const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/* ---------- Schublade (schmale Bildschirme) ---------- */
const schmal = matchMedia('(max-width: 1179px)');
function schublade(auf) {
  const side = $('#side'), scrim = $('#side-scrim'), btn = $('#nav-open');
  if (!side) return;
  if (!schmal.matches) { side.removeAttribute('data-auf'); scrim.hidden = true; side.inert = false; return; }
  btn?.setAttribute('aria-expanded', String(auf));
  side.toggleAttribute('data-auf', auf);
  side.inert = !auf;
  if (auf) { scrim.hidden = false; requestAnimationFrame(() => scrim.setAttribute('data-auf', '')); side.querySelector('[aria-current="page"], a')?.focus({ preventScroll: true }); }
  else { scrim.removeAttribute('data-auf'); setTimeout(() => { if (!side.hasAttribute('data-auf')) scrim.hidden = true; }, 220); }
}
export function navSchliessen() { if (schmal.matches) schublade(false); }

/* ---------- Schnellsuche ---------- */
function eintraege() {
  const liste = [];
  for (const a of $$('#side .tabs a')) {
    const name = a.textContent.trim();
    const views = (a.dataset.gruppe || a.dataset.tab).split(' ');
    for (const v of views) {
      const view = document.querySelector(`[data-view="${v}"]`);
      const titel = v === a.dataset.tab ? name : (view?.querySelector('h1')?.textContent.trim() || v);
      const icon = a.querySelector('use')?.getAttribute('href') || '#i-chart';
      liste.push({ id: v, titel, pfad: a.closest('.side-unter') ? 'Social Media' : v === a.dataset.tab ? '' : name, href: `#${v}`, icon });
      if (!view) continue;
      const subs = [];
      for (const el of view.querySelectorAll('[data-sub]')) {
        if (el.parentElement.closest('[data-sub]')) continue;
        const l = el.dataset.sub;
        if (!subs.includes(l)) subs.push(l);
      }
      if (subs.length > 1) subs.forEach((l) => liste.push({ id: `${v}/${slug(l)}`, titel: l, pfad: titel, href: `#${v}/${slug(l)}`, icon }));
    }
  }
  return liste;
}
function treffer(e, q) {
  if (!q) return 1;
  const t = norm(e.titel), p = norm(e.pfad);
  if (t.startsWith(q)) return 4;
  if (t.split(/[\s-]+/).some((w) => w.startsWith(q))) return 3;
  if (t.includes(q)) return 2;
  if (`${p} ${t}`.includes(q)) return 1.5;
  // Buchstaben in Reihenfolge (z. B. "tab" für "Tour Abrechnungen")
  let i = 0; const s = `${p} ${t}`;
  for (const c of q.replace(/\s/g, '')) { i = s.indexOf(c, i); if (i < 0) return 0; i++; }
  return 1;
}

let alle = [], gezeigt = [], aktiv = 0;
function zeichnen() {
  const q = norm($('#cmdk-in').value.trim());
  const zuletzt = JSON.parse(localStorage.getItem(ZULETZT) || '[]');
  if (!q) {
    const z = zuletzt.map((id) => alle.find((e) => e.id === id)).filter(Boolean).slice(0, 4);
    const rest = alle.filter((e) => !e.pfad || e.id.includes('/') === false).filter((e) => !z.includes(e));
    gezeigt = [...z.map((e) => ({ ...e, gruppe: 'Zuletzt' })), ...rest.filter((e) => !e.id.includes('/')).map((e) => ({ ...e, gruppe: 'Bereiche' }))];
  } else {
    const bewertet = alle.map((e) => ({ e, s: treffer(e, q) })).filter((x) => x.s > 0);
    const gut = bewertet.some((x) => x.s > 1);
    gezeigt = bewertet.filter((x) => !gut || x.s > 1).sort((a, b) => b.s - a.s || (a.e.id.includes('/') ? 1 : 0) - (b.e.id.includes('/') ? 1 : 0)).slice(0, 12).map((x) => x.e);
  }
  aktiv = Math.min(aktiv, Math.max(0, gezeigt.length - 1));
  let gruppe = null;
  $('#cmdk-liste').innerHTML = gezeigt.length ? gezeigt.map((e, i) => {
    const kopf = e.gruppe && e.gruppe !== gruppe ? `<li class="cmdk-g" role="presentation">${(gruppe = e.gruppe)}</li>` : '';
    return `${kopf}<li role="option" id="cmdk-o${i}" data-i="${i}" aria-selected="${i === aktiv}"><svg class="i"><use href="${e.icon}"/></svg><span>${e.pfad ? `<small>${esc(e.pfad)} ›</small> ` : ''}${esc(e.titel)}</span><svg class="i cmdk-enter"><use href="#i-enter"/></svg></li>`;
  }).join('') : `<li class="cmdk-leer">Nichts gefunden für „${esc($('#cmdk-in').value)}“</li>`;
  $('#cmdk-in').setAttribute('aria-activedescendant', gezeigt.length ? `cmdk-o${aktiv}` : '');
}
function waehlen(i) {
  const e = gezeigt[i]; if (!e) return;
  const zuletzt = JSON.parse(localStorage.getItem(ZULETZT) || '[]').filter((x) => x !== e.id);
  localStorage.setItem(ZULETZT, JSON.stringify([e.id, ...zuletzt].slice(0, 6)));
  $('#cmdk').close();
  location.hash = e.href;
}
export function sucheOeffnen() {
  const d = $('#cmdk'); if (d.open) { d.close(); return; }
  alle = eintraege(); aktiv = 0;
  $('#cmdk-in').value = '';
  zeichnen();
  d.showModal();
  $('#cmdk-in').focus();
}

export function initShell() {
  $('#cmdk-kbd').textContent = mac ? '⌘K' : 'Strg K';
  document.addEventListener('click', (e) => { if (e.target.closest('[data-cmdk-open]')) { e.preventDefault(); navSchliessen(); sucheOeffnen(); } });
  document.addEventListener('keydown', (e) => {
    const tippt = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); sucheOeffnen(); return; }
    if (e.key === '/' && !tippt && !$('#cmdk').open && !document.querySelector('dialog[open]')) { e.preventDefault(); sucheOeffnen(); return; }
    if (e.key === 'Escape' && $('#side')?.hasAttribute('data-auf')) schublade(false);
  });
  const inp = $('#cmdk-in');
  inp.addEventListener('input', () => { aktiv = 0; zeichnen(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) { e.preventDefault(); aktiv = (aktiv + 1) % Math.max(1, gezeigt.length); zeichnen(); $(`#cmdk-o${aktiv}`)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) { e.preventDefault(); aktiv = (aktiv - 1 + gezeigt.length) % Math.max(1, gezeigt.length); zeichnen(); $(`#cmdk-o${aktiv}`)?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); waehlen(aktiv); }
  });
  const liste = $('#cmdk-liste');
  liste.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) waehlen(+li.dataset.i); });
  liste.addEventListener('pointermove', (e) => { const li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== aktiv) { aktiv = +li.dataset.i; liste.querySelectorAll('[aria-selected="true"]').forEach((x) => x.setAttribute('aria-selected', 'false')); li.setAttribute('aria-selected', 'true'); } });
  $('#cmdk').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // Schublade
  $('#nav-open')?.addEventListener('click', () => schublade(!$('#side').hasAttribute('data-auf')));
  $('#side-scrim')?.addEventListener('click', () => schublade(false));
  $('#nav-zu')?.addEventListener('click', () => { schublade(false); $('#nav-open')?.focus(); });
  $('#side')?.addEventListener('click', (e) => { if (e.target.closest('.tabs a')) navSchliessen(); });
  schmal.addEventListener('change', () => schublade(false));
  schublade(false);
  // Wischen nach links schließt die Schublade
  let x0 = null, t0 = 0, dx = 0;
  const side = $('#side');
  side.addEventListener('pointerdown', (e) => { if (!schmal.matches || e.pointerType === 'mouse') return; x0 = e.clientX; t0 = Date.now(); dx = 0; });
  side.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = Math.min(0, e.clientX - x0); if (dx < -6) { side.style.transition = 'none'; side.style.transform = `translateX(${dx}px)`; } });
  const los = () => { if (x0 == null) return; x0 = null; side.style.transition = ''; side.style.transform = ''; const v = Math.abs(dx) / Math.max(1, Date.now() - t0); if (dx < -80 || (dx < -10 && v > 0.11)) schublade(false); };
  side.addEventListener('pointerup', los); side.addEventListener('pointercancel', los);
}
