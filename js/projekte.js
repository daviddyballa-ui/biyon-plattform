// Projekte: Boards mit Aufgaben (Offen, In Arbeit, Erledigt), Zuständigkeit, Fälligkeit, Priorität.
import { TAGE, today, weekday, dm, esc, icon, debounce, $, $$, toast, FARBEN } from './util.js';

export const TEAM = ['Biyon', 'David', 'Kahled'];
const SPALTEN = [['offen', 'Offen'], ['in_arbeit', 'In Arbeit'], ['erledigt', 'Erledigt']];
const PRIO = { 1: 'Hoch', 2: 'Mittel', 3: 'Niedrig' };
const NAMEN = { 'me@biyon.de': 'Biyon', 'david@biyon.de': 'David' };

let sb;
let projekte = [], counts = new Map();
let aktiv = localStorage.getItem('biyon.proj') || null;
let wer = localStorage.getItem('biyon.proj.wer') || '';
const boards = new Set();

export function initProjekte(client) {
  sb = client;
  $('#proj-list').addEventListener('click', (e) => { const b = e.target.closest('[data-proj]'); if (!b) return; aktiv = b.dataset.proj; localStorage.setItem('biyon.proj', aktiv); renderList(); openBoard(); });
  $('#proj-new').addEventListener('submit', async (e) => {
    e.preventDefault(); const name = $('#proj-new-name').value.trim(); if (!name) return;
    const { data, error } = await sb.from('projekte').insert({ name, farbe: FARBEN[projekte.length % FARBEN.length].farbe, position: (projekte.filter((p) => !p.retreat_id).at(-1)?.position ?? 0) + 1 }).select().single();
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    projekte.push(data); aktiv = data.id; localStorage.setItem('biyon.proj', aktiv); $('#proj-new-name').value = ''; renderList(); openBoard();
  });
  $('#proj-wer').addEventListener('change', (e) => { wer = e.target.value; localStorage.setItem('biyon.proj.wer', wer); boards.forEach((b) => b.render()); });
  sb.channel('proj').on('postgres_changes', { event: '*', schema: 'public', table: 'projekt_aufgaben' }, debounce(() => {
    boards.forEach((b) => b.reload(true)); if (!$('#view-projekte').hidden) loadCounts().then(renderList);
  }, 400)).subscribe();
}

export async function loadProjekte() {
  $('#proj-wer').value = wer;
  const { data, error } = await sb.from('projekte').select('*').eq('archiviert', false).order('position');
  if (error) { $('#proj-board').innerHTML = `<div class="note">${icon('info')}<span>Projekte konnten nicht geladen werden: ${esc(error.message)}</span></div>`; return; }
  projekte = data;
  if (!projekte.some((p) => p.id === aktiv)) aktiv = projekte[0]?.id || null;
  await loadCounts();
  renderList(); openBoard();
}
async function loadCounts() {
  const { data } = await sb.from('projekt_aufgaben').select('projekt_id,status');
  counts = new Map(); (data || []).forEach((a) => { const c = counts.get(a.projekt_id) || { offen: 0, gesamt: 0 }; c.gesamt++; if (a.status !== 'erledigt') c.offen++; counts.set(a.projekt_id, c); });
}

function renderList() {
  const li = (p) => { const c = counts.get(p.id); return `<button type="button" class="proj-item" data-proj="${p.id}" aria-current="${p.id === aktiv}"><i style="background:${p.farbe || '#E7E1D8'}"></i><span>${esc(p.name)}</span><span class="cnt">${c ? `${c.offen}` : ''}</span></button>`; };
  const eigene = projekte.filter((p) => !p.retreat_id), retreats = projekte.filter((p) => p.retreat_id);
  $('#proj-list').innerHTML = eigene.map(li).join('') + (retreats.length ? `<div class="proj-group">Retreats</div>${retreats.map(li).join('')}` : '');
}

function openBoard() {
  const p = projekte.find((x) => x.id === aktiv);
  const box = $('#proj-board');
  if (!p) { box.innerHTML = '<div class="empty">Lege links dein erstes Projekt an.</div>'; return; }
  box.innerHTML = `<div class="page-head" style="margin-bottom:12px">
      <h1 class="proj-title" contenteditable="plaintext-only" role="textbox" aria-label="Projektname" data-id="${p.id}">${esc(p.name)}</h1>
      <span class="saved" id="proj-saved" role="status"></span><span class="spacer"></span>
      ${p.retreat_id ? '' : `<button class="btn ghost" type="button" id="proj-archive">Archivieren</button>`}
    </div>
    <div class="proj-desc" contenteditable="plaintext-only" role="textbox" aria-label="Beschreibung" data-ph="Beschreibung: Worum geht es, was ist das Ziel?">${esc(p.beschreibung || '')}</div>
    <div class="board-host"></div>`;
  const title = box.querySelector('.proj-title'), desc = box.querySelector('.proj-desc');
  const saveP = async (values) => { Object.assign(p, values); const { error } = await sb.from('projekte').update(values).eq('id', p.id); if (error) toast(error.message); else { renderList(); flash($('#proj-saved')); } };
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('blur', () => { const v = title.innerText.trim(); if (v && v !== p.name) saveP({ name: v }); else title.textContent = p.name; });
  desc.addEventListener('blur', () => { const v = desc.innerText.trim(); if (v !== (p.beschreibung || '')) saveP({ beschreibung: v || null }); });
  box.querySelector('#proj-archive')?.addEventListener('click', async () => {
    await saveP({ archiviert: true }); projekte = projekte.filter((x) => x.id !== p.id); aktiv = projekte[0]?.id; renderList(); openBoard();
    toast(`„${p.name}“ archiviert`, { label: 'Rückgängig', run: async () => { await sb.from('projekte').update({ archiviert: false }).eq('id', p.id); loadProjekte(); } });
  });
  boards.forEach((b) => { if (b.host.closest('#proj-board')) boards.delete(b); });
  mountBoard(box.querySelector('.board-host'), p.id, { onChange: () => loadCounts().then(renderList) });
}

function flash(el) { if (!el) return; el.textContent = 'Gespeichert'; clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 1800); }

/* ---------- Board (auch im Reiter Retreats genutzt) ---------- */
export function mountBoard(host, projektId, opts = {}) {
  let tasks = [];
  let offen = null;
  const b = { host, render, reload };
  boards.add(b);

  async function reload(quiet) {
    if (!host.isConnected) { boards.delete(b); return; }
    if (!quiet) host.innerHTML = '<div class="board">' + SPALTEN.map(() => '<div class="col"><div class="sk" style="height:60px;margin:8px">.</div></div>').join('') + '</div>';
    if (quiet && host.contains(document.activeElement)) return;
    const { data, error } = await sb.from('projekt_aufgaben').select('*').eq('projekt_id', projektId).order('position');
    if (error) { host.innerHTML = `<div class="note">${icon('info')}<span>${esc(error.message)}</span></div>`; return; }
    tasks = data; render();
  }

  function render() {
    const t = today();
    const vis = (a) => !wer || a.zustaendig === wer;
    host.innerHTML = `<div class="board">${SPALTEN.map(([k, l]) => {
      const list = tasks.filter((a) => a.status === k && vis(a)).sort((x, y) => x.position - y.position);
      return `<section class="col" data-status="${k}" aria-label="${l}">
        <div class="col-h"><h3>${l}</h3><span class="cnt">${list.length}</span></div>
        <ul class="cards" data-status="${k}">${list.map((a) => card(a, t)).join('')}</ul>
        ${k !== 'erledigt' ? `<div class="add">${icon('plus')}<label class="sr" for="add-${projektId}-${k}">Neue Aufgabe in ${l}</label><input id="add-${projektId}-${k}" data-add="${k}" placeholder="Aufgabe hinzufügen" autocomplete="off"></div>` : ''}
      </section>`;
    }).join('')}</div>`;
  }

  function card(a, t) {
    const due = a.faellig ? `<span class="due ${a.faellig < t && a.status !== 'erledigt' ? 'late' : ''}">${icon('cal')}${TAGE[weekday(a.faellig)]}, ${dm(a.faellig)}</span>` : '';
    const isOpen = offen === a.id;
    return `<li class="card ${a.status === 'erledigt' ? 'done' : ''}" draggable="${isOpen ? 'false' : 'true'}" data-id="${a.id}">
      <div class="card-top">
        <input type="checkbox" class="cb" ${a.status === 'erledigt' ? 'checked' : ''} aria-label="Erledigt: ${esc(a.titel)}">
        <div class="card-t" contenteditable="plaintext-only" role="textbox" aria-label="Aufgabe">${esc(a.titel)}</div>
        <button type="button" class="card-more" data-open aria-expanded="${isOpen}" aria-label="Details" title="Details">${icon(isOpen ? 'left' : 'dots')}</button>
      </div>
      <div class="card-meta">${a.prio ? `<span class="prio p${a.prio}">P${a.prio}</span>` : ''}${a.zustaendig ? `<span class="who-chip">${esc(a.zustaendig)}</span>` : ''}${due}${a.notiz && !isOpen ? `<span class="has-note" title="Hat eine Notiz">Notiz</span>` : ''}</div>
      ${isOpen ? `<div class="card-detail">
        <label>Zuständig<select class="select" data-f="zustaendig"><option value="">Niemand</option>${TEAM.map((n) => `<option ${a.zustaendig === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Fällig<input class="input" type="date" data-f="faellig" value="${a.faellig || ''}"></label>
        <label>Priorität<select class="select" data-f="prio"><option value="">Keine</option>${[1, 2, 3].map((p) => `<option value="${p}" ${a.prio === p ? 'selected' : ''}>P${p} ${PRIO[p]}</option>`).join('')}</select></label>
        <label>Status<select class="select" data-f="status">${SPALTEN.map(([k, l]) => `<option value="${k}" ${a.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="wide">Notiz<textarea class="input" data-f="notiz" rows="3" placeholder="Details, Links, nächste Schritte">${esc(a.notiz || '')}</textarea></label>
        <div class="wide card-foot"><span>Angelegt von ${esc(NAMEN[a.erstellt_von] || a.erstellt_von || 'Team')}</span><button type="button" class="btn ghost danger-t" data-del>Löschen</button></div>
      </div>` : ''}
    </li>`;
  }

  async function patch(id, values) {
    const a = tasks.find((x) => x.id === id); if (a) Object.assign(a, values);
    const { error } = await sb.from('projekt_aufgaben').update(values).eq('id', id);
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); reload(true); return; }
    opts.onChange?.();
  }

  host.addEventListener('keydown', async (e) => {
    const t = e.target;
    if (t.matches('[data-add]') && e.key === 'Enter') {
      e.preventDefault(); const titel = t.value.trim(); if (!titel) return;
      const status = t.dataset.add; const list = tasks.filter((a) => a.status === status);
      const row = { projekt_id: projektId, titel, status, position: (Math.max(0, ...list.map((a) => a.position)) || 0) + 1, zustaendig: wer || null };
      t.value = '';
      const { data, error } = await sb.from('projekt_aufgaben').insert(row).select().single();
      if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
      tasks.push(data); render(); host.querySelector(`[data-add="${status}"]`)?.focus(); opts.onChange?.();
    }
    if (t.classList.contains('card-t')) {
      if (e.key === 'Enter') { e.preventDefault(); t.blur(); }
      if (e.key === 'Escape') { const a = tasks.find((x) => x.id === t.closest('.card').dataset.id); t.textContent = a.titel; t.blur(); }
    }
  });
  host.addEventListener('focusin', (e) => { if (e.target.classList.contains('card-t')) e.target.closest('.card').draggable = false; });
  host.addEventListener('focusout', (e) => {
    const t = e.target;
    if (t.classList.contains('card-t')) {
      const li = t.closest('.card'); li.draggable = offen !== li.dataset.id;
      const a = tasks.find((x) => x.id === li.dataset.id); const v = t.innerText.trim();
      if (!v) { t.textContent = a.titel; return; }
      if (v !== a.titel) patch(a.id, { titel: v });
    }
    if (t.matches('textarea[data-f="notiz"]')) { const id = t.closest('.card').dataset.id; const a = tasks.find((x) => x.id === id); const v = t.value.trim(); if (v !== (a.notiz || '')) patch(id, { notiz: v || null }); }
  });
  host.addEventListener('change', (e) => {
    const t = e.target; const li = t.closest('.card'); if (!li) return; const id = li.dataset.id;
    if (t.classList.contains('cb')) { patch(id, { status: t.checked ? 'erledigt' : 'offen' }).then(render); return; }
    const f = t.dataset.f; if (!f || f === 'notiz') return;
    let v = t.value || null; if (f === 'prio' && v) v = +v;
    patch(id, { [f]: v }).then(render);
  });
  host.addEventListener('click', async (e) => {
    if (e.target.closest('[data-open]')) { const id = e.target.closest('.card').dataset.id; offen = offen === id ? null : id; render(); return; }
    if (e.target.closest('[data-del]')) {
      const id = e.target.closest('.card').dataset.id; const a = tasks.find((x) => x.id === id);
      tasks = tasks.filter((x) => x.id !== id); offen = null; render();
      const { error } = await sb.from('projekt_aufgaben').delete().eq('id', id);
      if (error) { toast(error.message); reload(true); return; }
      opts.onChange?.();
      toast(`„${a.titel.slice(0, 40)}“ gelöscht`, { label: 'Rückgängig', run: async () => {
        const { created_at, updated_at, ...rest } = a;
        const { data } = await sb.from('projekt_aufgaben').insert(rest).select().single(); if (data) { tasks.push(data); render(); opts.onChange?.(); }
      } });
    }
  });
  // Drag & Drop zwischen Spalten
  let dragId = null;
  const clear = () => host.querySelectorAll('.drop-before,.drop-after,.cards.over').forEach((x) => x.classList.remove('drop-before', 'drop-after', 'over'));
  host.addEventListener('dragstart', (e) => { const li = e.target.closest?.('.card'); if (!li) return; dragId = li.dataset.id; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); });
  host.addEventListener('dragend', () => { clear(); dragId = null; host.querySelector('.dragging')?.classList.remove('dragging'); });
  host.addEventListener('dragover', (e) => {
    const col = e.target.closest('.col'); if (!col || !dragId) return; e.preventDefault(); clear();
    const ul = col.querySelector('.cards'); ul.classList.add('over');
    const li = e.target.closest('.card'); if (li && li.dataset.id !== dragId) { const r = li.getBoundingClientRect(); li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after'); }
  });
  host.addEventListener('drop', (e) => {
    const col = e.target.closest('.col'); if (!col || !dragId) return; e.preventDefault();
    const status = col.dataset.status; const list = tasks.filter((a) => a.status === status && a.id !== dragId).sort((x, y) => x.position - y.position);
    const li = e.target.closest('.card'); let idx = list.length;
    if (li && li.dataset.id !== dragId) { const r = li.getBoundingClientRect(); idx = list.findIndex((x) => x.id === li.dataset.id) + (e.clientY < r.top + r.height / 2 ? 0 : 1); }
    const bf = list[idx - 1], af = list[idx];
    const position = bf && af ? (bf.position + af.position) / 2 : bf ? bf.position + 1 : af ? af.position - 1 : 1;
    const id = dragId; clear(); dragId = null;
    patch(id, { status, position }).then(render);
  });

  reload();
  return b;
}
