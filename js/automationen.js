// Instagram-Automationen (Unterreiter „Automationen“ auf der Instagram-Seite), Ersatz für ManyChat.
// Ablauf: Jemand kommentiert mit Stichwort → öffentliche Antwort → Nachricht mit „Ja“-Knopf → erst nach dem Ja kommt der Link,
// auf Wunsch mit Erinnerung, wenn der Link nicht geöffnet wurde. Die Arbeit macht die Edge Function "ig-automation".
import { $, esc, icon, toast, nf, dmy, berlinDay, merkeRueckgaengig } from './util.js';
import { darf, zugang } from './rechte.js';

let sb, box, dlg;
let konto = null, liste = [], beitraege = null, einrichtung = null, s = null;
const MINUTEN = [[30, '30 Minuten'], [60, '1 Stunde'], [120, '2 Stunden'], [240, '4 Stunden'], [720, '12 Stunden']];
const LEER = { name: '', aktiv: false, medien_id: null, medien_bild: null, medien_text: null, medien_link: null, stichworte: [], antworten: [],
  frage_text: 'Hallo, du hast unter meinem Beitrag kommentiert. Möchtest du den Link per Nachricht bekommen? Bitte bestätige einmal kurz.',
  frage_knopf: 'Ja, Link senden', link_text: '', link_url: '', link_knopf: 'Öffnen', erinnerung: true, erinnerung_nach_min: 60,
  erinnerung_text: 'Kleine Erinnerung: Hier ist noch einmal dein Link.' };

const rufe = async (action, extra = {}) => {
  const { data, error } = await sb.functions.invoke('ig-automation', { body: { action, ...extra } });
  return data || { ok: false, reason: error?.message || 'Keine Verbindung' };
};
const pct = (a, b) => (b ? ` <small>${Math.round((a / b) * 100)} %</small>` : '');

export function initAutomationen(client) {
  sb = client;
  box = $('#ig-auto');
  if (!box) return;
  if (!darf('redaktionsplan')) { box.remove(); return; }
  dlg = document.createElement('dialog');
  dlg.className = 'gp-dlg ia-dlg';
  dlg.setAttribute('aria-labelledby', 'ia-h');
  document.body.append(dlg);
  box.addEventListener('click', onClick);
  box.addEventListener('change', onSchalter);
  dlg.addEventListener('click', onDialog);
  dlg.addEventListener('submit', (e) => { e.preventDefault(); $('[data-x="speichern"]', dlg)?.click(); });
  dlg.addEventListener('close', () => { s = null; });
  // Rückkehr vom Instagram-Login
  const q = new URLSearchParams(location.search), r = q.get('ig');
  if (r) {
    toast({ ok: 'Instagram ist verbunden. Automationen können jetzt antworten.', abgebrochen: 'Verbinden abgebrochen.', abgelaufen: 'Der Login hat zu lange gedauert. Bitte noch einmal verbinden.', keinkonto: 'Beim Login wurde kein Instagram-Konto freigegeben. Bitte noch einmal verbinden und Biyons Konto auswählen.' }[r] || 'Verbinden hat nicht geklappt. Bitte noch einmal versuchen.');
    q.delete('ig'); history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  }
}

export async function loadAutomationen() {
  if (!box) return;
  if (!konto) box.innerHTML = '<section class="panel"><div class="panel-b"><span class="sk" style="height:18px;width:50%">.</span></div></section>';
  const [k, { data }] = await Promise.all([rufe('status'), sb.from('ig_automationen').select('*').order('erstellt_am', { ascending: false })]);
  konto = k; liste = data || [];
  zeichne();
}

/* ---------- Liste ---------- */
function kontoHtml() {
  const admin = zugang().admin;
  if (konto?.verbunden) return `<p class="th-konto">${icon('check')}<span>Antwortet als <b>@${esc(konto.name || 'instagram')}</b></span>${admin ? '<button type="button" class="btn ghost" data-ia="einrichtung">Einrichtung</button><button type="button" class="btn ghost" data-ia="trennen">Trennen</button>' : ''}</p>`;
  const text = !konto?.eingerichtet
    ? 'Die Meta-App für Instagram ist noch nicht eingetragen. Solange laufen keine Automationen, ManyChat kann weiterlaufen.'
    : 'Instagram ist noch nicht verbunden. Solange laufen keine Automationen.';
  return `<div class="note th-verbinden">${icon('info')}<span>${text}</span>${admin ? `<button type="button" class="btn" data-ia="einrichtung">Einrichtung</button>${konto?.eingerichtet ? '<button type="button" class="btn primary" data-ia="verbinden">Mit Instagram verbinden</button>' : ''}` : ''}</div>`;
}
function einrichtungHtml() {
  if (!einrichtung) return '';
  const zeile = (l, v, id) => `<div class="ia-kopie"><span class="gp-l">${l}</span><code id="${id}">${esc(v)}</code><button type="button" class="btn ghost" data-kopie="${id}">Kopieren</button></div>`;
  return `<section class="panel ia-einr" aria-labelledby="ia-einr-h"><div class="panel-h"><h2 id="ia-einr-h">Einrichtung in der Meta-App</h2><span class="spacer"></span><button type="button" class="btn ghost icon" data-ia="einrichtung-zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="panel-b"><ol class="ia-schritte">
      <li>In der Meta-App unter <b>Anwendungsfälle → Instagram API → API setup with Unified login</b> eine Konfiguration erstellen und diese Adresse als Weiterleitungs-URL eintragen.</li>
      <li>Bei <b>Webhooks</b> diese Adresse und das Prüfwort eintragen, dann <b>comments</b>, <b>messages</b> und <b>messaging_postbacks</b> abonnieren.</li>
      <li>In Supabase speichern: <b>IG_APP_ID</b> (App-ID aus App-Einstellungen → Allgemein), <b>IG_APP_SECRET</b> (App-Geheimcode) und <b>IG_CONFIG_ID</b> (Konfigurations-ID). Danach hier „Mit Instagram verbinden“.</li>
    </ol>
    ${zeile('Adresse', einrichtung.adresse, 'ia-adr')}${zeile('Prüfwort', einrichtung.pruefwort, 'ia-wort')}</div></section>`;
}
function karte(a) {
  const bild = a.medien_bild ? `<img src="${esc(a.medien_bild)}" alt="" loading="lazy">` : icon('instagram');
  const wo = a.medien_id ? (a.medien_text ? `„${esc(a.medien_text.slice(0, 60))}${a.medien_text.length > 60 ? '…' : ''}“` : 'Ein Beitrag') : 'Alle Beiträge';
  const worte = a.stichworte?.length ? a.stichworte.map((w) => `<span class="chip">${esc(w)}</span>`).join('') : '<span class="chip">jeder Kommentar</span>';
  const n = (k) => Number(a[k]) || 0;
  return `<article class="ia-karte${a.aktiv ? '' : ' aus'}" data-id="${a.id}">
    <div class="ia-bild">${bild}</div>
    <div class="ia-text"><h3>${esc(a.name || 'Ohne Namen')}</h3><p class="ia-wo">${wo}</p><p class="ia-worte">${worte}</p></div>
    <dl class="ia-zahlen"><div><dt>Kommentare</dt><dd>${nf.format(n('n_kommentare'))}</dd></div><div><dt>Ja gesagt</dt><dd>${nf.format(n('n_bestaetigt'))}${pct(n('n_bestaetigt'), n('n_gefragt'))}</dd></div><div><dt>Link geöffnet</dt><dd>${nf.format(n('n_geklickt'))}${pct(n('n_geklickt'), n('n_gesendet'))}</dd></div></dl>
    <label class="toggle ia-an"><input type="checkbox" role="switch" data-aktiv="${a.id}" ${a.aktiv ? 'checked' : ''} aria-label="${esc(a.name || 'Automation')} aktiv"><span>${a.aktiv ? 'An' : 'Aus'}</span></label>
    <button type="button" class="btn" data-bearbeiten="${a.id}">Bearbeiten</button>
  </article>`;
}
function zeichne() {
  box.innerHTML = `${kontoHtml()}${einrichtungHtml()}
    <section class="panel" aria-labelledby="ia-h2"><div class="panel-h"><h2 id="ia-h2">Kommentar-Automationen</h2><span class="sub">Kommentar mit Stichwort → Nachricht mit Bestätigung → Link</span><span class="spacer"></span>
      <button type="button" class="btn primary" data-ia="neu">${icon('plus')}Neue Automation</button></div>
      <div class="panel-b">${liste.length ? `<div class="ia-liste">${liste.map(karte).join('')}</div>`
        : '<p class="empty">Noch keine Automation. Leg die erste an, zum Beispiel für die nächste Podcastfolge.</p>'}</div></section>`;
}

async function onClick(e) {
  const b = e.target.closest('[data-ia], [data-bearbeiten], [data-kopie]');
  if (!b) return;
  if (b.dataset.kopie) { await navigator.clipboard.writeText($(`#${b.dataset.kopie}`).textContent).catch(() => {}); toast('Kopiert'); return; }
  if (b.dataset.bearbeiten) { oeffnen(liste.find((a) => a.id === b.dataset.bearbeiten)); return; }
  const was = b.dataset.ia;
  if (was === 'neu') oeffnen(null);
  else if (was === 'einrichtung') { b.disabled = true; const r = await rufe('einrichtung'); b.disabled = false; if (!r.ok) { toast(r.reason); return; } einrichtung = r; zeichne(); }
  else if (was === 'einrichtung-zu') { einrichtung = null; zeichne(); }
  else if (was === 'verbinden') { b.disabled = true; const r = await rufe('verbinden'); if (r.ok) location.href = r.url; else { b.disabled = false; toast(r.reason); } }
  else if (was === 'trennen') {
    if (!confirm('Instagram trennen? Alle Automationen werden ausgeschaltet.')) return;
    const r = await rufe('trennen');
    toast(r.ok ? 'Getrennt. Alle Automationen sind aus.' : r.reason); loadAutomationen();
  }
}
async function onSchalter(e) {
  const c = e.target.closest('[data-aktiv]');
  if (!c) return;
  const a = liste.find((x) => x.id === c.dataset.aktiv);
  if (c.checked && !konto?.verbunden) { c.checked = false; toast('Erst Instagram verbinden, dann einschalten.'); return; }
  a.aktiv = c.checked; zeichne();
  const { error } = await sb.from('ig_automationen').update({ aktiv: a.aktiv, geaendert_am: new Date().toISOString() }).eq('id', a.id);
  if (error) { a.aktiv = !a.aktiv; zeichne(); toast('Speichern fehlgeschlagen: ' + error.message); return; }
  toast(a.aktiv ? `„${a.name}“ ist an` : `„${a.name}“ ist aus`);
}

/* ---------- Bearbeiten ---------- */
function oeffnen(a) {
  s = { id: a?.id || null, w: { ...LEER, ...(a || {}) }, busy: false, msg: '' };
  dlg.innerHTML = formHtml();
  dlg.showModal();
  $('#ia-name', dlg).focus();
  if (konto?.verbunden && !beitraege) ladeBeitraege();
}
async function ladeBeitraege() {
  const r = await rufe('beitraege');
  beitraege = r.ok ? r.beitraege : [];
  if (s && dlg.open) { const sel = $('#ia-beitrag', dlg); if (sel) sel.outerHTML = beitragWahl(); }
}
function beitragWahl() {
  const w = s.w, opts = (beitraege || []).map((p) => `<option value="${esc(p.id)}" ${p.id === w.medien_id ? 'selected' : ''}>${p.am ? dmy(berlinDay(p.am)) : ''} · ${esc(p.art)} · ${esc((p.text || 'ohne Text').slice(0, 50))}</option>`);
  if (w.medien_id && !(beitraege || []).some((p) => p.id === w.medien_id)) opts.unshift(`<option value="${esc(w.medien_id)}" selected>${esc((w.medien_text || 'Gewählter Beitrag').slice(0, 60))}</option>`);
  return `<select class="select" id="ia-beitrag"><option value="">Alle Beiträge</option>${opts.join('')}</select>`;
}
const feld = (id, label, inhalt, hinweis = '') => `<div class="gp-row gp-top"><label class="gp-l" for="${id}">${label}</label><div>${inhalt}${hinweis ? `<span class="gp-hint">${hinweis}</span>` : ''}</div></div>`;
function formHtml() {
  const w = s.w;
  return `<form class="gp-form" novalidate>
    <div class="gp-h"><h2 id="ia-h">${s.id ? 'Automation bearbeiten' : 'Neue Automation'}</h2><span class="spacer"></span><button type="button" class="btn ghost icon" data-x="zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="gp-body">
      ${feld('ia-name', 'Name', `<input class="input" id="ia-name" maxlength="80" value="${esc(w.name)}" placeholder="z. B. Podcast 8. Dezember">`)}
      ${feld('ia-beitrag', 'Beitrag', konto?.verbunden ? (beitraege ? beitragWahl() : '<select class="select" id="ia-beitrag" disabled><option>Beiträge werden geladen …</option></select>') : '<select class="select" id="ia-beitrag"><option value="">Alle Beiträge</option></select>', 'Gilt nur für Kommentare unter diesem Beitrag. Ein eigener Beitrag geht vor „Alle Beiträge“.')}
      ${feld('ia-worte', 'Stichworte', `<input class="input" id="ia-worte" value="${esc(w.stichworte.join(', '))}" placeholder="z. B. Podcast, Link">`, 'Mit Komma trennen. Groß- und Kleinschreibung egal. Leer lassen: jeder Kommentar löst aus.')}
      ${feld('ia-antw', 'Antwort unter dem Kommentar', `<textarea class="input" id="ia-antw" rows="3" placeholder="Eine Antwort pro Zeile">${esc(w.antworten.join('\n'))}</textarea>`, 'Eine pro Zeile, es wird zufällig eine gewählt. Leer lassen: keine öffentliche Antwort.')}
      <h3 class="ia-schritt">1. Nachricht: Nachfrage</h3>
      ${feld('ia-frage', 'Text', `<textarea class="input" id="ia-frage" rows="3" maxlength="640">${esc(w.frage_text)}</textarea>`)}
      ${feld('ia-fknopf', 'Knopf', `<input class="input" id="ia-fknopf" maxlength="20" value="${esc(w.frage_knopf)}">`, 'Höchstens 20 Zeichen. Wer tippt oder mit „Ja“ antwortet, bekommt den Link.')}
      <h3 class="ia-schritt">2. Nachricht: Link</h3>
      ${feld('ia-ltext', 'Text', `<textarea class="input" id="ia-ltext" rows="3" maxlength="640" placeholder="z. B. Hier ist die neue Podcastfolge. Viel Freude beim Hören!">${esc(w.link_text)}</textarea>`)}
      ${feld('ia-url', 'Link', `<input class="input" id="ia-url" type="url" inputmode="url" value="${esc(w.link_url)}" placeholder="https://…">`)}
      ${feld('ia-lknopf', 'Knopf', `<input class="input" id="ia-lknopf" maxlength="20" value="${esc(w.link_knopf)}" placeholder="z. B. Folge anhören">`, 'Höchstens 20 Zeichen.')}
      <h3 class="ia-schritt">3. Erinnerung, wenn der Link nicht geöffnet wurde</h3>
      <div class="gp-row"><span class="gp-l"></span><div class="ia-erin"><label class="toggle"><input type="checkbox" role="switch" id="ia-erin" ${w.erinnerung ? 'checked' : ''}><span>Erinnern nach</span></label>
        <label class="sr" for="ia-nach">Wartezeit</label><select class="select" id="ia-nach">${MINUTEN.map(([m, l]) => `<option value="${m}" ${m === w.erinnerung_nach_min ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
      ${feld('ia-etext', 'Text', `<textarea class="input" id="ia-etext" rows="2" maxlength="640">${esc(w.erinnerung_text)}</textarea>`, 'Geht nur einmal raus und nur innerhalb von 24 Stunden nach dem „Ja“, so erlaubt es Instagram.')}
      <div class="note gp-fehler" id="ia-msg" role="alert" ${s.msg ? '' : 'hidden'}>${icon('info')}<span>${esc(s.msg)}</span></div>
    </div>
    <div class="gp-f">${s.id ? '<button type="button" class="btn ghost op-del" data-x="loeschen">Löschen</button>' : ''}<span class="spacer"></span>
      <button type="button" class="btn ghost" data-x="zu">Abbrechen</button><button type="submit" class="btn primary" data-x="speichern">${s.busy ? 'Wird gespeichert …' : 'Speichern'}</button></div>
  </form>`;
}
function fehler(text, fokus) {
  s.msg = text;
  const m = $('#ia-msg', dlg); m.hidden = false; m.querySelector('span').textContent = text;
  if (fokus) $(fokus, dlg)?.focus();
}
function auslesen() {
  const v = (id) => $(id, dlg).value.trim();
  const mid = $('#ia-beitrag', dlg)?.value || null;
  const p = (beitraege || []).find((x) => x.id === mid);
  return {
    name: v('#ia-name'), medien_id: mid,
    medien_bild: mid ? (p?.bild ?? s.w.medien_bild) : null, medien_text: mid ? (p?.text ?? s.w.medien_text) : null, medien_link: mid ? (p?.link ?? s.w.medien_link) : null,
    stichworte: [...new Set(v('#ia-worte').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))],
    antworten: v('#ia-antw').split('\n').map((x) => x.trim()).filter(Boolean),
    frage_text: v('#ia-frage'), frage_knopf: v('#ia-fknopf'), link_text: v('#ia-ltext'), link_url: v('#ia-url'), link_knopf: v('#ia-lknopf'),
    erinnerung: $('#ia-erin', dlg).checked, erinnerung_nach_min: +$('#ia-nach', dlg).value, erinnerung_text: v('#ia-etext'),
  };
}
async function onDialog(e) {
  const b = e.target.closest('[data-x]');
  if (!b || !s) return;
  e.preventDefault();
  if (b.dataset.x === 'zu') { dlg.close(); return; }
  if (b.dataset.x === 'loeschen') {
    const alt = liste.find((a) => a.id === s.id);
    if (!confirm(`„${alt.name || 'Automation'}“ löschen? Die Zahlen gehen dabei verloren.`)) return;
    const { error } = await sb.from('ig_automationen').delete().eq('id', s.id);
    if (error) { fehler('Löschen fehlgeschlagen: ' + error.message); return; }
    dlg.close(); liste = liste.filter((a) => a !== alt); zeichne();
    const { id, n_kommentare, n_gefragt, n_bestaetigt, n_gesendet, n_geklickt, ...zurueck } = alt;
    const wieder = async () => { await sb.from('ig_automationen').insert({ ...zurueck, aktiv: false }); loadAutomationen(); };
    merkeRueckgaengig('Automation gelöscht', wieder);
    toast(`„${alt.name || 'Automation'}“ gelöscht`, { label: 'Rückgängig', run: wieder });
    return;
  }
  if (b.dataset.x !== 'speichern' || s.busy) return;
  const w = auslesen();
  const zeichen = (t) => [...t].length;
  if (!w.name) w.name = w.stichworte[0] ? w.stichworte[0][0].toUpperCase() + w.stichworte[0].slice(1) : (w.medien_text || 'Automation').slice(0, 40);
  if (!w.frage_text) return fehler('Bitte den Text der ersten Nachricht ausfüllen.', '#ia-frage');
  if (!w.frage_knopf || zeichen(w.frage_knopf) > 20) return fehler('Der Knopf der ersten Nachricht braucht einen Text mit höchstens 20 Zeichen.', '#ia-fknopf');
  if (!w.link_text) return fehler('Bitte den Text der Link-Nachricht ausfüllen.', '#ia-ltext');
  if (!/^https:\/\/[^\s]+\.[^\s]+$/i.test(w.link_url)) return fehler('Bitte einen vollständigen Link eintragen, der mit https:// beginnt.', '#ia-url');
  if (!w.link_knopf || zeichen(w.link_knopf) > 20) return fehler('Der Link-Knopf braucht einen Text mit höchstens 20 Zeichen.', '#ia-lknopf');
  if (w.erinnerung && !w.erinnerung_text) return fehler('Bitte einen Text für die Erinnerung eintragen oder die Erinnerung ausschalten.', '#ia-etext');
  if (!w.stichworte.length && !w.medien_id) return fehler('Ohne Stichwort und für alle Beiträge würde jeder Kommentar eine Nachricht auslösen. Bitte ein Stichwort oder einen Beitrag wählen.', '#ia-worte');
  s.busy = true; b.textContent = 'Wird gespeichert …'; b.disabled = true;
  const jetzt = new Date().toISOString();
  const r = s.id
    ? await sb.from('ig_automationen').update({ ...w, geaendert_am: jetzt }).eq('id', s.id).select().single()
    : await sb.from('ig_automationen').insert({ ...w, aktiv: !!konto?.verbunden, erstellt_von: zugang().email }).select().single();
  s.busy = false; b.textContent = 'Speichern'; b.disabled = false;
  if (r.error) { fehler('Speichern fehlgeschlagen: ' + r.error.message); return; }
  const neu = !s.id;
  dlg.close();
  liste = neu ? [r.data, ...liste] : liste.map((a) => (a.id === r.data.id ? r.data : a));
  zeichne();
  toast(neu ? (r.data.aktiv ? `„${r.data.name}“ ist angelegt und an` : `„${r.data.name}“ ist angelegt. Sie startet, sobald Instagram verbunden ist und du sie einschaltest.`) : 'Gespeichert');
}
