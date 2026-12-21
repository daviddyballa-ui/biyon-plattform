// Seite „Shop“: die beiden Shopify-Shops getrennt (je ein Unterreiter). Tageszahlen aus shop_tage,
// verkaufte Produkte aus shop_produkt_tage (beides von der Edge Function shopify-sync, ohne Kundendaten).
import { today, addDays, diffDays, dmy, dm, nf, esc, icon, $ } from './util.js';
import { saeulenDiagramm, DIAGRAMM_FARBEN } from './diagramm.js';

const diagramme = new Map();

const SHOPS = [['ormma', 'Ormma', 'ormma.de'], ['biyon', 'Biyon.de', 'biyon.de']];
const PRESETS = [['7', '7 Tage'], ['30', '30 Tage'], ['90', '90 Tage'], ['jahr', 'Dieses Jahr'], ['vorjahr', 'Letztes Jahr']];
const LS = 'biyon.shop';
const S = Object.assign({ preset: '30' }, JSON.parse(localStorage.getItem(LS) || '{}'));
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
let sb, laedt = 0;

function bereich() {
  const t = today(), y = Number(t.slice(0, 4));
  if (S.preset === 'jahr') return [`${y}-01-01`, t];
  if (S.preset === 'vorjahr') return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  return [addDays(t, -(Number(S.preset) || 30) + 1), t];
}

export function initShop(client) {
  sb = client;
  $('#shop-body').addEventListener('click', (e) => {
    const p = e.target.closest('[data-sp]'); if (!p) return;
    S.preset = p.dataset.sp; localStorage.setItem(LS, JSON.stringify(S)); loadShop();
  });
}

export async function loadShop() {
  const n = ++laedt;
  const [von, bis] = bereich();
  const tage = diffDays(von, bis) + 1;
  const vorVon = addDays(von, -tage);
  try {
    const [t, p, s] = await Promise.all([
      sb.from('shop_tage').select('shop,datum,bestellungen,brutto,rabatte,retouren,netto,gesamt').gte('datum', vorVon).lte('datum', bis).order('datum').limit(2000),
      sb.from('shop_produkt_tage').select('shop,datum,produkt,stueck,netto').gte('datum', von).lte('datum', bis).limit(20000),
      sb.from('plattform_sync').select('quelle,letzter_lauf,info').like('quelle', 'shopify-%'),
    ]);
    if (n !== laedt) return;
    if (t.error) throw t.error;
    const sync = Object.fromEntries((s.data || []).map((x) => [x.quelle.replace('shopify-', ''), x]));
    diagramme.clear();
    $('#shop-body').innerHTML = `
      <div class="board-bar"><div class="seg" role="group" aria-label="Zeitraum">${PRESETS.map(([k, l]) => `<button type="button" data-sp="${k}" aria-pressed="${S.preset === k}">${l}</button>`).join('')}</div></div>
      ${SHOPS.map(([k, name, domain]) => shopHtml(k, name, domain, (t.data || []).filter((r) => r.shop === k), (p.data || []).filter((r) => r.shop === k), sync[k], von, bis, tage)).join('')}`;
    for (const [k, o] of diagramme) saeulenDiagramm($(`#shop-chart-${k}`), o);
  } catch (e) { $('#shop-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(e.message)}</span></div>`; }
}

function shopHtml(k, name, domain, zeilen, produkte, sync, von, bis, tage) {
  if (!zeilen.length) {
    const grund = sync && /Fehler/.test(sync.info || '') ? sync.info : `${name} ist noch nicht mit der Plattform verbunden.`;
    return `<div data-sub="${esc(name)}"><div class="note">${icon('info')}<span>${esc(grund)} Für die Verbindung braucht es eine Shopify-App mit Leserecht auf Berichte (read_reports); die Zugangsdaten kommen als Secrets SHOPIFY_${k.toUpperCase()}_SHOP, SHOPIFY_${k.toUpperCase()}_CLIENT_ID und SHOPIFY_${k.toUpperCase()}_CLIENT_SECRET in Supabase.</span></div></div>`;
  }
  const jetzt = zeilen.filter((r) => r.datum >= von), vor = zeilen.filter((r) => r.datum < von);
  const sum = (l, f) => l.reduce((a, r) => a + Number(r[f] || 0), 0);
  const umsatz = sum(jetzt, 'gesamt'), umsatzVor = sum(vor, 'gesamt');
  const best = sum(jetzt, 'bestellungen'), bestVor = sum(vor, 'bestellungen');
  const retouren = -sum(jetzt, 'retouren'), rabatte = -sum(jetzt, 'rabatte');
  const delta = (a, b) => !b ? '&nbsp;' : `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))} %</span> ggü. ${tage} Tagen davor`;
  const kpi = (l, v, d) => `<div class="kpi"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${d}</div></div>`;

  // Umsatz pro Tag oder Woche
  const woche = tage > 62, schritt = woche ? 7 : 1;
  const eimer = []; for (let d = von; d <= bis; d = addDays(d, schritt)) eimer.push({ d, u: 0, b: 0 });
  for (const r of jetzt) { const e = eimer[Math.floor(diffDays(von, r.datum) / schritt)]; if (e) { e.u += Number(r.gesamt); e.b += r.bestellungen; } }
  const max = Math.max(1, ...eimer.map((e) => e.u));
  diagramme.set(k, {
    label: `Umsatz pro ${woche ? 'Woche' : 'Tag'}`, durchschnitt: true, skala: (v) => eur.format(v),
    punkte: eimer.map((e) => ({ d: e.d, e, werte: { u: e.u } })),
    reihen: [{ k: 'u', name: 'Umsatz', farbe: DIAGRAMM_FARBEN.rose }],
    achse: (d) => dm(d),
    titel: (p) => `<b>${woche ? 'Woche ab ' : ''}${dmy(p.d)}</b><br>${eur.format(p.e.u)} Umsatz<br>${nf.format(p.e.b)} Bestellungen`,
  });

  // Produkte im Zeitraum
  const pm = new Map();
  for (const r of produkte) { const o = pm.get(r.produkt) || { stueck: 0, netto: 0 }; o.stueck += r.stueck; o.netto += Number(r.netto); pm.set(r.produkt, o); }
  const top = [...pm].filter(([, o]) => o.stueck > 0).sort((a, b) => b[1].netto - a[1].netto).slice(0, 12);
  const maxP = Math.max(1, ...top.map(([, o]) => o.netto));
  const prodListe = top.length ? `<ol class="s-prod">${top.map(([t, o]) => `<li><span class="s-p-name">${esc(t)}</span><span class="s-p-spur"><i style="width:${(o.netto / maxP) * 100}%"></i></span><span class="s-p-zahl">${nf.format(o.stueck)} Stück</span><span class="s-p-zahl">${eur.format(o.netto)}</span></li>`).join('')}</ol>` : '<div class="empty">Keine Verkäufe im Zeitraum.</div>';

  return `<div data-sub="${esc(name)}">
    <div class="kpis vier">
      ${kpi('Umsatz', eur.format(umsatz), delta(umsatz, umsatzVor))}
      ${kpi('Bestellungen', nf.format(best), delta(best, bestVor))}
      ${kpi('Ø Bestellwert', best ? eur2.format(umsatz / best) : '–', 'pro Bestellung')}
      ${kpi('Rabatte und Retouren', eur.format(rabatte + retouren), `${eur.format(rabatte)} Rabatte, ${eur.format(retouren)} Retouren`)}
    </div>
    <section class="panel"><div class="panel-h"><h2>Umsatz pro ${woche ? 'Woche' : 'Tag'}</h2><span class="chart-leg"><span><i class="strich"></i>Ø <b data-avg></b></span></span></div>
      <div class="panel-b"><div class="chart" id="shop-chart-${k}"></div></div></section>
    <section class="panel"><div class="panel-h"><h2>Meistverkaufte Produkte</h2></div><div class="panel-b">${prodListe}</div></section>
    <p class="tour-hinweis">Zahlen aus den Shopify-Berichten von ${esc(domain)}. Umsatz ist der Gesamtumsatz inklusive Steuer und Versand, abzüglich Rabatten und Retouren; die Produktliste zeigt den Nettoumsatz je Produkt.${sync ? ` Stand ${new Date(sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p>
  </div>`;
}
