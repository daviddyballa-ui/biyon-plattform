// Wochenplan: Montag bis Sonntag, To-dos mit Farbe, Legende, Priorität, Drag & Drop, Termine aus Biyons Kalender.
import { zeigeAbrechnungsErinnerung } from './erinnerung.js';
import { initDaily, loadDaily } from './daily.js';
import {
  TAGE, berlinDay, berlinTime, today, addDays, monday, dm, isoWeek, rangeLabel, esc, icon, debounce, $, $$,
  toast, popover, closePop, FARBEN, merkeRueckgaengig,
} from './util.js';
import { TEAM } from './projekte.js';

let sb;
let week = monday(today());
let items = [], legende = [], termine = [];
let pendingReload = false;
const BEREICHE = [
  { k: 'top', l: 'Wichtigste To-Dos', open: true },
];
const MAX_EBENE = 3;
let ausgeblendet = new Set(); // Kalender-Termine (nach Titel), die im Wochenplan nicht erscheinen sollen
const PRIO = { 1: 'Hoch', 2: 'Mittel', 3: 'Niedrig' };
/** Schrift wie in Notion: orange fett für Wichtiges, gelb, nur fett. */
const SCHRIFT = [
  { k: 'normal', l: 'Normal', v: { textfarbe: null, fett: false } },
  { k: 'wichtig', l: 'Wichtig (orange, fett)', v: { textfarbe: '#C8640F', fett: true } },
  { k: 'gelb', l: 'Gelb', v: { textfarbe: '#A87A12', fett: false } },
  { k: 'fett', l: 'Fett', v: { textfarbe: null, fett: true } },
];
const schriftVon = (it) => SCHRIFT.find((x) => (x.v.textfarbe || null) === (it.textfarbe || null) && x.v.fett === !!it.fett)?.k || 'normal';
/** Ansicht: nur eine Person, Erledigte ausblenden. Bleibt pro Gerät gespeichert. */
const ansicht = { wer: '', ohneErledigte: false, ...JSON.parse(localStorage.getItem('biyon.wp.ansicht') || '{}') };
const merkeAnsicht = () => localStorage.setItem('biyon.wp.ansicht', JSON.stringify(ansicht));
const sichtbar = (it) => !(ansicht.ohneErledigte && it.erledigt) && !(ansicht.wer && it.zustaendig !== ansicht.wer);
const kuerzel = (n) => n.slice(0, 1).toUpperCase();
const openSecs = new Set(JSON.parse(localStorage.getItem('biyon.wp.open') || '[]'));

export function initWochenplan(client) {
  initDaily(client);
  sb = client;
  $('#wp-prev').addEventListener('click', () => { week = addDays(week, -7); loadWochenplan(); });
  $('#wp-next').addEventListener('click', () => { week = addDays(week, 7); loadWochenplan(); });
  $('#wp-today').addEventListener('click', () => { week = monday(today()); loadWochenplan(); });
  $('#wp-legend-edit').addEventListener('click', (e) => {
    const p = $('#wp-legend-panel'); p.hidden = !p.hidden; e.currentTarget.setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) renderLegendEditor();
  });
  const head = $('#view-wochenplan .page-head');
  const sortBtn = document.createElement('button');
  sortBtn.className = 'btn'; sortBtn.id = 'wp-sort'; sortBtn.type = 'button';
  sortBtn.innerHTML = `${icon('sort')}Nach Priorität ordnen`;
  sortBtn.title = 'Ordnet jede Liste: Hoch, Mittel, Niedrig, dann ohne Priorität';
  head.insertBefore(sortBtn, $('#wp-legend-edit'));
  sortBtn.addEventListener('click', sortByPrio);

  // Fortschritt der Woche, direkt hinter der Wochen-Navigation
  const prog = document.createElement('span');
  prog.className = 'wp-progress'; prog.id = 'wp-progress';
  head.insertBefore(prog, $('#wp-saved'));

  // Woche vorbereiten, Filter nach Person, Erledigte ausblenden
  const tools = document.createElement('div');
  tools.className = 'wp-tools';
  tools.innerHTML = `<button class="btn" id="wp-prep" type="button" aria-haspopup="dialog" aria-expanded="false" title="Offene Aufgaben aus der Vorwoche übernehmen">${icon('week')}Woche vorbereiten</button>
    <label class="sr" for="wp-wer">Aufgaben von</label>
    <select class="select" id="wp-wer"><option value="">Alle Personen</option>${TEAM.map((n) => `<option ${ansicht.wer === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <button class="btn" id="wp-hide-done" type="button" aria-pressed="${ansicht.ohneErledigte}">Erledigte ausblenden</button>`;
  head.insertBefore(tools, sortBtn);
  // alle Werkzeuge in einer Gruppe, damit sie auf dem Handy als eine wischbare Zeile stehen
  tools.append(sortBtn, $('#wp-legend-edit'));
  // Auf dem Handy wischbar: am Rand einblenden, auf welcher Seite es weitergeht
  const rand = () => {
    const rest = tools.scrollWidth - tools.clientWidth - tools.scrollLeft;
    const m = [tools.scrollLeft > 4 && 'links', rest > 4 && 'rechts'].filter(Boolean).join(' ');
    if (m) tools.dataset.mehr = m; else delete tools.dataset.mehr;
  };
  tools.addEventListener('scroll', rand, { passive: true });
  new ResizeObserver(rand).observe(tools);
  $('#wp-prep').addEventListener('click', (e) => wocheVorbereiten(e.currentTarget));
  $('#wp-wer').addEventListener('change', (e) => { ansicht.wer = e.target.value; merkeAnsicht(); render(); });
  $('#wp-hide-done').addEventListener('click', (e) => {
    ansicht.ohneErledigte = !ansicht.ohneErledigte; merkeAnsicht();
    e.currentTarget.setAttribute('aria-pressed', String(ansicht.ohneErledigte)); render();
  });

  const grid = $('#wp-week');
  grid.addEventListener('click', onClick);
  grid.addEventListener('change', onChange);
  grid.addEventListener('keydown', onKey);
  grid.addEventListener('focusin', (e) => { if (e.target.classList.contains('txt')) e.target.dataset.orig = e.target.textContent; });
  grid.addEventListener('focusout', onBlur);
  grid.addEventListener('toggle', (e) => { const d = e.target; if (d.matches?.('details.sec')) { d.open ? openSecs.add(d.dataset.k) : openSecs.delete(d.dataset.k); localStorage.setItem('biyon.wp.open', JSON.stringify([...openSecs])); } }, true);
  bindDnD(grid);

  sb.channel('wp').on('postgres_changes', { event: '*', schema: 'public', table: 'wp_items' }, softReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'wp_legende' }, softReload).subscribe();
}

const softReload = debounce(() => {
  if ($('#view-wochenplan').hidden) return;
  if (document.activeElement?.closest('#wp-week, #wp-legend-panel')) { pendingReload = true; return; }
  loadWochenplan(true);
}, 400);

/** Montag der Woche, die gerade gezeigt wird (für Einsprechen). */
export const angezeigteWoche = () => week;

export async function loadWochenplan(quiet) {
  zeigeAbrechnungsErinnerung(sb, $('#wp-erinnerung')).catch(() => {});
  loadDaily().catch(() => {});
  $('#wp-title').textContent = `Woche ${isoWeek(week)} · ${rangeLabel(week, addDays(week, 6))}`;
  if (!quiet) $('#wp-week').innerHTML = TAGE.map((t) => `<section class="day"><div class="day-h"><h2>${t}</h2></div><div class="sec"><div class="sk" style="height:18px;margin:6px">.</div><div class="sk" style="height:18px;margin:6px;width:70%">.</div></div></section>`).join('');
  const [a, b, c, aus] = await Promise.all([
    sb.from('wp_items').select('*').eq('woche', week).order('position'),
    sb.from('wp_legende').select('*').order('position'),
    sb.from('termine').select('*').eq('kalender', 'Biyon David').gte('beginn', addDays(week, -1)).lte('beginn', addDays(week, 8)).order('beginn'),
    sb.from('termine_ausgeblendet').select('titel'),
  ]);
  const err = a.error || b.error || c.error;
  if (err) { $('#wp-week').innerHTML = `<div class="note" style="margin:16px">${icon('info')}<span>Wochenplan konnte nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  ausgeblendet = new Set((aus.data || []).map((x) => x.titel));
  // Routine, Lesen/Lernen und Notizen gibt es nicht mehr: alte Einträge dort bleiben gespeichert, werden aber nicht gezeigt
  items = a.data.filter((x) => BEREICHE.some((bb) => bb.k === x.bereich)); legende = b.data;
  termine = c.data.filter((x) => { const d = berlinDay(x.beginn); return d >= week && d <= addDays(week, 6) && !ausgeblendet.has(x.titel); });
  render();
}

const lgMap = () => new Map(legende.map((l) => [l.id, l]));
const colorOf = (it, m = lgMap()) => it.farbe || m.get(it.legende_id)?.farbe || null;
const listOf = (tag, bereich) => items.filter((x) => x.tag === tag && x.bereich === bereich).sort((a, b) => a.position - b.position);

function render() {
  const t = today();
  const m = lgMap();
  renderLegendChips();
  renderFortschritt();
  $('#wp-week').innerHTML = TAGE.map((name, tag) => {
    const d = addDays(week, tag);
    const tm = termine.filter((x) => berlinDay(x.beginn) === d);
    return `<section class="day ${d === t ? 'today' : d < t ? 'past' : ''}" data-tag="${tag}" aria-label="${name}, ${dm(d)}">
      <div class="day-h"><h2>${name}</h2><span>${dm(d)}</span></div>
      ${tm.length ? `<div class="termine">${tm.map((x) => `<div class="termin" title="Termin aus deinem Kalender „${esc(x.kalender)}“">${icon('cal')}<span>${x.ganztag ? '' : `<b>${berlinTime(x.beginn)}</b> `}${esc(x.titel)}</span><button type="button" class="termin-weg" data-ausblenden="${esc(x.titel)}" title="Diesen Termin im Wochenplan nicht mehr zeigen" aria-label="„${esc(x.titel)}“ ausblenden">${icon('close')}</button></div>`).join('')}</div>` : ''}
      ${BEREICHE.filter((b) => !b.kopf).map((b) => sectionHtml(tag, b, m)).join('')}
    </section>`;
  }).join('');
}

function renderFortschritt() {
  const zaehlt = items.filter((x) => !ansicht.wer || x.zustaendig === ansicht.wer);
  const fertig = zaehlt.filter((x) => x.erledigt).length;
  const el = $('#wp-progress'); if (!el) return;
  if (!zaehlt.length) { el.innerHTML = ''; return; }
  const pct = Math.round((fertig / zaehlt.length) * 100);
  el.innerHTML = `<span class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Fortschritt der Woche"><i style="width:${pct}%"></i></span><span>${fertig} von ${zaehlt.length} erledigt${ansicht.wer ? ` · ${esc(ansicht.wer)}` : ''}</span>`;
}

/** „erledigt/gesamt“ für die Aufgaben, die der Personenfilter zeigt. */
function zaehler(list) {
  const l = list.filter((x) => !ansicht.wer || x.zustaendig === ansicht.wer);
  return l.length ? `${l.filter((x) => x.erledigt).length}/${l.length}` : '';
}
function sectionHtml(tag, b, m) {
  const list = listOf(tag, b.k);
  const lis = list.filter(sichtbar).map((it) => itemHtml(it, m)).join('');
  const add = `<div class="add wp-add">${icon('plus')}<label class="sr" for="add-${tag}-${b.k}">Neue Aufgabe, ${TAGE[tag]}</label><input id="add-${tag}-${b.k}" data-add data-tag="${tag}" data-bereich="${b.k}" placeholder="Aufgabe" autocomplete="off"></div>`;
  if (b.kopf) return `<ul class="items kopf" data-tag="${tag}" data-bereich="${b.k}" aria-label="${b.l}">${lis}</ul>`;
  if (b.open) return `<div class="sec"><div class="sec-h"><span class="sec-mark">${b.l}</span><span class="cnt">${zaehler(list)}</span></div><ul class="items" data-tag="${tag}" data-bereich="${b.k}">${lis}</ul>${add}</div>`;
  const key = `${b.k}`;
  const open = list.length > 0 || openSecs.has(key);
  return `<details class="sec" data-k="${key}" ${open ? 'open' : ''}><summary class="sec-h">${icon('right')}${b.l}${list.length ? ` <span class="cnt">${list.length}</span>` : ''}</summary><ul class="items" data-tag="${tag}" data-bereich="${b.k}">${lis}</ul>${add}</details>`;
}

function itemHtml(it, m) {
  const c = colorOf(it, m);
  const lg = it.legende_id ? m.get(it.legende_id) : null;
  const st = [it.textfarbe ? `color:${it.textfarbe}` : '', it.fett ? 'font-weight:650' : ''].filter(Boolean).join(';');
  const vars = [c ? `--bg:${c}` : '', it.ebene ? `--e:${it.ebene}` : ''].filter(Boolean).join(';');
  return `<li class="item ${it.erledigt ? 'done' : ''} ${it.prio ? 'has-prio' : ''} ${it.ebene ? 'sub' : ''} ${c ? 'has-bg' : ''}" data-id="${it.id}" data-ebene="${it.ebene || 0}" ${vars ? `style="${vars}"` : ''}>
    <span class="wp-rand" aria-hidden="false"><button type="button" class="wp-plus" data-act="plus" title="Darunter eine Aufgabe einfügen" aria-label="Darunter eine Aufgabe einfügen">${icon('plus')}</button><button type="button" class="wp-griff" data-act="more" draggable="true" title="Ziehen zum Verschieben, klicken für das Menü" aria-label="Verschieben oder Menü öffnen" aria-haspopup="dialog" aria-expanded="false">${icon('griff')}</button></span>
    <input type="checkbox" class="cb" ${it.erledigt ? 'checked' : ''} aria-label="Erledigt: ${esc(it.text)}">
    <div class="txt" contenteditable="plaintext-only" spellcheck="true" role="textbox" aria-label="Aufgabe" ${st ? `style="${st}"` : ''}>${esc(it.text)}</div>
    <div class="item-tools">
      <button type="button" data-act="prio" aria-haspopup="dialog" aria-expanded="false" title="Priorität" aria-label="Priorität setzen">${icon('flag')}</button>
      <button type="button" data-act="color" aria-haspopup="dialog" aria-expanded="false" title="Farbe und Legende" aria-label="Farbe setzen">${icon('palette')}</button>
    </div>
    <div class="item-meta">${it.zustaendig ? `<span class="who" title="Zuständig: ${esc(it.zustaendig)}" aria-label="Zuständig: ${esc(it.zustaendig)}">${esc(kuerzel(it.zustaendig))}</span>` : ''}${it.prio ? `<span class="prio p${it.prio}" title="Priorität ${PRIO[it.prio]}">P${it.prio}</span>` : ''}${lg && !c ? `<span class="lgtag">${esc(lg.name)}</span>` : ''}</div>
  </li>`;
}

function renderLegendChips() {
  $('#wp-legend').innerHTML = legende.map((l) => `<span class="lg" style="--bg:${l.farbe}">${esc(l.name)}</span>`).join('');
}

/* ---------- Speichern ---------- */
function saved(ok = true, msg) {
  const el = $('#wp-saved'); el.textContent = ok ? 'Gespeichert' : msg || 'Nicht gespeichert'; el.classList.toggle('err', !ok);
  clearTimeout(saved.t); saved.t = setTimeout(() => { el.textContent = ''; }, 2000);
}
async function patch(id, values, merken = true) {
  const it = items.find((x) => x.id === id);
  if (it && merken) {
    const alt = Object.fromEntries(Object.keys(values).map((k) => [k, it[k] ?? null]));
    merkeRueckgaengig('Änderung im Wochenplan', async () => { await patch(id, alt, false); render(); }, `wp:${id}:${Object.keys(values).join(',')}`);
  }
  if (it) Object.assign(it, values);
  const { error } = await sb.from('wp_items').update(values).eq('id', id);
  if (error) { saved(false, 'Fehler: ' + error.message); loadWochenplan(true); return false; }
  saved(); return true;
}
async function add(tag, bereich, text, nach = null) {
  const list = listOf(tag, bereich);
  let position = (list.at(-1)?.position ?? 0) + 1, ebene = 0;
  if (nach) {
    // Direkt unter dem Eintrag (und seinen Unterpunkten) einfügen, auf derselben Ebene
    const block = blockVon(nach), i = list.indexOf(block.at(-1)), danach = list[i + 1];
    position = danach ? (block.at(-1).position + danach.position) / 2 : block.at(-1).position + 1;
    ebene = nach.ebene || 0;
  }
  // Ist nach einer Person gefiltert, gehört die neue Aufgabe ihr, sonst wäre sie sofort unsichtbar
  const row = { woche: week, tag, bereich, text, position, ebene, ...(ansicht.wer ? { zustaendig: ansicht.wer } : {}) };
  const { data, error } = await sb.from('wp_items').insert(row).select().single();
  if (error) { saved(false, 'Fehler: ' + error.message); return null; }
  items.push(data); saved();
  if (text) merkeRueckgaengig('Neue Aufgabe', async () => { items = items.filter((x) => x.id !== data.id); render(); await sb.from('wp_items').delete().eq('id', data.id); });
  return data;
}
/** Eintrag mit allen Unterpunkten direkt darunter (höhere Ebene). */
function blockVon(it) {
  const list = listOf(it.tag, it.bereich), i = list.indexOf(it), e = it.ebene || 0, out = [it];
  for (let j = i + 1; j < list.length && (list[j].ebene || 0) > e; j++) out.push(list[j]);
  return out;
}
/** Erster Text einer gerade angelegten Zeile: speichern und für ⌘Z als neue Aufgabe merken. */
async function ersterText(it, v) {
  delete it._neu;
  await patch(it.id, { text: v }, false);
  merkeRueckgaengig('Neue Aufgabe', async () => { items = items.filter((x) => x.id !== it.id); render(); await sb.from('wp_items').delete().eq('id', it.id); });
}
/** Mehrere Einträge auf einmal ändern, als ein Schritt für ⌘Z. */
async function patchMehrere(liste, merken = true) {
  const alt = liste.map(({ id, values }) => { const it = items.find((x) => x.id === id); return { id, values: Object.fromEntries(Object.keys(values).map((k) => [k, it?.[k] ?? null])) }; });
  liste.forEach(({ id, values }) => { const it = items.find((x) => x.id === id); if (it) Object.assign(it, values); });
  const res = await Promise.all(liste.map(({ id, values }) => sb.from('wp_items').update(values).eq('id', id)));
  const err = res.find((r) => r.error);
  if (err) { saved(false, 'Fehler: ' + err.error.message); loadWochenplan(true); return false; }
  if (merken) merkeRueckgaengig('Verschieben im Wochenplan', async () => { await patchMehrere(alt, false); render(); });
  saved(); return true;
}
/** Ebene ändern (Tab / Shift+Tab), Unterpunkte wandern mit. */
async function einruecken(it, richtung) {
  const list = listOf(it.tag, it.bereich).filter(sichtbar), i = list.indexOf(it), e = it.ebene || 0;
  const neu = richtung > 0 ? Math.min(e + 1, i > 0 ? (list[i - 1].ebene || 0) + 1 : 0, MAX_EBENE) : Math.max(0, e - 1);
  if (neu === e) return;
  const d = neu - e;
  await patchMehrere(blockVon(it).map((x) => ({ id: x.id, values: { ebene: Math.max(0, Math.min(MAX_EBENE, (x.ebene || 0) + d)) } })));
  render(); fokus(it.id);
}
async function remove(id) {
  const it = items.find((x) => x.id === id); if (!it) return;
  items = items.filter((x) => x.id !== id); render();
  const { error } = await sb.from('wp_items').delete().eq('id', id);
  if (error) { saved(false, 'Fehler: ' + error.message); loadWochenplan(true); return; }
  const zurueck = async () => {
    if (items.some((x) => x.id === it.id)) return;
    const { id: _id, created_at, updated_at, _neu, ...rest } = it;
    const { data, error: e2 } = await sb.from('wp_items').insert({ id: it.id, ...rest }).select().single();
    if (!e2) { items.push(data); render(); }
  };
  merkeRueckgaengig('Aufgabe gelöscht', zurueck);
  if (it.text) toast(`„${it.text.slice(0, 40)}“ gelöscht`, { label: 'Rückgängig', run: zurueck });
}

/* ---------- Events ---------- */
function onChange(e) {
  if (e.target.classList.contains('cb')) {
    const li = e.target.closest('.item'); li.classList.toggle('done', e.target.checked);
    patch(li.dataset.id, { erledigt: e.target.checked }); renderFortschritt();
    const ul = li.closest('.items'), cnt = li.closest('.sec')?.querySelector('.cnt');
    if (ul && cnt) cnt.textContent = zaehler(listOf(+ul.dataset.tag, ul.dataset.bereich));
    if (ansicht.ohneErledigte && e.target.checked) { li.classList.add('geht'); setTimeout(render, 600); }
  }
}
function onKey(e) {
  const t = e.target;
  if (t.matches('[data-add]') && e.key === 'Tab' && !e.shiftKey) {
    // Tab im leeren Feld unten: wie in Notion als Unterpunkt des letzten Eintrags anlegen
    e.preventDefault(); t.dataset.ebene = String(Math.min(MAX_EBENE, (+t.dataset.ebene || 0) + 1)); t.closest('.add').style.setProperty('--e', t.dataset.ebene); return;
  }
  if (t.matches('[data-add]') && e.key === 'Tab' && e.shiftKey) { e.preventDefault(); t.dataset.ebene = String(Math.max(0, (+t.dataset.ebene || 0) - 1)); t.closest('.add').style.setProperty('--e', t.dataset.ebene); return; }
  if (t.matches('[data-add]') && e.key === 'Enter' && t.dataset.ebene && +t.dataset.ebene > 0) {
    e.preventDefault(); const v = t.value.trim(); if (!v) return;
    const tag = +t.dataset.tag, bereich = t.dataset.bereich, ebene = +t.dataset.ebene;
    const letzter = listOf(tag, bereich).at(-1);
    t.value = '';
    add(tag, bereich, v).then(async (neu) => { if (neu && letzter) await patch(neu.id, { ebene: Math.min(ebene, (letzter.ebene || 0) + 1) }, false); render(); const f = $(`#add-${tag}-${bereich}`); if (f) { f.dataset.ebene = String(ebene); f.closest('.add').style.setProperty('--e', ebene); f.focus(); } });
    return;
  }
  if (t.matches('[data-add]') && e.key === 'Enter') {
    e.preventDefault(); const v = t.value.trim(); if (!v) return;
    t.value = ''; add(+t.dataset.tag, t.dataset.bereich, v).then(() => { render(); $(`#add-${t.dataset.tag}-${t.dataset.bereich}`)?.focus(); });
  }
  if (t.classList.contains('txt')) {
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      // Wie in Notion: Enter legt direkt darunter eine neue Aufgabe auf derselben Ebene an
      e.preventDefault();
      if (!t.innerText.trim()) { t.blur(); return; }
      textSichern(t).then(async (it) => { if (!it) return; const neu = await add(it.tag, it.bereich, '', it); if (neu) { neu._neu = true; render(); fokus(neu.id); } });
      return;
    }
    if (e.key === 'Escape') { t.blur(); } // wie in Notion: Esc verlässt die Zeile, der Text bleibt
    if ((e.metaKey || e.ctrlKey) && ['0', '1', '2', '3'].includes(e.key)) { e.preventDefault(); const li = t.closest('.item'); setPrio(li.dataset.id, +e.key || null); }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      // Schnell abhaken, ohne die Maus
      e.preventDefault(); const li = t.closest('.item'); const cb = li.querySelector('.cb');
      cb.checked = !cb.checked; li.classList.toggle('done', cb.checked); patch(li.dataset.id, { erledigt: cb.checked }); renderFortschritt();
      return;
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); verschiebeInListe(t, e.key === 'ArrowUp' ? -1 : 1); return; }
    // Löschen per Taste wie in Notion: ⌫ in einem leeren To-do oder ⌘⌫ / Strg+⌫ für das ganze To-do
    const leer = !t.innerText.trim();
    if ((e.key === 'Backspace' || e.key === 'Delete') && (leer || e.metaKey || e.ctrlKey)) {
      e.preventDefault(); const li = t.closest('.item');
      const vorher = li.previousElementSibling?.closest('.item') || li.nextElementSibling?.closest('.item');
      t.dataset.geloescht = '1'; remove(li.dataset.id); if (vorher) fokus(vorher.dataset.id);
      return;
    }
    if (e.key === 'Tab') {
      // Tab rückt ein (Unterpunkt des Eintrags darüber), Shift+Tab wieder aus, wie in Notion
      e.preventDefault();
      textSichern(t).then((it) => { if (it) einruecken(it, e.shiftKey ? -1 : 1); });
    }
  }
}
function onBlur(e) {
  const t = e.target;
  if (t.classList?.contains('txt')) {
    const li = t.closest('.item'); li.draggable = true;
    const v = t.innerText.replace(/\s+\n/g, '\n').trim();
    const it = items.find((x) => x.id === li.dataset.id);
    if (t.dataset.geloescht) return;
    if (!v) { if (it?._neu) { items = items.filter((x) => x.id !== it.id); render(); sb.from('wp_items').delete().eq('id', it.id).then(() => {}); return; } remove(li.dataset.id); return; }
    if (it?._neu) { ersterText(it, v); return; }
    if (it && v !== it.text) patch(it.id, { text: v });
  }
  setTimeout(() => { if (pendingReload && !document.activeElement?.closest('#wp-week, #wp-legend-panel')) { pendingReload = false; loadWochenplan(true); } }, 50);
}

async function setPrio(id, p) {
  await patch(id, { prio: p }); render();
}

/** Text sichern, der gerade getippt wird, bevor neu gezeichnet wird. */
async function textSichern(t) {
  const li = t.closest('.item'); const it = items.find((x) => x.id === li.dataset.id);
  const v = t.innerText.replace(/\s+\n/g, '\n').trim();
  if (it && v && it._neu) await ersterText(it, v);
  else if (it && v && v !== it.text) await patch(it.id, { text: v });
  return it;
}
const fokus = (id) => requestAnimationFrame(() => { const el = $(`.item[data-id="${id}"] .txt`); if (!el) return; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });

async function verschiebeInListe(t, dir) {
  const it = await textSichern(t); if (!it) return;
  const list = listOf(it.tag, it.bereich).filter(sichtbar);
  const i = list.findIndex((x) => x.id === it.id); const other = list[i + dir];
  if (!other) return;
  const a = it.position, b = other.position;
  it.position = b; other.position = a;
  render(); fokus(it.id);
  const res = await Promise.all([sb.from('wp_items').update({ position: b }).eq('id', it.id), sb.from('wp_items').update({ position: a }).eq('id', other.id)]);
  const err = res.find((x) => x.error); err ? saved(false, err.error.message) : saved();
}

async function duplizieren(it) {
  const list = listOf(it.tag, it.bereich); const i = list.findIndex((x) => x.id === it.id);
  const next = list[i + 1];
  const { id, created_at, updated_at, erstellt_von, ...rest } = it;
  const row = { ...rest, erledigt: false, position: next ? (it.position + next.position) / 2 : it.position + 1 };
  const { data, error } = await sb.from('wp_items').insert(row).select().single();
  if (error) { saved(false, error.message); return; }
  items.push(data); render(); fokus(data.id);
}

async function aufMorgen(it) {
  if (it.tag === 6) {
    const { error } = await sb.from('wp_items').update({ woche: addDays(week, 7), tag: 0, position: Date.now() / 1e10 + 1000 }).eq('id', it.id);
    if (error) { saved(false, error.message); return; }
    items = items.filter((x) => x.id !== it.id); render();
    toast(`„${it.text.slice(0, 40)}“ auf Montag nächster Woche verschoben`); return;
  }
  const vorher = { tag: it.tag, position: it.position };
  const list = listOf(it.tag + 1, it.bereich);
  await patch(it.id, { tag: it.tag + 1, position: (list.at(-1)?.position ?? 0) + 1 }); render();
  toast(`„${it.text.slice(0, 40)}“ auf ${TAGE[it.tag]} verschoben`, { label: 'Rückgängig', run: async () => { await patch(it.id, vorher); render(); } });
}

/**
 * Woche vorbereiten (Idee aus den „Cycles“ in itsaplan): Unerledigtes aus der Vorwoche
 * wandert in diese Woche, Routine-Aufgaben der Vorwoche werden als neue, offene Aufgaben kopiert.
 */
async function wocheVorbereiten(btn) {
  const vor = addDays(week, -7);
  const { data, error } = await sb.from('wp_items').select('*').eq('woche', vor).order('position');
  if (error) { saved(false, error.message); return; }
  const offen = data.filter((x) => !x.erledigt && (x.bereich === 'top' || x.bereich === 'kopf'));
  popover(btn, `<h4>Aus der Vorwoche (KW ${isoWeek(vor)})</h4>
    <button class="opt" data-v="offen" ${offen.length ? '' : 'disabled'}><b>${offen.length}</b>&nbsp;offene Aufgaben in diese Woche holen</button>
    <hr><div class="pop-hint">Offene Aufgaben bleiben auf demselben Wochentag.</div>`,
  async (v) => {
    if (v === 'offen') { closePop(); await offeneHolen(offen); }
  });
}

async function offeneHolen(offen) {
  const next = new Map();
  const updates = offen.map((x) => {
    const k = `${x.tag}|${x.bereich}`;
    const pos = next.get(k) ?? (listOf(x.tag, x.bereich).at(-1)?.position ?? 0) + 1;
    next.set(k, pos + 1);
    return { alt: x, position: pos };
  });
  const res = await Promise.all(updates.map((u) => sb.from('wp_items').update({ woche: week, position: u.position }).eq('id', u.alt.id)));
  const err = res.find((x) => x.error);
  if (err) { saved(false, err.error.message); loadWochenplan(true); return; }
  updates.forEach((u) => items.push({ ...u.alt, woche: week, position: u.position }));
  render();
  toast(`${updates.length} offene Aufgaben übernommen`, { label: 'Rückgängig', run: async () => {
    await Promise.all(updates.map((u) => sb.from('wp_items').update({ woche: u.alt.woche, position: u.alt.position }).eq('id', u.alt.id)));
    loadWochenplan(true);
  } });
}

async function routineKopieren(routine) {
  const rows = routine.map(({ id, created_at, updated_at, erstellt_von, ...rest }) => ({ ...rest, woche: week, erledigt: false }));
  const { data, error } = await sb.from('wp_items').insert(rows).select();
  if (error) { saved(false, error.message); return; }
  items.push(...data); render();
  const ids = data.map((x) => x.id);
  toast(`${ids.length} Routine-Aufgaben kopiert`, { label: 'Rückgängig', run: async () => {
    await sb.from('wp_items').delete().in('id', ids); loadWochenplan(true);
  } });
}

function onClick(e) {
  const weg = e.target.closest('[data-ausblenden]');
  if (weg) { terminAusblenden(weg.dataset.ausblenden); return; }
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const li = b.closest('.item'); const id = li.dataset.id; const it = items.find((x) => x.id === id);
  if (b.dataset.act === 'plus') { add(it.tag, it.bereich, '', it).then((neu) => { if (neu) { neu._neu = true; render(); fokus(neu.id); } }); return; }
  if (b.dataset.act === 'prio') {
    popover(b, `<h4>Priorität</h4>${[1, 2, 3].map((p) => `<button class="opt" data-v="${p}" aria-pressed="${it.prio === p}"><span class="prio p${p}">P${p}</span>${PRIO[p]}</button>`).join('')}
      <button class="opt" data-v="0" aria-pressed="${!it.prio}">Keine Priorität</button><hr><div style="padding:0 6px;color:var(--muted);font-size:12px">Tipp: im Text ⌘1, ⌘2, ⌘3, ⌘0</div>`,
    (v) => { closePop(); setPrio(id, +v || null); });
  }
  if (b.dataset.act === 'color') {
    popover(b, `<h4>Schrift</h4>${SCHRIFT.map((x) => `<button class="opt" data-v="s:${x.k}" aria-pressed="${schriftVon(it) === x.k}"><span class="schrift-${x.k}">Aa</span>${x.l}</button>`).join('')}
      <hr><h4>Legende</h4>${legende.map((l) => `<button class="opt" data-v="lg:${l.id}" aria-pressed="${it.legende_id === l.id && !it.farbe}"><i style="background:${l.farbe}"></i>${esc(l.name)}</button>`).join('') || '<div style="padding:4px 6px;color:var(--muted)">Noch keine Legende</div>'}
      <hr><h4>Eigene Farbe</h4><div class="row">${FARBEN.map((f) => `<button class="swatch" data-v="c:${f.farbe}" style="background:${f.farbe}" aria-pressed="${it.farbe === f.farbe}" title="${f.name}" aria-label="${f.name}"></button>`).join('')}</div>
      <hr><button class="opt" data-v="none">Keine Farbe</button>`,
    (v) => {
      closePop();
      if (v.startsWith('s:')) patch(id, SCHRIFT.find((x) => x.k === v.slice(2)).v).then(render);
      else if (v === 'none') patch(id, { farbe: null, legende_id: null }).then(render);
      else if (v.startsWith('lg:')) patch(id, { legende_id: v.slice(3), farbe: null }).then(render);
      else patch(id, { farbe: v.slice(2), legende_id: null }).then(render);
    });
  }
  if (b.dataset.act === 'more') {
    const dayOpts = TAGE.map((t, i) => `<option value="${i}" ${i === it.tag ? 'selected' : ''}>${t}</option>`).join('') + `<option value="next">Nächste Woche, ${TAGE[it.tag]}</option>`;
    const secOpts = BEREICHE.map((x) => `<option value="${x.k}" ${x.k === it.bereich ? 'selected' : ''}>${x.l}</option>`).join('');
    popover(b, `<h4>Verschieben nach</h4><div class="row" style="flex-direction:column;gap:6px;padding:0 4px">
        <label class="sr" for="mv-day">Tag</label><select class="select" id="mv-day">${dayOpts}</select>
        <label class="sr" for="mv-sec">Bereich</label><select class="select" id="mv-sec">${secOpts}</select>
        <button class="btn primary" data-v="move" style="justify-content:center">Verschieben</button></div>
      <hr><h4>Zuständig</h4><div class="row who-row">${TEAM.map((n) => `<button class="who-opt" data-v="z:${n}" aria-pressed="${it.zustaendig === n}">${n}</button>`).join('')}<button class="who-opt" data-v="z:" aria-pressed="${!it.zustaendig}">Niemand</button></div>
      <hr><button class="opt" data-v="morgen">${it.tag === 6 ? 'Auf Montag nächster Woche' : `Auf morgen (${TAGE[it.tag + 1]})`}</button>
      <button class="opt" data-v="dup">Duplizieren</button>
      <button class="opt" data-v="rein">Einrücken <span class="kbd">Tab</span></button>
      ${it.ebene ? '<button class="opt" data-v="raus">Ausrücken <span class="kbd">⇧Tab</span></button>' : ''}
      <button class="opt danger" data-v="del">Löschen <span class="kbd">⌘⌫</span></button>
      <hr><div class="pop-hint">Im Text: ↵ neue Zeile · Tab einrücken · ⌘↵ erledigt · ⌘⌫ löschen · ⌥↑ ⌥↓ verschieben · ⌘Z rückgängig</div>`,
    async (v, el, pop) => {
      if (v === 'del') { closePop(); remove(id); }
      if (v === 'rein' || v === 'raus') { closePop(); await einruecken(it, v === 'rein' ? 1 : -1); }
      if (v?.startsWith('z:')) { closePop(); await patch(id, { zustaendig: v.slice(2) || null }); render(); }
      if (v === 'dup') { closePop(); await duplizieren(it); }
      if (v === 'morgen') { closePop(); await aufMorgen(it); }
      if (v === 'move') {
        const dv = pop.querySelector('#mv-day').value, sec = pop.querySelector('#mv-sec').value; closePop();
        if (dv === 'next') {
          const { error } = await sb.from('wp_items').update({ woche: addDays(week, 7), bereich: sec, position: Date.now() / 1e10 + 1000 }).eq('id', id);
          if (error) { saved(false, error.message); return; }
          items = items.filter((x) => x.id !== id); render(); toast('In die nächste Woche verschoben'); return;
        }
        const list = listOf(+dv, sec).filter((x) => x.id !== id);
        await patch(id, { tag: +dv, bereich: sec, position: (list.at(-1)?.position ?? 0) + 1 }); render();
      }
    });
  }
}

async function sortByPrio() {
  const updates = [];
  for (let tag = 0; tag < 7; tag++) for (const b of BEREICHE) {
    const list = listOf(tag, b.k);
    const sorted = [...list].sort((x, y) => (x.prio ?? 9) - (y.prio ?? 9) || x.position - y.position);
    sorted.forEach((it, i) => { if (it.position !== i + 1 || list[i] !== it) { it.position = i + 1; updates.push(it); } });
  }
  render();
  if (!updates.length) { toast('Schon nach Priorität geordnet'); return; }
  const res = await Promise.all(updates.map((it) => sb.from('wp_items').update({ position: it.position }).eq('id', it.id)));
  const err = res.find((r) => r.error);
  err ? saved(false, err.error.message) : toast('Nach Priorität geordnet');
}

/* ---------- Drag & Drop ---------- */
// Wie in Notion: am Griff ziehen. Wer beim Loslassen weiter nach rechts zeigt, macht daraus einen Unterpunkt.
// Unterpunkte wandern mit ihrem Eintrag mit.
function bindDnD(grid) {
  let dragId = null, ziel = null;
  const clear = () => $$('.drop-before, .drop-after, .items.over', grid).forEach((x) => { x.classList.remove('drop-before', 'drop-after', 'over'); x.style.removeProperty('--de'); });
  grid.addEventListener('dragstart', (e) => {
    const g = e.target.closest?.('.wp-griff'); if (!g) return;
    const li = g.closest('.item'); if (!li) return;
    dragId = li.dataset.id; li.classList.add('dragging');
    const it = items.find((x) => x.id === dragId);
    if (it) blockVon(it).slice(1).forEach((x) => $(`.item[data-id="${x.id}"]`, grid)?.classList.add('dragging'));
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
    e.dataTransfer.setDragImage(li, 16, 16);
  });
  grid.addEventListener('dragend', () => { $$('.item.dragging', grid).forEach((x) => x.classList.remove('dragging')); clear(); dragId = null; ziel = null; });
  grid.addEventListener('dragover', (e) => {
    const ul = e.target.closest('.items, .sec'); if (!dragId) return;
    const liste = ul?.matches('.items') ? ul : ul?.querySelector('.items'); if (!liste) return;
    e.preventDefault(); clear(); liste.classList.add('over');
    const it = items.find((x) => x.id === dragId); const block = it ? blockVon(it) : [];
    const li = e.target.closest('.item');
    if (li && !block.some((x) => x.id === li.dataset.id)) {
      const r = li.getBoundingClientRect(), vor = e.clientY < r.top + r.height / 2;
      const t = items.find((x) => x.id === li.dataset.id), te = t?.ebene || 0;
      const naechster = listOf(t.tag, t.bereich)[listOf(t.tag, t.bereich).indexOf(t) + 1];
      const hatKinder = naechster && (naechster.ebene || 0) > te;
      // Nach rechts gezogen (oder direkt zwischen Eintrag und seine Unterpunkte): Unterpunkt
      const rein = !vor && (hatKinder || e.clientX > r.left + 44 + te * 22);
      const ebene = vor ? te : rein ? Math.min(te + 1, MAX_EBENE) : te;
      li.classList.add(vor ? 'drop-before' : 'drop-after'); li.style.setProperty('--de', ebene - te);
      ziel = { li: li.dataset.id, vor, ebene };
    } else if (!li) ziel = { ende: true, ebene: 0 };
  });
  grid.addEventListener('dragleave', (e) => { if (!grid.contains(e.relatedTarget)) clear(); });
  grid.addEventListener('drop', async (e) => {
    const sec = e.target.closest('.items, .sec'); if (!sec || !dragId) return;
    const ul = sec.matches('.items') ? sec : sec.querySelector('.items'); if (!ul) return;
    e.preventDefault();
    const tag = +ul.dataset.tag, bereich = ul.dataset.bereich;
    const it = items.find((x) => x.id === dragId); if (!it) return;
    const block = blockVon(it), ids = new Set(block.map((x) => x.id));
    const list = listOf(tag, bereich).filter((x) => !ids.has(x.id));
    let idx = list.length, ebene = 0;
    if (ziel?.li && !ids.has(ziel.li)) {
      const t = list.find((x) => x.id === ziel.li);
      if (t) idx = list.indexOf(t) + (ziel.vor ? 0 : 1);
      ebene = ziel.ebene;
    }
    const vorher = list[idx - 1], nachher = list[idx];
    const von = vorher ? vorher.position : (nachher ? nachher.position - block.length - 1 : 0);
    const bis = nachher ? nachher.position : von + block.length + 1;
    const d = ebene - (it.ebene || 0);
    const liste = block.map((x, k) => ({ id: x.id, values: { tag, bereich, position: von + ((bis - von) * (k + 1)) / (block.length + 1), ebene: Math.max(0, Math.min(MAX_EBENE, (x.ebene || 0) + d)) } }));
    clear(); dragId = null; ziel = null;
    await patchMehrere(liste); render();
  });
}

/** Kalender-Termin (alle mit diesem Titel) im Wochenplan ausblenden. */
async function terminAusblenden(titel) {
  const { error } = await sb.from('termine_ausgeblendet').insert({ titel });
  if (error && !/duplicate/i.test(error.message)) { saved(false, error.message); return; }
  ausgeblendet.add(titel); termine = termine.filter((x) => x.titel !== titel); render();
  toast(`„${titel}“ wird im Wochenplan nicht mehr gezeigt`, { label: 'Rückgängig', run: async () => {
    await sb.from('termine_ausgeblendet').delete().eq('titel', titel); loadWochenplan(true);
  } });
}

/* ---------- Legende bearbeiten ---------- */
function renderLegendEditor() {
  const box = $('#wp-legend-rows');
  box.innerHTML = `${legende.map((l) => `<div class="le-row" data-id="${l.id}">
      <button type="button" class="swatch" data-pick style="background:${l.farbe}" aria-label="Farbe für ${esc(l.name)} ändern" aria-haspopup="dialog" aria-expanded="false"></button>
      <label class="sr" for="lg-${l.id}">Name</label><input class="input" id="lg-${l.id}" value="${esc(l.name)}" data-name>
      <button type="button" class="btn ghost" data-del>Entfernen</button></div>`).join('')}
    <form class="le-row" id="lg-new" style="grid-template-columns:auto 1fr auto">
      <span class="swatch" style="background:${FARBEN[legende.length % FARBEN.length].farbe}" aria-hidden="true"></span>
      <label class="sr" for="lg-new-name">Neue Kategorie</label><input class="input" id="lg-new-name" placeholder="Neue Kategorie, z. B. Webinar" autocomplete="off">
      <button class="btn" type="submit">${icon('plus')}Hinzufügen</button></form>`;
  box.onclick = async (e) => {
    const row = e.target.closest('.le-row[data-id]');
    if (e.target.closest('[data-pick]')) {
      const btn = e.target.closest('[data-pick]');
      popover(btn, `<h4>Farbe</h4><div class="row">${FARBEN.map((f) => `<button class="swatch" data-v="${f.farbe}" style="background:${f.farbe}" title="${f.name}" aria-label="${f.name}"></button>`).join('')}</div>`, async (v) => {
        closePop(); const { error } = await sb.from('wp_legende').update({ farbe: v }).eq('id', row.dataset.id);
        if (error) { saved(false, error.message); return; }
        legende.find((x) => x.id === row.dataset.id).farbe = v; render(); renderLegendEditor(); saved();
      });
    }
    if (e.target.closest('[data-del]')) {
      const l = legende.find((x) => x.id === row.dataset.id);
      const affected = items.filter((x) => x.legende_id === l.id).map((x) => x.id);
      const { error } = await sb.from('wp_legende').delete().eq('id', l.id);
      if (error) { saved(false, error.message); return; }
      legende = legende.filter((x) => x.id !== l.id); items.forEach((x) => { if (x.legende_id === l.id) x.legende_id = null; });
      render(); renderLegendEditor();
      toast(`Kategorie „${l.name}“ entfernt`, { label: 'Rückgängig', run: async () => {
        const { error: e2 } = await sb.from('wp_legende').insert({ id: l.id, name: l.name, farbe: l.farbe, position: l.position });
        if (e2) return;
        if (affected.length) await sb.from('wp_items').update({ legende_id: l.id }).in('id', affected);
        loadWochenplan(true).then(() => { if (!$('#wp-legend-panel').hidden) renderLegendEditor(); });
      } });
    }
  };
  box.onchange = async (e) => {
    if (!e.target.matches('[data-name]')) return;
    const row = e.target.closest('.le-row'); const name = e.target.value.trim(); if (!name) return;
    const { error } = await sb.from('wp_legende').update({ name }).eq('id', row.dataset.id);
    if (error) { saved(false, error.message); return; }
    legende.find((x) => x.id === row.dataset.id).name = name; render(); saved();
  };
  $('#lg-new').onsubmit = async (e) => {
    e.preventDefault(); const name = $('#lg-new-name').value.trim(); if (!name) return;
    const row = { name, farbe: FARBEN[legende.length % FARBEN.length].farbe, position: (legende.at(-1)?.position ?? 0) + 1 };
    const { data, error } = await sb.from('wp_legende').insert(row).select().single();
    if (error) { saved(false, error.message); return; }
    legende.push(data); render(); renderLegendEditor(); $('#lg-new-name').focus(); saved();
  };
}
