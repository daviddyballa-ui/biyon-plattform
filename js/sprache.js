// Einsprechen: Mikrofon auf jeder Seite. Der Browser macht aus der Stimme Text, Claude macht daraus Vorschläge
// für Wochenplan und Redaktionsplan, gespeichert wird erst nach "Übernehmen" und mit den eigenen Rechten.
import { TAGE, monday, weekday, dm, esc, icon, $, $$, toast } from './util.js';
import { darf } from './rechte.js';
import { angezeigteWoche } from './wochenplan.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const STILLE = 2200; // so lange darf eine Denkpause sein, danach wird ausgewertet
const LISTE = { top: 'Wichtigste To-Dos', routine: 'Routine Aufgaben', lesen: 'Lesen / Lernen', notizen: 'Notizen', kopf: 'Oben unter dem Tag' };
const SPALTE = { videos: 'Videos', podcast: 'Podcast', newsletter: 'Newsletter', story: 'Instagram Story', notiz: 'Notiz' };
const PRIO = { 1: 'hoch', 2: 'mittel', 3: 'niedrig' };
const SCHON = 'biyon.sprache';

let sb, neuLaden, seite;
let d, feld;                 // Dialog und Textfeld
let rec = null, lauf = 0;    // laufende Aufnahme; lauf macht verspätete Antworten ungültig
let vorher = [], aktionen = [];

const tagName = (s) => `${TAGE[weekday(s)]}, ${dm(s)}`;

export function initSprache(client, { laden, aktuell }) {
  const knoepfe = $$('[data-sprache]');
  if (!darf('wochenplan') && !darf('redaktionsplan')) { knoepfe.forEach((b) => b.remove()); return; }
  sb = client; neuLaden = laden; seite = aktuell;
  bauen();
  knoepfe.forEach((b) => b.addEventListener('click', oeffnen));
}

function bauen() {
  d = document.createElement('dialog');
  d.id = 'sprache'; d.className = 'sp'; d.setAttribute('aria-labelledby', 'sp-h');
  const bsp = [darf('wochenplan') && 'Schreib Montag Podcast aufnehmen rein.', darf('redaktionsplan') ? 'Schieb das Reel von Dienstag auf Donnerstag.' : 'Schieb das von heute auf Donnerstag.'].filter(Boolean);
  d.innerHTML = `<div class="sp-kopf"><h2 id="sp-h">Was soll sich ändern?</h2><button type="button" class="btn ghost icon" data-zu aria-label="Schließen">${icon('close')}</button></div>
    <div class="sp-verlauf" id="sp-verlauf" hidden></div>
    <label class="sr" for="sp-text">Dein Satz</label>
    <textarea class="input" id="sp-text" rows="2" maxlength="1000" placeholder="${SR ? 'Sprich oder tippe' : 'Tippe'}, was sich ändern soll" enterkeyhint="go"></textarea>
    <div class="sp-steuer">
      ${SR ? `<button type="button" class="sp-mic" id="sp-mic" aria-label="Sprechen">${icon('mic')}</button>` : ''}
      <p class="sp-status" id="sp-status" role="status"></p>
      <button type="button" class="btn" id="sp-los" hidden>Prüfen</button>
    </div>
    <div id="sp-bsp" class="sp-bsp">${bsp.map((b) => `<p>„${b}“</p>`).join('')}</div>
    <div id="sp-erg" class="sp-erg" hidden></div>
    <p class="sp-hinweis">${SR ? 'Dein Browser wandelt die Stimme über Apple oder Google in Text um. ' : ''}Den Text und die Planeinträge bekommt Claude, um die Änderung vorzuschlagen.</p>`;
  document.body.append(d);
  feld = $('#sp-text');
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-zu]')) d.close(); });
  d.addEventListener('close', () => { lauf++; abbrechen(); });
  $('#sp-mic')?.addEventListener('click', () => (rec ? fertigSprechen() : hoeren()));
  $('#sp-los').addEventListener('click', pruefen);
  feld.addEventListener('input', () => { lauf++; abbrechen(); aktionen = []; zustand('bereit'); });
  feld.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); pruefen(); } });
  $('#sp-erg').addEventListener('change', knopfText);
  $('#sp-erg').addEventListener('click', (e) => { if (e.target.closest('#sp-ok')) uebernehmen(); });
}

function oeffnen() {
  vorher = []; aktionen = []; feld.value = '';
  zustand('bereit');
  d.showModal();
  // Beim ersten Mal erst den Hinweis lesen lassen, danach hört das Mikrofon sofort zu
  if (SR && localStorage.getItem(SCHON)) hoeren();
  else ($('#sp-mic') || feld).focus();
}

/** Ein Zustand für das ganze Fenster: bereit, hoert, denkt, vorschau, frage, fehler, speichert. */
function zustand(z, text = '') {
  d.dataset.zustand = z;
  const leer = !feld.value.trim();
  const st = { bereit: SR ? (leer ? 'Tippe auf das Mikrofon und sprich' : '') : '', hoert: 'Ich höre zu …', denkt: 'Ich schaue in den Plan …', speichert: 'Wird gespeichert …' }[z];
  $('#sp-status').textContent = text || st || '';
  $('#sp-los').hidden = leer || !['bereit', 'fehler', 'frage'].includes(z);
  $('#sp-bsp').hidden = !(z === 'bereit' || z === 'hoert' || z === 'fehler') || !leer || vorher.length > 0;
  $('#sp-erg').hidden = !(z === 'vorschau' || z === 'speichert');
  $('#sp-verlauf').hidden = !vorher.length;
  if (vorher.length) $('#sp-verlauf').innerHTML = vorher.map((v) => `<p class="sp-ich">${esc(v.text)}</p><p class="sp-frage">${esc(v.frage)}</p>`).join('');
  const mic = $('#sp-mic');
  if (mic) { mic.disabled = z === 'denkt' || z === 'speichert'; mic.setAttribute('aria-label', z === 'hoert' ? 'Fertig gesprochen' : 'Sprechen'); }
  feld.readOnly = z === 'denkt' || z === 'speichert';
  hoehe();
}
function hoehe() { feld.style.height = 'auto'; feld.style.height = `${Math.min(feld.scrollHeight + 2, 180)}px`; }

/* ---------- Zuhören ---------- */
const FEHLER = {
  'not-allowed': 'Das Mikrofon ist gesperrt. Erlaube es für diese Seite in den Browser-Einstellungen oder tippe den Satz.',
  'service-not-allowed': 'Die Spracherkennung ist auf diesem Gerät aus. Auf dem iPhone brauchst du dafür Siri oder die Diktierfunktion. Du kannst den Satz auch tippen.',
  'audio-capture': 'Ich finde kein Mikrofon. Du kannst den Satz auch tippen.',
  network: 'Die Spracherkennung ist gerade nicht erreichbar. Du kannst den Satz auch tippen.',
  'language-not-supported': 'Dein Browser versteht hier kein Deutsch. Du kannst den Satz auch tippen.',
};
function hoeren() {
  abbrechen(); lauf++; aktionen = [];
  const r = new SR(), a = { r, text: '', fehler: '', stille: 0, ende: 0 };
  r.lang = 'de-DE'; r.interimResults = true;
  // Android meldet beim Dauerhören Wörter doppelt, dort endet die Aufnahme von selbst nach dem Satz
  r.continuous = !/Android/i.test(navigator.userAgent);
  const pause = () => { clearTimeout(a.stille); a.stille = setTimeout(() => rec === a && fertigSprechen(), STILLE); };
  r.onresult = (e) => {
    if (rec !== a) return;
    a.text = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
    feld.value = a.text; hoehe(); $('#sp-bsp').hidden = true;
    if (a.text) pause();
  };
  r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') a.fehler = FEHLER[e.error] || 'Das Zuhören hat nicht geklappt. Versuch es noch einmal oder tippe den Satz.'; };
  r.onend = () => ausgehoert(a);
  rec = a; feld.value = '';
  zustand('hoert');
  try { r.start(); localStorage.setItem(SCHON, '1'); } catch { a.fehler = 'Das Zuhören hat nicht geklappt. Versuch es noch einmal oder tippe den Satz.'; ausgehoert(a); }
}
function fertigSprechen() {
  const a = rec; if (!a) return;
  clearTimeout(a.stille);
  try { a.r.stop(); } catch { /* schon beendet */ }
  a.ende = setTimeout(() => ausgehoert(a), 1500); // Safari meldet das Ende nicht immer
}
function ausgehoert(a) {
  if (rec !== a) return;
  rec = null; clearTimeout(a.stille); clearTimeout(a.ende);
  if (a.fehler) { zustand('fehler', a.fehler); return; }
  if (!a.text) { zustand('fehler', 'Ich habe nichts gehört. Tippe noch einmal auf das Mikrofon.'); return; }
  pruefen();
}
function abbrechen() {
  const a = rec; if (!a) return;
  rec = null; clearTimeout(a.stille); clearTimeout(a.ende);
  try { a.r.abort(); } catch { /* schon beendet */ }
}

/* ---------- Vorschlag holen ---------- */
async function pruefen() {
  const text = feld.value.trim();
  if (!text || ['denkt', 'speichert'].includes(d.dataset.zustand)) return;
  abbrechen(); aktionen = [];
  const ich = ++lauf;
  zustand('denkt');
  let a;
  try {
    const { data, error } = await sb.functions.invoke('sprachbefehl', { body: { text, vorher, seite: seite(), woche: angezeigteWoche() } });
    a = data || { ok: false, reason: error?.context?.status === 403 ? 'Dafür fehlt dir der Zugang.' : 'Ich erreiche den Server gerade nicht. Versuch es gleich noch einmal.' };
  } catch { a = { ok: false, reason: 'Ich erreiche den Server gerade nicht. Versuch es gleich noch einmal.' }; }
  if (ich !== lauf) return;
  if (!a.ok) { zustand('fehler', a.reason || 'Das hat nicht geklappt. Versuch es noch einmal.'); return; }
  if (a.frage) {
    vorher = [...vorher, { text, frage: a.frage }].slice(-3); feld.value = '';
    zustand('frage', SR ? 'Antworte per Mikrofon oder tippe' : 'Tippe deine Antwort');
    ($('#sp-mic') || feld).focus();
    return;
  }
  aktionen = a.aktionen || [];
  if (!aktionen.length) { zustand('fehler', a.hinweis); return; }
  vorschau(a.hinweis);
}

/** Eine Zeile je Änderung: was, wohin, in welchem Plan. */
function beschreiben(x) {
  const plan = x.typ.startsWith('wp') ? 'Wochenplan' : 'Redaktionsplan';
  const weg = (von, nach) => `${tagName(von)} <span aria-label="nach">→</span> <b>${tagName(nach)}</b>`;
  if (x.typ === 'wp_neu') return { art: 'Neu', was: x.text, wo: `<b>${tagName(x.datum)}</b> · ${[plan, x.bereich !== 'top' && LISTE[x.bereich], x.prio && `Priorität ${PRIO[x.prio]}`, x.person && `für ${esc(x.person)}`].filter(Boolean).join(' · ')}` };
  if (x.typ === 'rp_neu') return { art: 'Neu', was: x.text, wo: `<b>${tagName(x.datum)}</b> · ${plan} · ${SPALTE[x.spalte]}` };
  if (x.typ === 'wp_verschieben') return { art: 'Verschieben', was: x.text, wo: `${weg(x.von, x.nach)} · ${plan}` };
  if (x.typ === 'rp_verschieben') return { art: 'Verschieben', was: x.text, wo: `${weg(x.von, x.nach)} · ${plan} · ${SPALTE[x.spalte]}` };
  const wo = `${tagName(x.datum)} · ${plan}`;
  if (x.typ === 'rp_aendern' || x.feld === 'text') return { art: 'Ändern', was: x.wert, wo: `bisher „${esc(x.text)}“ · ${wo}` };
  if (x.feld === 'erledigt') return { art: x.wert ? 'Abhaken' : 'Wieder offen', was: x.text, wo };
  if (x.feld === 'prio') return { art: 'Ändern', was: x.text, wo: `<b>${x.wert ? `Priorität ${PRIO[x.wert]}` : 'ohne Priorität'}</b> · ${wo}` };
  return { art: 'Ändern', was: x.text, wo: `<b>${x.wert ? `zuständig: ${esc(x.wert)}` : 'niemand zuständig'}</b> · ${wo}` };
}
function vorschau(hinweis) {
  $('#sp-erg').innerHTML = `${hinweis ? `<p class="sp-notiz">${icon('info')}<span>${esc(hinweis)}</span></p>` : ''}
    <ul class="sp-liste">${aktionen.map((x, i) => { const b = beschreiben(x); return `<li><label><input type="checkbox" class="cb" data-i="${i}" checked><span><small>${b.art}</small><span class="sp-was">${esc(b.was)}</span><span class="sp-wo">${b.wo}</span></span></label></li>`; }).join('')}</ul>
    <button type="button" class="btn primary" id="sp-ok"></button>`;
  knopfText();
  zustand('vorschau', 'Passt das so?');
  $('#sp-ok').focus({ preventScroll: true });
}
const gewaehlt = () => $$('#sp-erg .cb:checked').map((c) => aktionen[+c.dataset.i]);
function knopfText() {
  const n = gewaehlt().length, b = $('#sp-ok'); if (!b) return;
  b.disabled = !n; b.textContent = n > 1 ? `${n} Änderungen übernehmen` : 'Übernehmen';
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
    const neu = pruefe(await sb.from('wp_items').insert({ woche, tag, bereich: x.bereich, text: x.text, prio: x.prio, zustaendig: x.person, position: await ansEnde(woche, tag, x.bereich) }).select().single());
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

async function uebernehmen() {
  const liste = gewaehlt(); if (!liste.length || d.dataset.zustand !== 'vorschau') return;
  zustand('speichert'); $('#sp-ok').disabled = true;
  const zurueck = [], fehler = []; let gut = 0;
  for (const x of liste.filter((y) => y.typ.startsWith('wp'))) {
    try { zurueck.unshift(await wochenplan(x)); gut++; } catch (e) { fehler.push(e.message); }
  }
  const rp = liste.filter((y) => y.typ.startsWith('rp'));
  if (rp.length) { try { zurueck.unshift(await redaktionsplan(rp)); gut += rp.length; } catch (e) { fehler.push(e.message); } }
  if (gut) neuLaden();
  const aufheben = { label: 'Rückgängig', run: async () => {
    try { for (const z of zurueck) await z(); toast('Rückgängig gemacht'); } catch (e) { toast('Rückgängig hat nicht geklappt: ' + e.message); }
    neuLaden();
  } };
  const x = liste[0], ziel = x.nach || x.datum;
  const text = fehler.length ? `${gut} von ${liste.length} übernommen. Nicht geklappt: ${fehler[0]}`
    : liste.length > 1 ? `${liste.length} Änderungen übernommen` : x.typ.endsWith('_neu') ? `Eingetragen für ${tagName(ziel)}` : x.nach ? `Verschoben auf ${tagName(ziel)}` : 'Geändert';
  d.close();
  toast(text, gut ? aufheben : undefined);
}
