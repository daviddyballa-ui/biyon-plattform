// Buchhaltung: zwei Firmen strikt getrennt, Kontobewegungen (Sparkasse über Kontoflux) gegen Belege abgleichen.
// Drei Ansichten: Abgleich (vier Listen je Firma und Monat), Zahlen (Ergebnis, USt-Vorschau, Abos und Fixkosten), Verbindungen.
// Belege werden hochgeladen, die Edge Function „buchhaltung“ liest sie mit Claude aus und gleicht ab.
// Originale werden nie überschrieben oder gelöscht (Speicher und Datenbank erlauben das gar nicht).
import { esc, icon, $, $$, toast, popover, closePop, dmy } from './util.js';
import { zugang } from './rechte.js';
import { zipErstellen } from './zip.js';
import { scanAufbereiten } from './scan.js';

const FIRMEN = [['biyon', 'Biyon Einzelunternehmen'], ['inderleicht', 'Inderleicht GmbH']];
const FIRMA = Object.fromEntries(FIRMEN);
const LISTEN = [['fehlt', 'Beleg fehlt'], ['zahlung', 'Zahlung fehlt'], ['vorschlag', 'Vorschläge'], ['erledigt', 'Erledigt']];
const TYP = { rechnung: 'Rechnung', gutschrift: 'Gutschrift', ausgangsrechnung: 'Ausgangsrechnung', kassenbon: 'Kassenbon', sonstiges: 'Sonstiges' };
const istEinnahme = (b) => b.typ === 'gutschrift' || b.typ === 'ausgangsrechnung';
const ANSICHTEN = [['abgleich', 'Abgleich'], ['zahlen', 'Zahlen'], ['quellen', 'Verbindungen']];
const MIME = /^(application\/pdf|image\/(jpeg|png|webp))$/;
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const geld = (n, w = 'EUR') => (n == null ? '–' : new Intl.NumberFormat('de-DE', { style: 'currency', currency: w || 'EUR' }).format(n));
const monatName = (m) => new Date(m + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monatPlus = (m, n) => { const d = new Date(m + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const START = '2026-10';
const heute = () => new Date().toISOString().slice(0, 7);

let sb;
let daten = { bew: [], belege: [], alle: [], auszuege: [], zu: [], konten: [], regeln: [], stand: null };
let quellen = null; // { status: {…}, laeufe: [...] } aus der Edge Function, erst beim Öffnen von „Verbindungen“
let geladen = false;
const ui = {
  firma: localStorage.getItem('biyon.bh.firma') || 'biyon',
  monat: localStorage.getItem('biyon.bh.monat') || heute(),
  liste: localStorage.getItem('biyon.bh.liste') || 'fehlt',
  richtung: 'alle',
  ansicht: localStorage.getItem('biyon.bh.ansicht') || 'abgleich',
};
if (!ANSICHTEN.some(([k]) => k === ui.ansicht)) ui.ansicht = 'abgleich';
if (!FIRMA[ui.firma]) ui.firma = 'biyon';
if (ui.monat < START || ui.monat > heute()) ui.monat = heute();
const merke = () => { localStorage.setItem('biyon.bh.firma', ui.firma); localStorage.setItem('biyon.bh.monat', ui.monat); localStorage.setItem('biyon.bh.liste', ui.liste); localStorage.setItem('biyon.bh.ansicht', ui.ansicht); };

export function initBuchhaltung(client) {
  sb = client;
  const view = $('#view-buchhaltung');
  if (!view) return;
  view.addEventListener('click', klick);
  view.addEventListener('submit', (e) => { const f = e.target.closest('.bh-zugang'); if (!f) return; e.preventDefault(); zugangSpeichern(f, f.elements.wert.value); });
  view.addEventListener('change', (e) => {
    if (e.target.id === 'bh-datei') { hochladen([...e.target.files]); e.target.value = ''; }
    if (e.target.id === 'bh-kamera') { const f = e.target.files?.[0]; e.target.value = ''; if (f) fotoZeigen(f); }
    if (e.target.id === 'bh-auszug') { const f = e.target.files?.[0]; e.target.value = ''; if (f) auszugHochladen(f); }
  });
  $('#bh-scan')?.addEventListener('click', scanKlick);
  // Ziehen und Ablegen irgendwo auf der Seite
  let tiefe = 0;
  view.addEventListener('dragenter', (e) => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); tiefe++; view.classList.add('bh-ziehen'); });
  view.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  view.addEventListener('dragleave', () => { if (--tiefe <= 0) { tiefe = 0; view.classList.remove('bh-ziehen'); } });
  view.addEventListener('drop', (e) => { e.preventDefault(); tiefe = 0; view.classList.remove('bh-ziehen'); hochladen([...(e.dataTransfer?.files || [])]); });
  $('#bh-dlg')?.addEventListener('click', dialogKlick);
  $('#bh-dlg')?.addEventListener('close', () => { const f = $('#bh-dlg .bh-vorschau'); if (f) f.innerHTML = ''; });
}

export async function loadBuchhaltung(leise) {
  if (!leise && !geladen) $('#bh-main').innerHTML = '<div class="empty">Lade …</div>';
  const [bew, bel, zu, ko, st, re] = await Promise.all([
    sb.from('bh_bewegungen').select('id,konto_id,firma,gebucht_am,betrag,waehrung,gegenpartei,text,status,notiz,quelle,auszug_id').order('gebucht_am', { ascending: false }).limit(5000),
    sb.from('bh_belege').select('id,firma,typ,aussteller,empfaenger,rechnungsnr,datum,netto,steuer,brutto,waehrung,quelle,datei_pfad,scan_pfad,datei_name,mime,sha256,status,fehler,dublette_von,sicherheit,erstellt_am,ist_auszug').order('erstellt_am', { ascending: false }).limit(5000),
    sb.from('bh_zuordnungen').select('id,beleg_id,bewegung_id,art,grund,sicherheit,erstellt_von,erstellt_am').limit(10000),
    sb.from('bh_konten').select('id,firma,art,name,iban_ende'),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'buchhaltung').maybeSingle(),
    sb.from('bh_regeln').select('*').order('erstellt_am', { ascending: false }),
  ]);
  const fehler = bew.error || bel.error || zu.error || ko.error;
  if (fehler) { $('#bh-main').innerHTML = `<div class="note">${icon('info')}<span>Die Buchhaltung konnte nicht geladen werden: ${esc(fehler.message)}</span></div>`; return; }
  daten = { bew: bew.data, belege: bel.data.filter((b) => !b.ist_auszug), alle: bel.data, auszuege: bel.data.filter((b) => b.ist_auszug), zu: zu.data, konten: ko.data, regeln: re.error ? [] : re.data, stand: st.data || null };
  geladen = true;
  render();
}

/* ---------- Auswertung ---------- */
function auswerten() {
  const { bew, belege, zu } = daten;
  const zuBew = new Map(), zuBel = new Map();
  for (const z of zu) {
    if (z.art === 'abgelehnt') continue;
    (zuBew.get(z.bewegung_id) || zuBew.set(z.bewegung_id, []).get(z.bewegung_id)).push(z);
    (zuBel.get(z.beleg_id) || zuBel.set(z.beleg_id, []).get(z.beleg_id)).push(z);
  }
  const fest = (l) => (l || []).some((z) => z.art === 'auto' || z.art === 'bestaetigt');
  const offenVs = (l) => (l || []).some((z) => z.art === 'vorschlag');
  const imMonat = (d) => (d || '').slice(0, 7) === ui.monat;
  const meine = bew.filter((b) => b.firma === ui.firma && imMonat(b.gebucht_am));
  const erledigt = meine.filter((b) => b.status !== 'offen' || fest(zuBew.get(b.id)));
  const fehlt = meine.filter((b) => b.status === 'offen' && !fest(zuBew.get(b.id)) && !offenVs(zuBew.get(b.id)));
  const vorschlaege = zu.filter((z) => z.art === 'vorschlag').map((z) => ({ z, b: bew.find((x) => x.id === z.bewegung_id), beleg: belege.find((x) => x.id === z.beleg_id) }))
    .filter((v) => v.b && v.beleg && v.b.firma === ui.firma && imMonat(v.b.gebucht_am));
  const belegDatum = (b) => b.datum || (b.erstellt_am || '').slice(0, 10);
  const ohneZahlung = belege.filter((b) => b.firma === ui.firma && !b.dublette_von && b.status === 'fertig' && !fest(zuBel.get(b.id)) && !offenVs(zuBel.get(b.id)) && imMonat(belegDatum(b)));
  const ohneFirma = belege.filter((b) => !b.firma && !b.dublette_von);
  const inArbeit = belege.filter((b) => b.status === 'neu' || b.status === 'liest');
  const kaputt = belege.filter((b) => b.status === 'fehler' && (b.firma === ui.firma || !b.firma));
  // Falsche Firma: Empfänger nennt die andere Firma, oder bezahlt wurde vom Konto der anderen Firma
  const andere = FIRMEN.find(([k]) => k !== ui.firma);
  const nenntAndere = (t) => (andere[0] === 'inderleicht' ? /inderleicht/i.test(t || '') : /biyon/i.test(t || '') && !/inderleicht/i.test(t || ''));
  const falsch = belege.filter((b) => b.firma === ui.firma && !b.dublette_von && (nenntAndere(b.empfaenger)
    || (zuBel.get(b.id) || []).some((z) => daten.bew.find((x) => x.id === z.bewegung_id)?.firma === andere[0])));
  return { zuBew, zuBel, meine, erledigt, fehlt, vorschlaege, ohneZahlung, ohneFirma, inArbeit, kaputt, falsch };
}

/* ---------- Darstellung ---------- */
function render() {
  const a = auswerten();
  const n = { fehlt: a.fehlt.length, zahlung: a.ohneZahlung.length, vorschlag: a.vorschlaege.length, erledigt: a.erledigt.length };
  const raus = a.meine.filter((b) => b.betrag < 0).reduce((s, b) => s + Number(b.betrag), 0);
  const rein = a.meine.filter((b) => b.betrag > 0).reduce((s, b) => s + Number(b.betrag), 0);
  const fertig = a.meine.length ? Math.round((a.erledigt.length / a.meine.length) * 100) : null;
  const stand = daten.stand?.letzter_lauf ? new Date(daten.stand.letzter_lauf).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr' : '';
  $('#bh-stand').textContent = stand ? `Sparkasse abgeholt ${stand}` : '';

  const kopf = `
    <nav class="gruppennav bh-ansicht" aria-label="Ansicht">${ANSICHTEN.map(([k, l]) => `<button type="button" data-ansicht="${k}" aria-pressed="${k === ui.ansicht}">${l}</button>`).join('')}</nav>
    <div class="bh-leiste">
      <div class="seg bh-firma" role="group" aria-label="Firma">${FIRMEN.map(([k, l]) => `<button type="button" data-firma="${k}" aria-pressed="${k === ui.firma}">${l}</button>`).join('')}</div>
      <div class="bh-monat">
        <button type="button" class="btn ghost icon sm" data-monat="-1" aria-label="Vorheriger Monat"${ui.monat <= START ? ' disabled' : ''}>${icon('left')}</button>
        <button type="button" class="btn ghost bh-monat-wahl" data-bh="monatwahl" aria-haspopup="dialog" aria-label="Monat wählen, gewählt ${monatName(ui.monat)}">${icon('cal')}<span>${monatName(ui.monat)}</span></button>
        <button type="button" class="btn ghost icon sm" data-monat="1" aria-label="Nächster Monat"${ui.monat >= heute() ? ' disabled' : ''}>${icon('right')}</button>
      </div>
    </div>`;
  if (ui.ansicht === 'zahlen') { $('#bh-main').innerHTML = kopf + zahlenAnsicht(a); return; }
  if (ui.ansicht === 'quellen') { $('#bh-main').innerHTML = kopf + quellenAnsicht(); if (!quellen) quellenLaden(); return; }
  $('#bh-main').innerHTML = kopf + `
    ${hinweise(a)}
    <div class="bh-kpis">
      <div><span>Ausgaben</span><b class="num">${eur.format(Math.abs(raus))}</b></div>
      <div><span>Einnahmen</span><b class="num">${eur.format(rein)}</b></div>
      <div><span>Bewegungen mit Beleg</span><b class="num">${fertig == null ? '–' : fertig + ' %'}</b><i class="bh-balken"><i style="width:${fertig || 0}%"></i></i></div>
    </div>
    <nav class="gruppennav bh-tabs" aria-label="Listen">${LISTEN.map(([k, l]) => `<button type="button" data-liste="${k}" aria-pressed="${k === ui.liste}">${l}<span class="cnt">${n[k]}</span></button>`).join('')}</nav>
    <section class="panel bh-panel">${liste(a)}</section>
    ${regelnPanel()}`;
}

function hinweise(a) {
  const teile = [];
  if (a.inArbeit.length) teile.push(`<div class="note bh-note">${icon('clock')}<span>${a.inArbeit.length} ${a.inArbeit.length === 1 ? 'Beleg wird' : 'Belege werden'} gerade gelesen.</span></div>`);
  if (a.falsch.length) teile.push(`<div class="panel bh-ohne bh-alarm">
      <div class="panel-h"><h2>Falsche Firma?</h2><span class="sub">Empfänger oder Zahlung passen zur anderen Firma. Bitte prüfen und im Beleg die Firma ändern.</span></div>
      <ul class="bh-l">${a.falsch.map(belegZeile).join('')}</ul></div>`);
  if (a.ohneFirma.length) teile.push(`<div class="panel bh-ohne">
      <div class="panel-h"><h2>Belege ohne Firma</h2><span class="sub">Der Empfänger war nicht eindeutig. Bitte zuordnen.</span></div>
      <ul class="bh-l">${a.ohneFirma.map(belegZeile).join('')}</ul></div>`);
  if (a.kaputt.length) teile.push(`<div class="panel bh-ohne">
      <div class="panel-h"><h2>Nicht gelesen</h2><span class="sub">Öffnen und Felder von Hand eintragen oder neu auslesen.</span></div>
      <ul class="bh-l">${a.kaputt.map(belegZeile).join('')}</ul></div>`);
  return teile.join('');
}

function liste(a) {
  if (ui.liste === 'fehlt') {
    const l = a.fehlt.filter((b) => ui.richtung === 'alle' || (ui.richtung === 'raus' ? b.betrag < 0 : b.betrag > 0));
    const kopf = `<div class="panel-h"><h2>Abgebucht oder eingegangen, Beleg fehlt</h2><span class="spacer"></span>
      <div class="seg" role="group" aria-label="Richtung">${[['alle', 'Alle'], ['raus', 'Ausgaben'], ['rein', 'Einnahmen']].map(([k, t]) => `<button type="button" data-richtung="${k}" aria-pressed="${k === ui.richtung}">${t}</button>`).join('')}</div></div>`;
    return kopf + (l.length ? `<ul class="bh-l">${l.map((b) => bewegungZeile(b, 'fehlt')).join('')}</ul>` : leer('Für diesen Monat fehlt kein Beleg.'));
  }
  if (ui.liste === 'zahlung') {
    return `<div class="panel-h"><h2>Beleg da, Zahlung fehlt</h2><span class="sub">noch keiner Kontobewegung zugeordnet</span></div>`
      + (a.ohneZahlung.length ? `<ul class="bh-l">${a.ohneZahlung.map(belegZeile).join('')}</ul>` : leer('Jeder Beleg dieses Monats hat eine Zahlung.'));
  }
  if (ui.liste === 'vorschlag') {
    return `<div class="panel-h"><h2>Vorschläge zum Bestätigen</h2><span class="sub">Betrag passt, bitte kurz prüfen</span></div>`
      + (a.vorschlaege.length ? `<ul class="bh-l">${a.vorschlaege.map(vorschlagZeile).join('')}</ul>` : leer('Keine offenen Vorschläge.'));
  }
  return `<div class="panel-h"><h2>Erledigt</h2><span class="sub">mit Beleg, Umbuchung oder ohne Beleg nötig</span></div>`
    + (a.erledigt.length ? `<ul class="bh-l">${a.erledigt.map((b) => bewegungZeile(b, 'erledigt', a)).join('')}</ul>` : leer('In diesem Monat ist noch nichts erledigt.'));
}
const leer = (t) => `<div class="empty bh-leer">${t}</div>`;

function betrag(b) {
  const n = Number(b.betrag);
  return `<b class="num bh-b ${n > 0 ? 'plus' : ''}">${n > 0 ? '+' : '−'}${eur.format(Math.abs(n)).replace('-', '')}</b>`;
}
const kontoName = (id) => { const k = daten.konten.find((x) => x.id === id); if (!k) return ''; if (k.art === 'paypal') return 'PayPal'; return `${k.art === 'kreditkarte' ? (k.name || 'Kreditkarte') : 'Sparkasse'} …${(k.iban_ende || '').slice(-3)}`; };

function bewegungZeile(b, art, a) {
  let rechts = '', unter = '';
  if (art === 'fehlt') {
    rechts = `<button type="button" class="btn sm" data-bh="zuordnen" data-id="${esc(b.id)}">Beleg zuordnen</button>
      <button type="button" class="btn ghost icon sm" data-bh="mehr" data-id="${esc(b.id)}" aria-label="Weitere Aktionen" aria-haspopup="menu">${icon('dots')}</button>`;
  } else {
    const zs = (a.zuBew.get(b.id) || []).filter((z) => z.art !== 'vorschlag');
    const belege = zs.map((z) => daten.belege.find((x) => x.id === z.beleg_id)).filter(Boolean);
    unter = b.status === 'umbuchung' ? 'Umbuchung zwischen eigenen Konten'
      : b.status === 'kein_beleg' ? 'Kein Beleg nötig'
      : belege.map((x) => `<button type="button" class="bh-link" data-bh="beleg" data-id="${x.id}">${icon('note')}${esc(x.aussteller || x.datei_name || 'Beleg')}${x.rechnungsnr ? ` · ${esc(x.rechnungsnr)}` : ''}</button>`).join(' ')
        + (zs.some((z) => z.art === 'auto') ? '<span class="bh-auto">automatisch</span>' : '');
    rechts = `<button type="button" class="btn ghost icon sm" data-bh="loesen" data-id="${esc(b.id)}" aria-label="Wieder öffnen" title="Wieder öffnen">${icon('close')}</button>`;
  }
  return `<li class="bh-z">
    <span class="bh-d num">${dmy(b.gebucht_am).slice(0, 6)}</span>
    <div class="bh-t"><b>${esc(b.gegenpartei || 'Ohne Namen')}</b><small title="${esc(b.text || '')}">${esc((b.text || '').slice(0, 160))}</small>
      ${unter ? `<div class="bh-unter">${unter}</div>` : ''}${b.notiz ? `<div class="bh-notiz">${esc(b.notiz)}</div>` : ''}</div>
    <span class="bh-konto">${esc(kontoName(b.konto_id))}</span>
    ${betrag(b)}
    <div class="bh-a">${rechts}</div>
  </li>`;
}

function belegStatus(b) {
  if (b.status === 'neu' || b.status === 'liest') return '<span class="bh-pill">Wird gelesen</span>';
  if (b.status === 'fehler') return '<span class="bh-pill rot">Nicht gelesen</span>';
  if (b.dublette_von) return '<span class="bh-pill">Doppelt</span>';
  if (b.firma && b.waehrung && b.waehrung !== 'EUR') return `<span class="bh-pill">${esc(b.waehrung)}</span>`;
  return '';
}
function belegZeile(b) {
  return `<li class="bh-z bh-beleg">
    <span class="bh-d num">${b.datum ? dmy(b.datum).slice(0, 6) : '–'}</span>
    <div class="bh-t"><b>${esc(b.aussteller || b.datei_name || 'Beleg')}</b><small>${esc([TYP[b.typ], b.rechnungsnr].filter(Boolean).join(' · '))}${b.fehler ? ` · ${esc(b.fehler)}` : ''}</small></div>
    <span class="bh-konto">${belegStatus(b)}</span>
    <b class="num bh-b ${istEinnahme(b) ? 'plus' : ''}">${b.brutto == null ? '–' : geld(b.brutto, b.waehrung)}</b>
    <div class="bh-a"><button type="button" class="btn sm" data-bh="beleg" data-id="${b.id}">Öffnen</button></div>
  </li>`;
}
function vorschlagZeile({ z, b, beleg }) {
  return `<li class="bh-vs">
    <div class="bh-vs-s"><span class="bh-d num">${dmy(b.gebucht_am).slice(0, 6)}</span><div class="bh-t"><b>${esc(b.gegenpartei || 'Ohne Namen')}</b><small>${esc((b.text || '').slice(0, 120))}</small></div>${betrag(b)}</div>
    <div class="bh-vs-s"><span class="bh-d num">${beleg.datum ? dmy(beleg.datum).slice(0, 6) : '–'}</span><div class="bh-t"><button type="button" class="bh-link" data-bh="beleg" data-id="${beleg.id}">${icon('note')}${esc(beleg.aussteller || 'Beleg')}</button><small>${esc([TYP[beleg.typ], beleg.rechnungsnr].filter(Boolean).join(' · '))}</small></div><b class="num bh-b">${geld(beleg.brutto, beleg.waehrung)}</b></div>
    <div class="bh-vs-f"><small>${esc(z.grund || '')}</small><span class="spacer"></span>
      <button type="button" class="btn sm" data-bh="nein" data-id="${z.id}">Passt nicht</button>
      <button type="button" class="btn primary sm" data-bh="ja" data-id="${z.id}">Bestätigen</button></div>
  </li>`;
}

/* ---------- Aktionen ---------- */
async function klick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (b.id === 'bh-hoch') { $('#bh-datei').click(); return; }
  if (b.id === 'bh-foto') { $('#bh-kamera').click(); return; }
  if (b.id === 'bh-karte') { karteWaehlen(b); return; }
  if (b.id === 'bh-sync') { abgleichen(b); return; }
  if (b.id === 'bh-export') { exportMenue(b); return; }
  if (d.firma) { ui.firma = d.firma; merke(); render(); return; }
  if (d.ansicht) { ui.ansicht = d.ansicht; merke(); render(); return; }
  if (d.bh === 'auszug') { karteWaehlen(b); return; }
  if (d.bh === 'quellen-neu') { quellen = null; render(); return; }
  if (d.bh === 'zugang-weg') { const f = b.closest('.bh-zugang'); if (f && confirm('Den sevdesk-Schlüssel entfernen? Danach werden keine Rechnungen mehr abgeholt.')) zugangSpeichern(f, ''); return; }
  if (d.monat) { ui.monat = monatPlus(ui.monat, Number(d.monat)); merke(); render(); return; }
  if (d.liste) { ui.liste = d.liste; merke(); render(); return; }
  if (d.richtung) { ui.richtung = d.richtung; render(); return; }
  if (d.bh === 'monatwahl') { monatWahl(b); return; }
  if (d.bh === 'beleg') { oeffneBeleg(d.id); return; }
  if (d.bh === 'zuordnen') { zuordnenMenue(b, d.id); return; }
  if (d.bh === 'mehr') { mehrMenue(b, d.id); return; }
  if (d.bh === 'loesen') { loesen(d.id); return; }
  if (d.bh === 'regelweg') { regelLoeschen(d.id); return; }
  if (d.bh === 'ja' || d.bh === 'nein') { entscheiden(d.id, d.bh === 'ja'); }
}

async function abgleichen(knopf) {
  knopf.disabled = true; const t = knopf.textContent; knopf.textContent = 'Gleiche ab …';
  const { data, error } = await sb.functions.invoke('buchhaltung', { body: { action: 'sync' } });
  knopf.disabled = false; knopf.textContent = t;
  if (error || !data?.ok) { toast('Abgleich ging nicht: ' + (data?.reason || error?.message || 'unbekannt')); return; }
  const teile = [data.neu ? `${data.neu} neue Bewegungen` : 'Keine neuen Bewegungen'];
  if (data.auto) teile.push(`${data.auto} automatisch zugeordnet`);
  if (data.vorschlaege) teile.push(`${data.vorschlaege} Vorschläge`);
  if (data.umbuchungen) teile.push(`${data.umbuchungen} Umbuchungen erkannt`);
  if (data.belege) teile.push(`${data.belege} neue Belege`);
  if (data.hinweise?.length) teile.push(`Hinweis: ${data.hinweise.join('; ')}`);
  toast(teile.join(', '));
  quellen = null;
  loadBuchhaltung(true);
}

// Monatsauswahl: Jahr oben, darunter alle zwölf Monate. Monate ohne Daten (vor Oktober 2026 oder in der Zukunft) sind gesperrt.
const KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
function monatWahlHtml(jahr) {
  const minJ = Number(START.slice(0, 4)), maxJ = Number(heute().slice(0, 4));
  return `<div class="bh-mw">
    <div class="bh-mw-k"><button type="button" class="btn ghost icon sm" data-v="j:${jahr - 1}" aria-label="Vorheriges Jahr"${jahr <= minJ ? ' disabled' : ''}>${icon('left')}</button>
      <b>${jahr}</b>
      <button type="button" class="btn ghost icon sm" data-v="j:${jahr + 1}" aria-label="Nächstes Jahr"${jahr >= maxJ ? ' disabled' : ''}>${icon('right')}</button></div>
    <div class="bh-mw-g">${KURZ.map((k, i) => {
      const m = `${jahr}-${String(i + 1).padStart(2, '0')}`;
      const zu = m < START || m > heute();
      return `<button type="button" data-v="m:${m}"${zu ? ' disabled' : ''} aria-pressed="${m === ui.monat}"${m === heute() ? ' class="jetzt"' : ''}>${k}</button>`;
    }).join('')}</div>
    ${ui.monat !== heute() ? `<button type="button" class="opt bh-mw-heute" data-v="m:${heute()}">Zum aktuellen Monat</button>` : ''}
  </div>`;
}
function monatWahl(anker) {
  popover(anker, monatWahlHtml(Number(ui.monat.slice(0, 4))), (v, _b, el) => {
    if (!v) return;
    if (v.startsWith('j:')) { el.innerHTML = monatWahlHtml(Number(v.slice(2))); return; }
    ui.monat = v.slice(2); merke(); closePop(); render();
    $('.bh-monat-wahl')?.focus();
  });
}

function zuordnenMenue(anker, id) {
  const b = daten.bew.find((x) => x.id === id); if (!b) return;
  const vergeben = new Set(daten.zu.filter((z) => z.art !== 'abgelehnt' && z.art !== 'vorschlag').map((z) => z.beleg_id));
  const soll = Math.abs(Number(b.betrag));
  const passend = daten.belege
    .filter((x) => !vergeben.has(x.id) && !x.dublette_von && (!x.firma || x.firma === b.firma) && (b.betrag < 0 ? !istEinnahme(x) : istEinnahme(x) || x.typ === 'sonstiges'))
    .map((x) => ({ x, diff: x.brutto == null ? 1e9 : Math.abs(Number(x.brutto) - soll), tage: x.datum ? Math.abs(Date.parse(x.datum) - Date.parse(b.gebucht_am)) / 864e5 : 999 }))
    .sort((p, q) => p.diff - q.diff || p.tage - q.tage).slice(0, 8);
  const zeilen = passend.map(({ x, diff }) => `<button type="button" class="opt bh-opt" data-v="${x.id}"><span>${esc(x.aussteller || x.datei_name || 'Beleg')}<small>${x.datum ? dmy(x.datum) : 'ohne Datum'}${x.rechnungsnr ? ' · ' + esc(x.rechnungsnr) : ''}</small></span><b class="num${diff < 0.01 ? ' gleich' : ''}">${geld(x.brutto, x.waehrung)}</b></button>`);
  popover(anker, `<div class="bh-pop"><h4>Beleg für ${eur.format(soll)} wählen</h4>${zeilen.join('') || '<p class="bh-pop-leer">Noch kein passender Beleg da.</p>'}<hr><button type="button" class="opt" data-v="hoch">${icon('plus')}Beleg hochladen …</button></div>`, async (v) => {
    if (!v) return;
    closePop();
    if (v === 'hoch') { $('#bh-datei').click(); return; }
    const { data, error } = await sb.from('bh_zuordnungen').insert({ beleg_id: v, bewegung_id: id, art: 'bestaetigt', grund: 'von Hand zugeordnet', erstellt_von: zugang().email }).select('*').single();
    if (error) { toast('Zuordnen ging nicht: ' + error.message); return; }
    daten.zu.push(data);
    const beleg = daten.belege.find((x) => x.id === v);
    if (beleg && !beleg.firma && b.firma) { beleg.firma = b.firma; await sb.from('bh_belege').update({ firma: b.firma }).eq('id', v); }
    render();
    toast('Beleg zugeordnet', { label: 'Rückgängig', run: async () => { await sb.from('bh_zuordnungen').delete().eq('id', data.id); daten.zu = daten.zu.filter((z) => z.id !== data.id); render(); } });
  });
}

function mehrMenue(anker, id) {
  const b = daten.bew.find((x) => x.id === id); if (!b) return;
  const andere = FIRMEN.find(([k]) => k !== b.firma);
  popover(anker, `<div class="bh-pop">
    <button type="button" class="opt" data-v="kein_beleg">Kein Beleg nötig</button>
    <button type="button" class="opt" data-v="umbuchung">Umbuchung zwischen eigenen Konten</button>
    ${b.gegenpartei ? `<hr><h4>Immer so bei „${esc(b.gegenpartei.slice(0, 40))}“</h4>
    <button type="button" class="opt" data-v="regel:kein_beleg">Immer: kein Beleg nötig</button>
    <button type="button" class="opt" data-v="regel:umbuchung">Immer: Umbuchung</button>` : ''}
    <button type="button" class="opt" data-v="notiz">${b.notiz ? 'Notiz ändern …' : 'Notiz …'}</button>
    <hr><button type="button" class="opt" data-v="firma">Gehört zu ${esc(andere[1])}</button></div>`, async (v) => {
    if (!v) return;
    closePop();
    if (v.startsWith('regel:')) { regelAnlegen(b, v.slice(6)); return; }
    if (v === 'notiz') {
      const t = prompt('Notiz zu dieser Bewegung', b.notiz || '');
      if (t == null) return;
      await aendern(b, { notiz: t.trim().slice(0, 500) || null }, 'Notiz gespeichert');
    } else if (v === 'firma') {
      if (!confirm(`Diese Bewegung der ${andere[1]} zuordnen? Das ist bei Konten einer Firma nur in Ausnahmen richtig.`)) return;
      await aendern(b, { firma: andere[0] }, `Zur ${andere[1]} verschoben`);
    } else {
      await aendern(b, { status: v }, v === 'umbuchung' ? 'Als Umbuchung markiert' : 'Als „kein Beleg nötig“ markiert');
    }
  });
}

async function aendern(b, felder, meldung) {
  const alt = Object.fromEntries(Object.keys(felder).map((k) => [k, b[k]]));
  Object.assign(b, felder); render();
  const { error } = await sb.from('bh_bewegungen').update(felder).eq('id', b.id);
  if (error) { Object.assign(b, alt); render(); toast('Speichern ging nicht: ' + error.message); return; }
  toast(meldung, { label: 'Rückgängig', run: async () => { Object.assign(b, alt); render(); await sb.from('bh_bewegungen').update(alt).eq('id', b.id); } });
}

async function loesen(id) {
  const b = daten.bew.find((x) => x.id === id); if (!b) return;
  if (b.status !== 'offen') { await aendern(b, { status: 'offen' }, 'Wieder offen'); return; }
  const zs = daten.zu.filter((z) => z.bewegung_id === id && (z.art === 'auto' || z.art === 'bestaetigt'));
  if (!zs.length) return;
  if (!confirm('Zuordnung zum Beleg lösen? Der Beleg bleibt erhalten.')) return;
  const { error } = await sb.from('bh_zuordnungen').delete().in('id', zs.map((z) => z.id));
  if (error) { toast('Lösen ging nicht: ' + error.message); return; }
  // damit der Abgleich dieselbe Zuordnung nicht wieder vorschlägt
  const abgelehnt = zs.map((z) => ({ beleg_id: z.beleg_id, bewegung_id: id, art: 'abgelehnt', grund: 'Zuordnung gelöst', erstellt_von: zugang().email }));
  const { data } = await sb.from('bh_zuordnungen').insert(abgelehnt).select('*');
  daten.zu = daten.zu.filter((z) => !zs.includes(z)).concat(data || []);
  render(); toast('Zuordnung gelöst');
}

async function entscheiden(zid, ja) {
  const z = daten.zu.find((x) => String(x.id) === String(zid)); if (!z) return;
  const art = ja ? 'bestaetigt' : 'abgelehnt';
  z.art = art; render();
  const { error } = await sb.from('bh_zuordnungen').update({ art }).eq('id', z.id);
  if (error) { z.art = 'vorschlag'; render(); toast('Speichern ging nicht: ' + error.message); return; }
  if (ja) {
    const beleg = daten.belege.find((x) => x.id === z.beleg_id), bew = daten.bew.find((x) => x.id === z.bewegung_id);
    if (beleg && !beleg.firma && bew?.firma) { beleg.firma = bew.firma; await sb.from('bh_belege').update({ firma: bew.firma }).eq('id', beleg.id); }
  }
  toast(ja ? 'Bestätigt' : 'Vorschlag verworfen');
}

/* ---------- Hochladen und auslesen ---------- */
async function sha256(buf) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join(''); }

const endungVon = (typ) => (typ === 'application/pdf' ? 'pdf' : (typ.split('/')[1] || 'jpg').replace('jpeg', 'jpg'));
/** Original (und bei Fotos die Scan-Fassung) speichern und den Beleg anlegen. Liefert die neue Zeile oder null. */
async function belegSpeichern(f, typ, hash, scan, extra) {
  const basis = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}`;
  const pfad = `${basis}.${endungVon(typ)}`;
  const up = await sb.storage.from('belege').upload(pfad, f, { contentType: typ, upsert: false });
  if (up.error) { toast(`„${f.name}“ ließ sich nicht hochladen: ${up.error.message}`); return null; }
  let scanPfad = null;
  if (scan) {
    scanPfad = `${basis}-scan.jpg`;
    const s2 = await sb.storage.from('belege').upload(scanPfad, scan, { contentType: 'image/jpeg', upsert: false });
    if (s2.error) scanPfad = null;
  }
  const zeile = { quelle: scan ? 'foto' : 'upload', datei_pfad: pfad, datei_name: (f.name || 'Foto.jpg').slice(0, 200), mime: typ, groesse: f.size, sha256: hash, erstellt_von: zugang().email };
  if (scanPfad) zeile.scan_pfad = scanPfad;
  if (extra) Object.assign(zeile, extra);
  const { data, error } = await sb.from('bh_belege').insert(zeile).select('*').single();
  if (error) { toast(/duplicate|unique/i.test(error.message) ? `„${f.name}“ ist schon da.` : `„${f.name}“ ließ sich nicht speichern: ${error.message}`); return null; }
  return data;
}

async function auslesenAlle(neu) {
  let ok = 0, dubletten = 0;
  for (const b of neu) {
    b.status = 'liest'; render();
    const { data, error } = await sb.functions.invoke('buchhaltung', { body: { action: 'auslesen', id: b.id } });
    if (!error && data?.ok) { ok++; if (data.dublette) dubletten++; }
  }
  await loadBuchhaltung(true);
  const fehl = neu.length - ok;
  toast([`${ok} ${ok === 1 ? 'Beleg' : 'Belege'} gelesen`, dubletten && `${dubletten} davon doppelt`, fehl && `${fehl} nicht lesbar`].filter(Boolean).join(', '));
}

async function hochladen(dateien) {
  if (!dateien.length) return;
  const neu = [];
  let doppelt = 0, falsch = 0, gross = 0;
  for (const f of dateien) {
    const typ = f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : '');
    if (!MIME.test(typ)) { falsch++; continue; }
    if (f.size > 20 * 1024 * 1024) { gross++; continue; }
    const buf = await f.arrayBuffer();
    const hash = await sha256(buf);
    if (daten.alle.some((b) => b.sha256 === hash)) { doppelt++; continue; }
    const data = await belegSpeichern(f, typ, hash, null);
    if (data) { daten.belege.unshift(data); neu.push(data); }
  }
  const hinweis = [doppelt && `${doppelt} schon vorhanden`, falsch && `${falsch} nicht als PDF, JPG, PNG oder WebP`, gross && `${gross} größer als 20 MB`].filter(Boolean).join(', ');
  if (!neu.length) { if (hinweis) toast('Nichts hochgeladen: ' + hinweis); return; }
  toast(`${neu.length} ${neu.length === 1 ? 'Beleg' : 'Belege'} hochgeladen, ${neu.length === 1 ? 'wird' : 'werden'} gelesen …${hinweis ? ' (' + hinweis + ')' : ''}`);
  render();
  // nacheinander auslesen, damit der Abgleich jedes Mal den neuesten Stand sieht
  await auslesenAlle(neu);
}

/* ---------- Foto aufnehmen und als Scan aufbereiten ---------- */
let foto = null; // { datei, url, scans: { grau, farbe }, ansicht }
async function fotoZeigen(datei) {
  const dlg = $('#bh-scan');
  if (foto?.url) URL.revokeObjectURL(foto.url);
  Object.values(foto?.scans || {}).forEach((s) => s?.url && URL.revokeObjectURL(s.url));
  foto = { datei, url: URL.createObjectURL(datei), scans: {}, ansicht: 'grau' };
  dlg.innerHTML = `<div class="bh-dlg-in">
    <div class="bh-dlg-kopf"><h2>Foto als Scan</h2><span class="spacer"></span><button type="button" class="btn ghost icon" data-scan="zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="bh-scan-b"><div class="seg" role="group" aria-label="Ansicht">${[['grau', 'Scan'], ['farbe', 'Scan in Farbe'], ['original', 'Original']].map(([k, l]) => `<button type="button" data-scan="${k}" aria-pressed="${k === 'grau'}">${l}</button>`).join('')}</div>
      <div class="bh-scan-bild"><div class="empty">Bereite Scan auf …</div></div>
      <p class="bh-klein">Das Original wird unverändert mitgespeichert. Gelesen und exportiert wird die gewählte Scan-Fassung.</p></div>
    <div class="bh-dlg-fuss"><button type="button" class="btn ghost" data-scan="neu"><span class="lang">Neu aufnehmen</span><span class="kurz">Neu</span></button><span class="spacer"></span><button type="button" class="btn" data-scan="weiter"><span class="lang">Speichern und nächstes</span><span class="kurz">Noch eins</span></button><button type="button" class="btn primary" data-scan="speichern">Speichern</button></div>
  </div>`;
  if (!dlg.open) dlg.showModal();
  await scanErzeugen('grau');
}
async function scanErzeugen(art) {
  const ziel = $('#bh-scan .bh-scan-bild'); if (!ziel || !foto) return;
  foto.ansicht = art;
  $$('#bh-scan .seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scan === art)));
  if (art === 'original') { ziel.innerHTML = `<img src="${foto.url}" alt="Originalfoto">`; format(ziel); return; }
  if (!foto.scans[art]) {
    ziel.innerHTML = '<div class="empty">Bereite Scan auf …</div>';
    try {
      const s = await scanAufbereiten(foto.datei, { farbe: art === 'farbe' });
      foto.scans[art] = { ...s, url: URL.createObjectURL(s.blob) };
    } catch {
      ziel.innerHTML = '<div class="empty">Dieses Foto ließ sich nicht aufbereiten. Es wird als Original gespeichert.</div>';
      foto.ansicht = 'original'; return;
    }
  }
  if (foto.ansicht === art) { ziel.innerHTML = `<img src="${foto.scans[art].url}" alt="Beleg als Scan">`; format(ziel); }
}
// Bildfläche bekommt das Seitenverhältnis des Fotos, so ist das Fenster nie größer als nötig
function format(ziel) {
  const img = ziel.querySelector('img'); if (!img) return;
  const setzen = () => { if (img.naturalWidth) ziel.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`; };
  if (img.complete) setzen(); else img.addEventListener('load', setzen, { once: true });
}
async function scanKlick(e) {
  const b = e.target.closest('[data-scan]'); if (!b || !foto) return;
  const was = b.dataset.scan, dlg = $('#bh-scan');
  if (was === 'zu') { dlg.close(); return; }
  if (was === 'neu') { dlg.close(); $('#bh-kamera').click(); return; }
  if (['grau', 'farbe', 'original'].includes(was)) { scanErzeugen(was); return; }
  if (was === 'speichern' || was === 'weiter') {
    $$('#bh-scan [data-scan]').forEach((x) => { x.disabled = true; });
    const f = foto.datei;
    const typ = f.type || 'image/jpeg';
    const hash = await sha256(await f.arrayBuffer());
    if (daten.belege.some((x) => x.sha256 === hash)) { toast('Dieses Foto ist schon gespeichert.'); dlg.close(); return; }
    const scan = foto.ansicht === 'original' ? null : foto.scans[foto.ansicht]?.blob || null;
    const neu = await belegSpeichern(f, typ, hash, scan);
    dlg.close();
    if (!neu) return;
    daten.belege.unshift(neu); render();
    toast('Foto gespeichert, wird gelesen …');
    if (was === 'weiter') $('#bh-kamera').click();
    auslesenAlle([neu]);
  }
}

/* ---------- Beleg ansehen und bearbeiten ---------- */
let offen = null;
async function oeffneBeleg(id) {
  const b = daten.belege.find((x) => x.id === id); if (!b) return;
  offen = b;
  const dlg = $('#bh-dlg');
  const s = b.sicherheit || {};
  const unsicher = (k) => (s[k] != null && Number(s[k]) < 0.7 ? ' bh-unsicher' : '');
  const feld = (k, l, typ = 'text', extra = '') => `<label class="bh-f${unsicher(k === 'firma' ? 'firma' : k)}"><span>${l}</span><input class="input" name="${k}" type="${typ}" value="${esc(b[k] ?? '')}"${extra}></label>`;
  const zuordnung = daten.zu.filter((z) => z.beleg_id === id && z.art !== 'abgelehnt').map((z) => ({ z, x: daten.bew.find((y) => y.id === z.bewegung_id) })).filter((p) => p.x);
  const irgendwoUnsicher = Object.values(s).some((v) => v != null && Number(v) < 0.7);
  dlg.innerHTML = `<form method="dialog" class="bh-dlg-in">
    <div class="bh-dlg-kopf"><h2>${esc(b.aussteller || b.datei_name || 'Beleg')}</h2><span class="spacer"></span><button type="button" class="btn ghost icon" data-dlg="zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="bh-dlg-b">
      <div class="bh-vorschau"><div class="empty">Vorschau lädt …</div></div>
      <div class="bh-felder">
        ${b.dublette_von ? `<div class="note">${icon('info')}<span>Dieser Beleg ist schon einmal da.</span></div>` : ''}
        ${b.fehler ? `<div class="note">${icon('info')}<span>${esc(b.fehler)}</span></div>` : ''}
        <label class="bh-f${unsicher('firma')}"><span>Firma</span><select class="select" name="firma"><option value="">Noch offen</option>${FIRMEN.map(([k, l]) => `<option value="${k}"${b.firma === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="bh-f"><span>Art</span><select class="select" name="typ">${Object.entries(TYP).map(([k, l]) => `<option value="${k}"${b.typ === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        ${feld('aussteller', 'Aussteller')}
        ${feld('empfaenger', 'Empfänger')}
        ${feld('rechnungsnr', 'Rechnungsnummer')}
        ${feld('datum', 'Datum', 'date')}
        <div class="bh-f3">${feld('netto', 'Netto', 'number', ' step="0.01"')}${feld('steuer', 'Steuer', 'number', ' step="0.01"')}${feld('brutto', 'Brutto', 'number', ' step="0.01"')}</div>
        ${feld('waehrung', 'Währung', 'text', ' maxlength="3"')}
        <p class="bh-zu">${zuordnung.length ? 'Zahlung: ' + zuordnung.map(({ z, x }) => `${z.art === 'vorschlag' ? 'Vorschlag ' : ''}${dmy(x.gebucht_am)}, ${esc(x.gegenpartei || '')} ${eur.format(x.betrag)}`).join('; ') : 'Noch keiner Zahlung zugeordnet.'}</p>
        <p class="bh-klein">${irgendwoUnsicher ? 'Gelb markiert: unsicher gelesen, bitte prüfen. ' : ''}Original: ${esc(b.datei_name || '')}</p>
      </div>
    </div>
    <div class="bh-dlg-fuss"><button type="button" class="btn ghost" data-dlg="neu">Neu auslesen</button><span class="spacer"></span><button type="button" class="btn bh-nur-gross" data-dlg="zu">Abbrechen</button><button type="button" class="btn primary" data-dlg="speichern">Speichern</button></div>
  </form>`;
  dlg.showModal();
  const zeigen = b.scan_pfad || b.datei_pfad;
  const { data } = await sb.storage.from('belege').createSignedUrl(zeigen, 600);
  const v = dlg.querySelector('.bh-vorschau');
  if (!v || offen !== b) return;
  if (!data?.signedUrl) { v.innerHTML = '<div class="empty">Vorschau nicht verfügbar.</div>'; return; }
  v.innerHTML = !b.scan_pfad && b.mime === 'application/pdf'
    ? `<iframe src="${esc(data.signedUrl)}#view=FitH" title="Beleg als PDF"></iframe>`
    : `<img src="${esc(data.signedUrl)}" alt="Beleg">`;
}

async function dialogKlick(e) {
  const b = e.target.closest('[data-dlg]'); if (!b || !offen) return;
  const dlg = $('#bh-dlg');
  if (b.dataset.dlg === 'zu') { dlg.close(); offen = null; return; }
  if (b.dataset.dlg === 'neu') {
    b.disabled = true; b.textContent = 'Liest …';
    const { data, error } = await sb.functions.invoke('buchhaltung', { body: { action: 'auslesen', id: offen.id } });
    if (error || !data?.ok) { toast('Auslesen ging nicht: ' + (data?.reason || error?.message || 'unbekannt')); b.disabled = false; b.textContent = 'Neu auslesen'; return; }
    const id = offen.id; await loadBuchhaltung(true); oeffneBeleg(id); return;
  }
  if (b.dataset.dlg === 'speichern') {
    const f = new FormData(dlg.querySelector('form'));
    const zahl = (k) => { const v = String(f.get(k) || '').trim().replace(',', '.'); return v === '' ? null : Math.round(Number(v) * 100) / 100; };
    const felder = {
      firma: f.get('firma') || null, typ: f.get('typ'),
      aussteller: String(f.get('aussteller') || '').trim() || null, empfaenger: String(f.get('empfaenger') || '').trim() || null,
      rechnungsnr: String(f.get('rechnungsnr') || '').trim() || null, datum: f.get('datum') || null,
      netto: zahl('netto'), steuer: zahl('steuer'), brutto: zahl('brutto'),
      waehrung: (String(f.get('waehrung') || 'EUR').trim().toUpperCase() || 'EUR').slice(0, 3),
    };
    if ([felder.netto, felder.steuer, felder.brutto].some((x) => x != null && !Number.isFinite(x))) { toast('Bitte Beträge als Zahl eintragen.'); return; }
    const { error } = await sb.from('bh_belege').update(felder).eq('id', offen.id);
    if (error) { toast('Speichern ging nicht: ' + error.message); return; }
    Object.assign(offen, felder);
    dlg.close(); offen = null; render(); toast('Beleg gespeichert');
    // geänderte Beträge oder Firma gleich neu abgleichen
    sb.functions.invoke('buchhaltung', { body: { action: 'abgleich' } }).then(() => loadBuchhaltung(true));
  }
}

/* ---------- Export für die Steuerberaterin ---------- */
// ZIP je Firma und Monat: Belege getrennt nach Ausgaben und Einnahmen, dazu Belege.csv und Kontobewegungen.csv (Excel-tauglich).
function quartal(m) { const [j, mm] = m.split('-').map(Number); const q = Math.ceil(mm / 3); return { name: `Q${q} ${j}`, monate: [0, 1, 2].map((i) => `${j}-${String((q - 1) * 3 + 1 + i).padStart(2, '0')}`) }; }
function exportMenue(anker) {
  const q = quartal(ui.monat), f = FIRMA[ui.firma];
  const opt = (v, t, u) => `<button type="button" class="opt bh-ex" data-v="${v}"><span>${t}<small>${u}</small></span></button>`;
  popover(anker, `<div class="bh-pop"><h4>Als ZIP herunterladen</h4>
    ${opt('f-m', monatName(ui.monat), f)}
    ${opt('f-q', q.name, f)}
    <hr>${opt('b-m', monatName(ui.monat), 'beide Firmen')}${opt('b-q', q.name, 'beide Firmen')}
    <p class="bh-pop-leer">Belege nach Firma, Ausgaben und Einnahmen sortiert, dazu zwei Tabellen.</p></div>`, (v) => {
    if (!v) return;
    closePop();
    const [wer, zeit] = v.split('-');
    exportieren(wer === 'f' ? [ui.firma] : FIRMEN.map(([k]) => k), zeit === 'm' ? [ui.monat] : q.monate.filter((m) => m >= START && m <= heute()), zeit === 'm' ? ui.monat : q.name.replace(' ', '-'));
  });
}

const sauber = (s) => String(s || '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const komma = (n) => (n == null || n === '' ? '' : Number(n).toFixed(2).replace('.', ','));
const csv = (zeilen) => '\ufeff' + zeilen.map((z) => z.map((x) => { const t = String(x ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(';')).join('\r\n') + '\r\n';

async function exportieren(firmen, monate, titel) {
  const knopf = $('#bh-export'); const t = knopf.textContent; knopf.disabled = true; knopf.textContent = 'Packe ZIP …';
  try {
    const dateien = [], pfade = [];
    const zuBel = new Map();
    for (const z of daten.zu) if (z.art === 'auto' || z.art === 'bestaetigt') (zuBel.get(z.beleg_id) || zuBel.set(z.beleg_id, []).get(z.beleg_id)).push(z.bewegung_id);
    const belegDatum = (b) => b.datum || (b.erstellt_am || '').slice(0, 10);
    for (const firma of firmen) for (const m of monate) {
      const ordner = `${FIRMA[firma]}/${m}`;
      const belege = daten.belege.filter((b) => b.firma === firma && !b.dublette_von && belegDatum(b).slice(0, 7) === m).sort((a, b) => belegDatum(a).localeCompare(belegDatum(b)));
      const namen = new Set();
      const zeilenB = [['Datum', 'Art', 'Aussteller', 'Rechnungsnummer', 'Netto', 'Steuer', 'Brutto', 'Währung', 'Bezahlt am', 'Datei im ZIP']];
      for (const b of belege) {
        const art = istEinnahme(b) ? 'Einnahmen' : 'Ausgaben';
        const quelle = b.scan_pfad || b.datei_pfad;
        const endung = (quelle.split('.').pop() || 'pdf').toLowerCase();
        let name = `${belegDatum(b)} ${sauber(b.aussteller || (b.datei_name || '').replace(/\.[a-z0-9]{2,4}$/i, '') || 'Beleg')}${b.brutto != null ? ' ' + komma(b.brutto) + ' ' + (b.waehrung || 'EUR') : ''}`;
        let n = 2; const basis = name; while (namen.has(art + name)) name = `${basis} (${n++})`; namen.add(art + name);
        const ziel = `${ordner}/${art}/${name}.${endung}`;
        pfade.push({ pfad: quelle, ziel });
        const bezahlt = (zuBel.get(b.id) || []).map((id) => daten.bew.find((x) => x.id === id)?.gebucht_am).filter(Boolean).map(dmy).join(', ');
        zeilenB.push([dmy(belegDatum(b)), TYP[b.typ] || '', b.aussteller, b.rechnungsnr, komma(b.netto), komma(b.steuer), komma(b.brutto), b.waehrung, bezahlt, `${art}/${name}.${endung}`]);
      }
      const bew = daten.bew.filter((b) => b.firma === firma && b.gebucht_am.slice(0, 7) === m).sort((a, b) => a.gebucht_am.localeCompare(b.gebucht_am));
      const zuBew = new Map();
      for (const z of daten.zu) if (z.art === 'auto' || z.art === 'bestaetigt') (zuBew.get(z.bewegung_id) || zuBew.set(z.bewegung_id, []).get(z.bewegung_id)).push(z.beleg_id);
      const zeilenK = [['Datum', 'Konto', 'Gegenpartei', 'Verwendungszweck', 'Betrag', 'Status', 'Beleg', 'Notiz']];
      for (const b of bew) {
        const bel = (zuBew.get(b.id) || []).map((id) => daten.belege.find((x) => x.id === id)).filter(Boolean).map((x) => [x.aussteller, x.rechnungsnr].filter(Boolean).join(' ')).join(', ');
        const status = b.status === 'umbuchung' ? 'Umbuchung' : b.status === 'kein_beleg' ? 'Kein Beleg nötig' : bel ? 'Beleg da' : 'Beleg fehlt';
        zeilenK.push([dmy(b.gebucht_am), kontoName(b.konto_id), b.gegenpartei, b.text, komma(b.betrag), status, bel, b.notiz]);
      }
      // Kreditkarten-Abrechnungen: im Monat ihrer letzten Buchung
      for (const x of daten.auszuege.filter((x) => x.firma === firma && x.status === 'fertig')) {
        const letzte = daten.bew.filter((b) => b.auszug_id === x.id).map((b) => b.gebucht_am).sort().pop() || (x.erstellt_am || '').slice(0, 10);
        if (letzte.slice(0, 7) !== m) continue;
        pfade.push({ pfad: x.datei_pfad, ziel: `${ordner}/Kontoauszüge/${sauber(x.aussteller || 'Kreditkarte')} bis ${letzte}.pdf` });
      }
      if (belege.length) dateien.push({ name: `${ordner}/Belege.csv`, daten: csv(zeilenB) });
      if (bew.length) dateien.push({ name: `${ordner}/Kontobewegungen.csv`, daten: csv(zeilenK) });
    }
    if (pfade.length) {
      knopf.textContent = `Lade ${pfade.length} Belege …`;
      for (let i = 0; i < pfade.length; i += 50) {
        const teil = pfade.slice(i, i + 50);
        const { data, error } = await sb.storage.from('belege').createSignedUrls(teil.map((p) => p.pfad), 600);
        if (error) throw new Error(error.message);
        for (const p of teil) {
          const url = data.find((d) => d.path === p.pfad)?.signedUrl;
          if (!url) throw new Error(`Datei für „${p.ziel}“ fehlt`);
          const r = await fetch(url);
          if (!r.ok) throw new Error(`Datei für „${p.ziel}“ ließ sich nicht laden`);
          dateien.push({ name: p.ziel, daten: new Uint8Array(await r.arrayBuffer()) });
        }
      }
    }
    if (!dateien.length) { toast('In diesem Zeitraum gibt es weder Belege noch Kontobewegungen.'); return; }
    const blob = zipErstellen(dateien);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Buchhaltung ${firmen.length > 1 ? 'beide Firmen' : FIRMA[firmen[0]]} ${titel}.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`ZIP mit ${pfade.length} ${pfade.length === 1 ? 'Beleg' : 'Belegen'} heruntergeladen`);
  } catch (e) {
    toast('Export ging nicht: ' + (e.message || e));
  } finally { knopf.disabled = false; knopf.textContent = t; }
}

/* ---------- Gelernte Regeln ---------- */
const musterVon = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
async function regelAnlegen(b, aktion) {
  const muster = musterVon(b.gegenpartei);
  if (muster.length < 3) { toast('Für diese Bewegung lässt sich keine Regel anlegen.'); return; }
  const { data, error } = await sb.from('bh_regeln').insert({ firma: b.firma, muster, aktion, erstellt_von: zugang().email }).select('*').single();
  if (error && !/duplicate|unique/i.test(error.message)) { toast('Regel ging nicht: ' + error.message); return; }
  if (data) daten.regeln.unshift(data);
  // gleich auf alle offenen Bewegungen dieser Firma anwenden
  const treffer = daten.bew.filter((x) => x.firma === b.firma && x.status === 'offen' && musterVon(x.gegenpartei) === muster
    && !daten.zu.some((z) => z.bewegung_id === x.id && z.art !== 'abgelehnt'));
  if (treffer.length) {
    const { error: e2 } = await sb.from('bh_bewegungen').update({ status: aktion }).in('id', treffer.map((x) => x.id));
    if (!e2) treffer.forEach((x) => { x.status = aktion; });
  }
  render();
  toast(`Regel gespeichert, ${treffer.length} ${treffer.length === 1 ? 'Bewegung' : 'Bewegungen'} eingeordnet. Neue folgen automatisch.`);
}
async function regelLoeschen(id) {
  const r = daten.regeln.find((x) => String(x.id) === String(id)); if (!r) return;
  if (!confirm(`Regel für „${r.muster}“ löschen? Bereits eingeordnete Bewegungen bleiben, wie sie sind.`)) return;
  const { error } = await sb.from('bh_regeln').delete().eq('id', r.id);
  if (error) { toast('Löschen ging nicht: ' + error.message); return; }
  daten.regeln = daten.regeln.filter((x) => x !== r); render(); toast('Regel gelöscht');
}
function regelnPanel() {
  const l = daten.regeln.filter((r) => !r.firma || r.firma === ui.firma);
  if (!l.length) return '';
  return `<details class="panel bh-regeln"><summary><b>Gelernte Regeln</b><span class="cnt">${l.length}</span></summary>
    <ul class="bh-l">${l.map((r) => `<li class="bh-regel"><span>${esc(r.muster)}</span><small>${r.aktion === 'umbuchung' ? 'Umbuchung' : 'Kein Beleg nötig'}</small><button type="button" class="btn ghost icon sm" data-bh="regelweg" data-id="${r.id}" aria-label="Regel löschen">${icon('close')}</button></li>`).join('')}</ul></details>`;
}

/* ---------- Zahlen: Ergebnis, USt-Vorschau, Abos und Fixkosten (nur zur Orientierung) ---------- */
const summe = (l) => l.reduce((s, b) => s + Number(b.betrag), 0);
const runden = (n) => Math.round(n * 100) / 100;
function zahlenAnsicht() {
  const f = ui.firma, jahr = ui.monat.slice(0, 4), q = quartal(ui.monat);
  const echt = daten.bew.filter((b) => b.firma === f && b.status !== 'umbuchung');
  const imMonat = echt.filter((b) => b.gebucht_am.slice(0, 7) === ui.monat);
  const imJahr = echt.filter((b) => b.gebucht_am.slice(0, 4) === jahr && b.gebucht_am.slice(0, 7) <= ui.monat);
  const spalte = (l) => { const rein = summe(l.filter((b) => b.betrag > 0)), raus = summe(l.filter((b) => b.betrag < 0)); return { rein, raus, erg: rein + raus }; };
  const m = spalte(imMonat), j = spalte(imJahr);
  const zelle = (n, plus) => `<td class="num ${n < 0 ? 'minus' : plus && n > 0 ? 'plus' : ''}">${eur.format(n)}</td>`;

  // größte Ausgaben des Monats nach Empfänger
  const gruppen = new Map();
  for (const b of imMonat.filter((x) => x.betrag < 0)) { const k = b.gegenpartei || 'Ohne Namen'; gruppen.set(k, (gruppen.get(k) || 0) + Number(b.betrag)); }
  const top = [...gruppen].sort((a, b) => a[1] - b[1]).slice(0, 8);
  const max = top.length ? Math.abs(top[0][1]) : 1;

  // USt-Vorschau aus den gelesenen Belegen (Belegdatum)
  const ust = (monate) => {
    const l = daten.belege.filter((b) => b.firma === f && !b.dublette_von && b.status === 'fertig' && monate.includes((b.datum || (b.erstellt_am || '').slice(0, 10)).slice(0, 7)));
    const euro = l.filter((b) => (b.waehrung || 'EUR') === 'EUR');
    const ohne = euro.filter((b) => b.steuer == null).length + (l.length - euro.length);
    const u = summe(euro.filter(istEinnahme).map((b) => ({ betrag: b.steuer || 0 })));
    const v = summe(euro.filter((b) => !istEinnahme(b)).map((b) => ({ betrag: b.steuer || 0 })));
    return { u: runden(u), v: runden(v), z: runden(u - v), ohne, n: l.length };
  };
  const um = ust([ui.monat]), uq = ust(q.monate);

  return `
    <div class="note bh-note">${icon('info')}<span>Nur zur Orientierung für euch intern: gerechnet aus Kontobewegungen (ohne Umbuchungen) und gelesenen Belegen. Maßgeblich ist, was die Steuerberaterin bucht.</span></div>
    <div class="bh-zahlen">
      <section class="panel"><div class="panel-h"><h2>Ergebnis</h2><span class="sub">nach Zahlungseingang und -ausgang</span></div>
        <table class="bh-tab"><thead><tr><th></th><th>${esc(monatName(ui.monat))}</th><th>${jahr} bis ${esc(KURZ[Number(ui.monat.slice(5)) - 1])}</th></tr></thead><tbody>
          <tr><th>Einnahmen</th>${zelle(m.rein, true)}${zelle(j.rein, true)}</tr>
          <tr><th>Ausgaben</th>${zelle(m.raus)}${zelle(j.raus)}</tr>
          <tr class="summe"><th>Überschuss</th>${zelle(m.erg)}${zelle(j.erg)}</tr></tbody></table></section>
      <section class="panel"><div class="panel-h"><h2>Umsatzsteuer-Vorschau</h2><span class="sub">aus den Belegen</span></div>
        <table class="bh-tab"><thead><tr><th></th><th>${esc(monatName(ui.monat))}</th><th>${esc(q.name)}</th></tr></thead><tbody>
          <tr><th>Umsatzsteuer</th>${zelle(um.u)}${zelle(uq.u)}</tr>
          <tr><th>Vorsteuer</th>${zelle(-um.v)}${zelle(-uq.v)}</tr>
          <tr class="summe"><th>Ans Finanzamt</th>${[um, uq].map((x) => x.z < 0 ? `<td class="num plus">${eur.format(-x.z)} <small class="bh-erst">zurück</small></td>` : zelle(x.z)).join('')}</tr></tbody></table>
        ${um.ohne || uq.ohne ? `<p class="bh-fuss">${uq.ohne} ${uq.ohne === 1 ? 'Beleg' : 'Belege'} im Quartal ohne Steuerbetrag oder in Fremdwährung, nicht mitgerechnet.</p>` : ''}
        ${!uq.n ? '<p class="bh-fuss">Noch keine gelesenen Belege in diesem Quartal.</p>' : ''}</section>
    </div>
    <section class="panel"><div class="panel-h"><h2>Größte Ausgaben im ${esc(monatName(ui.monat))}</h2></div>
      ${top.length ? `<ul class="bh-balkenliste">${top.map(([k, n]) => `<li><span>${esc(k)}</span><i><i style="width:${Math.max(2, Math.round((Math.abs(n) / max) * 100))}%"></i></i><b class="num">${eur.format(Math.abs(n))}</b></li>`).join('')}</ul>` : leer('Keine Ausgaben in diesem Monat.')}
    </section>
    ${abosPanel(f)}`;
}

// Wiederkehrende Ausgaben: gleicher Empfänger in mindestens zwei Monaten mit ähnlichem Betrag
const schluessel = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
function abosFinden(f) {
  const gruppen = new Map();
  for (const b of daten.bew.filter((x) => x.firma === f && x.betrag < 0 && x.status !== 'umbuchung')) {
    const k = schluessel(b.gegenpartei); if (k.length < 3) continue;
    (gruppen.get(k) || gruppen.set(k, []).get(k)).push(b);
  }
  const fest = new Set(daten.zu.filter((z) => z.art === 'auto' || z.art === 'bestaetigt').map((z) => z.bewegung_id));
  const liste = [];
  for (const [, l] of gruppen) {
    l.sort((a, b) => a.gebucht_am.localeCompare(b.gebucht_am));
    const monate = [...new Set(l.map((b) => b.gebucht_am.slice(0, 7)))];
    if (monate.length < 2) continue;
    const betraege = l.map((b) => Math.abs(Number(b.betrag))).sort((a, b) => a - b);
    const typisch = betraege[Math.floor(betraege.length / 2)];
    if (betraege.filter((x) => Math.abs(x - typisch) <= Math.max(1, typisch * 0.15)).length < 2) continue; // stark schwankend: keine Fixkosten
    const folge = monate.every((mm, i) => !i || monatPlus(monate[i - 1], 1) === mm);
    const letzte = l[l.length - 1], vorher = l[l.length - 2];
    const teurer = Math.abs(letzte.betrag) > Math.abs(vorher.betrag) * 1.05 + 0.5;
    const ohneBeleg = l.filter((b) => b.status === 'offen' && !fest.has(b.id)).length;
    const ausstehend = folge && monatPlus(monate[monate.length - 1], 1) <= heute() && monate[monate.length - 1] < heute() && Number(heute().slice(5)) === Number(monatPlus(monate[monate.length - 1], 1).slice(5)) && new Date().getUTCDate() > Number(letzte.gebucht_am.slice(8)) + 3;
    liste.push({ name: letzte.gegenpartei, typisch, monatlich: folge && l.length / monate.length < 1.5, anzahl: l.length, letzte, vorher, teurer, ohneBeleg, ausstehend });
  }
  return liste.sort((a, b) => b.typisch - a.typisch);
}
function abosPanel(f) {
  const l = abosFinden(f);
  const proMonat = runden(l.filter((x) => x.monatlich).reduce((s, x) => s + Math.abs(x.letzte.betrag), 0));
  return `<section class="panel"><div class="panel-h"><h2>Abos und Fixkosten</h2><span class="sub">${l.length ? `monatlich etwa ${eur.format(proMonat)}` : 'erkannt ab zwei Zahlungen an denselben Empfänger'}</span></div>
    ${l.length ? `<ul class="bh-l">${l.map((x) => `<li class="bh-z bh-abo">
      <span class="bh-d num">${dmy(x.letzte.gebucht_am).slice(0, 6)}</span>
      <div class="bh-t"><b>${esc(x.name || 'Ohne Namen')}</b><small>${x.monatlich ? 'monatlich' : 'wiederkehrend'} · ${x.anzahl} Zahlungen${x.teurer ? ` · zuletzt teurer (vorher ${eur.format(Math.abs(x.vorher.betrag))})` : ''}</small></div>
      <span class="bh-konto">${x.teurer ? '<span class="bh-pill rot">Teurer</span>' : ''}${x.ohneBeleg ? `<span class="bh-pill">${x.ohneBeleg} ohne Beleg</span>` : ''}${x.ausstehend ? '<span class="bh-pill">Diesen Monat noch nicht</span>' : ''}</span>
      <b class="num bh-b">${eur.format(Math.abs(x.letzte.betrag))}</b><div class="bh-a"></div></li>`).join('')}</ul>` : leer('Noch keine wiederkehrenden Ausgaben erkannt.')}
  </section>`;
}

/* ---------- Verbindungen: was angeschlossen ist und wie der Rest angeschlossen wird ---------- */
// Schlüssel trägt David selbst ein: in Supabase (Edge Functions → Secrets) oder, wo ein Feld da ist, direkt hier.
// Das Feld schreibt über bh_zugang_setzen verschlüsselt in den Vault; lesen kann ihn danach nur die Edge Function.
const QUELLEN = [
  { k: 'sparkasse', lauf: 'buchhaltung', name: 'Sparkasse', was: 'Abbuchungen und Eingänge beider Geschäftskonten, stündlich über Kontoflux' },
  { k: 'paypal_biyon', lauf: 'bh-paypal-biyon', name: 'PayPal Biyon', was: 'Zahlungen, Eingänge und Gebühren des PayPal-Kontos von Biyon',
    secrets: ['PAYPAL_BIYON_CLIENT_ID', 'PAYPAL_BIYON_SECRET'], wie: 'paypal' },
  { k: 'paypal_inderleicht', lauf: 'bh-paypal-inderleicht', name: 'PayPal Inderleicht', was: 'Zahlungen, Eingänge und Gebühren des PayPal-Kontos der GmbH',
    secrets: ['PAYPAL_INDERLEICHT_CLIENT_ID', 'PAYPAL_INDERLEICHT_SECRET'], wie: 'paypal' },
  { k: 'getmyinvoices', lauf: 'bh-getmyinvoices', name: 'GetMyInvoices', was: 'Rechnungen aus Portalen und Postfächern, auch aus Biyons Gmail',
    secrets: ['GETMYINVOICES_API_KEY', 'GETMYINVOICES_KONTO'], wie: 'gmi' },
  { k: 'sevdesk_biyon', lauf: 'bh-sevdesk-biyon', name: 'sevdesk Biyon', was: 'Ausgangsrechnungen von Biyon als PDF, als Einnahmen-Belege',
    feld: 'SEVDESK_TOKEN_BIYON', firma: 'biyon' },
  { k: 'sevdesk_inderleicht', lauf: 'bh-sevdesk-inderleicht', name: 'sevdesk Inderleicht', was: 'Ausgangsrechnungen der GmbH als PDF, als Einnahmen-Belege',
    feld: 'SEVDESK_TOKEN_INDERLEICHT', firma: 'inderleicht' },
  { k: 'claude', name: 'Belege lesen', was: 'Claude liest Aussteller, Datum, Beträge und Firma aus jedem Beleg' },
];
const WIE = {
  paypal: `<ol><li>Auf developer.paypal.com mit dem PayPal-Geschäftskonto anmelden.</li><li>Unter „Apps &amp; Credentials“ oben auf <b>Live</b> stellen und eine App anlegen.</li><li>In der App bei den Funktionen „Transaction Search“ einschalten. Danach kann es einige Stunden dauern, bis PayPal die Daten freigibt.</li><li>Client-ID und Secret in Supabase unter Edge Functions → Secrets eintragen:</li></ol>`,
  gmi: `<ol><li>In GetMyInvoices unter Einstellungen → API-Zugang einen Schlüssel erzeugen. Je nach Paket ist die Schnittstelle erst ab einem höheren Tarif dabei.</li><li>Die Kontonummer steht in GetMyInvoices oben rechts (nur die Zahl).</li><li>Biyons Gmail direkt in GetMyInvoices als Postfach verbinden, dann kommen diese Rechnungen automatisch mit.</li><li>Beides in Supabase unter Edge Functions → Secrets eintragen:</li></ol>`,
};
// Schlüssel speichern (leer = entfernen), danach bei sevdesk prüfen und gleich die ersten Rechnungen abholen
async function zugangSpeichern(form, wert) {
  const name = form.dataset.zugang, firma = form.dataset.firma;
  wert = String(wert || '').trim();
  const knoepfe = [...form.querySelectorAll('button')];
  knoepfe.forEach((x) => { x.disabled = true; });
  const { error } = await sb.rpc('bh_zugang_setzen', { p_name: name, p_wert: wert });
  if (form.elements.wert) form.elements.wert.value = '';
  if (error) { knoepfe.forEach((x) => { x.disabled = false; }); toast(error.message || 'Speichern hat nicht geklappt.'); return; }
  if (!wert) { toast('Schlüssel entfernt.'); quellen = null; render(); return; }
  toast('Gespeichert, prüfe bei sevdesk …');
  const { data, error: e2 } = await sb.functions.invoke('buchhaltung', { body: { action: 'sevdesk_testen', firma } });
  if (e2 || !data?.ok) toast(data?.reason || e2?.message || 'sevdesk ließ sich nicht prüfen.');
  else { toast(`sevdesk ist verbunden${data.belege ? `, ${data.belege} ${data.belege === 1 ? 'Rechnung' : 'Rechnungen'} abgeholt` : ''}.`); if (data.belege) await loadBuchhaltung(true); }
  quellen = null; render();
}
async function quellenLaden() {
  quellen = { laedt: true };
  const [{ data, error }, st] = await Promise.all([
    sb.functions.invoke('buchhaltung', { body: { action: 'quellen' } }),
    sb.from('plattform_sync').select('quelle,letzter_lauf,info').or('quelle.eq.buchhaltung,quelle.like.bh-%'),
  ]);
  quellen = { status: !error && data?.ok ? data.quellen : null, fehler: error?.message || data?.reason, laeufe: st.data || [] };
  if (ui.ansicht === 'quellen') render();
}
const zeit = (t) => new Date(t).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr';
function quellenAnsicht() {
  if (!quellen || quellen.laedt) return '<section class="panel"><div class="empty">Prüfe die Verbindungen …</div></section>';
  if (!quellen.status) return `<div class="note">${icon('info')}<span>Die Verbindungen ließen sich nicht prüfen${quellen.fehler ? ': ' + esc(quellen.fehler) : ''}.</span></div>`;
  const zeile = (q) => {
    const an = !!quellen.status[q.k];
    const lauf = quellen.laeufe.find((x) => x.quelle === q.lauf);
    const fehler = lauf && /^Fehler|nicht eingerichtet/.test(lauf.info || '');
    const status = !an ? '<span class="bh-pill">Noch nicht verbunden</span>' : fehler ? '<span class="bh-pill rot">Fehler</span>' : '<span class="bh-pill gruen">Verbunden</span>';
    const info = an && lauf ? `<small class="bh-lauf">${esc(zeit(lauf.letzter_lauf))}: ${esc(lauf.info || '')}</small>` : '';
    const anleitung = !an && q.wie ? `<details class="bh-wie"><summary>So verbinden</summary>${WIE[q.wie]}<p class="bh-secrets">${q.secrets.map((x) => `<code>${x}</code>`).join(' ')}</p><p class="bh-fuss">Schlüssel nie hier und nie im Chat eintragen. Nach dem Eintragen holt der nächste stündliche Lauf alles ab Oktober.</p></details>` : '';
    const formular = q.feld ? `<form class="bh-zugang" data-zugang="${q.feld}" data-firma="${q.firma}" autocomplete="off">
        <label class="sr" for="bh-z-${q.k}">API-Token für ${esc(q.name)}</label>
        <input class="input" id="bh-z-${q.k}" name="wert" type="password" autocomplete="off" spellcheck="false" placeholder="API-Token aus sevdesk einfügen">
        <button type="submit" class="btn primary sm">${an ? 'Ersetzen' : 'Verbinden'}</button>${an ? '<button type="button" class="btn ghost sm" data-bh="zugang-weg">Entfernen</button>' : ''}</form>
      <p class="bh-fuss">In sevdesk unter Einstellungen → Benutzer → API-Token kopieren und hier einfügen. Er wird verschlüsselt gespeichert und ist danach für niemanden mehr sichtbar, auch nicht hier.</p>` : '';
    const feld = !q.feld ? '' : an ? `<details class="bh-wie"><summary>Schlüssel ändern</summary>${formular}</details>` : formular;
    return `<li class="bh-quelle"><div><b>${esc(q.name)}</b><small>${esc(q.was)}</small>${info}${anleitung}${feld}</div>${status}</li>`;
  };
  const auszuege = daten.auszuege.filter((x) => x.firma === ui.firma);
  return `
    <section class="panel"><div class="panel-h"><h2>Verbindungen</h2><span class="spacer"></span><button type="button" class="btn ghost sm" data-bh="quellen-neu">Neu prüfen</button></div>
      <ul class="bh-quellen">${QUELLEN.map(zeile).join('')}</ul></section>
    <section class="panel"><div class="panel-h"><h2>Kreditkarten</h2><span class="sub">Amex, Sparkasse und andere als PDF-Abrechnung</span><span class="spacer"></span>
      <button type="button" class="btn sm" data-bh="auszug">${icon('beleg')}Abrechnung hochladen</button></div>
      <p class="bh-fuss bh-pad">Für ${esc(FIRMA[ui.firma])}. Claude liest jede Buchung der Abrechnung als eigene Kartenbewegung, danach fehlen dort Belege wie beim Konto. Die Sammelabbuchung der Karte auf der Sparkasse wird automatisch als Umbuchung erkannt, damit nichts doppelt zählt.</p>
      ${auszuege.length ? `<ul class="bh-l">${auszuege.map((x) => {
        const eigene = daten.bew.filter((b) => b.auszug_id === x.id), n = eigene.length;
        const bis = eigene.map((b) => b.gebucht_am).sort().pop() || (x.erstellt_am || '').slice(0, 10);
        return `<li class="bh-z bh-beleg"><span class="bh-d num">${bis ? dmy(bis).slice(0, 6) : '–'}</span><div class="bh-t"><b>${esc(x.aussteller || x.datei_name || 'Abrechnung')}</b><small>${esc(x.datei_name || '')}${x.fehler ? ' · ' + esc(x.fehler) : ''}</small></div><span class="bh-konto">${x.status === 'fertig' ? `<span class="bh-pill">${n} Buchungen</span>` : belegStatus(x)}</span><b class="bh-b"></b><div class="bh-a"></div></li>`;
      }).join('')}</ul>` : ''}
    </section>`;
}
// Erst die Firma wählen, dann die Datei: eine Abrechnung soll nie aus Versehen bei der falschen Firma landen
let auszugFirma = null;
function karteWaehlen(anker) {
  popover(anker, `<div class="bh-pop"><h4>Kreditkarten-Abrechnung für …</h4>
    ${FIRMEN.map(([k, l]) => `<button type="button" class="opt bh-ex" data-v="${k}"><span>${l}<small>PDF der Abrechnung, z. B. Sparkasse oder Amex</small></span></button>`).join('')}</div>`, (v) => {
    if (!v) return;
    closePop(); auszugFirma = v; $('#bh-auszug').click();
  });
}
async function auszugHochladen(f) {
  const typ = f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : '');
  if (typ !== 'application/pdf') { toast('Bitte die Abrechnung als PDF wählen.'); return; }
  if (f.size > 20 * 1024 * 1024) { toast('Die Datei ist größer als 20 MB.'); return; }
  const hash = await sha256(await f.arrayBuffer());
  if (daten.alle.some((b) => b.sha256 === hash)) { toast('Diese Abrechnung ist schon da.'); return; }
  const firma = auszugFirma || ui.firma; auszugFirma = null;
  const zeile = await belegSpeichern(f, typ, hash, null, { firma, ist_auszug: true });
  if (!zeile) return;
  daten.alle.unshift(zeile); daten.auszuege.unshift({ ...zeile, status: 'liest' }); render();
  toast(`Abrechnung für ${FIRMA[firma]} hochgeladen, Buchungen werden gelesen …`);
  const { data, error } = await sb.functions.invoke('buchhaltung', { body: { action: 'kontoauszug', id: zeile.id, firma } });
  await loadBuchhaltung(true);
  if (error || !data?.ok) { toast('Abrechnung ließ sich nicht lesen: ' + (data?.reason || error?.message || 'unbekannt')); return; }
  toast(`${data.karte ? data.karte + ': ' : ''}${data.buchungen} Buchungen gelesen${data.neu !== data.buchungen ? `, ${data.neu} davon neu` : ''}`);
}
