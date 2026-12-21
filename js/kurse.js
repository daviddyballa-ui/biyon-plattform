// Online-Kurse: Verkäufe aus Digistore24 („In 30 Tagen zu mehr Lebensfreude“, „Klick im Kopf“) in einem wählbaren Zeitraum.
import { today, addDays, diffDays, dmy, dm, nf, nf2, esc, icon, $ } from './util.js';
import { saeulenDiagramm } from './diagramm.js';
import { ladeKurs7, kurs7Html } from './kurs7.js';

let sb;
const KURSE = [['lebensfreude', 'In 30 Tagen zu mehr Lebensfreude'], ['klick', 'Klick im Kopf']];
const FARBE = { lebensfreude: '#a8436a', klick: '#e09a5f' };
const PRESETS = [['7', '7 Tage'], ['30', '30 Tage'], ['90', '90 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Letztes Jahr'], ['custom', 'Zeitraum']];
const LS = 'biyon.kurse';
const S = Object.assign({ preset: '30', from: addDays(today(), -29), to: today() }, JSON.parse(localStorage.getItem(LS) || '{}'));
const save = () => localStorage.setItem(LS, JSON.stringify(S));
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
let rows = [], vorher = [], sync = null, laedt = 0, werbung = [], werbungVorher = [], werbSync = null, k7 = null;

function bereich() {
  const t = today(), y = t.slice(0, 4);
  if (S.preset === 'jahr') return [`${y}-01-01`, t];
  if (S.preset === 'vorjahr') return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  if (S.preset === 'custom') return [S.from, S.to];
  return [addDays(t, -(Number(S.preset) - 1)), t];
}

export function initKurse(client) {
  sb = client;
  $('#kurse-body').addEventListener('click', (e) => {
    const p = e.target.closest('[data-kp]'); if (!p) return;
    if (p.dataset.kp === 'custom') { const [f, t] = bereich(); S.from = f; S.to = t; }
    S.preset = p.dataset.kp;
    save(); loadKurse();
  });
  $('#kurse-body').addEventListener('change', (e) => {
    if (e.target.id === 'k-von' && e.target.value) { S.preset = 'custom'; S.from = e.target.value; if (S.from > S.to) S.to = S.from; }
    else if (e.target.id === 'k-bis' && e.target.value) { S.preset = 'custom'; S.to = e.target.value; if (S.to < S.from) S.from = S.to; }
    else return;
    save(); loadKurse();
  });
}

async function alle(von, bis) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('kurs_verkaeufe').select('id,kurs,gekauft_am,gesamt,betrag,raten,abrechnung,storniert,gutschein,partner')
      .gte('gekauft_am', `${von}T00:00:00+01:00`).lte('gekauft_am', `${bis}T23:59:59+01:00`).order('gekauft_am').range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

/** Werbeausgaben pro Tag für die Kurse (Meta, über werbung-sync). */
async function werbeTage(von, bis) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('werbung_tage').select('datum,bereich,kampagne,ausgaben').in('bereich', ['lebensfreude', 'klick', 'kurs_leads'])
      .gte('datum', von).lte('datum', bis).order('datum').range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

export async function loadKurse() {
  const n = ++laedt;
  const [von, bis] = bereich();
  const tage = diffDays(von, bis) + 1;
  if (!$('#kurse-body').innerHTML) $('#kurse-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  try {
    const [a, b, c, w, wv, ws, k] = await Promise.all([alle(von, bis), alle(addDays(von, -tage), addDays(von, -1)), sb.from('plattform_sync').select('*').eq('quelle', 'digistore24').maybeSingle(),
      werbeTage(von, bis), werbeTage(addDays(von, -tage), addDays(von, -1)), sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'werbung').maybeSingle(), ladeKurs7(sb).catch(() => null)]);
    if (n !== laedt) return;
    rows = a; vorher = b; sync = c.data; werbung = w; werbungVorher = wv; werbSync = ws.data; k7 = k;
    render(von, bis, tage);
  } catch (e) { $('#kurse-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(e.message)}</span></div>`; }
}

function render(von, bis, tage) {
  const gueltig = (r) => !r.storniert;
  const proKurs = (liste, k) => liste.filter((r) => r.kurs === k && gueltig(r));
  const delta = (jetzt, vor) => !vor ? '' : `<span class="${jetzt >= vor ? 'up' : 'down'}">${jetzt >= vor ? '▲' : '▼'} ${Math.abs(Math.round(((jetzt - vor) / vor) * 100))} %</span> ggü. ${tage} Tagen davor`;
  const leer = !rows.length && !vorher.length;
  const hinweis = !sync ? 'Digistore24 ist noch nicht verbunden.' : /Kein Digistore24|Fehler/.test(sync.info || '') ? sync.info : `Letzter Abgleich ${new Date(sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}: ${sync.info}`;

  const kosten = (liste, ks) => liste.filter((w) => ks.includes(w.bereich)).reduce((s, w) => s + Number(w.ausgaben), 0);
  const werbeZeilen = (ausg, ausgVor, umsatz, verkauft) => `<div class="kurs-zeilen kurs-werbung"><span>Werbekosten <b>${ausg ? eur.format(ausg) : '–'}</b>${ausgVor && ausg ? ` <em class="${ausg <= ausgVor ? 'up' : 'down'}">${ausg >= ausgVor ? '▲' : '▼'} ${Math.abs(Math.round(((ausg - ausgVor) / ausgVor) * 100))} %</em>` : ''}</span><span>pro Verkauf <b>${ausg && verkauft ? eur.format(ausg / verkauft) : '–'}</b></span><span>Umsatz je 1 € Werbung <b>${ausg ? nf2.format(umsatz / ausg) + ' €' : '–'}</b></span></div>`;
  const karten = KURSE.map(([k, name]) => {
    const j = proKurs(rows, k), v = proKurs(vorher, k);
    const umsatz = j.reduce((s, r) => s + Number(r.gesamt), 0);
    const raten = j.filter((r) => r.abrechnung === 'installment').length;
    const erst = rows.filter((r) => r.kurs === k && r.storniert).length;
    return `<div class="kpi kurs-kpi" style="--k:${FARBE[k]}"><div class="kpi-l"><span>${esc(name)}</span></div>
      <div class="kpi-v">${nf.format(j.length)} <small>verkauft</small></div>
      <div class="kpi-d">${delta(j.length, v.length) || '&nbsp;'}</div>
      <div class="kurs-zeilen"><span>Umsatz brutto <b>${eur.format(umsatz)}</b></span><span>davon Ratenzahlung <b>${nf.format(raten)}</b></span><span>Erstattet <b>${nf.format(erst)}</b></span></div>
      ${werbeZeilen(kosten(werbung, [k]), kosten(werbungVorher, [k]), umsatz, j.length)}</div>`;
  }).join('');

  // Verkäufe pro Tag oder Woche
  const woche = tage > 62;
  const schritt = woche ? 7 : 1;
  const eimer = [];
  for (let d = von; d <= bis; d = addDays(d, schritt)) eimer.push(d);
  const idx = (iso) => Math.floor(diffDays(von, berlinTag(iso)) / schritt);
  const z = eimer.map(() => ({ lebensfreude: 0, klick: 0 }));
  rows.filter(gueltig).forEach((r) => { const i = idx(r.gekauft_am); if (z[i]) z[i][r.kurs]++; });
  const max = Math.max(1, ...z.map((x) => x.lebensfreude + x.klick));
  const diagramm = {
    label: `Verkäufe pro ${woche ? 'Woche' : 'Tag'}`, durchschnitt: true, einheit: 'Verkäufe',
    punkte: z.map((x, i) => ({ d: eimer[i], werte: { klick: x.klick, lebensfreude: x.lebensfreude } })),
    reihen: [{ k: 'klick', name: 'Klick im Kopf', farbe: FARBE.klick }, { k: 'lebensfreude', name: 'Lebensfreude', farbe: FARBE.lebensfreude }],
    achse: (d) => dm(d),
    titel: (p, s) => `<b>${woche ? 'Woche ab ' : ''}${dmy(p.d)}</b><br>${p.werte.lebensfreude} Lebensfreude<br>${p.werte.klick} Klick im Kopf<br>${s} gesamt`,
  };

  $('#kurse-body').innerHTML = `<div data-sub="Verkäufe">
    <div class="board-bar">
      <div class="seg" role="group" aria-label="Zeitraum">${PRESETS.map(([k, l]) => `<button type="button" data-kp="${k}" aria-pressed="${S.preset === k}">${l}</button>`).join('')}</div>
      <label class="k-datum">von <input class="input" type="date" id="k-von" value="${von}"></label>
      <label class="k-datum">bis <input class="input" type="date" id="k-bis" value="${bis}"></label>
    </div>
    ${leer ? `<div class="note">${icon('info')}<span>${esc(hinweis)} Sobald der Schlüssel als Secret DIGISTORE24_API_KEY hinterlegt ist, kommen die Verkäufe stündlich herein.</span></div>` : ''}
    <div class="kpis kurse-kpis">${karten}
      <div class="kpi"><div class="kpi-l"><span>Beide Kurse</span></div><div class="kpi-v">${nf.format(rows.filter(gueltig).length)} <small>verkauft</small></div>
      <div class="kpi-d">${delta(rows.filter(gueltig).length, vorher.filter(gueltig).length) || '&nbsp;'}</div>
      <div class="kurs-zeilen"><span>Umsatz brutto <b>${eur.format(rows.filter(gueltig).reduce((s, r) => s + Number(r.gesamt), 0))}</b></span><span>mit Gutschein <b>${nf.format(rows.filter((r) => gueltig(r) && r.gutschein).length)}</b></span><span>über Partner <b>${nf.format(rows.filter((r) => gueltig(r) && r.partner).length)}</b></span></div>
      ${werbeZeilen(kosten(werbung, ['lebensfreude', 'klick', 'kurs_leads']), kosten(werbungVorher, ['lebensfreude', 'klick', 'kurs_leads']), rows.filter(gueltig).reduce((s, r) => s + Number(r.gesamt), 0), rows.filter(gueltig).length)}</div>
    </div>
    ${werbePanel()}
    <section class="panel"><div class="panel-h"><h2>Verkäufe pro ${woche ? 'Woche' : 'Tag'}</h2><span class="chart-leg">${KURSE.map(([k, n]) => `<span><i style="background:${FARBE[k]}"></i>${esc(n)}</span>`).join('')}<span><i class="strich"></i>Ø <b data-avg></b></span></span></div>
      <div class="panel-b"><div class="chart" id="k-chart"></div></div></section>
    <p class="tour-hinweis">${esc(hinweis.replace(/\.?$/, '.'))} Erstattete Bestellungen zählen nicht als verkauft. Umsatz brutto ist der Bestellwert inklusive aller Raten. Werbekosten sind die Meta-Ausgaben der Kurs-Kampagnen im gewählten Zeitraum; „Beide Kurse“ enthält auch die Kampagne „7 Tage ohne negative Gedanken“.${werbSync ? ` Werbedaten Stand ${new Date(werbSync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p></div>
    ${kurs7Html(k7)}`;
  if ($('#k-chart')) saeulenDiagramm($('#k-chart'), diagramm);
}

/** Werbekosten je Kampagne im Zeitraum. */
function werbePanel() {
  if (!werbung.length) return '';
  const je = new Map();
  for (const w of werbung) je.set(w.kampagne, { bereich: w.bereich, summe: (je.get(w.kampagne)?.summe || 0) + Number(w.ausgaben) });
  const NAME = { lebensfreude: 'Lebensfreude', klick: 'Klick im Kopf', kurs_leads: 'Anmeldungen (7-Tage-Kurs)' };
  const liste = [...je].sort((a, b) => b[1].summe - a[1].summe);
  return `<section class="panel" style="margin-bottom:12px"><div class="panel-h"><h2>Werbekampagnen im Zeitraum</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Kampagne</th><th>Kurs</th><th class="num">Ausgaben</th></tr></thead><tbody>
    ${liste.map(([n, x]) => `<tr><td>${esc(n)}</td><td>${NAME[x.bereich] || ''}</td><td class="num">${eur.format(x.summe)}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function berlinTag(iso) { return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); }
