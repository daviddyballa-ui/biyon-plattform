// Assistent: Chat unten rechts auf jeder Seite, getippt oder gesprochen. Claude beantwortet Fragen zu Wochenplan,
// Redaktionsplan und Offenen Posten und schlägt Änderungen vor. Gespeichert wird erst nach "Übernehmen", mit den eigenen Rechten.
import { TAGE, monday, weekday, dm, dmy, esc, icon, $, $$, toast, merkeRueckgaengig } from './util.js';
import { darf } from './rechte.js';
import { angezeigteWoche } from './wochenplan.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const STILLE = 2200; // so lange darf eine Denkpause sein, danach wird gesendet
const SPALTE = { videos: 'Videos', podcast: 'Podcast', newsletter: 'Newsletter', story: 'Instagram Story', notiz: 'Notiz' };
const PRIO = { 1: 'hoch', 2: 'mittel', 3: 'niedrig' };
const OP_FELD = { titel: 'Titel', kunde: 'Kunde', rechnungsnr: 'Rechnungsnummer', betrag: 'Betrag', gestellt_am: 'Gestellt am', faellig_am: 'Frist', status: 'Status', bezahlt_am: 'Bezahlt am', notiz: 'Notiz' };
const STATUS = { offen: 'offen', bezahlt: 'bezahlt', storniert: 'storniert' };
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

let sb, neuLaden, seite;
let panel, verlaufEl, feld, fab, leiste;
let rec = null, lauf = 0;     // laufende Aufnahme; lauf macht verspätete Antworten ungültig
let nachrichten = [];         // { rolle: 'ich' | 'ki', text, aktionen?, zustand?, zurueck?, fehler? }
let denkt = false;

const tagName = (s) => `${TAGE[weekday(s)]}, ${dm(s)}`;
const kurzDatum = (s) => (s ? `${TAGE[weekday(s)].slice(0, 2)}, ${dmy(s)}` : 'ohne Datum');
const opName = (x) => [x.kunde, x.titel].filter(Boolean).map(esc).join(' · ') || 'Posten';

export function initSprache(client, { laden, aktuell }) {
  const knoepfe = $$('[data-sprache]');
  if (!darf('wochenplan') && !darf('redaktionsplan') && !darf('posten')) { knoepfe.forEach((b) => b.remove()); return; }
  sb = client; neuLaden = laden; seite = aktuell;
  bauen();
  // Die Mikrofon-Knöpfe oben hören sofort zu, ohne den Chat zu öffnen. Die Antwort kommt danach im Assistenten.
  knoepfe.forEach((b) => {
    if (!SR) { b.remove(); return; }
    b.setAttribute('aria-label', 'Sprechen'); b.title = 'Sprechen: Fragen stellen oder Pläne ändern';
    b.addEventListener('click', () => (rec?.leiste ? fertigSprechen() : !panel.hidden ? hoeren() : hoeren(true)));
  });
}

/* ---------- Aufbau ---------- */
function bauen() {
  fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'as-fab'; fab.id = 'as-fab';
  fab.setAttribute('aria-label', 'Assistent öffnen'); fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-controls', 'as-panel');
  fab.innerHTML = `${icon('spark')}<span>Assistent</span>`;
  panel = document.createElement('section');
  panel.className = 'as'; panel.id = 'as-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'as-h');
  const bereiche = [darf('wochenplan') && 'Wochenplan', darf('redaktionsplan') && 'Redaktionsplan', darf('posten') && 'Offene Posten'].filter(Boolean);
  panel.innerHTML = `<header class="as-kopf">
      <span class="as-logo" aria-hidden="true">${icon('spark')}</span>
      <div class="as-titel"><h2 id="as-h">Assistent</h2><p>${esc(bereiche.join(', ').replace(/, ([^,]*)$/, ' und $1'))}</p></div>
      <button type="button" class="btn ghost icon" data-neu title="Neues Gespräch" aria-label="Neues Gespräch">${icon('plus')}</button>
      <button type="button" class="btn ghost icon" data-zu aria-label="Schließen">${icon('close')}</button>
    </header>
    <div class="as-verlauf" id="as-verlauf" role="log" aria-live="polite" aria-relevant="additions"></div>
    <form class="as-eingabe" id="as-form">
      <label class="sr" for="as-text">Nachricht an den Assistenten</label>
      <textarea id="as-text" rows="1" maxlength="1500" placeholder="${SR ? 'Schreib oder sprich …' : 'Schreib, was du brauchst …'}" enterkeyhint="send"></textarea>
      ${SR ? `<button type="button" class="as-mic" id="as-mic" aria-label="Sprechen" aria-pressed="false">${icon('mic')}</button>` : ''}
      <button type="submit" class="as-senden" id="as-senden" aria-label="Senden" disabled>${icon('send')}</button>
    </form>`;
  leiste = document.createElement('div');
  leiste.className = 'as-hoer'; leiste.hidden = true; leiste.setAttribute('role', 'status');
  leiste.innerHTML = `<span class="as-hoer-mic" aria-hidden="true">${icon('mic')}</span><span class="as-hoer-text">Ich höre zu …</span>
    <button type="button" class="btn primary" data-hoer="fertig">Fertig</button><button type="button" class="btn ghost icon" data-hoer="weg" aria-label="Abbrechen">${icon('close')}</button>`;
  leiste.addEventListener('click', (e) => { const b = e.target.closest('[data-hoer]'); if (!b) return; if (b.dataset.hoer === 'fertig') fertigSprechen(); else abbrechen(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && rec?.leiste) { e.preventDefault(); abbrechen(); } });
  document.body.append(panel, fab, leiste);
  verlaufEl = $('#as-verlauf'); feld = $('#as-text');

  fab.addEventListener('click', () => (panel.hidden ? oeffnen(false) : schliessen()));
  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-zu]')) schliessen();
    else if (e.target.closest('[data-neu]')) neuesGespraech();
    else if (e.target.closest('[data-bsp]')) {
      // Beispiele mit Lücke (…) nur ins Feld legen und die Lücke markieren, damit man den Namen eintippt
      const t = e.target.closest('[data-bsp]').dataset.bsp, l = t.indexOf('…');
      feld.value = t; hoehe(); $('#as-senden').disabled = false;
      if (l < 0) senden(); else { feld.focus(); feld.setSelectionRange(l, l + 1); }
    }
    else if (e.target.closest('[data-ok]')) uebernehmen(+e.target.closest('[data-ok]').dataset.ok);
    else if (e.target.closest('[data-zurueck]')) zuruecknehmen(+e.target.closest('[data-zurueck]').dataset.zurueck);
  });
  panel.addEventListener('change', (e) => { const k = e.target.closest('[data-m]'); if (k) knopfText(+k.dataset.m); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden || document.querySelector('.pop') || document.querySelector('dialog[open]')) return;
    if (!panel.contains(document.activeElement) && document.activeElement !== document.body) return;
    e.preventDefault(); schliessen();
  });
  $('#as-mic')?.addEventListener('click', () => (rec ? fertigSprechen() : hoeren()));
  $('#as-form').addEventListener('submit', (e) => { e.preventDefault(); senden(); });
  feld.addEventListener('input', () => { if (rec && !rec.text) abbrechen(); hoehe(); $('#as-senden').disabled = !feld.value.trim() || denkt; });
  feld.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); senden(); } });
  zeichne();
}

function oeffnen(sprechen) {
  panel.hidden = false; fab.setAttribute('aria-expanded', 'true'); document.body.classList.add('as-offen');
  zeichne();
  if (sprechen && SR) hoeren(); else feld.focus();
}
function schliessen() {
  abbrechen(); panel.hidden = true; fab.setAttribute('aria-expanded', 'false'); document.body.classList.remove('as-offen'); fab.focus();
}
function neuesGespraech() { lauf++; abbrechen(); nachrichten = []; denkt = false; feld.value = ''; hoehe(); zeichne(); feld.focus(); }
function hoehe() { feld.style.height = 'auto'; feld.style.height = `${Math.min(feld.scrollHeight, 160)}px`; }

/* ---------- Gespräch zeichnen ---------- */
function beispiele() {
  return [
    darf('posten') && 'Teil die offene Rechnung von … in 4 Raten auf, jeweils zum 15. ab Januar',
    darf('wochenplan') && 'Schreib Montag „Podcast aufnehmen“ rein',
    darf('redaktionsplan') && 'Was ist diese Woche im Redaktionsplan geplant?',
    darf('posten') && 'Welche Rechnungen sind über der Frist?',
  ].filter(Boolean).slice(0, 3);
}
function zeichne() {
  if (!nachrichten.length && !denkt) {
    verlaufEl.innerHTML = `<div class="as-start"><p class="as-hallo">Hallo! Frag mich etwas oder sag, was sich ändern soll. Ich bereite es vor, du bestätigst.</p>
      <div class="as-bsp">${beispiele().map((b) => `<button type="button" data-bsp="${esc(b)}">${esc(b)}</button>`).join('')}</div></div>`;
    return;
  }
  verlaufEl.innerHTML = nachrichten.map((m, i) => m.rolle === 'ich'
    ? `<div class="as-m as-ich"><p>${esc(m.text)}</p></div>`
    : `<div class="as-m as-ki${m.fehler ? ' as-fehler' : ''}"><p>${esc(m.text)}</p>${m.aktionen?.length ? karte(m, i) : ''}</div>`).join('')
    + (denkt ? '<div class="as-m as-ki as-denkt" role="status" aria-label="Denkt nach"><span></span><span></span><span></span></div>' : '');
  verlaufEl.scrollTop = verlaufEl.scrollHeight;
}
function karte(m, i) {
  const fertig = m.zustand === 'fertig', laeuft = m.zustand === 'speichert';
  const zeilen = m.aktionen.map((x, j) => { const b = beschreiben(x); return `<li><label><input type="checkbox" class="cb" data-j="${j}" ${m.aus?.has(j) ? '' : 'checked'} ${fertig || laeuft ? 'disabled' : ''}><span><small>${b.art}</small><span class="as-was">${b.was}</span><span class="as-wo">${b.wo}</span></span></label></li>`; }).join('');
  const fuss = fertig ? `<div class="as-k-fuss"><span class="as-ok">${icon('check')}${esc(m.ergebnis || 'Übernommen')}</span>${m.zurueck?.length ? `<button type="button" class="btn ghost" data-zurueck="${i}">Rückgängig</button>` : ''}</div>`
    : `<div class="as-k-fuss"><button type="button" class="btn primary" data-ok="${i}" ${laeuft ? 'disabled' : ''}>${laeuft ? 'Wird gespeichert …' : knopfWort(m)}</button></div>`;
  return `<div class="as-karte" data-m="${i}"><ul>${zeilen}</ul>${fuss}</div>`;
}
const gewaehlt = (m) => m.aktionen.filter((_, j) => !m.aus?.has(j));
const knopfWort = (m) => { const n = gewaehlt(m).length; return n > 1 ? `${n} Änderungen übernehmen` : n ? 'Übernehmen' : 'Nichts ausgewählt'; };
function knopfText(i) {
  const m = nachrichten[i]; if (!m) return;
  m.aus = new Set($$(`[data-m="${i}"] .cb`).filter((c) => !c.checked).map((c) => +c.dataset.j));
  const b = $(`[data-ok="${i}"]`); if (b) { b.textContent = knopfWort(m); b.disabled = !gewaehlt(m).length; }
}

/** Eine Zeile je Änderung: was, wohin, in welchem Bereich. */
function beschreiben(x) {
  if (x.typ.startsWith('op')) {
    if (x.typ === 'op_neu') return { art: 'Neuer Posten', was: opName(x), wo: `<b>${eur.format(x.betrag)}</b>${x.faellig_am ? ` · fällig ${dmy(x.faellig_am)}` : ''}${x.rechnungsnr ? ` · ${esc(x.rechnungsnr)}` : ''} · Offene Posten` };
    if (x.typ === 'op_raten') {
      const passt = Math.abs(x.summe - x.betrag) < 0.01;
      return { art: `In ${x.raten.length} Raten aufteilen`, was: opName(x),
        wo: `<span class="as-raten">${x.raten.map((r, n) => `<span>${n + 1}. ${eur.format(r.betrag)} am ${kurzDatum(r.faellig_am)}</span>`).join('')}</span>${passt ? '' : `<span class="as-warn">Summe ${eur.format(x.summe)} statt ${eur.format(x.betrag)}</span>`}` };
    }
    const f = (v) => (v == null || v === '' ? 'leer' : x.feld === 'betrag' ? eur.format(v) : /_am$/.test(x.feld) ? dmy(v) : x.feld === 'status' ? STATUS[v] || v : esc(String(v)));
    return { art: x.feld === 'status' && x.wert === 'bezahlt' ? 'Als bezahlt markieren' : 'Ändern', was: opName(x), wo: `<b>${OP_FELD[x.feld]}: ${f(x.wert)}</b> · bisher ${f(x.alt)}${x.rechnungsnr ? ` · ${esc(x.rechnungsnr)}` : ''}` };
  }
  const plan = x.typ.startsWith('wp') ? 'Wochenplan' : 'Redaktionsplan';
  const weg = (von, nach) => `${tagName(von)} <span aria-label="nach">→</span> <b>${tagName(nach)}</b>`;
  if (x.typ === 'wp_neu') return { art: 'Neu', was: esc(x.text), wo: `<b>${tagName(x.datum)}</b> · ${[plan, x.prio && `Priorität ${PRIO[x.prio]}`, x.person && `für ${esc(x.person)}`].filter(Boolean).join(' · ')}` };
  if (x.typ === 'rp_neu') return { art: 'Neu', was: esc(x.text), wo: `<b>${tagName(x.datum)}</b> · ${plan} · ${SPALTE[x.spalte]}` };
  if (x.typ === 'wp_verschieben') return { art: 'Verschieben', was: esc(x.text), wo: `${weg(x.von, x.nach)} · ${plan}` };
  if (x.typ === 'rp_verschieben') return { art: 'Verschieben', was: esc(x.text), wo: `${weg(x.von, x.nach)} · ${plan} · ${SPALTE[x.spalte]}` };
  const wo = `${tagName(x.datum)} · ${plan}`;
  if (x.typ === 'rp_aendern' || x.feld === 'text') return { art: 'Ändern', was: esc(x.wert), wo: `bisher „${esc(x.text)}“ · ${wo}` };
  if (x.feld === 'erledigt') return { art: x.wert ? 'Abhaken' : 'Wieder offen', was: esc(x.text), wo };
  if (x.feld === 'prio') return { art: 'Ändern', was: esc(x.text), wo: `<b>${x.wert ? `Priorität ${PRIO[x.wert]}` : 'ohne Priorität'}</b> · ${wo}` };
  return { art: 'Ändern', was: esc(x.text), wo: `<b>${x.wert ? `zuständig: ${esc(x.wert)}` : 'niemand zuständig'}</b> · ${wo}` };
}

/* ---------- Senden ---------- */
const ohneHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
async function senden() {
  const text = feld.value.trim();
  if (!text || denkt) return;
  abbrechen();
  // Das Gespräch geht mit, Vorschläge als kurze Zeile, damit Rückfragen wie „mach das auch für Dienstag“ funktionieren
  const verlauf = nachrichten.filter((m) => !m.fehler).slice(-10).map((m) => ({ rolle: m.rolle,
    text: m.aktionen?.length ? `${m.text} [Vorschläge: ${m.aktionen.map((x) => { const b = beschreiben(x); return `${b.art} ${ohneHtml(b.was)} (${ohneHtml(b.wo)})`; }).join('; ')}${m.zustand === 'fertig' ? '; übernommen' : '; noch nicht übernommen'}]` : m.text }));
  nachrichten.push({ rolle: 'ich', text });
  feld.value = ''; hoehe(); $('#as-senden').disabled = true;
  denkt = true; zeichne();
  const ich = ++lauf;
  let a;
  try {
    const { data, error } = await sb.functions.invoke('sprachbefehl', { body: { text, verlauf, seite: seite(), woche: angezeigteWoche() } });
    a = data || { ok: false, reason: error?.context?.status === 403 ? 'Dafür fehlt dir der Zugang.' : 'Ich erreiche den Server gerade nicht. Versuch es gleich noch einmal.' };
  } catch { a = { ok: false, reason: 'Ich erreiche den Server gerade nicht. Versuch es gleich noch einmal.' }; }
  if (ich !== lauf) return;
  denkt = false;
  nachrichten.push(a.ok ? { rolle: 'ki', text: a.antwort, aktionen: a.aktionen || [] } : { rolle: 'ki', text: a.reason || 'Das hat nicht geklappt. Versuch es noch einmal.', fehler: true });
  zeichne();
  if (panel.hidden) return;
  const ok = [...verlaufEl.querySelectorAll('[data-ok]')].at(-1);
  if (ok && nachrichten.at(-1).aktionen?.length) ok.focus({ preventScroll: true }); else feld.focus({ preventScroll: true });
}

/* ---------- Zuhören ---------- */
const FEHLER = {
  'not-allowed': 'Das Mikrofon ist gesperrt. Erlaube es für diese Seite in den Browser-Einstellungen oder tippe.',
  'service-not-allowed': 'Die Spracherkennung ist auf diesem Gerät aus. Auf dem iPhone brauchst du dafür Siri oder die Diktierfunktion. Du kannst auch tippen.',
  'audio-capture': 'Ich finde kein Mikrofon. Du kannst auch tippen.',
  network: 'Die Spracherkennung ist gerade nicht erreichbar. Du kannst auch tippen.',
  'language-not-supported': 'Dein Browser versteht hier kein Deutsch. Du kannst auch tippen.',
};
/** Zuhören. Mit leiste=true ohne Chat: nur die kleine Leiste oben, die Antwort öffnet danach den Assistenten. */
function hoeren(mitLeiste = false) {
  if (denkt) { if (mitLeiste) oeffnen(false); return; }
  abbrechen();
  const r = new SR(), a = { r, text: '', fehler: '', stille: 0, ende: 0, leiste: mitLeiste };
  r.lang = 'de-DE'; r.interimResults = true;
  // Android meldet beim Dauerhören Wörter doppelt, dort endet die Aufnahme von selbst nach dem Satz
  r.continuous = !/Android/i.test(navigator.userAgent);
  const pause = () => { clearTimeout(a.stille); a.stille = setTimeout(() => rec === a && fertigSprechen(), STILLE); };
  r.onresult = (e) => {
    if (rec !== a) return;
    a.text = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
    feld.value = a.text; hoehe(); $('#as-senden').disabled = !a.text;
    if (a.leiste) $('.as-hoer-text', leiste).textContent = a.text || 'Ich höre zu …';
    if (a.text) pause();
  };
  r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') a.fehler = FEHLER[e.error] || 'Das Zuhören hat nicht geklappt. Versuch es noch einmal oder tippe.'; };
  r.onend = () => ausgehoert(a);
  rec = a; feld.value = ''; feld.placeholder = 'Ich höre zu …';
  panel.dataset.hoert = '1'; $('#as-mic')?.setAttribute('aria-pressed', 'true'); $('#as-mic')?.setAttribute('aria-label', 'Fertig gesprochen');
  if (a.leiste) { $('.as-hoer-text', leiste).textContent = 'Ich höre zu …'; leiste.hidden = false; $$('[data-sprache]').forEach((b) => b.setAttribute('aria-pressed', 'true')); }
  try { r.start(); } catch { a.fehler = 'Das Zuhören hat nicht geklappt. Versuch es noch einmal oder tippe.'; ausgehoert(a); }
}
function fertigSprechen() {
  const a = rec; if (!a) return;
  clearTimeout(a.stille);
  try { a.r.stop(); } catch { /* schon beendet */ }
  a.ende = setTimeout(() => ausgehoert(a), 1500); // Safari meldet das Ende nicht immer
}
function ausgehoert(a) {
  if (rec !== a) return;
  zuhoerenAus(a);
  if (a.fehler) { toast(a.fehler); return; }
  if (!a.text) return;
  if (a.leiste) { oeffnen(false); feld.value = a.text; }
  senden();
}
function zuhoerenAus(a) {
  rec = null; clearTimeout(a.stille); clearTimeout(a.ende);
  delete panel.dataset.hoert; $('#as-mic')?.setAttribute('aria-pressed', 'false'); $('#as-mic')?.setAttribute('aria-label', 'Sprechen');
  if (a.leiste) { leiste.hidden = true; $$('[data-sprache]').forEach((b) => b.setAttribute('aria-pressed', 'false')); }
  feld.placeholder = SR ? 'Schreib oder sprich …' : 'Schreib, was du brauchst …';
}
function abbrechen() {
  const a = rec; if (!a) return;
  zuhoerenAus(a);
  try { a.r.abort(); } catch { /* schon beendet */ }
}

/* ---------- Übernehmen ---------- */
const pruefe = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
async function ansEnde(woche, tag, bereich) {
  const l = pruefe(await sb.from('wp_items').select('position').eq('woche', woche).eq('tag', tag).eq('bereich', bereich).order('position', { ascending: false }).limit(1));
  return (l[0]?.position ?? 0) + 1;
}
/** Führt eine Änderung im Wochenplan aus und gibt zurück, wie man sie wieder aufhebt. */
async function wochenplan(x) {
  if (x.typ === 'wp_neu') {
    const woche = monday(x.datum), tag = weekday(x.datum);
    const neu = pruefe(await sb.from('wp_items').insert({ woche, tag, bereich: 'top', text: x.text, prio: x.prio, zustaendig: x.person, position: await ansEnde(woche, tag, 'top') }).select().single());
    return async () => pruefe(await sb.from('wp_items').delete().eq('id', neu.id));
  }
  const alt = pruefe(await sb.from('wp_items').select('*').eq('id', x.id).maybeSingle());
  if (!alt) throw new Error(`„${x.text}“ gibt es nicht mehr`);
  let werte;
  if (x.typ === 'wp_verschieben') { const woche = monday(x.nach), tag = weekday(x.nach); werte = { woche, tag, position: await ansEnde(woche, tag, alt.bereich) }; }
  else werte = { [x.feld]: x.wert };
  pruefe(await sb.from('wp_items').update(werte).eq('id', x.id));
  const zurueck = Object.fromEntries(Object.keys(werte).map((k) => [k, alt[k]]));
  return async () => pruefe(await sb.from('wp_items').update(zurueck).eq('id', x.id));
}
/** Redaktionsplan in einem Schwung: erst alles herausnehmen, dann alles eintragen, dann einmal speichern. */
async function redaktionsplan(liste) {
  const tage = [...new Set(liste.flatMap((x) => [x.datum, x.von, x.nach].filter(Boolean)))];
  const [da, legende] = await Promise.all([sb.from('rp_eintraege').select('*').in('datum', tage).then(pruefe), sb.from('rp_legende').select('id,farbe').then(pruefe)]);
  const alt = new Map(tage.map((t) => [t, da.find((r) => r.datum === t) || { datum: t }]));
  const neu = new Map(tage.map((t) => [t, { ...alt.get(t), farben: { ...(alt.get(t).farben || {}) } }]));
  const beruehrt = new Set(), farbeVon = (r, k) => r.farben[k] ?? (k === 'videos' ? r.videos_farbe : null) ?? '';
  const faerben = (r, k, f) => { r.farben[k] = f || ''; if (k === 'videos') r.videos_farbe = f?.[0] === '#' ? f : legende.find((l) => l.id === f)?.farbe || null; };
  const zeilen = (r, k) => String(r[k] || '').split('\n');
  const finde = (r, x) => { const i = zeilen(r, x.spalte).indexOf(x.text); if (i < 0) throw new Error(`„${x.text}“ wurde inzwischen geändert`); return i; };
  const dazu = [];
  for (const x of liste) {
    const k = x.spalte; beruehrt.add(k);
    if (x.typ === 'rp_neu') { dazu.push({ k, tag: x.datum, text: x.text }); continue; }
    const r = neu.get(x.von || x.datum), z = zeilen(r, k), i = finde(r, x);
    if (x.typ === 'rp_aendern') { z[i] = x.wert; r[k] = z.join('\n'); continue; }
    z.splice(i, 1); r[k] = z.join('\n').trim();
    const farbe = r[k] ? '' : farbeVon(r, k); if (!r[k]) faerben(r, k, null);
    dazu.push({ k, tag: x.nach, text: x.text, farbe });
  }
  for (const { k, tag, text, farbe } of dazu) {
    const r = neu.get(tag); r[k] = r[k] ? `${r[k]}\n${text}` : text;
    if (farbe && !farbeVon(r, k)) faerben(r, k, farbe);
  }
  const zeile = (r) => ({ datum: r.datum, ...Object.fromEntries([...beruehrt].map((k) => [k, r[k] ?? ''])), farben: r.farben || {}, videos_farbe: r.videos_farbe ?? null });
  const speichern = async (m) => pruefe(await sb.from('rp_eintraege').upsert([...m.values()].map(zeile), { onConflict: 'datum' }));
  await speichern(neu);
  return () => speichern(alt);
}
/** Offene Posten: ändern, neu anlegen oder in Raten aufteilen. */
async function offenePosten(x) {
  if (x.typ === 'op_neu') {
    const { typ, ...werte } = x;
    const neu = pruefe(await sb.from('offene_posten').insert({ ...werte, status: 'offen', position: Date.now() / 1e10 }).select().single());
    return async () => pruefe(await sb.from('offene_posten').delete().eq('id', neu.id));
  }
  const alt = pruefe(await sb.from('offene_posten').select('*').eq('id', x.id).maybeSingle());
  if (!alt) throw new Error(`Den Posten von ${x.kunde || 'diesem Kunden'} gibt es nicht mehr`);
  if (x.typ === 'op_aendern') {
    if (x.feld !== 'notiz' && String(alt[x.feld] ?? '') !== String(x.alt ?? '')) throw new Error(`${OP_FELD[x.feld]} bei ${x.kunde || 'dem Posten'} wurde inzwischen geändert`);
    const werte = { [x.feld]: x.wert };
    if (x.feld === 'status' && x.wert === 'bezahlt' && !alt.bezahlt_am) werte.bezahlt_am = new Date().toISOString().slice(0, 10);
    if (x.feld === 'status' && x.wert === 'offen') werte.bezahlt_am = null;
    pruefe(await sb.from('offene_posten').update(werte).eq('id', x.id));
    const zurueck = Object.fromEntries(Object.keys(werte).map((k) => [k, alt[k] ?? null]));
    return async () => pruefe(await sb.from('offene_posten').update(zurueck).eq('id', x.id));
  }
  // Raten: der bisherige Posten wird Rate 1, die weiteren kommen als eigene Posten dazu
  if (alt.status !== 'offen') throw new Error('Nur offene Posten lassen sich in Raten aufteilen');
  const n = x.raten.length, basis = /^rate\b/i.test(alt.titel || '') ? '' : `${alt.titel || 'Zahlung'}, `;
  const notiz = [alt.notiz, x.notiz || `Ratenzahlung vereinbart: ${n} Raten`].filter(Boolean).join('\n');
  const vorher = { titel: alt.titel, betrag: alt.betrag, faellig_am: alt.faellig_am, notiz: alt.notiz };
  pruefe(await sb.from('offene_posten').update({ titel: `${basis}Rate 1 von ${n}`, betrag: x.raten[0].betrag, faellig_am: x.raten[0].faellig_am, notiz }).eq('id', alt.id));
  const rest = x.raten.slice(1).map((r, i) => ({ bereich: alt.bereich, kunde: alt.kunde, rechnungsnr: alt.rechnungsnr, gestellt_am: alt.gestellt_am, status: 'offen',
    titel: `${basis}Rate ${i + 2} von ${n}`, betrag: r.betrag, faellig_am: r.faellig_am, notiz, position: (alt.position ?? 0) + (i + 1) / 1000 }));
  let neu;
  try { neu = pruefe(await sb.from('offene_posten').insert(rest).select('id')); }
  catch (e) { await sb.from('offene_posten').update(vorher).eq('id', alt.id); throw e; }
  return async () => {
    pruefe(await sb.from('offene_posten').delete().in('id', neu.map((r) => r.id)));
    pruefe(await sb.from('offene_posten').update(vorher).eq('id', alt.id));
  };
}

async function uebernehmen(i) {
  const m = nachrichten[i]; if (!m || m.zustand) return;
  const liste = gewaehlt(m); if (!liste.length) return;
  m.zustand = 'speichert'; zeichne();
  const zurueck = [], fehler = []; let gut = 0;
  for (const x of liste.filter((y) => y.typ.startsWith('wp') || y.typ.startsWith('op'))) {
    try { zurueck.unshift(await (x.typ.startsWith('wp') ? wochenplan(x) : offenePosten(x))); gut++; } catch (e) { fehler.push(e.message); }
  }
  const rp = liste.filter((y) => y.typ.startsWith('rp'));
  if (rp.length) { try { zurueck.unshift(await redaktionsplan(rp)); gut += rp.length; } catch (e) { fehler.push(e.message); } }
  if (gut) neuLaden();
  if (!gut) { m.zustand = null; zeichne(); toast(`Nicht übernommen: ${fehler[0] || 'unbekannter Fehler'}`); return; }
  m.zustand = 'fertig'; m.zurueck = zurueck;
  m.ergebnis = fehler.length ? `${gut} von ${liste.length} übernommen. Nicht geklappt: ${fehler[0]}` : gut > 1 ? `${gut} Änderungen übernommen` : 'Übernommen';
  merkeRueckgaengig('Änderung durch den Assistenten', () => zuruecknehmen(i, true));
  zeichne();
}
async function zuruecknehmen(i, still) {
  const m = nachrichten[i]; if (!m?.zurueck?.length) return;
  const liste = m.zurueck; m.zurueck = [];
  try { for (const z of liste) await z(); m.ergebnis = 'Rückgängig gemacht'; if (!still) toast('Rückgängig gemacht'); }
  catch (e) { m.ergebnis = 'Rückgängig ging nicht'; toast('Rückgängig hat nicht geklappt: ' + e.message); }
  neuLaden(); zeichne();
}
