// Unterpunkt „7-Tage-Kurs“ auf der Seite Online-Kurse: Was bringt der Gratis-Kurs „7 Tage ohne negative Gedanken“?
// Anmeldungen und Durchläufe aus ActiveCampaign (kurs7_tage), Käufe des Lebensfreude-Kurses mit dem Rabattcode 7TAGE
// aus Digistore24 (kurs_verkaeufe), Werbekosten der Lead-Kampagne aus Meta (werbung_tage, bereich kurs_leads).
import { addDays, dmy, nf, esc, icon } from './util.js';

export const CODE = '7TAGE';
const START = '2026-11-24';
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pz = (a, b) => (b ? (a / b) * 100 : 0);
const pzText = (x) => (x > 0 && x < 10 ? x.toLocaleString('de-DE', { maximumSignificantDigits: 2 }) : Math.round(x)) + ' %';

export async function ladeKurs7(sb) {
  const [t, k, w, s] = await Promise.all([
    sb.from('kurs7_tage').select('datum,leads,durchlaufen,kaeufe').gte('datum', START).order('datum'),
    sb.from('kurs_verkaeufe').select('gekauft_am,gesamt,netto_anteil,storniert').eq('kurs', 'lebensfreude').ilike('gutschein', CODE).gte('gekauft_am', START),
    sb.from('werbung_tage').select('datum,ausgaben').eq('bereich', 'kurs_leads').gte('datum', START),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'kurs7').maybeSingle(),
  ]);
  return { tage: t.data || [], kaeufe: (k.data || []).filter((x) => !x.storniert), werbung: w.data || [], sync: s.data };
}

/** Montag der Woche eines Datums (YYYY-MM-DD). */
function wochenStart(iso) { const d = new Date(iso + 'T12:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)); }
const berlinTag = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

export function kurs7Html(d) {
  if (!d) return '';
  const leads = d.tage.reduce((s, t) => s + t.leads, 0);
  const durch = d.tage.reduce((s, t) => s + t.durchlaufen, 0);
  const kauf = d.kaeufe.length;
  const netto = d.kaeufe.reduce((s, x) => s + Number(x.netto_anteil ?? x.gesamt ?? 0), 0);
  const brutto = d.kaeufe.reduce((s, x) => s + Number(x.gesamt || 0), 0);
  const kosten = d.werbung.reduce((s, w) => s + Number(w.ausgaben || 0), 0);
  const roi = kosten ? ((brutto - kosten) / kosten) * 100 : null;
  const roiNetto = kosten ? ((netto - kosten) / kosten) * 100 : null;
  const pzVz = (x) => `${x >= 0 ? '+' : '–'}${nf.format(Math.abs(Math.round(x)))} %`;

  if (!leads && !kauf) return `<div data-sub="7-Tage-Kurs"><div class="empty">Noch keine Daten zum 7-Tage-Kurs.</div></div>`;

  const kpi = (l, v, sub) => `<div class="kpi"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${sub}</div></div>`;
  const stufe = (name, n, basis, text) => `<li><div class="k7-s-kopf"><b>${name}</b><span>${nf.format(n)}</span></div>
      <div class="k7-spur"><i style="width:${Math.max(n ? 1.5 : 0, pz(n, basis))}%"></i></div><div class="t-sub">${text}</div></li>`;

  // Wochen
  const wochen = new Map();
  const w = (iso) => wochen.get(iso) || (wochen.set(iso, { leads: 0, kosten: 0, kauf: 0, netto: 0 }).get(iso));
  for (const t of d.tage) w(wochenStart(t.datum)).leads += t.leads;
  for (const x of d.werbung) w(wochenStart(x.datum)).kosten += Number(x.ausgaben || 0);
  for (const x of d.kaeufe) { const o = w(wochenStart(berlinTag(x.gekauft_am))); o.kauf++; o.netto += Number(x.netto_anteil ?? 0); }
  const zeilen = [...wochen].sort((a, b) => b[0].localeCompare(a[0])).map(([iso, o]) => `<tr><td>${dmy(iso)} – ${dmy(addDays(iso, 6))}</td><td class="num">${nf.format(o.leads)}</td><td class="num">${o.kosten ? eur.format(o.kosten) : '–'}</td><td class="num">${o.kauf ? nf.format(o.kauf) : '–'}</td><td class="num">${o.netto ? eur.format(o.netto) : '–'}</td></tr>`).join('');

  const satz = `${nf.format(leads)} Anmeldungen, ${nf.format(kauf)} davon ${kauf === 1 ? 'hat' : 'haben'} den Lebensfreude-Kurs mit ${CODE} gekauft (${pzText(pz(kauf, leads))}).${kosten ? ` ${eur.format(kosten)} Werbung, ${eur.format(netto)} bei Biyon angekommen.` : ''}`;

  return `<div data-sub="7-Tage-Kurs">
    <p class="k7-satz">${satz}</p>
    <div class="kpis fuenf">
      ${kpi('Werbekosten', kosten ? eur.format(kosten) : '–', kosten ? `${eur2.format(kosten / Math.max(leads, 1))} je Anmeldung${kauf ? `, ${eur2.format(kosten / kauf)} je Kauf` : ''}` : 'keine Meta-Ausgaben erfasst')}
      ${kpi('Anmeldungen', nf.format(leads), `${pzText(pz(durch, leads))} schaffen alle 7 Tage`)}
      ${kpi(`Käufe mit ${CODE}`, nf.format(kauf), leads ? `${pzText(pz(kauf, leads))} der Anmeldungen` : '&nbsp;')}
      ${kpi('Bei Biyon', eur.format(netto), `Auszahlung nach Partneranteil, von ${eur.format(brutto)} Umsatz`)}
      ${kpi('ROI', roiNetto == null ? '–' : pzVz(roiNetto), roiNetto == null ? 'keine Werbekosten erfasst' : `${eur.format(netto - kosten)} nach Werbekosten. Auf den ganzen Umsatz: ${pzVz(roi)}`)}
    </div>
    <section class="panel"><div class="panel-h"><h2>Vom Gratis-Kurs zum Kauf</h2></div>
      <ol class="k7-trichter">
        ${stufe('Angemeldet', leads, leads, 'Tag „Kurs 7 Tage: angemeldet“ in ActiveCampaign')}
        ${stufe('Alle 7 Tage durchlaufen', durch, leads, `${pzText(pz(durch, leads))} der Anmeldungen`)}
        ${stufe(`Lebensfreude-Kurs mit ${CODE} gekauft`, kauf, leads, `${pzText(pz(kauf, leads))} der Anmeldungen, ${pzText(pz(kauf, durch))} derer, die durchlaufen haben`)}
      </ol></section>
    <section class="panel"><div class="panel-h"><h2>Pro Woche</h2></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Woche</th><th class="num">Anmeldungen</th><th class="num">Werbekosten</th><th class="num">Käufe</th><th class="num">Bei Biyon</th></tr></thead><tbody>${zeilen}</tbody></table></div></section>
    <p class="tour-hinweis">Gezählt werden Käufe des Lebensfreude-Kurses mit dem Gutschein ${CODE} in Digistore24, ohne Erstattungen. „Bei Biyon“ ist die Auszahlung, die Digistore nach Steuer, Gebühren und dem Partneranteil meldet. ROI = (Auszahlung − Werbekosten) ÷ Werbekosten. Werbekosten sind die Meta-Ausgaben der Kampagne „7 Tage ohne negative Gedanken“. Wer ohne Code kauft, ist nicht enthalten.${d.sync ? ` Anmeldungen Stand ${new Date(d.sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}.` : ''}</p>
  </div>`;
}
