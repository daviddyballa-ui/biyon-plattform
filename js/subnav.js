// Untermenü für lange Seiten: Bereiche mit data-sub="Name" werden zu Reitern direkt unter der Überschrift.
// Gezeigt wird immer nur ein Bereich. Die Auswahl steht in der Adresse (#tour/gaestelisten) und wird je Seite gemerkt.
// Elemente ohne data-sub (Überschrift, Zeitraumwahl) bleiben immer sichtbar. data-sub-pos legt die Reihenfolge fest.
// Steht auf der Seite ein Platzhalter [data-subnav-ort], kommen die Reiter dorthin statt unter die Überschrift.
const slug = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const merk = (v) => 'biyon.sub.' + v;
const beobachtet = new WeakSet();
const signatur = new WeakMap();

/** Gewählter Unterpunkt aus der Adresse, sonst der zuletzt gewählte. */
export function aktuellerSub(view) {
  const [v, s] = location.hash.slice(1).split('/');
  if (v === view && s) return s;
  return localStorage.getItem(merk(view)) || '';
}

export function subnav(view) {
  if (!view) return;
  if (!beobachtet.has(view)) {
    beobachtet.add(view);
    let geplant = false;
    new MutationObserver(() => { if (!geplant) { geplant = true; requestAnimationFrame(() => { geplant = false; subnav(view); }); } })
      .observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-sub'] });
  }
  const name = view.dataset.view;
  const teile = [...view.querySelectorAll('[data-sub]')].filter((el) => !el.parentElement.closest('[data-sub]'));
  const reiter = [];
  for (const el of teile) {
    const l = el.dataset.sub;
    if (!reiter.some((r) => r.l === l)) reiter.push({ l, s: slug(l), pos: Number(el.dataset.subPos ?? 50) + reiter.length / 100 });
  }
  reiter.sort((a, b) => a.pos - b.pos);
  const ort = view.querySelector('[data-subnav-ort]');
  let bar = ort ? ort.querySelector(':scope > .subnav') : view.querySelector(':scope > .subnav');
  if (ort) view.querySelector(':scope > .subnav')?.remove();
  if (reiter.length < 2) { bar?.remove(); teile.forEach((el) => el.classList.remove('sub-aus')); return; }
  const gewuenscht = aktuellerSub(name);
  const aktiv = (reiter.find((r) => r.s === gewuenscht) || reiter[0]).s;
  const sig = reiter.map((r) => r.s).join('|') + '#' + aktiv;
  if (!bar) {
    bar = document.createElement('nav');
    bar.className = 'subnav';
    bar.setAttribute('aria-label', 'Bereiche dieser Seite');
    const kopf = view.querySelector(':scope > .page-head');
    if (ort) ort.append(bar); else if (kopf) kopf.after(bar); else view.prepend(bar);
    signatur.delete(view);
  }
  if (signatur.get(view) !== sig) {
    signatur.set(view, sig);
    bar.innerHTML = reiter.map((r) => `<a href="#${name}/${r.s}"${r.s === aktiv ? ' aria-current="true"' : ''}>${r.l}</a>`).join('')
      + `<label class="subnav-wahl"><span>Ansicht</span><select class="select">${reiter.map((r) => `<option value="${r.s}"${r.s === aktiv ? ' selected' : ''}>${r.l}</option>`).join('')}</select></label>`;
    bar.querySelector('select').addEventListener('change', (e) => { location.hash = `#${name}/${e.target.value}`; });
    passend(bar);
  }
  for (const el of teile) el.classList.toggle('sub-aus', slug(el.dataset.sub) !== aktiv);
}

// Passen die Reiter am Handy nicht nebeneinander, wird daraus ein Auswahlfeld.
const handy = matchMedia('(max-width: 760px)');
function passend(bar) {
  bar.classList.remove('eng');
  if (handy.matches && bar.clientWidth) bar.classList.toggle('eng', [...bar.querySelectorAll('a')].some((a) => a.scrollWidth > a.clientWidth + 1) || bar.scrollWidth > bar.clientWidth + 1);
}
addEventListener('resize', () => document.querySelectorAll('.page:not([hidden]) .subnav').forEach(passend));

/** Beim Klick auf einen Reiter: merken, anzeigen, nach oben. */
export function subWaehlen(view, s) {
  localStorage.setItem(merk(view), s);
  subnav(document.querySelector(`[data-view="${view}"]`));
}
