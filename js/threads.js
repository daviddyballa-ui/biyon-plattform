// Threads-Woche: sieben Tage nebeneinander vorbereiten und mit einem Klick planen. Darunter Ideen aus englischen
// Threads- und X-Beiträgen, übersetzt und in Biyons Worten (Edge Function "threads-ideen", montags früh per Cron).
// Storrito kann Threads nur mit Medium posten: Aus dem Kernsatz entsteht deshalb eine Textkarte, gezeichnet in storrito-api (karteHtml).
import { $, $$, esc, icon, toast, today, addDays, monday, weekday, isoWeek, rangeLabel, berlinDay, berlinTime, dm, nf, TAGE, debounce } from './util.js';
import { berlinISO, openPlanen, rufe, STATUS, WEG, FEHLER } from './planen.js';

const MAX = 500, MAX_KARTE = 120;
const STILE = { creme: 'Creme', beere: 'Beere', abend: 'Abend', nacht: 'Nacht' };
let sb, woche = null, entwuerfe = new Map(), geplant = [], ideen = [], laeuft = null;
const auftrag = new Map(); // Tag → UUID, damit ein zweiter Versuch nichts doppelt anlegt

export function initThreads(client) {
  sb = client;
  const view = $('#view-threads');
  view.addEventListener('click', onClick);
  view.addEventListener('input', (e) => { const k = e.target.closest('.th-tag'); if (k && e.target.dataset.f) aendern(k, e.target); });
  const neu = debounce(() => { if (!view.hidden && !laeuft && !document.activeElement?.closest('.th-tag')) ladeThreads(); }, 400);
  sb.channel('threads-woche').on('postgres_changes', { event: '*', schema: 'public', table: 'threads_entwuerfe' }, neu).subscribe();
}
const entwurf = (d) => entwuerfe.get(d) || { datum: d, zeit: '18:00', text: '', karte: '', stil: Object.keys(STILE)[weekday(d) % 4], idee_id: null };
/** Ohne eigenen Kartentext nimmt die Karte den ersten Satz. */
const kartentext = (x) => {
  if (x.karte.trim()) return x.karte.trim();
  const satz = (x.text.trim().split('\n')[0].match(/^.+?[.!?…](?=\s|$)/) || [x.text.trim().split('\n')[0]])[0];
  return satz.length > MAX_KARTE ? satz.slice(0, satz.lastIndexOf(' ', MAX_KARTE - 1)) + ' …' : satz;
};
const amTag = (d) => geplant.filter((g) => berlinDay(g.geplant_fuer) === d);
const tage = () => Array.from({ length: 7 }, (_, i) => addDays(woche, i));
const vorbei = (d, zeit) => Date.parse(berlinISO(d, zeit)) < Date.now() + 3 * 60e3;
/** Tage, an denen noch etwas geplant werden kann. */
const offen = () => tage().filter((d) => d >= today() && !amTag(d).length);
const bereit = () => offen().filter((d) => entwurf(d).text.trim());

export async function ladeThreads() {
  // Am Wochenende gleich die nächste Woche zeigen
  woche ||= addDays(monday(today()), weekday(today()) >= 5 ? 7 : 0);
  const [a, b, c, d] = await Promise.all([
    sb.from('threads_entwuerfe').select('*').gte('datum', woche).lte('datum', addDays(woche, 6)),
    sb.from('geplante_posts').select('id,caption,geplant_fuer,status,plattformen:daten->connections').gte('geplant_fuer', addDays(woche, -1)).lte('geplant_fuer', addDays(woche, 8)).order('geplant_fuer'),
    sb.from('threads_ideen').select('*').eq('status', 'neu').order('created_at', { ascending: false }).limit(40),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'threads_ideen').maybeSingle(),
  ]);
  if (!$('#th-woche')) return;
  if (a.error || b.error) { $('#th-woche').innerHTML = `<div class="note">${icon('info')}<span>Die Woche konnte nicht geladen werden: ${esc((a.error || b.error).message)}</span></div>`; return; }
  entwuerfe = new Map(a.data.map((x) => [x.datum, x]));
  geplant = b.data.filter((g) => !WEG.has(g.status) && (g.plattformen || []).some((x) => x?.plattform === 'threads'));
  ideen = (c.data || []).sort((x, y) => (y.likes || 0) - (x.likes || 0));
  zeichneWoche(); zeichneIdeen(d.data);
}

/* ---------- Woche ---------- */
function zeichneWoche() {
  const box = $('#th-woche'); if (!box) return;
  box.innerHTML = `<div class="panel-h"><h2>Woche ${isoWeek(woche)}</h2><span class="sub">${rangeLabel(woche, addDays(woche, 6))}</span>
      <button type="button" class="btn icon" data-th="zurueck" aria-label="Vorige Woche">${icon('left')}</button><button type="button" class="btn icon" data-th="weiter" aria-label="Nächste Woche">${icon('right')}</button>
      <span class="spacer"></span><span id="th-knoepfe" class="th-knoepfe"></span></div>
    <div class="th-woche">${tage().map(tagHtml).join('')}</div>`;
  tage().forEach((d) => nachziehen(d));
  zeichneKnoepfe();
}
function zeichneKnoepfe() {
  const b = $('#th-knoepfe'); if (!b) return;
  const n = bereit().length, frei = offen().length - n;
  b.innerHTML = laeuft ? `<span class="sub" role="status">${laeuft}</span>` : `${frei && ideen.length ? `<button type="button" class="btn" data-th="fuellen">${icon('bulb')}Leere Tage füllen</button>` : ''}
    <button type="button" class="btn primary" data-th="planen" ${n ? '' : 'disabled'}>${n > 1 ? `Alle ${n} planen` : n ? 'Beitrag planen' : 'Woche planen'}</button>`;
}
function tagHtml(d) {
  const posts = amTag(d), kopf = `<b>${TAGE[weekday(d)]}</b><span>${dm(d)}</span>`;
  if (posts.length) return `<article class="th-tag fertig" data-d="${d}"><header>${kopf}</header>${posts.map((g) => `<button type="button" class="th-post" data-gp="${esc(g.id)}"><span class="chip${FEHLER.has(g.status) ? ' kn-chip-f' : ''}">${esc(STATUS[g.status] || g.status)} ${berlinTime(g.geplant_fuer)}</span><span>${esc(g.caption || '')}</span></button>`).join('')}</article>`;
  if (d < today()) return `<article class="th-tag vorbei" data-d="${d}"><header>${kopf}</header><p class="sub">Nichts gepostet</p></article>`;
  const x = entwurf(d);
  return `<article class="th-tag" data-d="${d}"><header>${kopf}<label class="sr" for="th-z-${d}">Uhrzeit</label><input type="time" class="input num" id="th-z-${d}" data-f="zeit" value="${esc(x.zeit)}" step="300"></header>
    <label class="sr" for="th-t-${d}">Text für ${TAGE[weekday(d)]}</label><textarea class="input" id="th-t-${d}" data-f="text" rows="7" placeholder="Text schreiben oder unten eine Idee übernehmen">${esc(x.text)}</textarea>
    <div class="th-zahl num" data-zahl></div>
    <div class="th-karte"><div class="th-bild stil-${esc(x.stil)}" data-bild></div>
      <div><label for="th-k-${d}">Text auf der Karte</label><textarea class="input" id="th-k-${d}" data-f="karte" rows="3" maxlength="${MAX_KARTE}" placeholder="Automatisch der erste Satz">${esc(x.karte)}</textarea>
        <div class="th-stile" role="group" aria-label="Farbe der Karte">${Object.entries(STILE).map(([k, l]) => `<button type="button" class="stil-${k}" data-stil="${k}" aria-pressed="${x.stil === k}" aria-label="${l}" title="${l}"></button>`).join('')}</div></div></div>
    <button type="button" class="btn ghost" data-th="bild">Eigenes Bild oder Video nehmen</button>
    <div class="th-msg" data-msg aria-live="polite"></div></article>`;
}
function zeichneTag(d, msg) {
  const el = $(`#th-woche .th-tag[data-d="${d}"]`); if (!el) return;
  el.outerHTML = tagHtml(d); nachziehen(d, msg);
}
/** Zähler und Kartenvorschau, ohne das Textfeld neu zu zeichnen. */
function nachziehen(d, msg) {
  const el = $(`#th-woche .th-tag[data-d="${d}"]`), z = el && $('[data-zahl]', el); if (!z) return;
  const x = entwurf(d), n = x.text.length, t = kartentext(x);
  z.textContent = n ? `${n} / ${MAX}` : ''; z.classList.toggle('zuviel', n > MAX);
  const b = $('[data-bild]', el); b.className = `th-bild stil-${x.stil}`;
  b.innerHTML = `<span style="font-size:${(t.length <= 40 ? 150 : t.length <= 80 ? 122 : t.length <= 130 ? 98 : 82) / 10}px">${esc(t)}</span>`;
  if (msg != null) $('[data-msg]', el).textContent = msg;
}
function aendern(k, feld) {
  const d = k.dataset.d, x = { ...entwurf(d), [feld.dataset.f]: feld.value };
  if (feld.dataset.f === 'zeit' && !feld.value) return;
  setze(d, x); nachziehen(d, ''); zeichneKnoepfe();
}
const uhren = new Map();
function setze(d, x) {
  entwuerfe.set(d, x);
  clearTimeout(uhren.get(d));
  uhren.set(d, setTimeout(() => speichere(d), 500));
}
async function speichere(d) {
  clearTimeout(uhren.get(d)); uhren.delete(d);
  const x = entwuerfe.get(d); if (!x) return true;
  const { error } = x.text.trim() || x.karte.trim()
    ? await sb.from('threads_entwuerfe').upsert({ datum: d, zeit: x.zeit, text: x.text.slice(0, 2000), karte: x.karte.slice(0, 200), stil: x.stil, idee_id: x.idee_id || null, updated_at: new Date().toISOString() }, { onConflict: 'datum' })
    : await sb.from('threads_entwuerfe').delete().eq('datum', d);
  if (error) nachziehen(d, 'Nicht gespeichert: ' + error.message);
  return !error;
}

/* ---------- Planen ---------- */
async function planen() {
  const liste = bereit(); if (!liste.length || laeuft) return;
  // Erst alles prüfen, damit nicht die halbe Woche geplant wird
  let schlecht = null;
  for (const d of liste) {
    const x = entwurf(d);
    const m = x.text.trim().length > MAX ? `Der Text ist ${x.text.trim().length - MAX} Zeichen zu lang.` : vorbei(d, x.zeit) ? `${x.zeit} Uhr ist schon vorbei. Bitte eine spätere Uhrzeit wählen.` : '';
    nachziehen(d, m); if (m) schlecht ||= d;
  }
  if (schlecht) { $(`#th-woche .th-tag[data-d="${schlecht}"]`)?.scrollIntoView({ block: 'center' }); toast('Bitte erst die markierten Tage prüfen'); return; }
  let gut = 0; const fehler = [];
  for (const [i, d] of liste.entries()) {
    laeuft = `${i + 1} von ${liste.length} wird geplant …`; zeichneKnoepfe();
    await speichere(d);
    const x = entwurf(d);
    if (!auftrag.has(d)) auftrag.set(d, crypto.randomUUID());
    const r = await rufe('storrito-api', 'threads_planen', { id: auftrag.get(d), wann: berlinISO(d, x.zeit), text: x.text.trim(), karte: { text: kartentext(x), stil: x.stil } });
    if (!r.ok) { fehler.push([d, r.reason]); continue; }
    gut++; auftrag.delete(d); entwuerfe.delete(d);
    geplant.push({ id: r.row.id, caption: r.row.caption, geplant_fuer: r.row.geplant_fuer, status: r.row.status });
    await sb.from('threads_entwuerfe').delete().eq('datum', d);
    zeichneTag(d);
  }
  laeuft = null; zeichneKnoepfe();
  fehler.forEach(([d, m]) => nachziehen(d, 'Nicht geplant: ' + m));
  if (gut) { toast(gut === 1 ? 'Der Beitrag ist geplant' : `${gut} Beiträge sind geplant`); window.dispatchEvent(new CustomEvent('geplant:geaendert')); }
  if (fehler.length) toast(`${fehler.length === 1 ? 'Ein Tag hat' : `${fehler.length} Tage haben`} nicht geklappt, der Grund steht beim Tag`);
}

/* ---------- Ideen ---------- */
function zeichneIdeen(sync) {
  const box = $('#th-ideen'); if (!box) return;
  if (sync) box.dataset.stand = `Zuletzt geholt ${dm(berlinDay(sync.letzter_lauf))}, ${berlinTime(sync.letzter_lauf)} Uhr`;
  box.innerHTML = `<div class="panel-h"><h2>Ideen aus Threads und X</h2><span class="sub">${box.dataset.stand || ''}</span><span class="spacer"></span><button type="button" class="btn" data-th="holen">Neue Ideen holen</button></div>
    ${ideen.length ? `<div class="th-ideen">${ideen.map((x) => `<article class="th-idee" data-id="${esc(x.id)}"><header><span>${x.plattform === 'x' ? 'X' : 'Threads'}${x.autor ? ` · @${esc(x.autor)}` : ''}${x.likes ? ` · ${nf.format(x.likes)} Likes` : ''}</span>
        <button type="button" class="btn ghost icon" data-th="weg" aria-label="Idee ausblenden" title="Ausblenden">${icon('close')}</button></header>
      <p>${esc(x.biyon_text || '')}</p>
      <details><summary>Original und Übersetzung</summary><p>${esc(x.uebersetzung || '')}</p><p lang="en">${esc(x.original || '')}</p>${x.permalink ? `<a href="${esc(x.permalink)}" target="_blank" rel="noopener">Beitrag ansehen</a>` : ''}</details>
      <button type="button" class="btn" data-th="nehmen">${icon('plus')}In die Woche übernehmen</button></article>`).join('')}</div>`
    : '<div class="empty">Keine offenen Ideen. Neue kommen jeden Montag früh dazu.</div>'}`;
}
/** Idee auf einen Tag legen. */
async function nimm(idee, d) {
  setze(d, { ...entwurf(d), text: idee.biyon_text, karte: (idee.karte || '').slice(0, MAX_KARTE), idee_id: idee.id });
  ideen = ideen.filter((x) => x !== idee);
  zeichneTag(d);
  await Promise.all([speichere(d), sb.from('threads_ideen').update({ status: 'benutzt' }).eq('id', idee.id)]);
}
const leer = () => offen().filter((d) => !entwurf(d).text.trim() && !vorbei(d, entwurf(d).zeit));

async function onClick(e) {
  const stil = e.target.closest('[data-stil]');
  if (stil) {
    const k = stil.closest('.th-tag'), d = k.dataset.d;
    setze(d, { ...entwurf(d), stil: stil.dataset.stil }); nachziehen(d);
    $$('[data-stil]', k).forEach((b) => b.setAttribute('aria-pressed', String(b === stil)));
    return;
  }
  const b = e.target.closest('[data-th]'); if (!b || laeuft) return;
  const was = b.dataset.th, d = b.closest('.th-tag')?.dataset.d, idee = ideen.find((x) => x.id === b.closest('.th-idee')?.dataset.id);
  if (was === 'zurueck' || was === 'weiter') { await Promise.all([...uhren.keys()].map(speichere)); woche = addDays(woche, was === 'weiter' ? 7 : -7); ladeThreads(); }
  else if (was === 'planen') planen();
  else if (was === 'bild') openPlanen(d, 'threads', entwurf(d).text);
  else if (was === 'nehmen' && idee) {
    const tag = leer()[0];
    if (!tag) { toast('In dieser Woche ist kein Tag mehr frei. Oben zur nächsten Woche wechseln.'); return; }
    await nimm(idee, tag); zeichneKnoepfe(); zeichneIdeen();
    toast(`Idee liegt jetzt auf ${TAGE[weekday(tag)]}`);
  } else if (was === 'fuellen') {
    const paare = leer().map((tag, i) => [ideen[i], tag]).filter(([x]) => x);
    await Promise.all(paare.map(([x, tag]) => nimm(x, tag)));
    zeichneKnoepfe(); zeichneIdeen();
    toast(paare.length ? `${paare.length} ${paare.length === 1 ? 'Tag' : 'Tage'} mit Ideen gefüllt. Bitte kurz durchlesen und dann planen.` : 'Kein Tag mehr frei');
  } else if (was === 'weg' && idee) {
    ideen = ideen.filter((x) => x !== idee); zeichneIdeen(); zeichneKnoepfe();
    await sb.from('threads_ideen').update({ status: 'verworfen' }).eq('id', idee.id);
    toast('Idee ausgeblendet', { label: 'Rückgängig', run: async () => { await sb.from('threads_ideen').update({ status: 'neu' }).eq('id', idee.id); ladeThreads(); } });
  } else if (was === 'holen') {
    b.disabled = true; b.textContent = 'Wird übersetzt …';
    const r = await rufe('threads-ideen', 'holen');
    toast(!r.ok ? 'Keine neuen Ideen: ' + r.reason : r.anzahl ? `${r.anzahl} neue Ideen` : r.reason || 'Diesmal war nichts Passendes dabei');
    if (document.activeElement?.closest('.th-tag')) document.activeElement.blur();
    await Promise.all([...uhren.keys()].map(speichere)); ladeThreads();
  }
}
