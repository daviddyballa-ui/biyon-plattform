// Seite „Shop“: oben beide Shops zusammen, darunter je Shop ein Unterreiter mit den Details. Tageszahlen aus shop_tage,
// verkaufte Produkte aus shop_produkt_tage (beides von der Edge Function shopify-sync, ohne Kundendaten).
// Laufende Meta-Anzeigen mit ROI über die DB-Funktion shop_werbung (Edge Function shop-werbung).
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
  const heute = today(), kurzVon = [heute.slice(0, 8) + '01', addDays(heute, -29)].sort()[0];
  try {
    const [t, p, s, w, z] = await Promise.all([
      sb.from('shop_tage').select('shop,datum,bestellungen,brutto,rabatte,retouren,netto,gesamt').gte('datum', vorVon).lte('datum', bis).order('datum').limit(2000),
      sb.from('shop_produkt_tage').select('shop,datum,produkt,stueck,netto').gte('datum', von).lte('datum', bis).limit(20000),
      sb.from('plattform_sync').select('quelle,letzter_lauf,info').like('quelle', 'shop%'),
      sb.rpc('shop_werbung', { p_von: von, p_bis: bis }),
      sb.from('shop_tage').select('shop,datum,bestellungen,gesamt').gte('datum', kurzVon).lte('datum', heute).order('datum').limit(500),
    ]);
    if (n !== laedt) return;
    if (t.error || z.error) throw t.error || z.error;
    const sync = Object.fromEntries((s.data || []).map((x) => [x.quelle.replace('shopify-', ''), x]));
    diagramme.clear();
    $('#shop-body').innerHTML = `${kurzHtml(z.data || [], heute, sync)}
      <div class="s-details"><h2 class="s-details-h">Einzelner Shop im Detail</h2><div data-subnav-ort></div></div>
      <div class="board-bar"><div class="seg" role="group" aria-label="Zeitraum">${PRESETS.map(([k, l]) => `<button type="button" data-sp="${k}" aria-pressed="${S.preset === k}">${l}</button>`).join('')}</div></div>
      ${SHOPS.map(([k, name, domain]) => shopHtml(k, name, domain, (t.data || []).filter((r) => r.shop === k), (p.data || []).filter((r) => r.shop === k), sync[k], von, bis, tage, { zeilen: (w.data || []).filter((r) => r.shop === k), fehler: w.error?.message, sync: sync['shop-werbung'], alt: sync['shop-werbung-alt'] })).join('')}`;
    for (const [k, o] of diagramme) saeulenDiagramm($(`#shop-chart-${k}`), o);
  } catch (e) { $('#shop-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(e.message)}</span></div>`; }
}

/* ---------- Auf einen Blick: Bestellungen und Umsatz beider Shops, unabhängig vom gewählten Zeitraum ---------- */
function kurzHtml(zeilen, heute, sync) {
  if (!zeilen.length) return '';
  const da = SHOPS.filter(([k]) => zeilen.some((r) => r.shop === k));
  const zeitraum = [['Heute', heute, heute], ['Gestern', addDays(heute, -1), addDays(heute, -1)], ['Letzte 7 Tage', addDays(heute, -6), heute], ['Letzte 30 Tage', addDays(heute, -29), heute], ['Dieser Monat', heute.slice(0, 8) + '01', heute]];
  const zelle = (von, bis, shop) => {
    const l = zeilen.filter((r) => r.datum >= von && r.datum <= bis && (!shop || r.shop === shop));
    const n = l.reduce((a, r) => a + r.bestellungen, 0);
    return `<td class="num"><b>${eur.format(l.reduce((a, r) => a + Number(r.gesamt), 0))}</b><small>${nf.format(n)} <span class="lang">${n === 1 ? 'Bestellung' : 'Bestellungen'}</span><span class="kurz">Best.</span></small></td>`;
  };
  const staende = da.map(([k]) => sync[k]?.letzter_lauf).filter(Boolean).sort();
  return `<section class="panel s-kurz"><div class="panel-h"><h2>Beide Shops auf einen Blick</h2><span class="sub">${staende.length ? `Stand ${new Date(staende[0]).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })}, stündlich neu` : ''}</span></div>
    <table class="t"><thead><tr><th><span class="sr">Zeitraum</span></th>${da.map(([, name]) => `<th class="num">${name}</th>`).join('')}${da.length > 1 ? '<th class="num">Zusammen</th>' : ''}</tr></thead>
    <tbody>${zeitraum.map(([l, von, bis]) => `<tr><th scope="row">${l}</th>${da.map(([k]) => zelle(von, bis, k)).join('')}${da.length > 1 ? zelle(von, bis) : ''}</tr>`).join('')}</tbody></table></section>`;
}

/* ---------- Werbung: laufende Anzeigen und ihr ROI ---------- */
const summeW = (l) => l.reduce((a, r) => ({ ausgaben: a.ausgaben + Number(r.ausgaben), kaeufe: a.kaeufe + Number(r.kaeufe), umsatz: a.umsatz + Number(r.umsatz) }), { ausgaben: 0, kaeufe: 0, umsatz: 0 });
const roiVon = (o) => (o.ausgaben ? ((o.umsatz - o.ausgaben) / o.ausgaben) * 100 : null);
const roiText = (x) => (x == null ? '–' : `${x >= 0 ? '+' : '−'}${nf.format(Math.abs(Math.round(x)))} %`);
const roiHtml = (o) => { const r = roiVon(o); return r == null ? '–' : `<b class="${r >= 0 ? 'up' : 'down'}">${roiText(r)}</b>`; };
/** Namen aus dem Werbekonto lesbar machen: ohne Agentur-Kürzel, Datum und Kampagnentyp. Der volle Name steht im Titel. */
const KUERZEL = /^(\d{8}|DE|Meta|Purchase|CBO|ABO|VLA|((TOFU|MOFU|BOFU)\/?)+)$/;
const lesbar = (n) => String(n || '').replace(/^\[[^\]]*\]\s*/, '').replace(/( Campaign)+$/, '').split('_').filter((x) => !KUERZEL.test(x)).join(' ').replace(/\s+/g, ' ').trim() || String(n);

function werbungHtml(name, w, von, umsatzShop) {
  const an = w.zeilen.filter((r) => r.aktiv), alle = summeW(w.zeilen), summe = summeW(an);
  const stand = w.sync ? new Date(w.sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const laedtNoch = /^\d{4}/.test(w.alt?.info || '') && w.alt.info > von ? ` Werbedaten vor dem ${dmy(w.alt.info)} werden noch geladen.` : '';
  const problem = w.fehler || (/^Fehler/.test(w.sync?.info || '') ? w.sync.info : '');
  const zeile = (r, cls, titel) => `<tr${cls ? ` class="${cls}"` : ''}><td title="${esc(titel || r.name)}">${esc(r.name)}</td><td class="num">${eur.format(r.ausgaben)}</td><td class="num">${nf.format(r.kaeufe)}</td><td class="num">${eur.format(r.umsatz)}</td><td class="num">${r.kaeufe ? eur2.format(r.ausgaben / r.kaeufe) : '–'}</td><td class="num">${roiHtml(r)}</td></tr>`;
  let innen;
  if (an.length) {
    const kamp = new Map();
    for (const r of an) (kamp.get(r.kampagne_id) || kamp.set(r.kampagne_id, []).get(r.kampagne_id)).push(r);
    const gruppen = [...kamp.values()].map((l) => ({ l: [...l].sort((a, b) => b.ausgaben - a.ausgaben), s: summeW(l) })).sort((a, b) => b.s.ausgaben - a.s.ausgaben);
    innen = `<div class="tbl-wrap"><table class="t s-werb"><thead><tr><th>Anzeige</th><th class="num">Werbekosten</th><th class="num">Käufe</th><th class="num">Umsatz</th><th class="num">Kosten je Kauf</th><th class="num">ROI</th></tr></thead><tbody>
      ${gruppen.map(({ l, s }) => zeile({ name: lesbar(l[0].kampagne), ...s }, 's-w-kamp', l[0].kampagne) + l.map((r) => zeile({ name: lesbar(r.anzeige), ausgaben: Number(r.ausgaben), kaeufe: Number(r.kaeufe), umsatz: Number(r.umsatz) }, 's-w-anz', r.anzeige)).join('')).join('')}
      ${gruppen.length > 1 ? zeile({ name: 'Alle laufenden Anzeigen', ...summe }, 's-w-summe') : ''}</tbody></table></div>`;
  } else {
    const letzte = [...w.zeilen].filter((r) => r.zuletzt).sort((a, b) => b.zuletzt.localeCompare(a.zuletzt))[0];
    innen = `<div class="empty">Für ${esc(name)} ist gerade keine Anzeige an.${letzte ? ` Zuletzt lief „${esc(lesbar(letzte.kampagne))}“ bis zum ${dmy(letzte.zuletzt)}.` : ''}</div>`;
  }
  const aus = alle.ausgaben - summe.ausgaben;
  const gesamt = { ausgaben: alle.ausgaben, umsatz: umsatzShop };
  const satz = [
    aus > 0.5 ? `Mit den inzwischen ausgeschalteten Anzeigen: ${eur.format(alle.ausgaben)} Werbung, ${eur.format(alle.umsatz)} Umsatz laut Meta, ROI ${roiText(roiVon(alle))}.` : '',
    alle.ausgaben ? `Zum Vergleich der ganze Shop: ${eur.format(umsatzShop)} Umsatz auf ${eur.format(alle.ausgaben)} Werbung, ROI ${roiText(roiVon(gesamt))}.` : '',
  ].filter(Boolean).join(' ');
  return {
    kpi: ['ROI laufende Anzeigen', roiVon(summe) == null ? '–' : `<span class="${roiVon(summe) >= 0 ? 'up' : 'down'}">${roiText(roiVon(summe))}</span>`,
      !an.length ? 'gerade keine Anzeige an' : summe.ausgaben ? `${eur.format(summe.ausgaben)} Werbung, ${eur.format(summe.umsatz)} Umsatz` : 'keine Ausgaben im Zeitraum'],
    panel: `<section class="panel"><div class="panel-h"><h2>Laufende Anzeigen</h2><span class="sub">${an.length ? `${an.length} ${an.length === 1 ? 'Anzeige' : 'Anzeigen'} bei Meta an` : ''}</span></div>
      ${problem ? `<div class="panel-b"><div class="note">${icon('info')}<span>Die Werbedaten konnten zuletzt nicht aktualisiert werden: ${esc(problem)}</span></div></div>` : ''}
      ${innen}
      ${satz ? `<p class="s-w-satz">${satz}</p>` : ''}
      <p class="tour-hinweis">ROI = (Umsatz − Werbekosten) ÷ Werbekosten. Käufe und Umsatz ordnet Meta den Anzeigen selbst zu, das fällt oft etwas höher aus als in Shopify. Produktkosten, Versand und Steuer sind nicht abgezogen.${laedtNoch}${stand ? ` Stand ${stand}.` : ''}</p></section>`,
  };
}

function shopHtml(k, name, domain, zeilen, produkte, sync, von, bis, tage, w) {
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

  const werb = werbungHtml(name, w, von, umsatz);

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
    <div class="kpis fuenf">
      ${kpi('Umsatz', eur.format(umsatz), delta(umsatz, umsatzVor))}
      ${kpi('Bestellungen', nf.format(best), delta(best, bestVor))}
      ${kpi('Ø Bestellwert', best ? eur2.format(umsatz / best) : '–', 'pro Bestellung')}
      ${kpi('Rabatte und Retouren', eur.format(rabatte + retouren), `${eur.format(rabatte)} Rabatte, ${eur.format(retouren)} Retouren`)}
      ${kpi(...werb.kpi)}
    </div>
    ${werb.panel}
    <section class="panel"><div class="panel-h"><h2>Umsatz pro ${woche ? 'Woche' : 'Tag'}</h2><span class="chart-leg"><span><i class="strich"></i>Ø <b data-avg></b></span></span></div>
      <div class="panel-b"><div class="chart" id="shop-chart-${k}"></div></div></section>
    <section class="panel"><div class="panel-h"><h2>Meistverkaufte Produkte</h2></div><div class="panel-b">${prodListe}</div></section>
    <p class="tour-hinweis">Zahlen aus den Shopify-Berichten von ${esc(domain)}. Umsatz ist der Gesamtumsatz inklusive Steuer und Versand, abzüglich Rabatten und Retouren; die Produktliste zeigt den Nettoumsatz je Produkt.${sync ? ` Stand ${new Date(sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p>
  </div>`;
}
