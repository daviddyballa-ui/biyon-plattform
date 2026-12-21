// Threads-Woche: sieben Tage nebeneinander vorbereiten und mit einem Klick planen. Darunter Ideen aus englischen
// Threads- und X-Beiträgen, übersetzt und in Biyons Worten (Edge Function "threads-ideen", montags früh per Cron).
// Gepostet wird nur Text, direkt über die eigene Threads-App (Edge Function "threads-api", pünktlich per Cron).
import { $, esc, icon, toast, today, addDays, monday, weekday, isoWeek, rangeLabel, berlinDay, berlinTime, dm, nf, TAGE, debounce } from './util.js';
import { berlinISO, rufe, STATUS, WEG, FEHLER } from './planen.js';
import { zugang } from './rechte.js';

const MAX = 500;
let sb, woche = null, entwuerfe = new Map(), geplant = [], ideen = [], laeuft = null, konto = null;
const auftrag = new Map(); // Tag → UUID, damit ein zweiter Versuch nichts doppelt anlegt

export function initThreads(client) {
  sb = client;
  const view = $('#view-threads');
  view.addEventListener('click', onClick);
  view.addEventListener('input', (e) => { const k = e.target.closest('.th-tag'); if (k && e.target.dataset.f) aendern(k, e.target); });
  const neu = debounce(() => { if (!view.hidden && !laeuft && !document.activeElement?.matches?.('.th-tag textarea, .th-tag input')) ladeThreads(); }, 400);
  sb.channel('threads-woche').on('postgres_changes', { event: '*', schema: 'public', table: 'threads_entwuerfe' }, neu).subscribe();
  // Rückkehr vom Threads-Login
  const q = new URLSearchParams(location.search), erg = q.get('threads');
  if (erg) {
    q.delete('threads');
    history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
    toast({ ok: 'Threads ist verbunden', abgebrochen: 'Der Threads-Login wurde abgebrochen', abgelaufen: 'Der Login hat zu lange gedauert. Bitte noch einmal starten.' }[erg] || 'Der Threads-Login hat nicht geklappt. Bitte noch einmal versuchen.');
  }
}
const entwurf = (d) => entwuerfe.get(d) || { datum: d, zeit: '18:00', text: '', idee_id: null };
const zeichen = (t) => [...t].length;
const amTag = (d) => geplant.filter((g) => berlinDay(g.geplant_fuer) === d);
const tage = () => Array.from({ length: 7 }, (_, i) => addDays(woche, i));
const vorbei = (d, zeit) => Date.parse(berlinISO(d, zeit)) < Date.now() + 3 * 60e3;
/** Tage, an denen noch etwas geplant werden kann. */
const offen = () => tage().filter((d) => d >= today() && !amTag(d).length);
const bereit = () => offen().filter((d) => entwurf(d).text.trim());

export async function ladeThreads() {
  // Am Wochenende gleich die nächste Woche zeigen
  woche ||= addDays(monday(today()), weekday(today()) >= 5 ? 7 : 0);
  const [a, b, c, d, k] = await Promise.all([
    sb.from('threads_entwuerfe').select('*').gte('datum', woche).lte('datum', addDays(woche, 6)),
    sb.from('geplante_posts').select('id,caption,geplant_fuer,status,plattformen:daten->connections').gte('geplant_fuer', addDays(woche, -1)).lte('geplant_fuer', addDays(woche, 8)).order('geplant_fuer'),
    sb.from('threads_ideen').select('*').eq('status', 'neu').order('created_at', { ascending: false }).limit(40),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'threads_ideen').maybeSingle(),
    rufe('threads-api', 'status'),
  ]);
  konto = k.ok ? k : { verbunden: false, fehler: k.reason };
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
    ${kontoHtml()}
    <div class="th-woche">${tage().map(tagHtml).join('')}</div>`;
  tage().forEach((d) => nachziehen(d));
  zeichneKnoepfe();
}
/** Verbindung zur Threads-App: ohne sie lässt sich nichts planen. */
function kontoHtml() {
  if (!konto) return '';
  if (konto.verbunden) return `<p class="th-konto">${icon('check')}<span>Postet direkt als <b>@${esc(konto.name || 'threads')}</b>, nur Text</span>${zugang().admin ? '<button type="button" class="btn ghost" data-th="trennen">Trennen</button>' : ''}</p>`;
  const admin = zugang().admin;
  const text = konto.fehler ? `Der Threads-Zugang antwortet nicht: ${esc(konto.fehler)}`
    : !konto.eingerichtet ? 'Threads ist noch nicht eingerichtet. Es fehlen die Schlüssel der Threads-App in Supabase.'
    : admin ? 'Threads ist noch nicht verbunden. Einmal anmelden, danach postet die Plattform die Texte pünktlich selbst.'
    : 'Threads ist noch nicht verbunden. Das kann nur ein Admin einrichten.';
  return `<div class="note th-verbinden">${icon('info')}<span>${text}</span>${admin && konto.eingerichtet && !konto.fehler ? '<button type="button" class="btn primary" data-th="verbinden">Mit Threads verbinden</button>' : ''}</div>`;
}
function zeichneKnoepfe() {
  const b = $('#th-knoepfe'); if (!b) return;
  const n = bereit().length, frei = offen().length - n;
  b.innerHTML = laeuft ? `<span class="sub" role="status">${laeuft}</span>` : `${frei && ideen.length ? `<button type="button" class="btn" data-th="fuellen">${icon('bulb')}Leere Tage füllen</button>` : ''}
    <button type="button" class="btn primary" data-th="planen" ${n && konto?.verbunden ? '' : 'disabled'}>${n > 1 ? `Alle ${n} planen` : n ? 'Beitrag planen' : 'Woche planen'}</button>`;
}
function tagHtml(d) {
  const posts = amTag(d), kopf = `<b>${TAGE[weekday(d)]}</b><span>${dm(d)}</span>`;
  if (posts.length) return `<article class="th-tag fertig" data-d="${d}"><header>${kopf}</header>${posts.map((g) => `<button type="button" class="th-post" data-gp="${esc(g.id)}"><span class="chip${FEHLER.has(g.status) ? ' kn-chip-f' : ''}">${esc(STATUS[g.status] || g.status)} ${berlinTime(g.geplant_fuer)}</span><span>${esc(g.caption || '')}</span></button>`).join('')}</article>`;
  if (d < today()) return `<article class="th-tag vorbei" data-d="${d}"><header>${kopf}</header><p class="sub">Nichts gepostet</p></article>`;
  const x = entwurf(d);
  return `<article class="th-tag" data-d="${d}"><header>${kopf}<label class="sr" for="th-z-${d}">Uhrzeit</label><input type="time" class="input num" id="th-z-${d}" data-f="zeit" value="${esc(x.zeit)}" step="300"></header>
    <label class="sr" for="th-t-${d}">Text für ${TAGE[weekday(d)]}</label><textarea class="input" id="th-t-${d}" data-f="text" rows="7" placeholder="Text schreiben oder unten eine Idee übernehmen">${esc(x.text)}</textarea>
    <div class="th-zahl num" data-zahl></div>
    <div class="th-msg" data-msg aria-live="polite"></div></article>`;
}
function zeichneTag(d, msg) {
  const el = $(`#th-woche .th-tag[data-d="${d}"]`); if (!el) return;
  el.outerHTML = tagHtml(d); nachziehen(d, msg);
}
/** Zähler, ohne das Textfeld neu zu zeichnen. */
function nachziehen(d, msg) {
  const el = $(`#th-woche .th-tag[data-d="${d}"]`), z = el && $('[data-zahl]', el); if (!z) return;
  const n = zeichen(entwurf(d).text.trim());
  z.textContent = n ? `${n} / ${MAX}` : ''; z.classList.toggle('zuviel', n > MAX);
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
  const { error } = x.text.trim()
    ? await sb.from('threads_entwuerfe').upsert({ datum: d, zeit: x.zeit, text: x.text.slice(0, 2000), idee_id: x.idee_id || null, updated_at: new Date().toISOString() }, { onConflict: 'datum' })
    : await sb.from('threads_entwuerfe').delete().eq('datum', d);
  if (error) nachziehen(d, 'Nicht gespeichert: ' + error.message);
  return !error;
}

/* ---------- Planen ---------- */
async function planen() {
  const liste = bereit(); if (!liste.length || laeuft) return;
  if (!konto?.verbunden) { toast('Bitte zuerst Threads verbinden'); return; }
  // Erst alles prüfen, damit nicht die halbe Woche geplant wird
  let schlecht = null;
  for (const d of liste) {
    const x = entwurf(d);
    const m = zeichen(x.text.trim()) > MAX ? `Der Text ist ${zeichen(x.text.trim()) - MAX} Zeichen zu lang.` : vorbei(d, x.zeit) ? `${x.zeit} Uhr ist schon vorbei. Bitte eine spätere Uhrzeit wählen.` : '';
    nachziehen(d, m); if (m) schlecht ||= d;
  }
  if (schlecht) { $(`#th-woche .th-tag[data-d="${schlecht}"]`)?.scrollIntoView({ block: 'center' }); toast('Bitte erst die markierten Tage prüfen'); return; }
  let gut = 0; const fehler = [];
  for (const [i, d] of liste.entries()) {
    laeuft = `${i + 1} von ${liste.length} wird geplant …`; zeichneKnoepfe();
    await speichere(d);
    const x = entwurf(d);
    if (!auftrag.has(d)) auftrag.set(d, crypto.randomUUID());
    const r = await rufe('threads-api', 'planen', { id: auftrag.get(d), wann: berlinISO(d, x.zeit), text: x.text.trim() });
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
  setze(d, { ...entwurf(d), text: idee.biyon_text, idee_id: idee.id });
  ideen = ideen.filter((x) => x !== idee);
  zeichneTag(d);
  await Promise.all([speichere(d), sb.from('threads_ideen').update({ status: 'benutzt' }).eq('id', idee.id)]);
}
const leer = () => offen().filter((d) => !entwurf(d).text.trim() && !vorbei(d, entwurf(d).zeit));

async function onClick(e) {
  const b = e.target.closest('[data-th]'); if (!b || laeuft) return;
  const was = b.dataset.th, d = b.closest('.th-tag')?.dataset.d, idee = ideen.find((x) => x.id === b.closest('.th-idee')?.dataset.id);
  if (was === 'zurueck' || was === 'weiter') { await Promise.all([...uhren.keys()].map(speichere)); woche = addDays(woche, was === 'weiter' ? 7 : -7); ladeThreads(); }
  else if (was === 'planen') planen();
  else if (was === 'verbinden') {
    b.disabled = true;
    const r = await rufe('threads-api', 'verbinden');
    if (r.ok && /^https:\/\/(www\.)?threads\.(com|net)\//.test(r.url)) { location.href = r.url; return; }
    b.disabled = false; toast(r.reason || 'Der Login konnte nicht gestartet werden');
  } else if (was === 'trennen') {
    if (!b.dataset.sicher) { b.dataset.sicher = '1'; b.textContent = 'Wirklich trennen?'; return; }
    const r = await rufe('threads-api', 'trennen');
    toast(r.ok ? 'Threads ist getrennt. Geplante Texte werden erst nach neuem Verbinden gepostet.' : 'Trennen fehlgeschlagen: ' + r.reason);
    ladeThreads();
  }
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
