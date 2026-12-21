// Wochenplan: Montag bis Sonntag, To-dos mit Farbe, Legende, Priorität, Drag & Drop, Termine aus „Team Biyon“.
import {
  TAGE, berlinDay, berlinTime, today, addDays, monday, dm, isoWeek, rangeLabel, esc, icon, debounce, $, $$,
  toast, popover, closePop, FARBEN,
} from './util.js';

let sb;
let week = monday(today());
let items = [], legende = [], termine = [];
let pendingReload = false;
const BEREICHE = [
  { k: 'kopf', l: 'Oben unter dem Tag', kopf: true },
  { k: 'top', l: 'Wichtigste To-Dos', open: true },
  { k: 'routine', l: 'Routine Aufgaben' },
  { k: 'lesen', l: 'Lesen / Lernen' },
  { k: 'notizen', l: 'Notizen' },
];
const PRIO = { 1: 'Hoch', 2: 'Mittel', 3: 'Niedrig' };
/** Schrift wie in Notion: orange fett für Wichtiges, gelb, nur fett. */
const SCHRIFT = [
  { k: 'normal', l: 'Normal', v: { textfarbe: null, fett: false } },
  { k: 'wichtig', l: 'Wichtig (orange, fett)', v: { textfarbe: '#C8640F', fett: true } },
  { k: 'gelb', l: 'Gelb', v: { textfarbe: '#A87A12', fett: false } },
  { k: 'fett', l: 'Fett', v: { textfarbe: null, fett: true } },
];
const schriftVon = (it) => SCHRIFT.find((x) => (x.v.textfarbe || null) === (it.textfarbe || null) && x.v.fett === !!it.fett)?.k || 'normal';
const openSecs = new Set(JSON.parse(localStorage.getItem('biyon.wp.open') || '[]'));

export function initWochenplan(client) {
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

  const grid = $('#wp-week');
  grid.addEventListener('click', onClick);
  grid.addEventListener('change', onChange);
  grid.addEventListener('keydown', onKey);
  grid.addEventListener('focusin', (e) => { const li = e.target.closest('.item'); if (li && e.target.classList.contains('txt')) { li.draggable = false; e.target.dataset.orig = e.target.textContent; } });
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

export async function loadWochenplan(quiet) {
  $('#wp-title').textContent = `Woche ${isoWeek(week)} · ${rangeLabel(week, addDays(week, 6))}`;
  if (!quiet) $('#wp-week').innerHTML = TAGE.map((t) => `<section class="day"><div class="day-h"><h2>${t}</h2></div><div class="sec"><div class="sk" style="height:18px;margin:6px">.</div><div class="sk" style="height:18px;margin:6px;width:70%">.</div></div></section>`).join('');
  const [a, b, c] = await Promise.all([
    sb.from('wp_items').select('*').eq('woche', week).order('position'),
    sb.from('wp_legende').select('*').order('position'),
    sb.from('termine').select('*').gte('beginn', addDays(week, -1)).lte('beginn', addDays(week, 8)).order('beginn'),
  ]);
  const err = a.error || b.error || c.error;
  if (err) { $('#wp-week').innerHTML = `<div class="note" style="margin:16px">${icon('info')}<span>Wochenplan konnte nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  items = a.data; legende = b.data; termine = c.data.filter((x) => { const d = berlinDay(x.beginn); return d >= week && d <= addDays(week, 6); });
  render();
}

const lgMap = () => new Map(legende.map((l) => [l.id, l]));
const colorOf = (it, m = lgMap()) => it.farbe || m.get(it.legende_id)?.farbe || null;
const listOf = (tag, bereich) => items.filter((x) => x.tag === tag && x.bereich === bereich).sort((a, b) => a.position - b.position);

function render() {
  const t = today();
  const m = lgMap();
  renderLegendChips();
  $('#wp-week').innerHTML = TAGE.map((name, tag) => {
    const d = addDays(week, tag);
    const tm = termine.filter((x) => berlinDay(x.beginn) === d);
    return `<section class="day ${d === t ? 'today' : d < t ? 'past' : ''}" data-tag="${tag}" aria-label="${name}, ${dm(d)}">
      <div class="day-h"><h2>${name}</h2><span>${dm(d)}</span></div>
      ${BEREICHE.filter((b) => b.kopf).map((b) => sectionHtml(tag, b, m)).join('')}
      <hr class="day-rule">
      ${tm.length ? `<div class="termine">${tm.map((x) => `<div class="termin" title="Termin aus „${esc(x.kalender)}“">${icon('cal')}<span><b>${x.ganztag ? 'ganztägig' : berlinTime(x.beginn)}</b> ${esc(x.titel)}</span></div>`).join('')}</div>` : ''}
      ${BEREICHE.filter((b) => !b.kopf).map((b) => sectionHtml(tag, b, m)).join('')}
    </section>`;
  }).join('');
}

function sectionHtml(tag, b, m) {
  const list = listOf(tag, b.k);
  const lis = list.map((it) => itemHtml(it, m)).join('');
  const add = `<div class="add">${icon('plus')}<label class="sr" for="add-${tag}-${b.k}">Neue Aufgabe in ${b.l}, ${TAGE[tag]}</label><input id="add-${tag}-${b.k}" data-add data-tag="${tag}" data-bereich="${b.k}" placeholder="${b.k === 'notizen' ? 'Notiz' : 'Aufgabe'} hinzufügen" autocomplete="off"></div>`;
  if (b.kopf) return `<ul class="items kopf" data-tag="${tag}" data-bereich="${b.k}" aria-label="${b.l}">${lis}</ul>`;
  if (b.open) return `<div class="sec"><div class="sec-h"><span class="sec-mark">${b.l}</span>${list.length ? ` <span class="cnt">${list.filter((x) => x.erledigt).length}/${list.length}</span>` : ''}</div><ul class="items" data-tag="${tag}" data-bereich="${b.k}">${lis}</ul>${add}</div>`;
  const key = `${b.k}`;
  const open = list.length > 0 || openSecs.has(key);
  return `<details class="sec" data-k="${key}" ${open ? 'open' : ''}><summary class="sec-h">${icon('right')}${b.l}${list.length ? ` <span class="cnt">${list.length}</span>` : ''}</summary><ul class="items" data-tag="${tag}" data-bereich="${b.k}">${lis}</ul>${add}</details>`;
}

function itemHtml(it, m) {
  const c = colorOf(it, m);
  const lg = it.legende_id ? m.get(it.legende_id) : null;
  const st = [it.textfarbe ? `color:${it.textfarbe}` : '', it.fett ? 'font-weight:650' : ''].filter(Boolean).join(';');
  return `<li class="item ${it.erledigt ? 'done' : ''} ${it.prio ? 'has-prio' : ''} ${it.ebene ? 'sub' : ''} ${c ? 'has-bg' : ''}" draggable="true" data-id="${it.id}" ${c ? `style="--bg:${c}"` : ''}>
    <input type="checkbox" class="cb" ${it.erledigt ? 'checked' : ''} aria-label="Erledigt: ${esc(it.text)}">
    <div class="txt" contenteditable="plaintext-only" spellcheck="true" role="textbox" aria-label="Aufgabe" ${st ? `style="${st}"` : ''}>${esc(it.text)}</div>
    <div class="item-tools">
      <button type="button" data-act="prio" aria-haspopup="dialog" aria-expanded="false" title="Priorität" aria-label="Priorität setzen">${icon('flag')}</button>
      <button type="button" data-act="color" aria-haspopup="dialog" aria-expanded="false" title="Farbe und Legende" aria-label="Farbe setzen">${icon('palette')}</button>
      <button type="button" data-act="more" aria-haspopup="dialog" aria-expanded="false" title="Verschieben oder löschen" aria-label="Weitere Aktionen">${icon('dots')}</button>
    </div>
    <div class="item-meta">${it.prio ? `<span class="prio p${it.prio}" title="Priorität ${PRIO[it.prio]}">P${it.prio}</span>` : ''}${lg && !c ? `<span class="lgtag">${esc(lg.name)}</span>` : ''}</div>
  </li>`;
}

function renderLegendChips() {
  $('#wp-legend').innerHTML = legende.map((l) => `<span class="lg" style="background:${l.farbe}">${esc(l.name)}</span>`).join('');
}

/* ---------- Speichern ---------- */
function saved(ok = true, msg) {
  const el = $('#wp-saved'); el.textContent = ok ? 'Gespeichert' : msg || 'Nicht gespeichert'; el.classList.toggle('err', !ok);
  clearTimeout(saved.t); saved.t = setTimeout(() => { el.textContent = ''; }, 2000);
}
async function patch(id, values) {
  const it = items.find((x) => x.id === id); if (it) Object.assign(it, values);
  const { error } = await sb.from('wp_items').update(values).eq('id', id);
  if (error) { saved(false, 'Fehler: ' + error.message); loadWochenplan(true); return false; }
  saved(); return true;
}
async function add(tag, bereich, text) {
  const list = listOf(tag, bereich);
  const row = { woche: week, tag, bereich, text, position: (list.at(-1)?.position ?? 0) + 1 };
  const { data, error } = await sb.from('wp_items').insert(row).select().single();
  if (error) { saved(false, 'Fehler: ' + error.message); return; }
  items.push(data); saved();
}
async function remove(id) {
  const it = items.find((x) => x.id === id); if (!it) return;
  items = items.filter((x) => x.id !== id); render();
  const { error } = await sb.from('wp_items').delete().eq('id', id);
  if (error) { saved(false, 'Fehler: ' + error.message); loadWochenplan(true); return; }
  toast(`„${it.text.slice(0, 40)}“ gelöscht`, { label: 'Rückgängig', run: async () => {
    const { id: _id, created_at, updated_at, ...rest } = it;
    const { data, error: e2 } = await sb.from('wp_items').insert({ id: it.id, ...rest }).select().single();
    if (!e2) { items.push(data); render(); }
  } });
}

/* ---------- Events ---------- */
function onChange(e) {
  if (e.target.classList.contains('cb')) {
    const li = e.target.closest('.item'); li.classList.toggle('done', e.target.checked);
    patch(li.dataset.id, { erledigt: e.target.checked });
  }
}
function onKey(e) {
  const t = e.target;
  if (t.matches('[data-add]') && e.key === 'Enter') {
    e.preventDefault(); const v = t.value.trim(); if (!v) return;
    t.value = ''; add(+t.dataset.tag, t.dataset.bereich, v).then(() => { render(); $(`#add-${t.dataset.tag}-${t.dataset.bereich}`)?.focus(); });
  }
  if (t.classList.contains('txt')) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); t.blur(); }
    if (e.key === 'Escape') { t.textContent = t.dataset.orig ?? t.textContent; t.blur(); }
    if ((e.metaKey || e.ctrlKey) && ['0', '1', '2', '3'].includes(e.key)) { e.preventDefault(); const li = t.closest('.item'); setPrio(li.dataset.id, +e.key || null); }
    if (e.key === 'Tab') {
      // Tab rückt ein (Unteraufgabe), Shift+Tab wieder aus, wie in Notion
      e.preventDefault(); const li = t.closest('.item'); const it = items.find((x) => x.id === li.dataset.id);
      const ebene = e.shiftKey ? 0 : 1;
      if (it && it.ebene !== ebene) { li.classList.toggle('sub', !!ebene); patch(it.id, { ebene }); }
    }
  }
}
function onBlur(e) {
  const t = e.target;
  if (t.classList?.contains('txt')) {
    const li = t.closest('.item'); li.draggable = true;
    const v = t.innerText.replace(/\s+\n/g, '\n').trim();
    const it = items.find((x) => x.id === li.dataset.id);
    if (!v) { remove(li.dataset.id); return; }
    if (it && v !== it.text) patch(it.id, { text: v });
  }
  setTimeout(() => { if (pendingReload && !document.activeElement?.closest('#wp-week, #wp-legend-panel')) { pendingReload = false; loadWochenplan(true); } }, 50);
}

async function setPrio(id, p) {
  await patch(id, { prio: p }); render();
}

function onClick(e) {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const li = b.closest('.item'); const id = li.dataset.id; const it = items.find((x) => x.id === id);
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
      <hr><button class="opt" data-v="ebene">${it.ebene ? 'Ausrücken' : 'Als Unteraufgabe einrücken'}</button>
      <button class="opt danger" data-v="del">Löschen</button>`,
    async (v, el, pop) => {
      if (v === 'del') { closePop(); remove(id); }
      if (v === 'ebene') { closePop(); await patch(id, { ebene: it.ebene ? 0 : 1 }); render(); }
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
function bindDnD(grid) {
  let dragId = null;
  const clear = () => $$('.drop-before, .drop-after, .items.over', grid).forEach((x) => x.classList.remove('drop-before', 'drop-after', 'over'));
  grid.addEventListener('dragstart', (e) => {
    const li = e.target.closest?.('.item'); if (!li) return;
    dragId = li.dataset.id; li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
  });
  grid.addEventListener('dragend', (e) => { e.target.closest?.('.item')?.classList.remove('dragging'); clear(); dragId = null; });
  grid.addEventListener('dragover', (e) => {
    const ul = e.target.closest('.items'); if (!ul || !dragId) return;
    e.preventDefault(); clear(); ul.classList.add('over');
    const li = e.target.closest('.item');
    if (li && li.dataset.id !== dragId) { const r = li.getBoundingClientRect(); li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after'); }
  });
  grid.addEventListener('dragleave', (e) => { if (!grid.contains(e.relatedTarget)) clear(); });
  grid.addEventListener('drop', async (e) => {
    const ul = e.target.closest('.items'); if (!ul || !dragId) return;
    e.preventDefault();
    const tag = +ul.dataset.tag, bereich = ul.dataset.bereich;
    const list = listOf(tag, bereich).filter((x) => x.id !== dragId);
    const li = e.target.closest('.item');
    let idx = list.length;
    if (li && li.dataset.id !== dragId) { const r = li.getBoundingClientRect(); idx = list.findIndex((x) => x.id === li.dataset.id) + (e.clientY < r.top + r.height / 2 ? 0 : 1); }
    const before = list[idx - 1], after = list[idx];
    const pos = before && after ? (before.position + after.position) / 2 : before ? before.position + 1 : after ? after.position - 1 : 1;
    const id = dragId; clear(); dragId = null;
    await patch(id, { tag, bereich, position: pos }); render();
  });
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
