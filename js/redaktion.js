// Redaktionsplan: eine Zeile pro Tag, direkt editierbar. Texte und geplante Beiträge lassen sich auf andere Tage ziehen,
// geplante werden dabei bei Storrito bzw. scheduled.so umgeplant. Farben kommen aus der Legende (rp_legende). Newsletter (ActiveCampaign), Stories und Termine erscheinen automatisch.
import {
  TAGE, berlinDay, berlinTime, today, addDays, addMonths, lastOfMonth, weekday, monday, dmy, days, esc, icon, debounce, $, $$,
  popover, closePop, toast, FARBEN, merkeRueckgaengig,
} from './util.js';
import { ladeGeplante, geplanteChips, umplanen, berlinISO, openPlanen } from './planen.js';
import { openStory } from './stories.js';
import { mailAusListe } from './mail.js';

let sb;
const LS = 'biyon.rp';
const S = Object.assign({ preset: 'weeks', from: null, to: null }, JSON.parse(localStorage.getItem(LS) || '{}'));
let rows = new Map(), nl = [], stories = [], termine = [], storrito = [], geplante = [], legende = [];
let pending = false;
const FIELDS = [
  ['videos', 'Videos'], ['podcast', 'Podcast'], ['newsletter', 'Newsletter'], ['story', 'Instagram Story'], ['termine', 'Termine'], ['notiz', 'Notiz'],
];
/** Farbe einer Zelle: Legenden-Eintrag (ID) oder freie Farbe (#hex). videos_farbe ist der alte Stand vor der Legende. */
function farbeVon(r, k) {
  const v = r?.farben?.[k] ?? (k === 'videos' ? r?.videos_farbe : null);
  if (!v) return null;
  const lg = legende.find((l) => l.id === v || l.farbe === v);
  return lg ? { farbe: lg.farbe, lg } : v[0] === '#' ? { farbe: v } : null;
}
const farbWerte = (r, k, v) => ({ farben: { ...(r?.farben || {}), [k]: v || '' }, ...(k === 'videos' ? { videos_farbe: v?.[0] === '#' ? v : legende.find((l) => l.id === v)?.farbe || null } : {}) });

export function initRedaktion(client) {
  sb = client;
  if (!S.from || S.preset !== 'custom') applyPreset();
  $('#rp-presets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.preset = b.dataset.rp; applyPreset(); persist(); loadRedaktion(); });
  $('#rp-from').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.from = e.target.value; if (S.to < S.from) S.to = addDays(S.from, 34); persist(); loadRedaktion(); });
  $('#rp-to').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.to = e.target.value; if (S.to < S.from) S.from = S.to; persist(); loadRedaktion(); });
  const box = $('#rp-table');
  box.addEventListener('focusin', (e) => { if (e.target.classList.contains('cell')) e.target.dataset.orig = e.target.innerText; });
  box.addEventListener('focusout', onBlur);
  // Schon beim Tippen speichern (kurz verzögert), damit nichts verloren geht, wenn jemand neu lädt, ohne herauszuklicken
  box.addEventListener('input', (e) => { const c = e.target; if (!c.classList?.contains('cell')) return; clearTimeout(c._t); c._t = setTimeout(() => zelleSpeichern(c), 700); });
  addEventListener('pagehide', () => box.querySelectorAll('.cell').forEach((c) => { if (c._t) zelleSpeichern(c); }));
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
    const f = e.target.closest('[data-farbe]'); if (f) { farbWahl(f); return; }
    const z = e.target.closest('[data-zieh]'); if (z) { verschiebWahl(z); return; }
    // Klick irgendwo in die Zelle setzt den Cursor ins Textfeld
    if (e.target.closest('button, a, .cell')) return;
    const c = e.target.closest('td.cell-wrap')?.querySelector('.cell'); if (!c || String(getSelection())) return;
    c.focus();
    const sel = getSelection(); sel.selectAllChildren(c); sel.collapseToEnd();
  });
  ziehen(box);
  $('#rp-planen').addEventListener('click', (e) => popover(e.currentTarget, `<div class="planwahl">
      <button type="button" data-v="beitrag"><span>${icon('reel')}</span><span><b>Beitrag oder Reel</b><small>Instagram, TikTok, Facebook, Threads</small></span></button>
      <button type="button" data-v="story"><span>${icon('story')}</span><span><b>Story</b><small>Instagram, mit Stickern</small></span></button></div>`,
    (v) => { if (!v) return; closePop(); if (v === 'story') openStory(''); else openPlanen(''); }));
  $('#rp-legend-edit').addEventListener('click', (e) => {
    const p = $('#rp-legend-panel'); p.hidden = !p.hidden; e.currentTarget.setAttribute('aria-expanded', String(!p.hidden)); if (!p.hidden) legendeZeichnen();
  });
  legendeBinden();
  const neu = debounce(() => {
    if ($('#view-redaktionsplan').hidden) return;
    if (document.activeElement?.closest('#rp-table .cell, #rp-legend-panel') || zug || geplante.some((g) => g.laeuft)) { pending = true; return; }
    loadRedaktion(true);
  }, 400);
  sb.channel('rp').on('postgres_changes', { event: '*', schema: 'public', table: 'rp_eintraege' }, neu)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rp_legende' }, neu)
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
  const [a, b, c, d, e, f, g] = await Promise.all([
    sb.from('rp_eintraege').select('*').gte('datum', S.from).lte('datum', S.to),
    sb.from('ac_newsletter').select('*').order('id', { ascending: false }).limit(200),
    sb.from('ig_stories').select('*').gte('zeit', lo).lte('zeit', hi),
    sb.from('termine').select('*').eq('kalender', 'Biyon David').gte('beginn', lo).lte('beginn', hi).order('beginn'),
    sb.from('storrito_stories').select('id,geplant_fuer,status,vorschau_url').gte('geplant_fuer', lo).lte('geplant_fuer', hi).neq('status', 'canceled'),
    ladeGeplante(sb, lo, hi),
    sb.from('rp_legende').select('*').order('position'),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#rp-table').innerHTML = `<div class="note" style="margin:16px">${icon('info')}<span>Redaktionsplan konnte nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  // Hier geplante Storys meldet Storrito zusätzlich per Webhook: nicht doppelt zeigen
  const eigene = new Set(f.map((g) => g.storrito_id).filter(Boolean));
  if (e.data) e.data = e.data.filter((x) => !eigene.has(x.id));
  rows = new Map(a.data.map((r) => [r.datum, r]));
  nl = b.data; stories = c.data; termine = d.data; storrito = e.error ? [] : e.data; geplante = f; legende = g.data || [];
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
  $('#rp-legend').innerHTML = legende.map((l) => `<span class="lg" style="--bg:${l.farbe}">${esc(l.name)}</span>`).join('');
  const cell = (r, d, k) => `<div class="cell" contenteditable="plaintext-only" data-d="${d}" data-k="${k}" role="textbox" aria-label="${FIELDS.find((f) => f[0] === k)[1]}, ${dmy(d)}">${esc(r?.[k] || '')}</div>`;
  const feld = (r, d, k, extra = '') => {
    const f = farbeVon(r, k), name = `${FIELDS.find((x) => x[0] === k)[1]}, ${dmy(d)}`;
    return `<td class="cell-wrap${f ? ' has-bg' : ''}" data-k="${k}"${f ? ` style="--bg:${f.farbe}"` : ''}${f?.lg ? ` title="${esc(f.lg.name)}"` : ''}><div class="feld">${cell(r, d, k)}${extra}</div>
      <div class="zt">${r?.[k] ? `<button type="button" draggable="true" data-zieh="${d}" data-k="${k}" aria-haspopup="dialog" aria-expanded="false" title="Auf einen anderen Tag ziehen" aria-label="Verschieben: ${name}">${icon('griff')}</button>` : ''}<button type="button" data-farbe="${d}" data-k="${k}" aria-haspopup="dialog" aria-expanded="false" title="Farbe" aria-label="Farbe: ${name}">${icon('palette')}</button></div></td>`;
  };
  $('#rp-table').innerHTML = `<table><thead><tr><th>Datum</th><th>Wochentag</th>${FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>
  ${days(S.from, S.to).map((d) => {
    const r = rows.get(d); const wd = weekday(d);
    const nls = nlBy.get(d) || [], sts = stBy.get(d) || [], tms = tmBy.get(d) || [], sos = (soBy.get(d) || []).sort((x, y) => x.geplant_fuer.localeCompare(y.geplant_fuer));
    return `<tr data-d="${d}" class="${wd === 0 ? 'mon' : ''} ${wd >= 5 ? 'we' : ''} ${d === t ? 'today' : ''}">
      <td class="d">${dmy(d)}</td><td class="w">${TAGE[wd]}</td>
      ${feld(r, d, 'videos', geplanteChips((gpBy.get(d) || []).filter((g) => g.art !== 'story')))}
      ${feld(r, d, 'podcast')}
      ${feld(r, d, 'newsletter', nls.length ? `<div class="ext">${nls.map((n) => { const sent = !!n.gesendet_am; return `<button type="button" class="x ${sent ? '' : 'geplant'}" data-nl="${n.id}" title="E-Mail ansehen: ${esc(n.name)}">${icon('mail')}<span>${esc((n.name || '').replace(/^Rundmail Hauptliste:\s*/i, ''))} <small>${sent ? 'gesendet' : 'geplant'} ${berlinTime(n.gesendet_am || n.geplant_fuer)}</small></span></button>`; }).join('')}</div>` : '')}
      ${feld(r, d, 'story', geplanteChips((gpBy.get(d) || []).filter((g) => g.art === 'story')) + (sos.length || sts.length ? `<div class="ext">${sos.map((s) => `<span class="x ${s.status === 'scheduled' ? 'geplant' : ''} ${s.status === 'failed' ? 'fehler' : ''}" title="Storrito">${icon('story')}<span>Storrito <small>${SO[s.status] || esc(s.status || '')} ${berlinTime(s.geplant_fuer)}</small></span></span>`).join('')}${sts.map((s) => `<a href="${esc(s.permalink || '#')}" target="_blank" rel="noopener">${icon('story')}<span>Story <small>${berlinTime(s.zeit)}</small></span></a>`).join('')}</div>` : ''))}
      <td>${tms.length ? `<div class="ext" style="padding-top:8px">${tms.map((x) => `<span class="x">${icon('cal')}<span><b class="num">${x.ganztag ? 'ganztägig' : berlinTime(x.beginn)}</b> ${esc(x.titel)}</span></span>`).join('')}</div>` : ''}</td>
      ${feld(r, d, 'notiz')}</tr>`;
  }).join('')}</tbody></table>`;
}

/* ---------- Farbe und Legende ---------- */
function farbWahl(b) {
  const d = b.dataset.farbe, k = b.dataset.k, cur = farbeVon(rows.get(d), k);
  popover(b, `${legende.length ? `<h4>Legende</h4>${legende.map((l) => `<button class="opt" data-v="${l.id}" aria-pressed="${cur?.lg?.id === l.id}"><i style="background:${l.farbe}"></i>${esc(l.name)}</button>`).join('')}<hr>` : ''}
    <h4>${legende.length ? 'Andere Farbe' : 'Farbe'}</h4><div class="row">${FARBEN.map((f) => `<button class="swatch" data-v="${f.farbe}" style="background:${f.farbe}" title="${f.name}" aria-label="${f.name}" aria-pressed="${!cur?.lg && cur?.farbe === f.farbe}"></button>`).join('')}</div>
    <hr><button class="opt" data-v="none" aria-pressed="${!cur}">Keine Farbe</button><button class="opt" data-v="legende">Legende bearbeiten</button>
    ${rows.get(d)?.[k] || cur ? '<hr><button class="opt rp-weg" data-v="weg">Eintrag löschen</button>' : ''}`,
  (v) => {
    if (!v) return;
    closePop();
    if (v === 'weg') {
      const r = rows.get(d) || { datum: d };
      const alt = { [k]: r[k] ?? null, farben: { ...(r.farben || {}) }, ...(k === 'videos' ? { videos_farbe: r.videos_farbe ?? null } : {}) };
      save(d, { [k]: null, ...farbWerte(r, k, null) }); render();
      toast('Eintrag gelöscht', { label: 'Rückgängig', run: () => { save(d, alt); render(); } });
      return;
    }
    if (v === 'legende') { if ($('#rp-legend-panel').hidden) $('#rp-legend-edit').click(); $('#rl-neu-name')?.focus(); return; }
    save(d, farbWerte(rows.get(d), k, v === 'none' ? null : v)); render();
  });
}
function legendeZeichnen() {
  const naechste = FARBEN.find((f) => !legende.some((l) => l.farbe === f.farbe)) || FARBEN[legende.length % FARBEN.length];
  $('#rp-legend-rows').innerHTML = `${legende.map((l) => `<div class="le-row" data-id="${l.id}">
      <button type="button" class="swatch" data-pick style="background:${l.farbe}" aria-label="Farbe für ${esc(l.name)} ändern" aria-haspopup="dialog" aria-expanded="false"></button>
      <label class="sr" for="rl-${l.id}">Name</label><input class="input" id="rl-${l.id}" value="${esc(l.name)}" maxlength="60" data-name>
      <button type="button" class="btn ghost" data-del>Entfernen</button></div>`).join('')}
    <form class="le-row" id="rl-neu"><button type="button" class="swatch" data-pick data-farbwert="${naechste.farbe}" style="background:${naechste.farbe}" aria-label="Farbe für den neuen Eintrag" aria-haspopup="dialog" aria-expanded="false"></button>
      <label class="sr" for="rl-neu-name">Neuer Eintrag</label><input class="input" id="rl-neu-name" maxlength="60" placeholder="Neuer Eintrag, z. B. Fertig geschnitten" autocomplete="off">
      <button class="btn" type="submit">${icon('plus')}Hinzufügen</button></form>`;
}
function legendeBinden() {
  const box = $('#rp-legend-rows');
  const geht = (error) => { if (error) { status(false, 'Fehler: ' + error.message); return false; } status(true); return true; };
  box.addEventListener('click', async (e) => {
    const id = e.target.closest('.le-row')?.dataset.id, l = legende.find((x) => x.id === id);
    const pick = e.target.closest('[data-pick]');
    if (pick) {
      popover(pick, `<h4>Farbe</h4><div class="row">${FARBEN.map((f) => `<button class="swatch" data-v="${f.farbe}" style="background:${f.farbe}" title="${f.name}" aria-label="${f.name}"></button>`).join('')}</div>`, async (v) => {
        if (!v) return;
        closePop();
        if (!l) { pick.dataset.farbwert = v; pick.style.background = v; return; }
        const { error } = await sb.from('rp_legende').update({ farbe: v }).eq('id', id);
        if (geht(error)) { l.farbe = v; render(); legendeZeichnen(); }
      });
    } else if (l && e.target.closest('[data-del]')) {
      const { error } = await sb.from('rp_legende').delete().eq('id', id);
      if (!geht(error)) return;
      legende = legende.filter((x) => x !== l); render(); legendeZeichnen();
      toast(`„${l.name}“ entfernt`, { label: 'Rückgängig', run: async () => {
        const r = await sb.from('rp_legende').insert({ id: l.id, name: l.name, farbe: l.farbe, position: l.position });
        if (geht(r.error)) { legende = [...legende, l].sort((a, b) => a.position - b.position); render(); legendeZeichnen(); }
      } });
    }
  });
  box.addEventListener('change', async (e) => {
    const l = legende.find((x) => x.id === e.target.closest('.le-row')?.dataset.id), name = e.target.value.trim();
    if (!l || !e.target.matches('[data-name]')) return;
    if (!name) { e.target.value = l.name; return; }
    const { error } = await sb.from('rp_legende').update({ name }).eq('id', l.id);
    if (geht(error)) { l.name = name; render(); }
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#rl-neu-name').value.trim(); if (!name) return;
    const { data, error } = await sb.from('rp_legende').insert({ name, farbe: $('#rl-neu [data-pick]').dataset.farbwert, position: (legende.at(-1)?.position ?? 0) + 1 }).select().single();
    if (geht(error)) { legende.push(data); render(); legendeZeichnen(); $('#rl-neu-name').focus(); }
  });
}

/* ---------- Verschieben ---------- */
let zug = null; // { k, von } für Texte, { k, post } für geplante Beiträge
function ziehen(box) {
  const aus = () => $$('.ziel', box).forEach((x) => x.classList.remove('ziel'));
  const ende = () => { aus(); box.classList.remove('zieht'); zug = null; if (pending) { pending = false; loadRedaktion(true); } };
  box.addEventListener('dragstart', (e) => {
    const t = e.target.closest?.('[data-zieh]'), g = e.target.closest?.('.gp-chip');
    if (t) {
      zug = { k: t.dataset.k, von: t.dataset.zieh };
      e.dataTransfer.setDragImage(t.closest('td').querySelector('.cell'), 12, 12);
    } else if (g) {
      const post = geplante.find((x) => x.id === g.dataset.gp); if (!post || post.laeuft) { e.preventDefault(); return; }
      zug = { k: post.art === 'story' ? 'story' : 'videos', post, von: berlinDay(post.geplant_fuer) };
    } else return;
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '');
    box.classList.add('zieht');
  });
  const ziel = (e) => { const d = e.target.closest?.('tr[data-d]')?.dataset.d; return !zug || !d || d === zug.von || (zug.post && d < today()) ? null : d; };
  box.addEventListener('dragover', (e) => {
    if (!zug) return;
    const d = ziel(e); aus(); if (!d) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    $(`tr[data-d="${d}"] td[data-k="${zug.k}"]`, box).classList.add('ziel');
  });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) aus(); });
  box.addEventListener('drop', (e) => { const d = ziel(e), z = zug; if (!d) return; e.preventDefault(); ende(); if (z.post) verschiebePost(z.post, d); else verschiebeText(z.k, z.von, d); });
  box.addEventListener('dragend', ende);
}
/** Ohne Maus: Tag im kleinen Fenster wählen (Tippen auf den Griff). */
function verschiebWahl(b) {
  const von = b.dataset.zieh, k = b.dataset.k;
  popover(b, `<h4>Auf anderen Tag verschieben</h4><div class="rp-tagwahl"><label class="sr" for="rp-ziel">Neuer Tag</label><input class="input num" type="date" id="rp-ziel" value="${addDays(von, 1)}"><button type="button" class="btn primary" data-v="los">Verschieben</button></div>`,
    (v, _, el) => { if (v !== 'los') return; const d = el.querySelector('input').value; if (!d || d === von) return; closePop(); verschiebeText(k, von, d); });
}
async function verschiebeText(k, von, nach) {
  let ziel = rows.get(nach);
  if (!ziel && (nach < S.from || nach > S.to)) ziel = (await sb.from('rp_eintraege').select('*').eq('datum', nach).maybeSingle()).data;
  const quelle = rows.get(von); if (!quelle?.[k]) return;
  const alt = [quelle, ziel || { datum: nach }].map((r) => ({ datum: r.datum, [k]: r[k] ?? null, farben: r.farben || {}, videos_farbe: r.videos_farbe ?? null }));
  const farbe = quelle.farben?.[k] ?? (k === 'videos' ? quelle.videos_farbe : null);
  const neu = [
    { ...alt[0], [k]: null, ...farbWerte(quelle, k, null) },
    { ...alt[1], [k]: alt[1][k] ? `${alt[1][k]}\n${quelle[k]}` : quelle[k], ...(farbe && !farbeVon(ziel, k) ? farbWerte(ziel, k, farbe) : {}) },
  ];
  if (!await speichereMehrere(neu)) return;
  toast(`Auf ${TAGE[weekday(nach)]}, ${dmy(nach)} verschoben`, { label: 'Rückgängig', run: () => speichereMehrere(alt) });
}
async function speichereMehrere(liste) {
  const vorher = liste.map((x) => { const r = rows.get(x.datum) || {}; return Object.fromEntries(Object.keys(x).map((k) => [k, k === 'datum' ? x.datum : structuredClone(r[k] ?? (k === 'farben' ? {} : null))])); });
  const { error } = await sb.from('rp_eintraege').upsert(liste, { onConflict: 'datum' });
  if (error) { status(false, 'Fehler: ' + error.message); toast('Verschieben fehlgeschlagen: ' + error.message); return false; }
  liste.forEach((x) => rows.set(x.datum, { ...(rows.get(x.datum) || {}), ...x }));
  merkeRueckgaengig('Verschieben im Redaktionsplan', () => speichereMehrere(vorher));
  render(); status(true); return true;
}
/** Sofort im Plan zeigen, im Hintergrund umplanen, bei einem Fehler zurückspringen. */
async function verschiebePost(g, tag, zeit = berlinTime(g.geplant_fuer), zurueck) {
  const alt = g.geplant_fuer, altTag = berlinDay(alt), altZeit = berlinTime(alt);
  g.laeuft = true; g.geplant_fuer = new Date(berlinISO(tag, zeit)).toISOString(); render();
  const r = await umplanen(g, tag, zeit);
  g.laeuft = false;
  const lebt = geplante.includes(g);
  if (!r.ok) { g.geplant_fuer = alt; if (lebt) render(); toast('Nicht verschoben: ' + r.reason); }
  else {
    if (lebt) render();
    toast(`${zurueck ? 'Zurück auf' : 'Verschoben auf'} ${TAGE[weekday(tag)]}, ${dmy(tag)}, ${zeit} Uhr${r.dienst ? ` und bei ${r.dienst} umgeplant` : ''}`, zurueck || altTag < today() ? null : { label: 'Rückgängig', run: () => verschiebePost(g, altTag, altZeit, true) });
  }
  if (pending) { pending = false; loadRedaktion(true); }
}

function group(list, tsFn) { const m = new Map(); list.forEach((x) => { const ts = tsFn(x); if (!ts) return; const d = berlinDay(ts); if (!m.has(d)) m.set(d, []); m.get(d).push(x); }); return m; }

function status(ok, msg) {
  const el = $('#rp-saved'); el.textContent = ok ? 'Gespeichert' : msg; el.classList.toggle('err', !ok);
  clearTimeout(status.t); status.t = setTimeout(() => { el.textContent = ''; }, 2000);
}
async function save(datum, values) {
  const r = rows.get(datum) || { datum };
  const vorher = Object.fromEntries(Object.keys(values).map((k) => [k, structuredClone(r[k] ?? (k === 'farben' ? {} : null))]));
  Object.assign(r, values); rows.set(datum, r);
  const { error } = await sb.from('rp_eintraege').upsert({ datum, ...values }, { onConflict: 'datum' });
  if (error) { status(false, 'Fehler: ' + error.message); return false; }
  merkeRueckgaengig('Änderung im Redaktionsplan', async () => { await save(datum, vorher); render(); }, `rp:${datum}:${Object.keys(values).sort().join(',')}`);
  status(true); return true;
}
/** Text einer Zelle speichern. Ist sie leer, geht die Farbe mit weg. Liefert true, wenn die Farbe entfernt wurde. */
function zelleSpeichern(c) {
  clearTimeout(c._t); c._t = null;
  const d = c.dataset.d, k = c.dataset.k, r = rows.get(d);
  const v = c.innerText.replace(/\n+$/, '').trim();
  if (v === (r?.[k] || '')) return false;
  const ohneFarbe = !v && !!farbeVon(r, k);
  save(d, { [k]: v || null, ...(ohneFarbe ? farbWerte(r, k, null) : {}) });
  return ohneFarbe;
}
function onBlur(e) {
  const c = e.target;
  if (c.classList?.contains('cell') && zelleSpeichern(c)) setTimeout(() => { if (!document.activeElement?.closest('#rp-table .cell')) render(); }, 0);
  setTimeout(() => { if (pending && !document.activeElement?.closest('#rp-table')) { pending = false; loadRedaktion(true); } }, 50);
}
