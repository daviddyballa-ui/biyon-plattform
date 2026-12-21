// Redaktionsplan: eine Zeile pro Tag, direkt editierbar. Newsletter (ActiveCampaign), Stories und Termine erscheinen automatisch.
import {
  TAGE, berlinDay, berlinTime, today, addDays, addMonths, lastOfMonth, weekday, monday, dmy, days, esc, icon, debounce, $, $$,
  popover, closePop,
} from './util.js';
import { ladeGeplante, geplanteChips } from './planen.js';
import { mailAusListe } from './mail.js';

let sb;
const LS = 'biyon.rp';
const S = Object.assign({ preset: 'weeks', from: null, to: null }, JSON.parse(localStorage.getItem(LS) || '{}'));
let rows = new Map(), nl = [], stories = [], termine = [], storrito = [], geplante = [];
let pending = false;
const FIELDS = [
  ['videos', 'Videos'], ['podcast', 'Podcast'], ['newsletter', 'Newsletter'], ['story', 'Instagram Story'], ['termine', 'Termine'], ['notiz', 'Notiz'],
];
const VFARBEN = [['#CFE8D2', 'Grün'], ['#F3C9C4', 'Rot'], ['#FCE1C2', 'Orange'], ['#D7E8FF', 'Blau'], ['#E9DCFB', 'Lila']];

export function initRedaktion(client) {
  sb = client;
  if (!S.from || S.preset !== 'custom') applyPreset();
  $('#rp-presets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.preset = b.dataset.rp; applyPreset(); persist(); loadRedaktion(); });
  $('#rp-from').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.from = e.target.value; if (S.to < S.from) S.to = addDays(S.from, 34); persist(); loadRedaktion(); });
  $('#rp-to').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.to = e.target.value; if (S.to < S.from) S.from = S.to; persist(); loadRedaktion(); });
  const box = $('#rp-table');
  box.addEventListener('focusin', (e) => { if (e.target.classList.contains('cell')) e.target.dataset.orig = e.target.innerText; });
  box.addEventListener('focusout', onBlur);
  box.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('cell')) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); }
    if (e.key === 'Escape') { e.target.innerText = e.target.dataset.orig || ''; e.target.blur(); }
  });
  box.addEventListener('paste', (e) => {
    if (!e.target.classList?.contains('cell')) return;
    e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  box.addEventListener('click', (e) => {
    const m = e.target.closest('[data-nl]'); if (m) { mailAusListe(nl, m.dataset.nl); return; }
    const b = e.target.closest('[data-vcolor]'); if (!b) return;
    const datum = b.dataset.vcolor; const cur = rows.get(datum)?.videos_farbe || null;
    popover(b, `<h4>Farbe für Videos</h4>${VFARBEN.map(([c, n]) => `<button class="opt" data-v="${c}" aria-pressed="${cur === c}"><i style="background:${c}"></i>${n}</button>`).join('')}<hr><button class="opt" data-v="none" aria-pressed="${!cur}">Keine Farbe</button>`,
      (v) => { closePop(); save(datum, { videos_farbe: v === 'none' ? null : v }).then(render); });
  });
  const neu = debounce(() => {
    if ($('#view-redaktionsplan').hidden) return;
    if (document.activeElement?.closest('#rp-table')) { pending = true; return; }
    loadRedaktion(true);
  }, 400);
  sb.channel('rp').on('postgres_changes', { event: '*', schema: 'public', table: 'rp_eintraege' }, neu)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'storrito_stories' }, neu)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'geplante_posts' }, neu).subscribe();
}

function applyPreset() {
  const t = today();
  if (S.preset === 'month') { S.from = t.slice(0, 8) + '01'; S.to = lastOfMonth(t); }
  else if (S.preset === 'next') { S.from = addMonths(t, 1); S.to = lastOfMonth(S.from); }
  else { S.preset = 'weeks'; S.from = monday(t); S.to = addDays(S.from, 34); }
}
const persist = () => localStorage.setItem(LS, JSON.stringify(S));

export async function loadRedaktion(quiet) {
  if (S.preset !== 'custom') applyPreset();
  $('#rp-from').value = S.from; $('#rp-to').value = S.to;
  $$('#rp-presets button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rp === S.preset)));
  if (!quiet) $('#rp-table').innerHTML = `<div style="padding:16px">${Array.from({ length: 6 }, () => '<div class="sk" style="height:30px;margin-bottom:8px">.</div>').join('')}</div>`;
  const lo = addDays(S.from, -1), hi = addDays(S.to, 2);
  const [a, b, c, d, e, f] = await Promise.all([
    sb.from('rp_eintraege').select('*').gte('datum', S.from).lte('datum', S.to),
    sb.from('ac_newsletter').select('*').order('id', { ascending: false }).limit(200),
    sb.from('ig_stories').select('*').gte('zeit', lo).lte('zeit', hi),
    sb.from('termine').select('*').gte('beginn', lo).lte('beginn', hi).order('beginn'),
    sb.from('storrito_stories').select('id,geplant_fuer,status,vorschau_url').gte('geplant_fuer', lo).lte('geplant_fuer', hi).neq('status', 'canceled'),
    ladeGeplante(sb, lo, hi),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#rp-table').innerHTML = `<div class="note" style="margin:16px">${icon('info')}<span>Redaktionsplan konnte nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  rows = new Map(a.data.map((r) => [r.datum, r]));
  nl = b.data; stories = c.data; termine = d.data; storrito = e.error ? [] : e.data; geplante = f;
  render();
}

function render() {
  const t = today();
  const nlBy = group(nl, (n) => n.gesendet_am || n.geplant_fuer);
  const stBy = group(stories, (s) => s.zeit);
  const soBy = group(storrito, (s) => s.geplant_fuer);
  const gpBy = group(geplante, (g) => g.geplant_fuer);
  const SO = { scheduled: 'geplant', executed: 'gepostet', failed: 'fehlgeschlagen' };
  const tmBy = group(termine, (x) => x.beginn);
  const cell = (r, d, k) => `<div class="cell" contenteditable="plaintext-only" data-d="${d}" data-k="${k}" role="textbox" aria-label="${FIELDS.find((f) => f[0] === k)[1]}, ${dmy(d)}">${esc(r?.[k] || '')}</div>`;
  $('#rp-table').innerHTML = `<table><thead><tr><th>Datum</th><th>Wochentag</th>${FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
  ${days(S.from, S.to).map((d) => {
    const r = rows.get(d); const wd = weekday(d);
    const nls = nlBy.get(d) || [], sts = stBy.get(d) || [], tms = tmBy.get(d) || [], sos = (soBy.get(d) || []).sort((x, y) => x.geplant_fuer.localeCompare(y.geplant_fuer));
    return `<tr class="${wd === 0 ? 'mon' : ''} ${wd >= 5 ? 'we' : ''} ${d === t ? 'today' : ''}">
      <td class="d">${dmy(d)}</td><td class="w">${TAGE[wd]}</td>
      <td class="cell-wrap${r?.videos_farbe ? ' has-bg' : ''}" style="${r?.videos_farbe ? `--bg:${r.videos_farbe}` : ''}">${cell(r, d, 'videos')}<button class="cbtn" type="button" data-vcolor="${d}" aria-haspopup="dialog" aria-expanded="false" title="Farbe" aria-label="Farbe für Videos am ${dmy(d)}">${icon('palette')}</button>${geplanteChips(gpBy.get(d))}</td>
      <td>${cell(r, d, 'podcast')}</td>
      <td>${cell(r, d, 'newsletter')}${nls.length ? `<div class="ext">${nls.map((n) => { const sent = !!n.gesendet_am; return `<button type="button" class="x ${sent ? '' : 'geplant'}" data-nl="${n.id}" title="E-Mail ansehen: ${esc(n.name)}">${icon('mail')}<span>${esc((n.name || '').replace(/^Rundmail Hauptliste:\s*/i, ''))} <small>${sent ? 'gesendet' : 'geplant'} ${berlinTime(n.gesendet_am || n.geplant_fuer)}</small></span></button>`; }).join('')}</div>` : ''}</td>
      <td>${cell(r, d, 'story')}${sos.length || sts.length ? `<div class="ext">${sos.map((s) => `<span class="x ${s.status === 'scheduled' ? 'geplant' : ''} ${s.status === 'failed' ? 'fehler' : ''}" title="Storrito">${icon('story')}<span>Storrito <small>${SO[s.status] || esc(s.status || '')} ${berlinTime(s.geplant_fuer)}</small></span></span>`).join('')}${sts.map((s) => `<a href="${esc(s.permalink || '#')}" target="_blank" rel="noopener">${icon('story')}<span>Story <small>${berlinTime(s.zeit)}</small></span></a>`).join('')}</div>` : ''}</td>
      <td>${tms.length ? `<div class="ext" style="padding-top:8px">${tms.map((x) => `<span class="x">${icon('cal')}<span><b class="num">${x.ganztag ? 'ganztägig' : berlinTime(x.beginn)}</b> ${esc(x.titel)}</span></span>`).join('')}</div>` : ''}</td>
      <td>${cell(r, d, 'notiz')}</td></tr>`;
  }).join('')}</tbody></table>`;
}

function group(list, tsFn) { const m = new Map(); list.forEach((x) => { const ts = tsFn(x); if (!ts) return; const d = berlinDay(ts); if (!m.has(d)) m.set(d, []); m.get(d).push(x); }); return m; }

function status(ok, msg) {
  const el = $('#rp-saved'); el.textContent = ok ? 'Gespeichert' : msg; el.classList.toggle('err', !ok);
  clearTimeout(status.t); status.t = setTimeout(() => { el.textContent = ''; }, 2000);
}
async function save(datum, values) {
  const r = rows.get(datum) || { datum };
  Object.assign(r, values); rows.set(datum, r);
  const { error } = await sb.from('rp_eintraege').upsert({ datum, ...values }, { onConflict: 'datum' });
  if (error) { status(false, 'Fehler: ' + error.message); return false; }
  status(true); return true;
}
function onBlur(e) {
  const c = e.target;
  if (c.classList?.contains('cell')) {
    const v = c.innerText.replace(/\n+$/, '').trim();
    if (v !== (rows.get(c.dataset.d)?.[c.dataset.k] || '')) save(c.dataset.d, { [c.dataset.k]: v || null });
  }
  setTimeout(() => { if (pending && !document.activeElement?.closest('#rp-table')) { pending = false; loadRedaktion(true); } }, 50);
}
