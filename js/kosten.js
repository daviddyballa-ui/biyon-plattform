// Kosten: was die Dienste hinter der Plattform kosten. Nur für Admins sichtbar; die Datenbank prüft das zusätzlich.
// Apify liest die Edge Function kosten-sync aus, Claude wird bei jedem Aufruf mitgezählt, alles andere trägt das Team ein.
import { esc, icon, $, dmy, dm, berlinDay, berlinTime, today, addDays, diffDays, toast, popover, closePop } from './util.js';

const CLAUDE_SEIT = '2026-12-21'; // seitdem schreiben die Funktionen jeden Claude-Aufruf mit
// Apify-Programm → wofür die Plattform es benutzt
const ZWECK = {
  'clockworks/tiktok-scraper': 'TikTok-Trends',
  'apidojo/twitter-scraper-lite': 'X-Trends',
  'igview-owner/threads-search-scraper': 'Threads-Trends',
  'tubetext/instagram-reels-transcript': 'Reel-Transkripte',
  'tubetext/video-breakdown-ai': 'Video-Analysen',
  'johnvc/Google-Flights-Data-Scraper-Flight-and-Price-Search': 'Flugsuche für die Tour',
};
const geld = (n, w = 'EUR') => new Intl.NumberFormat('de-DE', { style: 'currency', currency: w }).format(n);
const RHYTHMUS = { monat: 'im Monat', jahr: 'im Jahr' };

let sb, posten = [], apifyTage = [], ki = [], stand = {}, zuletzt = null;

export function initKosten(client) {
  sb = client;
  $('#view-kosten').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kosten]');
    if (b) bearbeiten(b, posten.find((p) => p.id === b.dataset.kosten));
    else if (e.target.closest('#kosten-neu')) bearbeiten(e.target.closest('#kosten-neu'), null);
    else if (e.target.closest('#kosten-sync')) abrufen(e.target.closest('#kosten-sync'));
  });
}

export async function loadKosten(quiet) {
  if (!quiet) $('#kosten-body').innerHTML = '<div class="empty">Lade …</div>';
  const [p, a, k, s, l] = await Promise.all([
    sb.from('kosten_posten').select('*').order('position'),
    sb.from('kosten_apify').select('*').gte('datum', addDays(today(), -62)),
    sb.from('ki_nutzung').select('zeit,zweck,usd').gte('zeit', addDays(today(), -30) + 'T00:00:00Z').limit(5000),
    sb.from('kosten_stand').select('*'),
    sb.from('plattform_sync').select('letzter_lauf').eq('quelle', 'kosten').maybeSingle(),
  ]);
  const fehler = [p, a, k, s].find((r) => r.error)?.error;
  if (fehler) { $('#kosten-body').innerHTML = `<div class="note">${icon('info')}<span>Die Kosten konnten nicht geladen werden: ${esc(fehler.message)}</span></div>`; return; }
  posten = p.data; apifyTage = a.data; ki = k.data; zuletzt = l.data?.letzter_lauf || null;
  stand = Object.fromEntries(s.data.map((x) => [x.quelle, x.daten]));
  render();
}

/** Dollar in Euro zum Tageskurs der EZB. Ohne Kurs gibt es keinen Euro-Betrag. */
const inEuro = (n, w) => (w === 'EUR' ? n : stand.kurs?.usd_je_eur ? n / stand.kurs.usd_je_eur : null);
const claudeUsd = () => ki.reduce((s, x) => s + Number(x.usd), 0);

/** Preis eines Dienstes: { roh, w, text, euro } je Monat, oder null, wenn noch kein Preis bekannt ist. */
function preis(p) {
  if (p.automatisch === 'apify') {
    const a = stand.apify; if (a?.grundpreis == null) return null;
    const mehr = Math.max(0, (a.verbrauch || 0) - (a.guthaben || 0)), n = a.grundpreis + mehr;
    return { euro: inEuro(n, 'USD'), text: `${geld(a.grundpreis, 'USD')} Tarif${mehr ? ` + ${geld(mehr, 'USD')} Verbrauch` : ''}` };
  }
  if (p.automatisch === 'claude') return { euro: inEuro(claudeUsd(), 'USD'), text: `${geld(claudeUsd(), 'USD')} ${addDays(today(), -30) < CLAUDE_SEIT ? 'seit ' + dm(CLAUDE_SEIT) : 'in 30 Tagen'}` };
  if (p.betrag == null) return null;
  const n = Number(p.betrag), e = inEuro(n, p.waehrung);
  return { euro: e == null ? null : p.rhythmus === 'jahr' ? e / 12 : e, text: n === 0 ? 'kostenlos' : p.waehrung === 'EUR' && p.rhythmus === 'monat' ? '' : `${geld(n, p.waehrung)} ${RHYTHMUS[p.rhythmus]}` };
}

function kpi(titel, wert, dazu) { return `<div class="kpi"><div class="kpi-l">${titel}</div><div class="kpi-v">${wert}</div><div class="kpi-d">${dazu}</div></div>`; }

function zeile(p) {
  const x = preis(p);
  return `<tr>
    <td><b>${esc(p.name)}</b>${p.automatisch ? '<span class="tag kosten-auto">automatisch</span>' : ''}${p.wofuer ? `<div class="t-sub">${esc(p.wofuer)}</div>` : ''}</td>
    <td class="n">${x ? `<b>${x.euro == null ? '–' : geld(x.euro)}</b>${x.text ? `<div class="t-sub">${x.text}</div>` : ''}` : p.automatisch ? '<span class="muted">noch nicht abgerufen</span>' : `<button type="button" class="btn sm" data-kosten="${esc(p.id)}" aria-haspopup="dialog">Preis eintragen</button>`}</td>
    <td class="kosten-akt">${p.automatisch || !x ? '' : `<button type="button" class="btn ghost icon sm" data-kosten="${esc(p.id)}" aria-haspopup="dialog" aria-label="${esc(p.name)} bearbeiten" title="Bearbeiten">${icon('dots')}</button>`}</td></tr>`;
}

function zweckTabelle(liste, kopf) {
  const max = Math.max(...liste.map((x) => x.usd), 0.0001);
  return `<table class="t kosten-z"><thead><tr><th>Wofür</th><th class="n">${kopf}</th><th class="n">Kosten</th></tr></thead><tbody>${liste.map((x) => `<tr>
    <td>${esc(x.name)}<div class="kosten-balken" aria-hidden="true"><i style="--w:${(x.usd / max).toFixed(3)}"></i></div></td><td class="n">${x.anzahl}</td><td class="n">${geld(x.usd, 'USD')}</td></tr>`).join('')}</tbody></table>`;
}
function gruppiert(zeilen, name, anzahl) {
  const m = new Map();
  for (const z of zeilen) { const n = name(z), g = m.get(n) || { name: n, anzahl: 0, usd: 0 }; g.anzahl += anzahl(z); g.usd += Number(z.usd); m.set(n, g); }
  return [...m.values()].sort((a, b) => b.usd - a.usd);
}

function apifyPanel() {
  const a = stand.apify;
  if (!a) return `<section class="panel"><div class="panel-h"><h2>Apify</h2></div><div class="empty">Noch nichts abgerufen. Klicke oben auf „Aktualisieren“.</div></section>`;
  // Zeitraum in UTC lesen: Apify rechnet von Mitternacht bis Mitternacht UTC ab
  const von = a.von?.slice(0, 10), bis = a.bis?.slice(0, 10);
  const liste = gruppiert(apifyTage.filter((x) => !von || x.datum >= von), (x) => ZWECK[x.programm] || x.programm, (x) => x.laeufe);
  const v = a.verbrauch || 0, grenze = a.limit || a.guthaben || 0, teil = grenze ? Math.min(1, v / grenze) : 0;
  const tage = von ? diffDays(von, today()) + 1 : 0, alle = von && bis ? diffDays(von, bis) + 1 : 0;
  const schaetzung = tage >= 7 && alle ? (v / tage) * alle : null; // vorher zu ungenau
  return `<section class="panel"><div class="panel-h"><h2>Apify</h2><span class="sub">${von && bis ? `${dm(von)} bis ${dmy(bis)}` : ''}</span></div>
    <div class="panel-b">
      <p class="kosten-stand"><b>${geld(v, 'USD')}</b> von ${geld(grenze, 'USD')} verbraucht</p>
      <div class="kosten-meter${teil >= 0.8 ? ' voll' : ''}" role="meter" aria-label="Apify-Verbrauch" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(teil * 100)}"><i style="--w:${teil.toFixed(3)}"></i></div>
      <p class="kosten-info">${schaetzung ? `Bei gleichem Tempo sind es am Ende etwa ${geld(schaetzung, 'USD')}. ` : ''}${grenze > (a.guthaben || 0) ? `${geld(a.guthaben || 0, 'USD')} sind im Tarif enthalten, danach kostet der Verbrauch extra, höchstens bis ${geld(grenze, 'USD')}.` : 'So viel ist im Tarif enthalten. Ist es aufgebraucht, pausieren Trends, Transkripte und Flugsuche bis zum nächsten Zeitraum. Extra kostet es nichts.'}</p>
      ${liste.length ? zweckTabelle(liste, 'Abrufe') : ''}
    </div></section>`;
}
function claudePanel() {
  const liste = gruppiert(ki, (x) => x.zweck, () => 1);
  return `<section class="panel"><div class="panel-h"><h2>Claude</h2><span class="sub">letzte 30 Tage</span></div><div class="panel-b">
    ${liste.length ? zweckTabelle(liste, 'Aufrufe') : `<p class="kosten-info">Seit ${dmy(CLAUDE_SEIT)} zählt die Plattform jeden Aufruf mit. Bisher war noch keiner dabei.</p>`}
    <p class="kosten-info">Berechnet aus der Textmenge und dem Listenpreis. Was vor dem ${dmy(CLAUDE_SEIT)} angefallen ist, steht nur auf der Rechnung von Anthropic.</p></div></section>`;
}

function render() {
  const preise = posten.map(preis), summe = preise.reduce((s, x) => s + (x?.euro || 0), 0), fehlt = preise.filter((x) => x?.euro == null).length;
  const ohne = fehlt ? `ohne ${fehlt} ${fehlt === 1 ? 'Dienst, dessen' : 'Dienste, deren'} Preis noch fehlt` : 'alle Dienste zusammen';
  const a = stand.apify, k = stand.kurs;
  $('#kosten-body').innerHTML = `
    <div class="kpis vier kosten-kpis">
      ${kpi('Im Monat', geld(summe), ohne)}
      ${kpi('Im Jahr', geld(summe * 12), 'Monat mal zwölf')}
      ${kpi('Apify verbraucht', a ? `${geld(a.verbrauch || 0, 'USD')}` : '–', a ? `von ${geld(a.limit || a.guthaben || 0, 'USD')} im Zeitraum` : 'noch nicht abgerufen')}
      ${kpi('Claude', geld(claudeUsd(), 'USD'), addDays(today(), -30) < CLAUDE_SEIT ? `seit ${dmy(CLAUDE_SEIT)}` : 'letzte 30 Tage')}
    </div>
    <section class="panel"><div class="tbl-wrap"><table class="t kosten-t"><thead><tr><th>Dienst</th><th class="n">Im Monat</th><th><span class="sr">Bearbeiten</span></th></tr></thead><tbody>${posten.map(zeile).join('')}</tbody></table></div></section>
    <div class="grid2 kosten-zwei">${apifyPanel()}${claudePanel()}</div>
    <p class="kosten-info kosten-fuss">${k ? `Dollar umgerechnet zum EZB-Kurs vom ${dmy(k.datum)}: 1 € = ${String(k.usd_je_eur).replace('.', ',')} $. ` : ''}Preise ohne Umsatzsteuer.${zuletzt ? ` Apify zuletzt abgerufen am ${dm(berlinDay(zuletzt))} um ${berlinTime(zuletzt)} Uhr.` : ''}</p>`;
}

async function abrufen(b) {
  b.disabled = true;
  const { data, error } = await sb.functions.invoke('kosten-sync', { body: {} });
  b.disabled = false;
  if (error || !data?.ok) { toast('Abruf fehlgeschlagen: ' + (data?.reason || error?.message || 'unbekannt')); return; }
  await loadKosten(true); toast('Kosten sind aktuell');
}

function bearbeiten(anker, p) {
  const o = (v, t, w) => `<option value="${v}"${v === w ? ' selected' : ''}>${t}</option>`;
  const pop = popover(anker, `<h4>${p ? esc(p.name) : 'Dienst hinzufügen'}</h4>
    <form class="op-edit-f" novalidate>
      ${p ? '' : '<label><span>Name</span><input class="input" name="name" maxlength="80" autocomplete="off"></label>'}
      <div class="two"><label><span>Preis ohne Umsatzsteuer</span><input class="input" name="betrag" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${p?.betrag == null ? '' : Number(p.betrag).toFixed(2).replace('.', ',')}"></label>
        <label><span>Währung</span><select class="select" name="waehrung">${o('EUR', 'Euro', p?.waehrung)}${o('USD', 'Dollar', p?.waehrung)}</select></label></div>
      <label><span>Abrechnung</span><select class="select" name="rhythmus">${o('monat', 'monatlich', p?.rhythmus)}${o('jahr', 'jährlich', p?.rhythmus)}</select></label>
      <label><span>Wofür</span><input class="input" name="wofuer" maxlength="200" autocomplete="off" value="${esc(p?.wofuer || '')}"></label>
      <p class="saved err" role="alert" hidden></p>
      <div class="row">${p ? '<button type="button" class="btn ghost op-del" data-v="del">Löschen</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-v="cancel">Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div>
    </form>`, (v) => { if (v === 'cancel') closePop(); if (v === 'del') loeschen(p); });
  if (!pop) return;
  const f = pop.querySelector('form'), msg = pop.querySelector('.saved');
  f.elements[p ? 'betrag' : 'name'].focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fehler = (t, feld) => { msg.textContent = t; msg.hidden = false; feld?.focus(); };
    const roh = f.elements.betrag.value.replace(/[\s€$]/g, ''), betrag = roh === '' ? null : Number(roh.includes(',') ? roh.replace(/\./g, '').replace(',', '.') : roh);
    const neu = { betrag, waehrung: f.elements.waehrung.value, rhythmus: f.elements.rhythmus.value, wofuer: f.elements.wofuer.value.trim() || null };
    if (!p) { neu.name = f.elements.name.value.trim(); neu.position = Math.max(0, ...posten.map((x) => x.position)) + 1; if (!neu.name) return fehler('Bitte einen Namen eingeben.', f.elements.name); }
    if (betrag != null && !(betrag >= 0 && Number.isFinite(betrag))) return fehler('Bitte einen Betrag wie 29,90 eingeben.', f.elements.betrag);
    const btn = f.querySelector('[type="submit"]'); btn.disabled = true;
    const { data, error } = p ? await sb.from('kosten_posten').update(neu).eq('id', p.id).select().single() : await sb.from('kosten_posten').insert(neu).select().single();
    if (error) { btn.disabled = false; return fehler('Speichern fehlgeschlagen: ' + error.message); }
    if (p) Object.assign(p, data); else posten.push(data);
    closePop(); render(); toast(`„${data.name}“ gespeichert`);
  });
}

async function loeschen(p) {
  closePop();
  const { error } = await sb.from('kosten_posten').delete().eq('id', p.id);
  if (error) { toast('Löschen fehlgeschlagen: ' + error.message); return; }
  posten = posten.filter((x) => x !== p); render();
  toast(`„${p.name}“ gelöscht`, { label: 'Rückgängig', run: async () => {
    const { data, error: e2 } = await sb.from('kosten_posten').insert({ ...p }).select().single();
    if (e2) { toast('Wiederherstellen fehlgeschlagen: ' + e2.message); return; }
    posten.push(data); posten.sort((x, y) => x.position - y.position); render();
  } });
}
