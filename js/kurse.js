// Online-Kurse: Verkäufe aus Digistore24 („In 30 Tagen zu mehr Lebensfreude“, „Klick im Kopf“) in einem wählbaren Zeitraum.
import { today, addDays, diffDays, dmy, nf, esc, icon, $ } from './util.js';

let sb;
const KURSE = [['lebensfreude', 'In 30 Tagen zu mehr Lebensfreude'], ['klick', 'Klick im Kopf']];
const FARBE = { lebensfreude: '#56112a', klick: '#d98a3a' };
const PRESETS = [['7', '7 Tage'], ['30', '30 Tage'], ['90', '90 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Letztes Jahr'], ['custom', 'Zeitraum']];
const LS = 'biyon.kurse';
const S = Object.assign({ preset: '30', from: addDays(today(), -29), to: today() }, JSON.parse(localStorage.getItem(LS) || '{}'));
const save = () => localStorage.setItem(LS, JSON.stringify(S));
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
let rows = [], vorher = [], sync = null, laedt = 0;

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

export async function loadKurse() {
  const n = ++laedt;
  const [von, bis] = bereich();
  const tage = diffDays(von, bis) + 1;
  if (!$('#kurse-body').innerHTML) $('#kurse-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  try {
    const [a, b, c] = await Promise.all([alle(von, bis), alle(addDays(von, -tage), addDays(von, -1)), sb.from('plattform_sync').select('*').eq('quelle', 'digistore24').maybeSingle()]);
    if (n !== laedt) return;
    rows = a; vorher = b; sync = c.data;
    render(von, bis, tage);
  } catch (e) { $('#kurse-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(e.message)}</span></div>`; }
}

function render(von, bis, tage) {
  const gueltig = (r) => !r.storniert;
  const proKurs = (liste, k) => liste.filter((r) => r.kurs === k && gueltig(r));
  const delta = (jetzt, vor) => !vor ? '' : `<span class="${jetzt >= vor ? 'up' : 'down'}">${jetzt >= vor ? '▲' : '▼'} ${Math.abs(Math.round(((jetzt - vor) / vor) * 100))} %</span> ggü. ${tage} Tagen davor`;
  const leer = !rows.length && !vorher.length;
  const hinweis = !sync ? 'Digistore24 ist noch nicht verbunden.' : /Kein Digistore24|Fehler/.test(sync.info || '') ? sync.info : `Letzter Abgleich ${new Date(sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}: ${sync.info}`;

  const karten = KURSE.map(([k, name]) => {
    const j = proKurs(rows, k), v = proKurs(vorher, k);
    const umsatz = j.reduce((s, r) => s + Number(r.gesamt), 0);
    const raten = j.filter((r) => r.abrechnung === 'installment').length;
    const erst = rows.filter((r) => r.kurs === k && r.storniert).length;
    return `<div class="kpi kurs-kpi" style="--k:${FARBE[k]}"><div class="kpi-l"><span>${esc(name)}</span></div>
      <div class="kpi-v">${nf.format(j.length)} <small>verkauft</small></div>
      <div class="kpi-d">${delta(j.length, v.length) || '&nbsp;'}</div>
      <div class="kurs-zeilen"><span>Umsatz brutto <b>${eur.format(umsatz)}</b></span><span>davon Ratenzahlung <b>${nf.format(raten)}</b></span><span>Erstattet <b>${nf.format(erst)}</b></span></div></div>`;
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
  const saeulen = z.map((x, i) => `<div class="kc-col" title="${woche ? 'Woche ab ' : ''}${dmy(eimer[i])}: ${x.lebensfreude} Lebensfreude, ${x.klick} Klick im Kopf"><i style="height:${(x.klick / max) * 100}%;background:${FARBE.klick}"></i><i style="height:${(x.lebensfreude / max) * 100}%;background:${FARBE.lebensfreude}"></i></div>`).join('');

  $('#kurse-body').innerHTML = `
    <div class="board-bar">
      <div class="seg" role="group" aria-label="Zeitraum">${PRESETS.map(([k, l]) => `<button type="button" data-kp="${k}" aria-pressed="${S.preset === k}">${l}</button>`).join('')}</div>
      <label class="k-datum">von <input class="input" type="date" id="k-von" value="${von}"></label>
      <label class="k-datum">bis <input class="input" type="date" id="k-bis" value="${bis}"></label>
    </div>
    ${leer ? `<div class="note">${icon('info')}<span>${esc(hinweis)} Sobald der Schlüssel als Secret DIGISTORE24_API_KEY hinterlegt ist, kommen die Verkäufe stündlich herein.</span></div>` : ''}
    <div class="kpis kurse-kpis">${karten}
      <div class="kpi"><div class="kpi-l"><span>Beide Kurse</span></div><div class="kpi-v">${nf.format(rows.filter(gueltig).length)} <small>verkauft</small></div>
      <div class="kpi-d">${delta(rows.filter(gueltig).length, vorher.filter(gueltig).length) || '&nbsp;'}</div>
      <div class="kurs-zeilen"><span>Umsatz brutto <b>${eur.format(rows.filter(gueltig).reduce((s, r) => s + Number(r.gesamt), 0))}</b></span><span>mit Gutschein <b>${nf.format(rows.filter((r) => gueltig(r) && r.gutschein).length)}</b></span><span>über Partner <b>${nf.format(rows.filter((r) => gueltig(r) && r.partner).length)}</b></span></div></div>
    </div>
    <section class="panel"><div class="panel-h"><h2>Verkäufe pro ${woche ? 'Woche' : 'Tag'}</h2><span class="kc-leg">${KURSE.map(([k, n]) => `<span><i style="background:${FARBE[k]}"></i>${esc(n)}</span>`).join('')}</span></div>
      <div class="panel-b"><div class="kc">${saeulen}</div><div class="kc-ax"><span>${dmy(von)}</span><span>${dmy(bis)}</span></div></div></section>
    <p class="tour-hinweis">${esc(hinweis.replace(/\.?$/, '.'))} Erstattete Bestellungen zählen nicht als verkauft. Umsatz brutto ist der Bestellwert inklusive aller Raten.</p>`;
}

function berlinTag(iso) { return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); }
