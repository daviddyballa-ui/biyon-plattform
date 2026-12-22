// Buchhaltung: zwei Firmen strikt getrennt, Kontobewegungen (Sparkasse über Kontoflux) gegen Belege abgleichen.
// Vier Listen je Firma und Monat: Beleg fehlt, Zahlung fehlt, Vorschläge, Erledigt.
// Belege werden hochgeladen, die Edge Function „buchhaltung“ liest sie mit Claude aus und gleicht ab.
// Originale werden nie überschrieben oder gelöscht (Speicher und Datenbank erlauben das gar nicht).
import { esc, icon, $, toast, popover, closePop, dmy } from './util.js';
import { zugang } from './rechte.js';

const FIRMEN = [['biyon', 'Biyon Einzelunternehmen'], ['inderleicht', 'Inderleicht GmbH']];
const FIRMA = Object.fromEntries(FIRMEN);
const LISTEN = [['fehlt', 'Beleg fehlt'], ['zahlung', 'Zahlung fehlt'], ['vorschlag', 'Vorschläge'], ['erledigt', 'Erledigt']];
const TYP = { rechnung: 'Rechnung', gutschrift: 'Gutschrift', kassenbon: 'Kassenbon', sonstiges: 'Sonstiges' };
const MIME = /^(application\/pdf|image\/(jpeg|png|webp))$/;
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const geld = (n, w = 'EUR') => (n == null ? '–' : new Intl.NumberFormat('de-DE', { style: 'currency', currency: w || 'EUR' }).format(n));
const monatName = (m) => new Date(m + '-15T12:00:00Z').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monatPlus = (m, n) => { const d = new Date(m + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const START = '2026-10';
const heute = () => new Date().toISOString().slice(0, 7);

let sb;
let daten = { bew: [], belege: [], zu: [], konten: [], stand: null };
let geladen = false;
const ui = {
  firma: localStorage.getItem('biyon.bh.firma') || 'biyon',
  monat: localStorage.getItem('biyon.bh.monat') || heute(),
  liste: localStorage.getItem('biyon.bh.liste') || 'fehlt',
  richtung: 'alle',
};
if (!FIRMA[ui.firma]) ui.firma = 'biyon';
if (ui.monat < START || ui.monat > heute()) ui.monat = heute();
const merke = () => { localStorage.setItem('biyon.bh.firma', ui.firma); localStorage.setItem('biyon.bh.monat', ui.monat); localStorage.setItem('biyon.bh.liste', ui.liste); };

export function initBuchhaltung(client) {
  sb = client;
  const view = $('#view-buchhaltung');
  if (!view) return;
  view.addEventListener('click', klick);
  view.addEventListener('change', (e) => { if (e.target.id === 'bh-datei') { hochladen([...e.target.files]); e.target.value = ''; } });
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
  const [bew, bel, zu, ko, st] = await Promise.all([
    sb.from('bh_bewegungen').select('id,konto_id,firma,gebucht_am,betrag,waehrung,gegenpartei,text,status,notiz').order('gebucht_am', { ascending: false }).limit(5000),
    sb.from('bh_belege').select('id,firma,typ,aussteller,empfaenger,rechnungsnr,datum,netto,steuer,brutto,waehrung,quelle,datei_pfad,datei_name,mime,sha256,status,fehler,dublette_von,sicherheit,erstellt_am').order('erstellt_am', { ascending: false }).limit(5000),
    sb.from('bh_zuordnungen').select('id,beleg_id,bewegung_id,art,grund,sicherheit,erstellt_von,erstellt_am').limit(10000),
    sb.from('bh_konten').select('id,firma,art,name,iban_ende'),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'buchhaltung').maybeSingle(),
  ]);
  const fehler = bew.error || bel.error || zu.error || ko.error;
  if (fehler) { $('#bh-main').innerHTML = `<div class="note">${icon('info')}<span>Die Buchhaltung konnte nicht geladen werden: ${esc(fehler.message)}</span></div>`; return; }
  daten = { bew: bew.data, belege: bel.data, zu: zu.data, konten: ko.data, stand: st.data || null };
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
  return { zuBew, zuBel, meine, erledigt, fehlt, vorschlaege, ohneZahlung, ohneFirma, inArbeit, kaputt };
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

  $('#bh-main').innerHTML = `
    <div class="bh-leiste">
      <div class="seg bh-firma" role="group" aria-label="Firma">${FIRMEN.map(([k, l]) => `<button type="button" data-firma="${k}" aria-pressed="${k === ui.firma}">${l}</button>`).join('')}</div>
      <div class="bh-monat">
        <button type="button" class="btn ghost icon sm" data-monat="-1" aria-label="Vorheriger Monat"${ui.monat <= START ? ' disabled' : ''}>${icon('left')}</button>
        <button type="button" class="btn ghost bh-monat-wahl" data-bh="monatwahl" aria-haspopup="dialog" aria-label="Monat wählen, gewählt ${monatName(ui.monat)}">${icon('cal')}<span>${monatName(ui.monat)}</span></button>
        <button type="button" class="btn ghost icon sm" data-monat="1" aria-label="Nächster Monat"${ui.monat >= heute() ? ' disabled' : ''}>${icon('right')}</button>
      </div>
    </div>
    ${hinweise(a)}
    <div class="bh-kpis">
      <div><span>Ausgaben</span><b class="num">${eur.format(Math.abs(raus))}</b></div>
      <div><span>Einnahmen</span><b class="num">${eur.format(rein)}</b></div>
      <div><span>Bewegungen mit Beleg</span><b class="num">${fertig == null ? '–' : fertig + ' %'}</b><i class="bh-balken"><i style="width:${fertig || 0}%"></i></i></div>
    </div>
    <nav class="gruppennav bh-tabs" aria-label="Listen">${LISTEN.map(([k, l]) => `<button type="button" data-liste="${k}" aria-pressed="${k === ui.liste}">${l}<span class="cnt">${n[k]}</span></button>`).join('')}</nav>
    <section class="panel bh-panel">${liste(a)}</section>`;
}

function hinweise(a) {
  const teile = [];
  if (a.inArbeit.length) teile.push(`<div class="note bh-note">${icon('clock')}<span>${a.inArbeit.length} ${a.inArbeit.length === 1 ? 'Beleg wird' : 'Belege werden'} gerade gelesen.</span></div>`);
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
const kontoName = (id) => { const k = daten.konten.find((x) => x.id === id); return k ? `${k.art === 'paypal' ? 'PayPal' : k.art === 'kreditkarte' ? 'Kreditkarte' : 'Sparkasse'} …${(k.iban_ende || '').slice(-3)}` : ''; };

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
    <b class="num bh-b ${b.typ === 'gutschrift' ? 'plus' : ''}">${b.brutto == null ? '–' : geld(b.brutto, b.waehrung)}</b>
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
  if (b.id === 'bh-sync') { abgleichen(b); return; }
  if (d.firma) { ui.firma = d.firma; merke(); render(); return; }
  if (d.monat) { ui.monat = monatPlus(ui.monat, Number(d.monat)); merke(); render(); return; }
  if (d.liste) { ui.liste = d.liste; merke(); render(); return; }
  if (d.richtung) { ui.richtung = d.richtung; render(); return; }
  if (d.bh === 'monatwahl') { monatWahl(b); return; }
  if (d.bh === 'beleg') { oeffneBeleg(d.id); return; }
  if (d.bh === 'zuordnen') { zuordnenMenue(b, d.id); return; }
  if (d.bh === 'mehr') { mehrMenue(b, d.id); return; }
  if (d.bh === 'loesen') { loesen(d.id); return; }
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
  toast(teile.join(', '));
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
    .filter((x) => !vergeben.has(x.id) && !x.dublette_von && (!x.firma || x.firma === b.firma) && (b.betrag < 0 ? x.typ !== 'gutschrift' : x.typ === 'gutschrift' || x.typ === 'sonstiges'))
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
    <button type="button" class="opt" data-v="notiz">${b.notiz ? 'Notiz ändern …' : 'Notiz …'}</button>
    <hr><button type="button" class="opt" data-v="firma">Gehört zu ${esc(andere[1])}</button></div>`, async (v) => {
    if (!v) return;
    closePop();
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
    if (daten.belege.some((b) => b.sha256 === hash)) { doppelt++; continue; }
    const endung = typ === 'application/pdf' ? 'pdf' : typ.split('/')[1].replace('jpeg', 'jpg');
    const pfad = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${endung}`;
    const up = await sb.storage.from('belege').upload(pfad, f, { contentType: typ, upsert: false });
    if (up.error) { toast(`„${f.name}“ ließ sich nicht hochladen: ${up.error.message}`); continue; }
    const { data, error } = await sb.from('bh_belege').insert({ quelle: 'upload', datei_pfad: pfad, datei_name: f.name.slice(0, 200), mime: typ, groesse: f.size, sha256: hash, erstellt_von: zugang().email }).select('*').single();
    if (error) { toast(/duplicate|unique/i.test(error.message) ? `„${f.name}“ ist schon da.` : `„${f.name}“ ließ sich nicht speichern: ${error.message}`); continue; }
    daten.belege.unshift(data); neu.push(data);
  }
  const hinweis = [doppelt && `${doppelt} schon vorhanden`, falsch && `${falsch} nicht als PDF, JPG, PNG oder WebP`, gross && `${gross} größer als 20 MB`].filter(Boolean).join(', ');
  if (!neu.length) { if (hinweis) toast('Nichts hochgeladen: ' + hinweis); return; }
  toast(`${neu.length} ${neu.length === 1 ? 'Beleg' : 'Belege'} hochgeladen, ${neu.length === 1 ? 'wird' : 'werden'} gelesen …${hinweis ? ' (' + hinweis + ')' : ''}`);
  render();
  // nacheinander auslesen, damit der Abgleich jedes Mal den neuesten Stand sieht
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
    <div class="bh-dlg-fuss"><button type="button" class="btn ghost" data-dlg="neu">Neu auslesen</button><span class="spacer"></span><button type="button" class="btn" data-dlg="zu">Abbrechen</button><button type="button" class="btn primary" data-dlg="speichern">Speichern</button></div>
  </form>`;
  dlg.showModal();
  const { data } = await sb.storage.from('belege').createSignedUrl(b.datei_pfad, 600);
  const v = dlg.querySelector('.bh-vorschau');
  if (!v || offen !== b) return;
  if (!data?.signedUrl) { v.innerHTML = '<div class="empty">Vorschau nicht verfügbar.</div>'; return; }
  v.innerHTML = b.mime === 'application/pdf'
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
