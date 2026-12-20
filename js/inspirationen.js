// Inspirationen: Links zu Beiträgen, die wir nachmachen wollen, mit Notiz und Status.
import { TAGE, berlinDay, berlinTime, weekday, dmy, esc, icon, debounce, $, $$, toast } from './util.js';

let sb;
let list = [];
let filter = localStorage.getItem('biyon.insp.filter') || 'offen';
let pending = false;
const STATUS = { neu: 'Neu', geplant: 'Geplant', umgesetzt: 'Umgesetzt' };
const NAMEN = { 'me@biyon.de': 'Biyon', 'david@biyon.de': 'David' };

export function plattform(url) {
  let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Link'; }
  if (/instagram\.com$/.test(h)) return 'Instagram';
  if (/tiktok\.com$/.test(h)) return 'TikTok';
  if (/youtube\.com$|youtu\.be$/.test(h)) return 'YouTube';
  if (/linkedin\.com$/.test(h)) return 'LinkedIn';
  if (/facebook\.com$|fb\.watch$/.test(h)) return 'Facebook';
  if (/x\.com$|twitter\.com$/.test(h)) return 'X';
  if (/pinterest\./.test(h)) return 'Pinterest';
  return h;
}
function normUrl(v) { v = v.trim(); if (!v) return ''; if (!/^https?:\/\//i.test(v)) v = 'https://' + v; try { return new URL(v).href; } catch { return ''; } }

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
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) remove(b.closest('[data-id]').dataset.id); });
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
      <div class="insp-meta">${esc(NAMEN[x.erstellt_von] || x.erstellt_von || 'Team')} · ${TAGE[weekday(d)]}, ${dmy(d)}, ${berlinTime(x.created_at)} Uhr</div>
    </article>`;
  }).join('');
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
  render(); toast('Inspiration gespeichert'); $('#insp-url').focus();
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
    const { data, error: e2 } = await sb.from('inspirationen').insert({ id: x.id, url: x.url, notiz: x.notiz, status: x.status, erstellt_von: x.erstellt_von, created_at: x.created_at }).select().single();
    if (!e2) { list.push(data); list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); render(); }
  } });
}
