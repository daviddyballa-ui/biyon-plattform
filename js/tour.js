// Tour: Vorverkaufszahlen aus der Montags-Mail, Prognose der Auslastung je Termin, Maßnahmen und Aufgaben.
import { darf } from './rechte.js';
import { TAGE, today, addDays, weekday, diffDays, dmy, nf, esc, icon, $, toast, berlinDay, berlinTime } from './util.js';
import { mountBoard } from './projekte.js';
import { tafelBild, TAFEL } from './tafel.js';

let sb;
let termine = [], vvk = [], importe = [], tourProjekt = null, merch = [], werbung = [], abrechnungen = [];
let gaeste = [], hinweise = [], waStand = {};
const eur0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const LS = 'biyon.tour';
const S = Object.assign({ filter: 'kommend', sort: 'datum', tour: 'alle' }, JSON.parse(localStorage.getItem(LS) || '{}'));
const save = () => localStorage.setItem(LS, JSON.stringify(S));
// Grenzen der Ampel: Prognose unter 80 % der verfügbaren Plätze ist rot, unter 95 % gelb
const ROT = 80, GELB = 95;
const MASSNAHMEN = [['', 'Keine'], ['beobachten', 'Beobachten'], ['werbung', 'Mehr Werbung'], ['verlosung', 'Verlosung'], ['verkleinern', 'Kapazität verkleinern'], ['erledigt', 'Erledigt']];
const pct = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
// Ohne gespeicherten Tour-Namen: bis Wien am 12.06.2027 „Eine Reise zum Glück“, danach „Lass uns leben“
// Städte in Österreich und der Schweiz bekommen eine Flagge (Tabelle und Tafelbild)
const AT = new Set(['wien', 'graz', 'linz', 'salzburg', 'innsbruck', 'klagenfurt', 'villach', 'leonding', 'ried', 'gmunden', 'st. georgen', 'wels', 'steyr', 'bregenz', 'dornbirn', 'feldkirch', 'st. pölten', 'wiener neustadt', 'leoben', 'kufstein']);
const CH = new Set(['luzern', 'zürich', 'bern', 'basel', 'thun', 'amriswil', 'mels', 'suhr', 'st. gallen', 'winterthur', 'chur', 'lausanne', 'genf', 'aarau', 'schaffhausen', 'zug', 'olten', 'solothurn', 'frauenfeld', 'rapperswil', 'biel', 'baar', 'wil']);
export function landVon(stadt) {
  const k = String(stadt || '').toLowerCase().replace(/\s+(am|an der|in der|im|i\.\s?d\.)\s.*$/, '').trim();
  return AT.has(k) ? 'at' : CH.has(k) ? 'ch' : null;
}
const FLAGGE_SVG = {
  at: '<svg viewBox="0 0 15 10" aria-hidden="true"><rect width="15" height="10" fill="#c8102e"/><rect y="3.33" width="15" height="3.34" fill="#fff"/></svg>',
  ch: '<svg viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" fill="#d52b1e"/><rect x="4.1" y="2" width="1.8" height="6" fill="#fff"/><rect x="2" y="4.1" width="6" height="1.8" fill="#fff"/></svg>',
};
const flagge = (stadt) => { const l = landVon(stadt); return l ? `<span class="flagge flagge-${l}" title="${l === 'at' ? 'Österreich' : 'Schweiz'}">${FLAGGE_SVG[l]}</span>` : ''; };
const tourVon = (t) => t.tour || (t.datum <= '2027-06-12' ? 'Eine Reise zum Glück' : 'Lass uns leben');

export function initTour(client) {
  sb = client;
  initMerch();
  initAbrechnungen();
  initTafel();
  $('#tour-body').addEventListener('click', (e) => {
    const mehr = e.target.closest('[data-mehr]'); if (mehr) { zeigen = mehr.dataset.mehr === 'alle' ? Infinity : zeigen + SEITE; render(); return; }
    const f = e.target.closest('[data-tf]'); if (f) { S.filter = f.dataset.tf; zeigen = SEITE; save(); render(); return; }
    const so = e.target.closest('[data-ts]'); if (so) { S.sort = so.dataset.ts; zeigen = SEITE; save(); render(); return; }
    const tt = e.target.closest('[data-tt]'); if (tt) { S.tour = tt.dataset.tt; zeigen = SEITE; save(); render(); return; }
    const ga = e.target.closest('[data-ga]'); if (ga) { gaesteAktion(ga); return; }
    const gl = e.target.closest('[data-gast-termin]'); if (gl) { gastTermin = gl.dataset.gastTermin; renderGaesteSeite(); return; }
    const row = e.target.closest('tr[data-id]');
    if (row && !e.target.closest('select, input, textarea, button, a, details')) { row.classList.toggle('open'); const d = row.nextElementSibling; if (d?.classList.contains('tour-detail')) d.hidden = !d.hidden; }
  });
  // Gästelisten-Seite: Auswahl, Knöpfe und Bearbeiten
  $('#tour-gaeste').addEventListener('click', (e) => {
    const ga = e.target.closest('[data-ga]'); if (ga) { gaesteAktion(ga); return; }
    const gl = e.target.closest('[data-gast-termin]'); if (gl) { gastTermin = gl.dataset.gastTermin; renderGaesteSeite(); }
  });
  $('#tour-gaeste').addEventListener('change', (e) => { if (e.target.dataset.g) gastAendern(e.target); });
  $('#tour-body').addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.g) { gastAendern(t); return; }
    const id = t.closest('[data-id]')?.dataset.id; if (!id) return;
    const f = t.dataset.f; if (!f) return;
    const v = t.value.trim() || null;
    const it = termine.find((x) => x.id === id); if (it) it[f] = v;
    const { error } = await sb.from('tour_termine').update({ [f]: v, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    if (f === 'massnahme') render();
  });
}

// Tafelbild: alle kommenden Termine einer Tour als Bild (1080 × 1350). Vergangene Termine fallen automatisch weg.
let tafelTour = null, tafelLauf = 0;
function initTafel() {
  const dlg = $('#tafel-dlg');
  $('#tafel-btn').addEventListener('click', () => { tafelTour = S.tour !== 'alle' ? S.tour : tafelTour; dlg.showModal(); zeichneTafel(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-tafel=zu]')) dlg.close();
    const b = e.target.closest('[data-tafeltour]'); if (b) { tafelTour = b.dataset.tafeltour; zeichneTafel(); }
  });
}

// Namen wie auf dem Poster: Zusätze weg, zwei lange Namen gekürzt
const TAFEL_NAMEN = { 'Schwäbisch Gmünd': 'Schwäb. Gmünd', 'Mönchengladbach': "M'gladbach", 'Freiburg im Breisgau': 'Freiburg' };
const tafelName = (st) => TAFEL_NAMEN[st] || st.replace(/\s+(am|an der|in der|im)\s.+$/, '');

async function zeichneTafel() {
  const heute = today();
  const touren = [...new Set(termine.map(tourVon))].filter((n) => TAFEL[n]);
  const mitKommenden = touren.filter((n) => termine.some((t) => tourVon(t) === n && t.datum >= heute));
  if (!tafelTour || !mitKommenden.includes(tafelTour)) tafelTour = mitKommenden[0] || touren[0];
  $('#tafel-tour').innerHTML = touren.map((n) => `<button type="button" data-tafeltour="${esc(n)}" aria-pressed="${n === tafelTour}">${esc(n)}</button>`).join('');
  const stand = importe[0]?.stand || vvk.at(-1)?.stand;
  // Nur Termine ab heute, die schon im Verkauf sind. Wenig Karten ab 70 % der verfügbaren Plätze.
  const liste = termine.filter((t) => tourVon(t) === tafelTour && t.datum >= heute && (t.verfuegbar || 0) > 0).map((t) => {
    const a = analyse(t, stand), q = a.plaetze ? a.verkauft / a.plaetze : 0;
    return { datum: t.datum, stadt: tafelName(t.stadt), land: landVon(t.stadt), status: q >= 1 ? 'aus' : Math.round(q * 100) >= 70 ? 'wenig' : '' };
  });
  const nr = ++tafelLauf;
  $('#tafel-info').textContent = 'Wird erstellt …';
  try {
    const cv = await tafelBild(tafelTour, liste);
    if (nr !== tafelLauf) return;
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    const url = URL.createObjectURL(blob);
    let img = $('#tafel-img');
    if (!img) { img = document.createElement('img'); img.id = 'tafel-img'; img.alt = 'Vorschau des Tafelbilds'; $('#tafel-bild').append(img); }
    const dl = $('#tafel-dl');
    if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
    img.src = url; img.dataset.url = url; dl.href = url;
    dl.download = `Tafelbild ${tafelTour} ab ${dmy(heute)}.png`;
    const w = liste.filter((x) => x.status === 'wenig').length, au = liste.filter((x) => x.status === 'aus').length;
    $('#tafel-info').textContent = `${liste.length} Termine ab ${dmy(heute)}${w ? ` · ${w} × wenig Karten` : ''}${au ? ` · ${au} × ausverkauft` : ''}`;
  } catch (e) { $('#tafel-info').textContent = 'Fehler: ' + e.message; }
}

export async function loadTour(quiet) {
  if (!quiet) $('#tour-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c, d, m, w, , ab] = await Promise.all([
    sb.from('tour_termine').select('*').order('datum'),
    alleVvk().then((data) => ({ data }), (error) => ({ error })),
    sb.from('tour_import').select('*').order('stand', { ascending: false }).limit(1),
    sb.from('projekte').select('*').eq('bereich', 'tour').limit(1),
    sb.from('merch_abrechnungen').select('*').order('bis', { ascending: false, nullsFirst: false }),
    werbeTage().catch(() => []),
    ladeGaeste().catch(() => null),
    sb.from('tour_abrechnungen').select('*').order('bis', { ascending: false, nullsFirst: false }),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#tour-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(err.message)}</span></div>`; return; }
  termine = a.data; vvk = b.data; importe = c.data; tourProjekt = d.data[0] || null; merch = m.error ? [] : m.data; werbung = w.filter((x) => x.tour !== 'Lebe, Liebe, Lache'); abrechnungen = ab.error ? [] : ab.data;
  render();
  if (darf('tour_finanzen')) { renderMerch(); renderAbrechnungen(); }
  renderBlock();
  renderGaesteSeite();
  if (tourProjekt && !$('#tour-board').dataset.pid) { $('#tour-board').dataset.pid = tourProjekt.id; mountBoard($('#tour-board'), tourProjekt.id); }
}

/** Alle VVK-Stände. Die Datenbank gibt höchstens 1.000 Zeilen auf einmal, jede Woche kommen rund 70 dazu. */
async function alleVvk() {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('tour_vvk').select('*').order('stand').order('termin_id').range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

/** Meta-Werbeausgaben pro Tag für Tour-Kampagnen (Eventim, Städte, Gewinnspiele), über werbung-sync. */
async function werbeTage() {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from('werbung_tage').select('datum,kampagne,tour,stadt,ausgaben').eq('bereich', 'tour').gte('datum', '2024-11-01').order('datum').range(i, i + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
const werbSumme = (von, bis, tour) => werbung.filter((w) => w.datum > von && w.datum <= bis && (tour === 'alle' || w.tour === tour)).reduce((s, w) => s + Number(w.ausgaben), 0);

/** Kennzahlen je Termin: Stand, Wochenverkäufe, Tempo und Prognose bis zum Showtag. */
function analyse(t, stand) {
  const reihe = vvk.filter((r) => r.termin_id === t.id).sort((x, y) => (x.stand < y.stand ? -1 : 1));
  const letzte = reihe.at(-1);
  const verkauft = letzte?.verkauft ?? 0;
  const wochen = reihe.map((r, i) => (i ? r.verkauft - reihe[i - 1].verkauft : null)).slice(1);
  const vorwoche = wochen.at(-1) ?? null;
  const letzte4 = wochen.slice(-4);
  const tempo = letzte4.length ? letzte4.reduce((s, v) => s + v, 0) / letzte4.length : null;
  const plaetze = t.verfuegbar || 0;
  const bisShow = Math.max(0, diffDays(stand, t.datum) / 7);
  const vorbei = t.datum < today();
  const imVerkauf = plaetze > 0;
  let prognose = null, quote = null, noetig = null, ampel = 'grau';
  if (imVerkauf && !vorbei) {
    prognose = Math.min(plaetze, Math.round(verkauft + Math.max(0, tempo ?? 0) * bisShow));
    quote = (prognose / plaetze) * 100;
    noetig = bisShow > 0 ? Math.max(0, Math.ceil((plaetze - verkauft) / bisShow)) : null;
    ampel = quote < ROT ? 'rot' : quote < GELB ? 'gelb' : 'gruen';
  }
  return { reihe, verkauft, wochen, vorwoche, tempo, plaetze, bisShow, vorbei, imVerkauf, prognose, quote, noetig, ampel, aktuell: letzte?.stand === stand };
}

// Die Liste zeigt erst 15 Termine, mehr auf Klick.
const SEITE = 15;
let zeigen = SEITE;

function render() {
  const stand = importe[0]?.stand || vvk.at(-1)?.stand || null;
  $('#tour-stand').textContent = stand ? `VVK-Stand ${dmy(stand)} · neue Zahlen kommen jeden Montag per Mail` : '';
  if (!termine.length) {
    $('#tour-body').innerHTML = `<div class="note">${icon('info')}<span>Noch keine Vorverkaufszahlen. Sie werden jeden Montag aus der VVK-Mail übernommen.</span></div>`;
    return;
  }
  const touren = [...new Set(termine.map(tourVon))];
  if (S.tour !== 'alle' && !touren.includes(S.tour)) S.tour = 'alle';
  const rows = termine.filter((t) => S.tour === 'alle' || tourVon(t) === S.tour).map((t) => ({ t, a: analyse(t, stand) }));
  const kommend = rows.filter((r) => !r.a.vorbei && r.a.imVerkauf);
  const rot = kommend.filter((r) => r.a.ampel === 'rot'), gelb = kommend.filter((r) => r.a.ampel === 'gelb');
  const summe = rows.reduce((s, r) => s + (r.a.aktuell ? r.a.verkauft : 0), 0);
  const woche = rows.reduce((s, r) => s + (r.a.aktuell && r.a.vorwoche != null ? r.a.vorwoche : 0), 0);
  const offenRot = rot.filter((r) => !r.t.massnahme || r.t.massnahme === 'beobachten').length;

  let list = rows;
  if (S.filter === 'kommend') list = rows.filter((r) => !r.a.vorbei);
  if (S.filter === 'kritisch') list = rows.filter((r) => !r.a.vorbei && (r.a.ampel === 'rot' || r.a.ampel === 'gelb'));
  if (S.filter === 'vorbei') list = rows.filter((r) => r.a.vorbei);
  if (S.sort === 'prognose') list = [...list].sort((x, y) => (x.a.quote ?? 999) - (y.a.quote ?? 999));
  const gesamt = list.length, rest = Math.max(0, gesamt - zeigen);
  list = list.slice(0, zeigen);

  const tourSeg = touren.length > 1 ? `<div class="seg tour-wahl" role="group" aria-label="Tour">${[['alle', 'Beide Touren'], ...touren.map((n) => [n, n])].map(([k, l]) => `<button type="button" data-tt="${esc(k)}" aria-pressed="${S.tour === k}">${esc(l)}</button>`).join('')}</div>` : '';
  $('#tour-body').innerHTML = `
    <div data-sub="Termine" data-sub-pos="1">
    ${tourSeg}
    <div class="kpis tour-kpis">
      <div class="kpi"><div class="kpi-l"><span>Karten verkauft</span></div><div class="kpi-v">${nf.format(summe)}</div><div class="kpi-d">alle Termine mit aktuellem Stand</div></div>
      <div class="kpi"><div class="kpi-l"><span>Letzte Woche</span></div><div class="kpi-v up">+${nf.format(woche)}</div><div class="kpi-d">Ø ${kommend.length ? nf.format(Math.round(woche / kommend.length)) : 0} pro Termin</div></div>
      <div class="kpi"><div class="kpi-l"><span>Wird nicht voll</span></div><div class="kpi-v down">${rot.length}</div><div class="kpi-d">Prognose unter ${ROT} %${offenRot ? ` · ${offenRot} ohne Maßnahme` : ''}</div></div>
      <div class="kpi"><div class="kpi-l"><span>Knapp</span></div><div class="kpi-v warn">${gelb.length}</div><div class="kpi-d">Prognose ${ROT} bis ${GELB} %</div></div>
      ${werbKpi(stand, woche)}
    </div>
    <div class="board-bar">
      <div class="seg" role="group" aria-label="Termine">${[['kommend', 'Kommende'], ['kritisch', 'Wird nicht voll'], ['vorbei', 'Vorbei'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-tf="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      <div class="seg" role="group" aria-label="Sortierung">${[['datum', 'Nach Datum'], ['prognose', 'Schwächste zuerst']].map(([k, l]) => `<button type="button" data-ts="${k}" aria-pressed="${S.sort === k}">${l}</button>`).join('')}</div>
    </div>
    <div class="panel"><div class="tbl-wrap"><table class="t tour-t">
      <thead><tr><th>Termin</th><th class="num">Plätze</th><th class="num">Verkauft</th><th>Auslastung jetzt</th><th class="num">Letzte Woche</th><th class="num">Ø 4 Wochen</th><th class="num">Nötig pro Woche</th><th>Prognose</th><th>Maßnahme</th></tr></thead>
      <tbody>${mitTourKoepfen(list) || '<tr><td colspan="9" class="empty">Keine Termine in dieser Auswahl.</td></tr>'}</tbody>
    </table></div>${rest ? `<div class="tour-mehr"><span>${nf.format(list.length)} von ${nf.format(gesamt)} Terminen</span><button type="button" class="btn ghost" data-mehr="15">${rest > SEITE ? `${SEITE} weitere anzeigen` : `Die letzten ${rest} anzeigen`}</button>${rest > SEITE ? '<button type="button" class="btn ghost" data-mehr="alle">Alle anzeigen</button>' : ''}</div>` : ''}</div>
    <p class="tour-hinweis">Prognose: verkaufte Karten plus Ø der letzten 4 Wochen mal Wochen bis zur Show, höchstens die verfügbaren Plätze. Rot unter ${ROT} %, gelb bis ${GELB} %. „Plätze“ sind die verfügbaren Plätze aus der Liste (in Klammern), die Kapazität steht darunter.</p>
    </div>
    <div data-sub="Werbung" data-sub-pos="5">${tourSeg}${werbPanel(stand) || '<div class="empty">Noch keine Werbedaten.</div>'}</div>`;
}

function zeile({ t, a }) {
  const tag = `${TAGE[weekday(t.datum)].slice(0, 2)}, ${dmy(t.datum)}`;
  const wochenBis = a.vorbei ? 'vorbei' : a.bisShow < 1 ? 'diese Woche' : `in ${Math.round(a.bisShow)} Wo.`;
  const jetzt = a.plaetze ? (a.verkauft / a.plaetze) * 100 : null;
  const bar = (v, cls) => v == null ? '–' : `<div class="t-bar ${cls || ''}"><i style="width:${Math.min(100, v)}%"></i></div><span class="t-pct">${pct.format(v)} %</span>`;
  const prog = !a.imVerkauf ? '<span class="muted">noch nicht im Verkauf</span>' : a.vorbei ? `<span class="muted">${a.verkauft ? `${nf.format(a.verkauft)} verkauft` : ''}</span>`
    : `<div class="t-prog ${a.ampel}">${bar(a.quote, a.ampel)}<span class="t-sub">≈ ${nf.format(a.prognose)} Karten</span></div>`;
  const tempoWarn = a.noetig != null && a.tempo != null && a.noetig > a.tempo * 1.05 && a.ampel !== 'gruen';
  const mass = a.imVerkauf && !a.vorbei ? `<select class="select t-mass ${t.massnahme ? 'set' : ''}" data-f="massnahme" aria-label="Maßnahme für ${esc(t.stadt)}">${MASSNAHMEN.map(([k, l]) => `<option value="${k}" ${(t.massnahme || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : '';
  const verlauf = a.wochen.length ? spalten(a) : '<span class="muted">Noch kein Verlauf.</span>';
  return `<tr data-id="${t.id}" class="ampel-${a.ampel}${a.vorbei ? ' vorbei' : ''}">
      <td><div class="t-stadt">${esc(t.stadt)}${flagge(t.stadt)}</div><div class="t-sub">${tag} · ${wochenBis}${gaesteVon(t.id).length ? ` · <span class="t-gz">${nf.format(personen(gaesteVon(t.id)))} Gäste</span>` : ''}</div></td>
      <td class="num">${a.plaetze ? nf.format(a.plaetze) : '–'}${t.kapazitaet && t.kapazitaet !== a.plaetze ? `<div class="t-sub">von ${nf.format(t.kapazitaet)}</div>` : ''}</td>
      <td class="num">${a.imVerkauf || a.verkauft ? nf.format(a.verkauft) : '–'}${a.reihe.length && !a.aktuell ? '<div class="t-sub warn">keine aktuelle Zahl</div>' : ''}</td>
      <td>${a.imVerkauf ? bar(jetzt) : '–'}</td>
      <td class="num">${a.vorwoche != null ? (a.vorwoche >= 0 ? '+' : '') + nf.format(a.vorwoche) : '–'}</td>
      <td class="num">${a.tempo != null ? nf.format(Math.round(a.tempo)) : '–'}</td>
      <td class="num${tempoWarn ? ' down' : ''}">${a.noetig != null ? nf.format(a.noetig) : '–'}</td>
      <td>${prog}</td>
      <td>${mass}</td>
    </tr>
    <tr class="tour-detail" data-id="${t.id}" hidden><td colspan="9">
      <div class="t-detail"><div><div class="t-dh">Verkäufe pro Woche</div>${verlauf}</div>
      ${gewinnspielKosten(t.stadt) ? `<div class="t-werb">Gewinnspiel-Werbung für ${esc(t.stadt)}: <b>${eur2.format(gewinnspielKosten(t.stadt))}</b></div>` : ''}
      <label class="t-notiz">Notiz<textarea class="input" rows="3" data-f="notiz" placeholder="z. B. Saal verkleinert auf 600, Verlosung über Radio">${esc(t.notiz || '')}</textarea></label>
      <div class="t-glink"><a class="btn ghost" href="#tour/gaestelisten" data-gast-termin="${t.id}">Gästeliste${gaesteVon(t.id).length ? ` · ${nf.format(personen(gaesteVon(t.id)))} Personen` : ' anlegen'}</a></div></div>
    </td></tr>`;
}

/** Kleines Säulendiagramm der Wochenverkäufe mit Datum darunter. */
function spalten(a) {
  const max = Math.max(1, ...a.wochen.map((v) => Math.abs(v)));
  return `<div class="t-cols">${a.wochen.map((v, i) => `<div class="t-col" title="Woche bis ${dmy(a.reihe[i + 1].stand)}: ${v >= 0 ? '+' : ''}${v}"><span class="t-v">${v}</span><i style="height:${Math.max(2, (Math.abs(v) / max) * 56)}px" class="${v < 0 ? 'neg' : ''}"></i><span class="t-d">${dmy(a.reihe[i + 1].stand).slice(0, 5)}</span></div>`).join('')}</div>`;
}

/** Zeilen mit einer Zwischenzeile je Tour, wenn beide Touren gezeigt werden und nach Datum sortiert ist. */
function mitTourKoepfen(list) {
  if (S.tour !== 'alle' || S.sort !== 'datum') return list.map(zeile).join('');
  let letzte = null, out = '';
  for (const r of list) {
    const n = tourVon(r.t);
    if (n !== letzte) {
      const teil = list.filter((x) => tourVon(x.t) === n && x.a.imVerkauf);
      const verk = teil.reduce((s, x) => s + x.a.verkauft, 0), pl = teil.reduce((s, x) => s + x.a.plaetze, 0);
      out += `<tr class="tour-kopf"><td colspan="9"><b>${esc(n)}</b><span>${teil.length} Termine im Verkauf · ${nf.format(verk)} von ${nf.format(pl)} Plätzen verkauft</span></td></tr>`;
      letzte = n;
    }
    out += zeile(r);
  }
  return out;
}

/* ---------- Merchandise: Abrechnung je Tourblock ---------- */
// Gespielte Termine nach der letzten Abrechnung werden zu Blöcken zusammengefasst (mehr als 4 Tage Pause = neuer Block).
const BLOCK_PAUSE = 4;
const betragLesen = (v) => { const x = String(v || '').replace(/[€\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); const n = Number(x); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const kurz = (d) => d ? dmy(d).slice(0, 6) : '';

function offeneBloecke() {
  const letzte = merch.map((x) => x.bis).filter(Boolean).sort().at(-1) || '0000-00-00';
  const gespielt = termine.filter((t) => t.datum > letzte && t.datum < today() && (t.kapazitaet || 0) > 0).sort((x, y) => (x.datum < y.datum ? -1 : 1));
  const bloecke = [];
  for (const t of gespielt) {
    const b = bloecke.at(-1);
    if (b && diffDays(b.bis, t.datum) <= BLOCK_PAUSE) { b.termine.push(t); b.bis = t.datum; } else bloecke.push({ von: t.datum, bis: t.datum, termine: [t] });
  }
  // Nummer vorschlagen: fortlaufend je Jahr nach der letzten Abrechnung (z. B. 2026-18 → 2026-19, im neuen Jahr 2027-01)
  let [jahr, nr] = (merch.find((x) => /^\d{4}-\d+$/.test(x.block))?.block || '').split('-').map(Number);
  for (const b of bloecke) {
    const j = Number(b.von.slice(0, 4));
    if (j === jahr) nr += 1; else { jahr = j; nr = 1; }
    b.vorschlag = `${j}-${String(nr).padStart(2, '0')}`;
  }
  return bloecke;
}

function renderMerch() {
  const box = $('#tour-merch'); if (!box) return;
  const offen = offeneBloecke();
  const jahr = today().slice(0, 4);
  const imJahr = merch.filter((x) => (x.bis || x.von || '').startsWith(jahr));
  $('#merch-sum').textContent = merch.length ? `${jahr}: ${eur2.format(imJahr.reduce((s, x) => s + Number(x.anteil_biyon), 0))} Anteil Biyon aus ${imJahr.length} Blöcken` : '';
  const offenHtml = offen.length ? offen.map((b, i) => `
    <form class="merch-offen" data-i="${i}">
      <div class="merch-offen-t"><b>Noch nicht abgerechnet: Block ${esc(b.vorschlag)}</b><span>${b.termine.map((t) => esc(t.stadt) + flagge(t.stadt)).join(', ')} · ${kurz(b.von)}–${dmy(b.bis)}</span></div>
      <div class="merch-felder">
        <label>Block<input class="input" name="block" value="${esc(b.vorschlag)}" required maxlength="40"></label>
        <label>Anteil Biyon 60 %<input class="input num" name="biyon" inputmode="decimal" placeholder="0,00 €" required></label>
        <label>Anteil KBA 40 %<input class="input num" name="kba" inputmode="decimal" placeholder="wird berechnet"></label>
        <button class="btn" type="submit">Abrechnung eintragen</button>
      </div>
    </form>`).join('') : `<p class="merch-ok">${termine.length ? 'Alle gespielten Termine sind abgerechnet.' : ''}</p>`;
  const zeilen = merch.map((x) => `<tr data-merch="${x.id}">
      <td><b>${esc(x.block)}</b></td>
      <td>${esc(x.staedte).split(', ').map((st) => st + flagge(st)).join(', ')}<div class="t-sub">${x.von ? `${kurz(x.von)}–${dmy(x.bis || x.von)}` : ''}</div></td>
      <td class="num"><b>${eur2.format(x.anteil_biyon)}</b></td>
      <td class="num">${eur2.format(x.anteil_kba)}</td>
      <td class="num">${eur2.format(Number(x.anteil_biyon) + Number(x.anteil_kba))}</td>
      <td class="num"><button type="button" class="btn ghost merch-del" data-del="${x.id}">Löschen</button></td>
    </tr>`).join('');
  box.innerHTML = offenHtml + (merch.length ? `<div class="tbl-wrap"><table class="t merch-t"><thead><tr><th>Block</th><th>Städte</th><th class="num">Anteil Biyon 60 %</th><th class="num">Anteil KBA 40 %</th><th class="num">Gesamt</th><th></th></tr></thead><tbody>${zeilen}</tbody></table></div>` : '');
}

function initMerch() {
  const box = $('#tour-merch'); if (!box) return;
  box.addEventListener('input', (e) => {
    if (e.target.name !== 'biyon') return;
    const f = e.target.form, n = betragLesen(e.target.value);
    f.kba.placeholder = Number.isFinite(n) && n > 0 ? eur2.format(Math.round((n / 0.6) * 0.4 * 100) / 100) : 'wird berechnet';
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, b = offeneBloecke()[Number(f.dataset.i)]; if (!b) return;
    const biyon = betragLesen(f.biyon.value);
    if (!Number.isFinite(biyon) || biyon <= 0) { toast('Bitte den Anteil von Biyon als Betrag eintragen, z. B. 2.906,12'); f.biyon.focus(); return; }
    const kbaRoh = f.kba.value.trim() ? betragLesen(f.kba.value) : Math.round((biyon / 0.6) * 0.4 * 100) / 100;
    if (!Number.isFinite(kbaRoh)) { toast('Der Anteil KBA ist kein gültiger Betrag'); f.kba.focus(); return; }
    f.querySelector('button').disabled = true;
    const { data, error } = await sb.from('merch_abrechnungen').insert({ block: f.block.value.trim(), staedte: b.termine.map((t) => t.stadt).join(', '), von: b.von, bis: b.bis, anteil_biyon: biyon, anteil_kba: kbaRoh }).select().single();
    if (error) { f.querySelector('button').disabled = false; toast(/unique|duplicate/i.test(error.message) ? 'Diesen Block gibt es schon' : 'Speichern fehlgeschlagen: ' + error.message); return; }
    merch = [data, ...merch].sort((x, y) => ((x.bis || '') < (y.bis || '') ? 1 : -1));
    renderMerch(); toast(`Block ${data.block} eingetragen`);
  });
  box.addEventListener('click', async (e) => {
    const d = e.target.closest('[data-del]'); if (!d) return;
    if (!d.classList.contains('sicher')) { d.classList.add('sicher'); d.textContent = 'Wirklich löschen?'; setTimeout(() => { if (d.isConnected) { d.classList.remove('sicher'); d.textContent = 'Löschen'; } }, 4000); return; }
    const { error } = await sb.from('merch_abrechnungen').delete().eq('id', d.dataset.del);
    if (error) { toast('Löschen fehlgeschlagen: ' + error.message); return; }
    merch = merch.filter((x) => x.id !== d.dataset.del); renderMerch(); toast('Abrechnung gelöscht');
  });
}

/* ---------- Finale Abrechnungen des Veranstalters ---------- */
// Je Show gibt es 5.000 € Abschlag, etwa 6 Wochen nach dem letzten Termin eines Blocks kommt die finale Abrechnung.
const ABSCHLAG = 5000, WARTEN = 42;
const geld = (v, fett) => { const n = Number(v); const t = `${fett ? '<b>' : ''}${eur2.format(n)}${fett ? '</b>' : ''}`; return n < 0 ? `<span class="abr-neg">${t}</span>` : t; };

function erwarteteAbrechnungen() {
  const letzte = abrechnungen.map((x) => x.bis).filter(Boolean).sort().at(-1) || '0000-00-00';
  const offen = termine.filter((t) => t.datum > letzte && (t.kapazitaet || 0) > 0).sort((x, y) => (x.datum < y.datum ? -1 : 1));
  const bloecke = [];
  for (const t of offen) {
    const b = bloecke.at(-1);
    if (b && diffDays(b.bis, t.datum) <= BLOCK_PAUSE) { b.termine.push(t); b.bis = t.datum; } else bloecke.push({ von: t.datum, bis: t.datum, termine: [t] });
  }
  for (const b of bloecke) b.erwartet = addDays(b.bis, WARTEN);
  return bloecke;
}

// PDF des Veranstalters im Browser auslesen (pdf.js). Gespeichert werden nur die erkannten Zahlen, nicht die Datei.
let pdfVorschau = null;
const geldLesen = (t) => Number(t.replace(/[€\s]/g, '').replace(/\./g, '').replace(',', '.'));
async function pdfZeilen(file) {
  const pdfjs = await import('./vendor/pdf-4.10.38.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker-4.10.38.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  const zeilen = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const inhalt = await (await doc.getPage(n)).getTextContent();
    const reihen = [];
    for (const it of inhalt.items) {
      if (!it.str?.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let reihe = reihen.find((r) => Math.abs(r.y - y) < 3);
      if (!reihe) reihen.push(reihe = { y, teile: [] });
      reihe.teile.push({ x, t: it.str });
    }
    reihen.sort((a, b) => b.y - a.y).forEach((r) => zeilen.push(r.teile.sort((a, b) => a.x - b.x).map((t) => t.t).join(' ').replace(/\s+/g, ' ').trim()));
  }
  return zeilen;
}
function abrechnungAusZeilen(zeilen) {
  const BETRAG = /-?\d{1,3}(?:\.\d{3})*,\d{2}\s*€/g;
  const posten = [], ohne = [];
  let summe = null;
  for (const z of zeilen) {
    const betraege = (z.match(BETRAG) || []).map(geldLesen);
    const d = z.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(.*)$/);
    if (!d) { if (!summe && betraege.length >= 6) summe = betraege; continue; }
    const datum = `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`;
    const ort = d[4].split(/\s-?\d{1,3}(?:\.\d{3})*,\d{2}\s*€/)[0].trim();
    if (betraege.length < 6) { ohne.push(ort); continue; }
    // 7 Spalten: Einnahmen, Kosten, Gewinn, Anteil, Abschlag, Quellensteuer, Restgage (fehlt der Anteil, wird er errechnet)
    const [einnahmen, kosten, gewinn, ...rest] = betraege;
    const [anteil, abschlag, quellensteuer, restgage] = rest.length >= 4 ? rest : [Math.round((rest[0] + rest[1] + rest[2]) * 100) / 100, ...rest];
    posten.push({ datum, ort, einnahmen, kosten, gewinn, anteil, abschlag, quellensteuer, restgage });
  }
  posten.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  const sum = (k) => Math.round(posten.reduce((s, p) => s + p[k], 0) * 100) / 100;
  const s = { einnahmen: sum('einnahmen'), kosten: sum('kosten'), gewinn: sum('gewinn'), anteil: sum('anteil'), abschlag: sum('abschlag'), quellensteuer: sum('quellensteuer'), restgage: sum('restgage') };
  // Steht im PDF eine vollständige Gesamtzeile, gelten deren Beträge (keine Rundungsdifferenzen)
  const pdfSumme = summe && summe.length === 7 ? { einnahmen: summe[0], kosten: summe[1], gewinn: summe[2], anteil: summe[3], abschlag: summe[4], quellensteuer: summe[5], restgage: summe[6] } : null;
  const zeilenFehler = posten.filter((p) => Math.abs(p.anteil - p.abschlag - p.quellensteuer - p.restgage) > 0.05).map((p) => p.ort);
  // Gesamtzeile des PDFs (falls vorhanden) gegenprüfen: Einnahmen und Restgage
  const gesamtOk = !summe || (Math.abs(summe[0] - s.einnahmen) < 1 && Math.abs(summe.at(-1) - s.restgage) < 1);
  return { posten, ohne, summen: gesamtOk && pdfSumme ? pdfSumme : s, zeilenFehler, gesamtOk, gesamtZeile: !!summe };
}
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const zeitraumTitel = (von, bis) => {
  const [jv, mv] = von.split('-').map(Number), [jb, mb] = bis.split('-').map(Number);
  if (jv === jb && mv === mb) return `${MONATE[mv - 1]} ${jv}`;
  return jv === jb ? `${MONATE[mv - 1]} bis ${MONATE[mb - 1]} ${jb}` : `${MONATE[mv - 1]} ${jv} bis ${MONATE[mb - 1]} ${jb}`;
};
function vorschauHtml(v) {
  if (v.laedt) return '<div class="abr-pdf"><p class="merch-ok">PDF wird gelesen …</p></div>';
  if (v.fehler) return `<div class="abr-pdf"><div class="note">${icon('info')}<span>${esc(v.fehler)}</span></div><button type="button" class="btn ghost" data-pdf-weg>Schließen</button></div>`;
  const { posten, ohne, summen: s, zeilenFehler, gesamtOk, gesamtZeile } = v;
  const von = posten[0].datum, bis = posten.at(-1).datum;
  const doppelt = abrechnungen.find((x) => x.von === von && x.bis === bis);
  const pruef = zeilenFehler.length || !gesamtOk
    ? `<p class="abr-warn">Bitte prüfen: ${zeilenFehler.length ? `Bei ${zeilenFehler.map(esc).join(', ')} geht die Rechnung nicht auf. ` : ''}${!gesamtOk ? 'Die Summe weicht von der Gesamtzeile im PDF ab.' : ''}</p>`
    : `<p class="abr-gut">Alles stimmt: jede Zeile rechnet sich${gesamtZeile ? ' und die Summen passen zur Gesamtzeile im PDF' : ''}.</p>`;
  return `<form class="abr-pdf" data-pdf-form>
    <b>Erkannt: ${posten.length} Shows vom ${dmy(von)} bis ${dmy(bis)}</b>
    <dl class="abr-zahlen">
      <div><dt>Einnahmen</dt><dd>${geld(s.einnahmen)}</dd></div><div><dt>Gewinn</dt><dd>${geld(s.gewinn)}</dd></div>
      <div><dt>Anteil Biyon 60 %</dt><dd>${geld(s.anteil, true)}</dd></div><div><dt>Abschläge</dt><dd>${geld(s.abschlag)}</dd></div>
      <div><dt>Quellensteuer</dt><dd>${geld(s.quellensteuer)}</dd></div><div><dt>Restgage</dt><dd>${geld(s.restgage, true)}</dd></div>
    </dl>
    ${pruef}
    ${ohne.length ? `<p class="abr-info">Ohne Zahlen: ${ohne.map(esc).join(', ')}</p>` : ''}
    ${doppelt ? `<p class="abr-warn">Für diesen Zeitraum gibt es schon eine Abrechnung („${esc(doppelt.titel)}“).</p>` : ''}
    <div class="merch-felder">
      <label>Titel<input class="input" name="titel" required maxlength="80" value="${esc(zeitraumTitel(von, bis))}"></label>
      <label>Erhalten am<input class="input" name="erhalten" type="date" value="${today()}"></label>
      <button class="btn" type="submit">Abrechnung speichern</button>
      <button class="btn ghost" type="button" data-pdf-weg>Verwerfen</button>
    </div>
  </form>`;
}

function renderAbrechnungen() {
  const box = $('#tour-abr'); if (!box) return;
  const heute = today();
  const erw = erwarteteAbrechnungen();
  const naechste = erw[0];
  $('#abr-sum').textContent = naechste ? `Nächste erwartet um den ${dmy(naechste.erwartet)}` : '';
  const zeigen = erw.slice(0, 4);
  const erwHtml = erw.length ? `<div class="abr-erw">
      <h3>Als Nächstes erwartet</h3>
      <ol>${zeigen.map((b) => {
        const gespielt = b.bis < heute, tage = diffDays(heute, b.erwartet);
        return `<li class="${gespielt ? 'gespielt' : ''}">
          <span class="abr-wann"><b>${dmy(b.erwartet)}</b><small>${tage <= 0 ? 'überfällig' : tage === 1 ? 'morgen' : `in ${tage} Tagen`}</small></span>
          <span class="abr-was">${b.termine.map((t) => esc(t.stadt) + flagge(t.stadt)).join(', ')}<small>${kurz(b.von)}–${dmy(b.bis)} · ${b.termine.length} ${b.termine.length === 1 ? 'Show' : 'Shows'} · ${gespielt ? 'gespielt' : b.von <= heute ? 'läuft' : 'kommt noch'} · Abschläge ${eur0.format(b.termine.length * ABSCHLAG)}</small></span>
        </li>`;
      }).join('')}</ol>
      ${erw.length > zeigen.length ? `<p class="merch-ok">Danach noch ${erw.length - zeigen.length} weitere Blöcke mit ${erw.slice(4).reduce((s, b) => s + b.termine.length, 0)} Shows.</p>` : ''}
      <p class="tour-hinweis">Geschätzt: 6 Wochen nach dem letzten Termin eines Blocks (mehr als ${BLOCK_PAUSE} Tage Pause = neuer Block).</p>
    </div>` : '';
  const karten = abrechnungen.map((x) => {
    const posten = (Array.isArray(x.posten) ? x.posten : []).slice().sort((p, q) => (p.datum < q.datum ? -1 : 1));
    const best = posten.reduce((m, p) => (!m || p.anteil > m.anteil ? p : m), null), schwach = posten.filter((p) => p.gewinn < 0);
    return `<article class="abr-k">
      <div class="abr-kopf"><div><b>${esc(x.titel)}</b><div class="t-sub">${x.von ? `${dmy(x.von)}–${dmy(x.bis || x.von)}` : ''}${x.shows ? ` · ${x.shows} Shows` : ''}${x.erhalten_am ? ` · erhalten am ${dmy(x.erhalten_am)}` : ''}</div></div>
        <button type="button" class="btn ghost merch-del" data-abr-del="${x.id}">Löschen</button></div>
      <dl class="abr-zahlen">
        <div><dt>Einnahmen</dt><dd>${geld(x.einnahmen)}</dd></div>
        <div><dt>Gewinn</dt><dd>${geld(x.gewinn)}</dd></div>
        <div><dt>Anteil Biyon 60 %</dt><dd>${geld(x.anteil, true)}</dd></div>
        <div><dt>Abschläge</dt><dd>${geld(x.abschlag)}</dd></div>
        <div><dt>Quellensteuer</dt><dd>${geld(x.quellensteuer)}</dd></div>
        <div><dt>Restgage</dt><dd>${geld(x.restgage, true)}</dd></div>
      </dl>
      ${Number(x.restgage) < 0 ? `<p class="abr-info">Die Abschläge waren ${eur2.format(-Number(x.restgage))} höher als der Anteil nach Quellensteuer.</p>` : ''}
      ${best ? `<p class="abr-info">Stärkste Show: ${esc(best.ort)} mit ${eur2.format(best.anteil)} Anteil.${schwach.length ? ` Mit Verlust: ${schwach.map((p) => esc(p.ort)).join(', ')}.` : ''}</p>` : ''}
      ${x.notiz ? `<p class="abr-info">${esc(x.notiz)}</p>` : ''}
      ${posten.length ? `<details class="abr-det"><summary>Alle ${posten.length} Shows ansehen</summary><div class="tbl-wrap"><table class="t abr-t">
        <thead><tr><th>Datum</th><th>Ort</th><th class="num">Einnahmen</th><th class="num">Kosten</th><th class="num">Gewinn</th><th class="num">Anteil 60 %</th><th class="num">Abschlag</th><th class="num">Quellensteuer</th><th class="num">Restgage</th></tr></thead>
        <tbody>${posten.map((p) => `<tr><td>${dmy(p.datum)}</td><td>${esc(p.ort)}${flagge(p.ort)}</td><td class="num">${geld(p.einnahmen)}</td><td class="num">${geld(p.kosten)}</td><td class="num">${geld(p.gewinn)}</td><td class="num">${geld(p.anteil, true)}</td><td class="num">${geld(p.abschlag)}</td><td class="num">${geld(p.quellensteuer)}</td><td class="num">${geld(p.restgage)}</td></tr>`).join('')}</tbody>
      </table></div></details>` : ''}
    </article>`;
  }).join('');
  const formHtml = `<details class="abr-neu"><summary>Neue Abrechnung eintragen</summary>
    <form class="merch-felder abr-form">
      <label>Titel<input class="input" name="titel" required maxlength="80" placeholder="z. B. Dezember 2026"></label>
      <label>Erste Show<input class="input" name="von" type="date" required value="${naechste?.von || ''}"></label>
      <label>Letzte Show<input class="input" name="bis" type="date" required value="${naechste && naechste.bis < heute ? naechste.bis : ''}"></label>
      <label>Shows<input class="input num" name="shows" inputmode="numeric" placeholder="${naechste ? naechste.termine.length : ''}"></label>
      <label>Einnahmen<input class="input num" name="einnahmen" inputmode="decimal" placeholder="0,00 €"></label>
      <label>Kosten<input class="input num" name="kosten" inputmode="decimal" placeholder="0,00 €"></label>
      <label>Anteil Biyon 60 %<input class="input num" name="anteil" inputmode="decimal" placeholder="0,00 €" required></label>
      <label>Abschläge<input class="input num" name="abschlag" inputmode="decimal" placeholder="5.000 € je Show"></label>
      <label>Quellensteuer<input class="input num" name="quellensteuer" inputmode="decimal" placeholder="0,00 €"></label>
      <label>Restgage<input class="input num" name="restgage" inputmode="decimal" placeholder="wird berechnet"></label>
      <label>Erhalten am<input class="input" name="erhalten" type="date" value="${heute}"></label>
      <button class="btn" type="submit">Speichern</button>
    </form></details>`;
  const pdfHtml = pdfVorschau ? vorschauHtml(pdfVorschau) : `<label class="abr-drop" data-pdf-drop><input type="file" accept="application/pdf" data-pdf hidden><b>Abrechnung als PDF hochladen</b><span>oder hierher ziehen · die Zahlen werden automatisch ausgelesen</span></label>`;
  box.innerHTML = erwHtml + pdfHtml + karten + formHtml;
}

async function pdfLesen(file) {
  if (!file) return;
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { toast('Bitte eine PDF-Datei wählen'); return; }
  pdfVorschau = { laedt: true }; renderAbrechnungen();
  try {
    const erg = abrechnungAusZeilen(await pdfZeilen(file));
    pdfVorschau = erg.posten.length ? erg : { fehler: 'In der PDF wurden keine Show-Zeilen erkannt (Datum, Ort, Beträge). Bitte die Zahlen unten von Hand eintragen.' };
  } catch (err) { pdfVorschau = { fehler: 'Die PDF konnte nicht gelesen werden: ' + (err.message || err) }; }
  renderAbrechnungen();
}

function initAbrechnungen() {
  const box = $('#tour-abr'); if (!box) return;
  box.addEventListener('change', (e) => { if (e.target.matches('[data-pdf]')) pdfLesen(e.target.files[0]); });
  box.addEventListener('dragover', (e) => { const z = e.target.closest('[data-pdf-drop]'); if (z) { e.preventDefault(); z.classList.add('over'); } });
  box.addEventListener('dragleave', (e) => e.target.closest?.('[data-pdf-drop]')?.classList.remove('over'));
  box.addEventListener('drop', (e) => { const z = e.target.closest('[data-pdf-drop]'); if (!z) return; e.preventDefault(); z.classList.remove('over'); pdfLesen(e.dataTransfer.files[0]); });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.matches('[data-pdf-form]')) {
      const f = e.target, v = pdfVorschau, s = v.summen;
      f.querySelector('button[type=submit]').disabled = true;
      const { data, error } = await sb.from('tour_abrechnungen').insert({ titel: f.titel.value.trim(), von: v.posten[0].datum, bis: v.posten.at(-1).datum, erhalten_am: f.erhalten.value || null, shows: v.posten.length, ...s, posten: v.posten, notiz: v.ohne.length ? 'Ohne Zahlen in dieser Abrechnung: ' + v.ohne.join(', ') + '.' : null }).select().single();
      if (error) { f.querySelector('button[type=submit]').disabled = false; toast('Speichern fehlgeschlagen: ' + error.message); return; }
      pdfVorschau = null;
      abrechnungen = [data, ...abrechnungen].sort((x, y) => ((x.bis || '') < (y.bis || '') ? 1 : -1));
      renderAbrechnungen(); toast(`Abrechnung ${data.titel} gespeichert`);
      return;
    }
    const f = e.target, z = (n) => (f[n].value.trim() ? betragLesen(f[n].value) : null);
    const shows = Number(f.shows.value || f.shows.placeholder) || null;
    const werte = { einnahmen: z('einnahmen'), kosten: z('kosten'), anteil: z('anteil'), abschlag: z('abschlag'), quellensteuer: z('quellensteuer'), restgage: z('restgage') };
    const kaputt = Object.entries(werte).find(([, v]) => v != null && !Number.isFinite(v));
    if (kaputt) { toast(`${kaputt[0][0].toUpperCase() + kaputt[0].slice(1)} ist kein gültiger Betrag`); f[kaputt[0]].focus(); return; }
    if (werte.anteil == null) { toast('Bitte den Anteil von Biyon eintragen'); f.anteil.focus(); return; }
    if (werte.abschlag == null && shows) werte.abschlag = shows * ABSCHLAG;
    if (werte.restgage == null) werte.restgage = Math.round((werte.anteil - (werte.abschlag || 0) - (werte.quellensteuer || 0)) * 100) / 100;
    const gewinn = werte.einnahmen != null && werte.kosten != null ? Math.round((werte.einnahmen - werte.kosten) * 100) / 100 : null;
    f.querySelector('button').disabled = true;
    const { data, error } = await sb.from('tour_abrechnungen').insert({ titel: f.titel.value.trim(), von: f.von.value, bis: f.bis.value, shows, gewinn, erhalten_am: f.erhalten.value || null, ...werte }).select().single();
    if (error) { f.querySelector('button').disabled = false; toast('Speichern fehlgeschlagen: ' + error.message); return; }
    abrechnungen = [data, ...abrechnungen].sort((x, y) => ((x.bis || '') < (y.bis || '') ? 1 : -1));
    renderAbrechnungen(); toast(`Abrechnung ${data.titel} gespeichert`);
  });
  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-pdf-weg]')) { pdfVorschau = null; renderAbrechnungen(); return; }
    const d = e.target.closest('[data-abr-del]'); if (!d) return;
    if (!d.classList.contains('sicher')) { d.classList.add('sicher'); d.textContent = 'Wirklich löschen?'; setTimeout(() => { if (d.isConnected) { d.classList.remove('sicher'); d.textContent = 'Löschen'; } }, 4000); return; }
    const { error } = await sb.from('tour_abrechnungen').delete().eq('id', d.dataset.abrDel);
    if (error) { toast('Löschen fehlgeschlagen: ' + error.message); return; }
    abrechnungen = abrechnungen.filter((x) => x.id !== d.dataset.abrDel); renderAbrechnungen(); toast('Abrechnung gelöscht');
  });
}

/* ---------- Nächster Block mit Fahrzeiten ---------- */
// Ein Block sind aufeinanderfolgende Termine mit höchstens 4 Tagen Pause (wie bei der Merchandise-Abrechnung).
const routen = new Map();
function naechsterBlock() {
  const heute = today();
  const kommend = termine.filter((t) => t.datum >= heute && (t.kapazitaet || 0) > 0).sort((x, y) => (x.datum < y.datum ? -1 : 1));
  if (!kommend.length) return null;
  const block = [kommend[0]];
  for (const t of kommend.slice(1)) { if (diffDays(block.at(-1).datum, t.datum) <= BLOCK_PAUSE) block.push(t); else break; }
  return block;
}
// Anreise zum ersten Termin eines Blocks über 5 Stunden: Flüge ab Köln/Bonn oder Düsseldorf zum Flughafen nahe der Show (Funktion tour-fluege).
// Zwischen den Terminen eines Blocks wird gefahren, deshalb nur für die erste Show.
const FLUG_AB_MIN = 300;
const fluege = new Map();
const flugKey = (t) => `${t.rueck ? 'rueck:' : ''}${t.stadt}|${t.datum}`;
function flugHtml(t) {
  const r = fluege.get(flugKey(t));
  const kopf = `<span class="fl-tag">${t.rueck ? 'Rückflug' : 'Flug'}</span>`;
  if (!r) return `${kopf}<span class="fl-info">Über 5 Stunden Fahrt: ${t.rueck ? 'Rückflüge nach Köln/Bonn oder Düsseldorf' : 'Flüge ab Köln/Bonn oder Düsseldorf'} werden gesucht …</span>`;
  const neu = `<button type="button" class="btn ghost fl-neu" data-flug-neu="${esc(flugKey(t))}">Neu suchen</button>`;
  if (r.fehler) {
    const limit = /monthly usage|usage.limit|platform-feature-disabled/i.test(r.fehler);
    const codes = (r.flughaefen || []).map((f) => f.code).join(','), koeln = 'CGN,DUS';
    const tag = t.rueck ? addDays(t.datum, 1) : t.vortag ? addDays(t.datum, -1) : t.datum;
    const frage = `Flights from ${t.rueck ? codes : koeln} to ${t.rueck ? koeln : codes} on ${tag} one way`;
    return `${kopf}<div class="fl-box"><span class="fl-info">${limit ? 'Automatische Flugsuche pausiert: Das Monatsguthaben bei Apify ist aufgebraucht.' : 'Die Flugsuche hat gerade nicht geklappt.'}</span>
      <div class="fl-fuss">${codes ? `<a href="https://www.google.com/travel/flights?hl=de&curr=EUR&q=${encodeURIComponent(frage)}" target="_blank" rel="noopener">Bei Google Flights suchen</a>` : ''}${neu}</div></div>`;
  }
  const namen = { CGN: 'Köln-Bonn', DUS: 'Düsseldorf', ...Object.fromEntries((r.flughaefen || []).map((f) => [f.code, f.name])), ...(r.namen || {}) };
  const fh = (code) => code ? `${esc(namen[code] || code)} (${esc(code)})` : '';
  const zuShow = new Map((r.flughaefen || []).map((f) => [f.code, f]));
  const ziel = (r.flughaefen || []).map((f) => fh(f.code)).join(', ');
  const weiter = (code) => { const f = zuShow.get(code); return f?.fahrt_min != null ? `<em class="fl-weiter">${t.rueck ? `vorher ${dauer(f.fahrt_min)} Fahrt von ${esc(t.stadt)} zum Flughafen` : `dann ${dauer(f.fahrt_min)} Fahrt nach ${esc(t.stadt)}`}${f.fahrt_km != null ? ` (${nf.format(Math.round(f.fahrt_km))} km)` : ''}</em>` : ''; };
  const wann = r.tag === 'danach' ? `am Tag nach der Show, ${TAGE[weekday(r.flugdatum)].slice(0, 2)}. ${kurz(r.flugdatum)}` : r.tag === 'show' ? `am Showtag früh, ${TAGE[weekday(r.flugdatum)].slice(0, 2)}. ${kurz(r.flugdatum)}` : `am Vortag, ${TAGE[weekday(r.flugdatum)].slice(0, 2)}. ${kurz(r.flugdatum)}`;
  const liste = (r.fluege || []).map((f) => `<li><b>${esc(f.ab)}</b> ${fh(f.von)} → <b>${esc(f.an)}</b> ${fh(f.nach)}${f.ueber_nacht ? ' (+1)' : ''}${weiter(t.rueck ? f.von : f.nach)}<span>${esc(f.airline)}${f.nummer ? ` ${esc(f.nummer)}` : ''} · ${f.stopps ? `${f.stopps} Umstieg${f.umstieg ? ` in ${String(f.umstieg).split(/,\s*/).map(fh).join(', ')}` : ''}` : 'Direkt'}${f.dauer ? ` · Flug ${esc(f.dauer)}` : ''}${f.preis ? ` · ab ${eur0.format(f.preis)}` : ''}</span></li>`).join('');
  const stand = r.gesucht_at ? new Date(r.gesucht_at).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  return `${kopf}<div class="fl-box">
    <div class="fl-kopf">${(r.fluege || []).length ? `${t.rueck ? 'Rückflüge' : 'Flüge'} ${wann}` : `Keine Flüge gefunden (${wann})`} ${t.rueck ? `ab ${ziel} nach Köln-Bonn (CGN) oder Düsseldorf (DUS)` : `nach ${ziel}`}</div>
    ${liste ? `<ul>${liste}</ul>` : ''}
    <div class="fl-fuss"><a href="${esc(r.link || '#')}" target="_blank" rel="noopener">In Google Flights ansehen</a>${stand ? `<span>Stand ${stand}</span>` : ''}${neu}</div>
  </div>`;
}
async function ladeFluege(ziele, neu) {
  const fehlt = neu ? ziele : ziele.filter((t) => !fluege.has(flugKey(t)));
  if (!fehlt.length) return;
  if (neu) fehlt.forEach((t) => fluege.delete(flugKey(t)));
  const zeichne = () => fehlt.forEach((t) => { const li = document.querySelector(`[data-flug="${CSS.escape(flugKey(t))}"]`); if (li) li.innerHTML = flugHtml(t); });
  zeichne();
  const { data, error } = await sb.functions.invoke('tour-fluege', { body: { ziele: fehlt.map((t) => ({ stadt: t.stadt, datum: t.datum, rueck: !!t.rueck, vortag: !!t.vortag })), neu: !!neu } });
  const liste = data?.fluege || [];
  for (const t of fehlt) fluege.set(flugKey(t), liste.find((x) => x.stadt === t.stadt && x.datum === t.datum && !!x.rueck === !!t.rueck) || { fehler: error?.message || data?.reason || 'Keine Antwort' });
  zeichne();
}
const dauer = (min) => { if (min == null) return '–'; const m = Math.round(min / 5) * 5, h = Math.floor(m / 60), r = m % 60; return h ? `${h} Std.${r ? ` ${r} Min.` : ''}` : `${r} Min.`; };

/** Kalendertermine rund um den Block (Tag davor bis Tag danach). Termine mit Ort aus tour_stopps sind Stationen der Route. */
async function blockKalender(block) {
  const von = addDays(block[0].datum, -1), bis = addDays(block.at(-1).datum, 1);
  const sieht = darf('wochenplan'); // den Kalender selbst dürfen nicht alle lesen, eingetragene Stationen schon
  const [k, s] = await Promise.all([
    sieht ? sb.from('termine').select('id,titel,beginn,ende,ganztag,ort').eq('kalender', 'Biyon David').gte('beginn', addDays(von, -7)).lte('beginn', addDays(bis, 1)).order('beginn') : null,
    sb.from('tour_stopps').select('*').gte('datum', addDays(von, -30)).lte('datum', addDays(bis, 30)),
  ]);
  const stopps = s.data || [];
  if (!sieht || k.error) return stopps.filter((x) => x.datum >= von && x.datum <= bis).map((x) => ({ key: x.id, titel: x.titel, datum: x.datum, min: 9 * 60, zeit: '', ort: x.ort, stopp: x }));
  const da = new Map();
  for (const x of k.data || []) {
    const start = berlinDay(x.beginn), ende = x.ende ? berlinDay(new Date(Date.parse(x.ende) - 1000).toISOString()) : start;
    if (ende < von || start > bis) continue;
    const datum = start < von ? von : start, zeit = x.ganztag ? '' : berlinTime(x.beginn);
    if (!da.has(`${datum}|${x.titel}`)) da.set(`${datum}|${x.titel}`, { key: x.id, titel: x.titel, datum, min: zeit ? Number(zeit.slice(0, 2)) * 60 + Number(zeit.slice(3, 5)) : 9 * 60, zeit: zeit ? `${zeit} Uhr` : 'ganztägig', vorschlag: x.ort || '' });
  }
  const liste = [...da.values()];
  for (const t of liste) {
    const gleich = stopps.filter((x) => x.titel === t.titel);
    // verschobener Termin: gleicher Titel, sonst eindeutig
    t.stopp = gleich.find((x) => x.datum === t.datum) || (gleich.length === 1 && liste.filter((x) => x.titel === t.titel).length === 1 ? gleich[0] : null);
    t.ort = t.stopp?.ort || '';
  }
  return liste;
}

let blockTermine = [], blockFluege = [], blockLauf = 0;
async function renderBlock() {
  const sec = $('#tour-block'); if (!sec) return;
  const block = naechsterBlock();
  if (!block) { sec.hidden = true; return; }
  sec.hidden = false;
  const lauf = ++blockLauf;
  const tage = diffDays(today(), block[0].datum);
  blockTermine = await blockKalender(block).catch(() => []);
  if (lauf !== blockLauf) return;
  const vor = (a, b) => (a.datum === b.datum ? a.min - b.min : a.datum < b.datum ? -1 : 1);
  const stationen = [...block.map((t) => ({ show: t, name: t.stadt, datum: t.datum, min: 20 * 60 })), ...blockTermine.filter((t) => t.ort).map((t) => ({ termin: t, name: t.ort, datum: t.datum, min: t.min }))].sort(vor);
  const lose = blockTermine.filter((t) => !t.ort).sort(vor);
  const extra = stationen.length - block.length;
  $('#block-sub').textContent = `${kurz(stationen[0].datum)}–${dmy(stationen.at(-1).datum)} · ${block.length} Shows${extra ? ` und ${extra === 1 ? 'eine weitere Station' : `${extra} weitere Stationen`}` : ''} · ${tage <= 0 ? 'läuft' : tage === 1 ? 'ab morgen' : `in ${tage} Tagen`}`;
  const orte = stationen.map((x) => x.name);
  const key = orte.join('|');
  let r = routen.get(key);
  if (!r) {
    $('#block-body').innerHTML = '<p class="merch-ok">Fahrzeiten werden berechnet …</p>';
    const { data, error } = await sb.functions.invoke('tour-route', { body: { staedte: orte } });
    if (lauf !== blockLauf) return;
    r = error || !data?.ok ? { fehler: error?.message || data?.reason || 'Unbekannter Fehler' } : data;
    if (!r.fehler) routen.set(key, r);
  }
  const start = r.start || 'Zuhause';
  // Im Link an Google nur der Ort, nicht die Hausadresse.
  const mapsStart = 'Grafschaft, Landkreis Ahrweiler';
  $('#block-maps').href = `https://www.google.com/maps/dir/${[mapsStart, ...orte, mapsStart].map((x) => encodeURIComponent(x)).join('/')}`;
  const strecken = r.strecken || [];
  const tag = (d) => `${TAGE[weekday(d)].slice(0, 2)}, ${kurz(d)}`;
  const leg = (i) => strecken[i]?.minuten != null ? `<span class="leg"><b>${dauer(strecken[i].minuten)}</b>${strecken[i].km != null ? ` · ${nf.format(Math.round(strecken[i].km))} km` : ''}</span>` : '<span class="leg">–</span>';
  const heute = today(), erste = stationen[0], letzte = stationen.at(-1);
  // Über 5 Stunden Anreise: Flug dazu. Zu einem Drehtag geht es am Tag vorher, weil es dort meist früh losgeht.
  const hin = (strecken[0]?.minuten || 0) > FLUG_AB_MIN && erste.datum >= heute ? { stadt: erste.name, datum: erste.datum, vortag: !!erste.termin } : null;
  const rueck = (strecken[stationen.length]?.minuten || 0) > FLUG_AB_MIN && letzte.datum >= heute ? { stadt: letzte.name, datum: letzte.datum, rueck: true } : null;
  blockFluege = [hin, rueck].filter(Boolean);
  const flugZeile = (t) => t ? `<li class="bl-flug" data-flug="${esc(flugKey(t))}">${flugHtml(t)}</li>` : '';
  const ortKnopf = (t) => `<button type="button" class="btn ghost bl-ort" data-ort="${esc(t.key)}" aria-label="${t.ort ? 'Ort ändern' : 'Ort eintragen'}: ${esc(t.titel)}">Ort<span class="bl-breit"> ${t.ort ? 'ändern' : 'eintragen'}</span></button>`;
  const loseZeilen = (von, bis) => lose.filter((t) => (!von || vor(t, von) >= 0) && (!bis || vor(t, bis) < 0)).map((t) => `<li class="bl-termin"><span class="bl-tag">${tag(t.datum)}</span>${icon('cal')}<span class="bl-text">${esc(t.titel)} <em>${esc(t.zeit)}</em></span>${ortKnopf(t)}</li>`).join('');
  const zeilen = [loseZeilen(null, erste), `<li class="bl-fahrt">${leg(0)}<span class="bl-strecke">${esc(start)} → ${esc(erste.name)}</span></li>${flugZeile(hin)}`];
  stationen.forEach((x, i) => {
    zeilen.push(x.show ? `<li class="bl-show"><span class="bl-tag">${tag(x.datum)}</span><b>${esc(x.name)}</b>${flagge(x.name)}</li>`
      : `<li class="bl-show bl-station"><span class="bl-tag">${tag(x.datum)}</span>${icon('cal')}<span class="bl-text"><b>${esc(x.termin.titel)}</b> <em>${esc([x.name, x.termin.zeit].filter(Boolean).join(' · '))}</em>${strecken.length && strecken[i]?.minuten == null ? '<em class="bl-warn">Ort nicht gefunden, bitte genauer eintragen, z. B. „Name, Stadt“.</em>' : ''}</span>${ortKnopf(x.termin)}</li>`);
    const n = stationen[i + 1];
    zeilen.push(loseZeilen(x, n));
    if (!n) return;
    const frei = diffDays(x.datum, n.datum) - 1;
    zeilen.push(`<li class="bl-fahrt">${leg(i + 1)}<span class="bl-strecke">${esc(x.name)} → ${esc(n.name)}${frei > 0 ? ` <em>${frei === 1 ? '1 Tag ohne Show' : `${frei} Tage ohne Show`} dazwischen</em>` : ''}</span></li>`);
  });
  zeilen.push(`<li class="bl-fahrt">${leg(stationen.length)}<span class="bl-strecke">${esc(letzte.name)} → ${esc(start)}</span></li>${flugZeile(rueck)}`);
  const sumMin = strecken.reduce((s, x) => s + (x.minuten || 0), 0), sumKm = strecken.reduce((s, x) => s + (Number(x.km) || 0), 0);
  $('#block-body').innerHTML = r.fehler
    ? `<div class="note">${icon('info')}<span>Fahrzeiten konnten nicht berechnet werden: ${esc(r.fehler)}</span></div>`
    : `<ol class="bl-liste">${zeilen.join('')}</ol><p class="tour-hinweis">Insgesamt etwa <b>${dauer(sumMin)}</b> Fahrt und ${nf.format(Math.round(sumKm))} km. Grobe Werte für das Auto ohne Verkehr und Pausen.${blockTermine.length ? ' Termine kommen aus Biyons Kalender. Sobald bei einem Termin ein Ort steht, wird er als Station in die Route eingerechnet.' : ''}${hin ? ` Weil die Anreise über 5 Stunden dauert, stehen Flüge ab Köln/Bonn oder Düsseldorf dabei: ${hin.vortag ? 'am Tag vor dem Termin' : 'am Showtag mit Abflug vor 13 Uhr, sonst am Vortag'}.` : ''}${rueck ? ' Weil der Heimweg über 5 Stunden dauert, stehen Rückflüge am Tag danach dabei.' : ''}${hin || rueck ? ' Preise je Person, Stand der Suche.' : ''}</p>`;
  const body = $('#block-body');
  if (!body.dataset.fl) { body.dataset.fl = '1'; body.addEventListener('click', blockKlick); body.addEventListener('submit', ortSpeichern); }
  if (!r.fehler) ladeFluege(blockFluege);
}

function blockKlick(e) {
  const f = e.target.closest('[data-flug-neu]');
  if (f) { const t = blockFluege.find((x) => flugKey(x) === f.dataset.flugNeu); if (t) ladeFluege([t], true); return; }
  if (e.target.closest('[data-ort-zu]')) { renderBlock(); return; }
  const weg = e.target.closest('[data-ort-weg]');
  if (weg) { ortSetzen(blockTermine.find((x) => x.key === weg.dataset.ortWeg), ''); return; }
  const o = e.target.closest('[data-ort]'); if (!o) return;
  const t = blockTermine.find((x) => x.key === o.dataset.ort), li = o.closest('li'); if (!t) return;
  li.className = 'bl-form';
  li.innerHTML = `<form data-key="${esc(t.key)}"><label><span>Wo ist „${esc(t.titel)}“?</span><input class="input" name="ort" maxlength="120" required value="${esc(t.ort || t.vorschlag || '')}" placeholder="Stadt oder Name, Stadt" autocomplete="off"></label>
    <button type="submit" class="btn primary">Speichern</button>${t.ort ? `<button type="button" class="btn" data-ort-weg="${esc(t.key)}">Aus der Route nehmen</button>` : ''}<button type="button" class="btn ghost" data-ort-zu>Abbrechen</button></form>`;
  li.querySelector('input').focus();
}
function ortSpeichern(e) {
  e.preventDefault();
  const ort = e.target.elements.ort.value.trim(); if (ort.length < 2) return;
  ortSetzen(blockTermine.find((x) => x.key === e.target.dataset.key), ort);
}
async function ortSetzen(t, ort) {
  if (!t) return;
  const tab = sb.from('tour_stopps');
  const { error } = !ort ? await tab.delete().eq('id', t.stopp.id) : t.stopp ? await tab.update({ ort, datum: t.datum }).eq('id', t.stopp.id) : await tab.insert({ datum: t.datum, titel: t.titel, ort });
  if (error) { toast('Der Ort konnte nicht gespeichert werden'); return; }
  toast(ort ? 'Ort gespeichert, Route neu berechnet' : 'Termin aus der Route genommen');
  renderBlock();
}

/* ---------- Werbekosten ---------- */
function vorStand(stand) {
  const staende = [...new Set(vvk.map((r) => r.stand))].sort();
  const i = staende.indexOf(stand);
  return i > 0 ? staende[i - 1] : stand ? addDays(stand, -7) : null;
}
function werbKpi(stand, woche) {
  if (!werbung.length || !stand) return '';
  const vor = vorStand(stand);
  const w = werbSumme(vor, stand, S.tour);
  const gesamt = werbSumme('0000', '9999', S.tour);
  return `<div class="kpi"><div class="kpi-l"><span>Werbekosten letzte Woche</span></div><div class="kpi-v">${eur0.format(w)}</div>
    <div class="kpi-d">${w && woche ? `≈ ${eur2.format(w / woche)} pro verkaufter Karte · ` : ''}seit Nov. 2024 ${eur0.format(gesamt)}</div></div>`;
}
function werbPanel(stand) {
  if (!werbung.length) return '';
  const heute = today();
  const vor = stand ? vorStand(stand) : addDays(heute, -7);
  const je = new Map();
  for (const w of werbung) {
    if (S.tour !== 'alle' && w.tour !== S.tour) continue;
    const x = je.get(w.kampagne) || { woche: 0, tage30: 0, gesamt: 0, letzter: w.datum };
    const a = Number(w.ausgaben);
    x.gesamt += a; if (w.datum > vor && w.datum <= (stand || heute)) x.woche += a; if (w.datum > addDays(heute, -30)) x.tage30 += a;
    if (w.datum > x.letzter) x.letzter = w.datum;
    je.set(w.kampagne, x);
  }
  const liste = [...je].sort((a, b) => b[1].tage30 - a[1].tage30 || (b[1].letzter > a[1].letzter ? 1 : -1));
  const aktiv = liste.filter(([, x]) => x.tage30 > 0), alt = liste.filter(([, x]) => !x.tage30);
  const zeile = ([n, x]) => `<tr><td>${esc(n)}</td><td class="num">${x.woche ? eur2.format(x.woche) : '–'}</td><td class="num">${x.tage30 ? eur2.format(x.tage30) : '–'}</td><td class="num">${eur2.format(x.gesamt)}</td></tr>`;
  return `<details class="panel tour-werbung"${aktiv.length ? ' open' : ''}><summary class="panel-h"><h2>Werbekampagnen</h2><span class="sub">${aktiv.length} in den letzten 30 Tagen aktiv · ${eur0.format(aktiv.reduce((s, [, x]) => s + x.tage30, 0))}</span></summary>
    <div class="tbl-wrap"><table class="t"><thead><tr><th>Kampagne (Meta)</th><th class="num">Letzte Woche</th><th class="num">Letzte 30 Tage</th><th class="num">Seit Nov. 2024</th></tr></thead>
    <tbody>${aktiv.map(zeile).join('')}${alt.length ? `<tr class="tour-kopf"><td colspan="4"><b>Ältere Kampagnen</b></td></tr>${alt.map(zeile).join('')}` : ''}</tbody></table></div></details>`;
}
/** Werbekosten von Gewinnspiel-Kampagnen für eine Stadt. */
function gewinnspielKosten(stadt) {
  const basis = String(stadt).toLowerCase().replace(/\s+(am|an der|in der|im)\s.*$/, '');
  return werbung.filter((w) => w.stadt && w.stadt.toLowerCase().replace(/\s+(am|an der|in der|im)\s.*$/, '') === basis).reduce((s, w) => s + Number(w.ausgaben), 0);
}

/* ---------- Gästeliste (WhatsApp-Gruppe „Gästeliste“ über den Mac, oder von Hand) ---------- */
async function ladeGaeste() {
  const [g, h, w] = await Promise.all([
    sb.from('tour_gaeste').select('id,termin_id,name,begleitung,quelle,gesendet_am,bearbeitet').eq('geloescht', false).order('gesendet_am', { ascending: true, nullsFirst: false }).order('created_at'),
    sb.from('tour_gaeste_hinweise').select('*').eq('erledigt', false).order('gesendet_am', { ascending: false }).limit(50),
    sb.from('plattform_sync').select('quelle,letzter_lauf,info').in('quelle', ['gaesteliste-mac', 'gaesteliste']),
  ]);
  if (g.error) throw g.error;
  gaeste = g.data; hinweise = h.data || []; waStand = Object.fromEntries((w.data || []).map((x) => [x.quelle, x]));
}
const gaesteVon = (id) => gaeste.filter((g) => g.termin_id === id);
const personen = (liste) => liste.reduce((s, g) => s + 1 + (g.begleitung || 0), 0);
const anzahlText = (liste) => { const p = personen(liste); return `${nf.format(liste.length)} ${liste.length === 1 ? 'Eintrag' : 'Einträge'}, ${nf.format(p)} ${p === 1 ? 'Person' : 'Personen'}`; };
const zeitKurz = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
function macStatus() {
  const m = waStand['gaesteliste-mac'];
  if (!m) return { ok: false, text: 'Der WhatsApp-Abgleich auf dem Mac ist noch nicht eingerichtet.' };
  const alt = (Date.now() - new Date(m.letzter_lauf)) / 6e4;
  if (alt > 3) return { ok: false, text: `Mac nicht erreichbar (zuletzt ${zeitKurz(m.letzter_lauf)}). Der Abgleich startet, sobald er wieder an ist.` };
  if (/fehlt|Fehler/.test(m.info || '')) return { ok: false, text: m.info };
  const g = waStand.gaesteliste;
  if (/^WhatsApp getrennt/.test(g?.info || '')) return { ok: false, text: `${g.info}.` };
  return { ok: true, text: g ? `Zuletzt aus WhatsApp geholt: ${zeitKurz(g.letzter_lauf)}` : 'Mac verbunden.' };
}
function gaesteInhalt(t) {
  const liste = gaesteVon(t.id), st = macStatus();
  const zeile = (g) => `<tr data-gid="${g.id}">
    <td><input class="input" data-g="name" value="${esc(g.name)}" aria-label="Name"></td>
    <td class="num"><input class="input g-zahl" type="number" min="0" max="20" data-g="begleitung" value="${g.begleitung}" aria-label="Begleitpersonen von ${esc(g.name)}"></td>
    <td class="g-quelle">${g.quelle === 'whatsapp' ? `WhatsApp ${g.gesendet_am ? dmy(g.gesendet_am.slice(0, 10)).slice(0, 6) : ''}${g.bearbeitet ? ' · bearbeitet' : ''}` : 'von Hand'}</td>
    <td><button type="button" class="btn ghost g-weg" data-ga="weg" aria-label="${esc(g.name)} entfernen">✕</button></td></tr>`;
  return `<div class="g-kopf"><div class="t-dh">Gästeliste${liste.length ? ` · ${anzahlText(liste)}` : ''}</div>
      <span class="spacer"></span>
      <button type="button" class="btn" data-ga="aktualisieren">Aus WhatsApp aktualisieren</button>
      ${liste.length ? `<button type="button" class="btn primary" data-ga="kopieren" data-tid="${t.id}">${icon('copy')}Liste kopieren</button>` : ''}</div>
    <div class="g-status ${st.ok ? '' : 'warn'}" data-gstatus>${esc(st.text)}</div>
    ${liste.length ? '' : '<p class="muted g-leer">Noch keine Gäste für diesen Termin.</p>'}
    <form id="g-neu-${t.id}" data-ga-form></form>
    <table class="g-t">${liste.length ? '<thead><tr><th>Name</th><th class="num">Begleitung</th><th>Quelle</th><th></th></tr></thead>' : ''}<tbody>${liste.map(zeile).join('')}</tbody>
      <tfoot><tr class="g-neu">
        <td><input class="input" form="g-neu-${t.id}" name="name" placeholder="Neuer Gast: Name" aria-label="Neuer Gast" required maxlength="120"></td>
        <td class="num"><input class="input g-zahl" form="g-neu-${t.id}" name="begleitung" title="Begleitpersonen" type="number" min="0" max="20" value="0" aria-label="Begleitpersonen"></td>
        <td colspan="2"><button type="submit" form="g-neu-${t.id}" class="btn g-add">${icon('plus')}Hinzufügen</button></td>
      </tr></tfoot></table>`;
}
function gaesteNeuZeichnen(tid) {
  renderGaesteSeite();
  const row = document.querySelector(`#tour-body tr[data-id="${tid}"]:not(.tour-detail) .t-gz`);
  const n = personen(gaesteVon(tid));
  if (row) row.textContent = `${nf.format(n)} Gäste`;
}
async function gastAendern(el) {
  const gid = el.closest('[data-gid]')?.dataset.gid; const g = gaeste.find((x) => x.id === gid); if (!g) return;
  const f = el.dataset.g;
  const v = f === 'begleitung' ? Math.max(0, Math.min(20, parseInt(el.value, 10) || 0)) : el.value.trim();
  if (f === 'name' && !v) { el.value = g.name; return; }
  const { error } = await sb.from('tour_gaeste').update({ [f]: v, bearbeitet: true, updated_at: new Date().toISOString() }).eq('id', gid);
  if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
  g[f] = v; g.bearbeitet = true; gaesteNeuZeichnen(g.termin_id);
}
async function gaesteAktion(btn) {
  const tid = btn.closest('[data-gaeste]')?.dataset.gaeste;
  const art = btn.dataset.ga;
  if (art === 'weg') {
    const gid = btn.closest('[data-gid]').dataset.gid; const g = gaeste.find((x) => x.id === gid);
    // WhatsApp-Einträge nur ausblenden, damit der nächste Abgleich sie nicht wieder anlegt.
    const q = g.quelle === 'whatsapp' ? sb.from('tour_gaeste').update({ geloescht: true, updated_at: new Date().toISOString() }).eq('id', gid) : sb.from('tour_gaeste').delete().eq('id', gid);
    const { error } = await q; if (error) { toast('Löschen fehlgeschlagen: ' + error.message); return; }
    gaeste = gaeste.filter((x) => x.id !== gid); gaesteNeuZeichnen(tid);
    toast(`„${g.name}“ entfernt`, { label: 'Rückgängig', run: async () => {
      const r = g.quelle === 'whatsapp'
        ? await sb.from('tour_gaeste').update({ geloescht: false, updated_at: new Date().toISOString() }).eq('id', gid)
        : await sb.from('tour_gaeste').insert({ id: g.id, termin_id: g.termin_id, name: g.name, begleitung: g.begleitung });
      if (r.error) { toast('Wiederherstellen fehlgeschlagen: ' + r.error.message); return; }
      gaeste.push(g); gaesteNeuZeichnen(tid);
    } });
    return;
  }
  if (art === 'kopieren') { await gaesteKopieren(btn.dataset.tid || tid); return; }
  if (art === 'hinweis-erledigt') {
    const id = btn.dataset.wa;
    const { error } = await sb.from('tour_gaeste_hinweise').update({ erledigt: true }).eq('wa_id', id);
    if (error) { toast(error.message); return; }
    hinweise = hinweise.filter((h) => h.wa_id !== id);
    const p = btn.closest('.g-hinweise'); if (p) p.outerHTML = hinweisPanel(true);
    return;
  }
  if (art === 'aktualisieren') {
    const status = btn.closest('[data-gaeste]').querySelector('[data-gstatus]');
    btn.disabled = true; btn.textContent = 'Wird aktualisiert …';
    const { data, error } = await sb.from('tour_gaeste_abgleich').insert({}).select('id').single();
    if (error) { btn.disabled = false; btn.textContent = 'Aus WhatsApp aktualisieren'; toast(error.message); return; }
    const st = macStatus();
    if (!st.ok && !waStand['gaesteliste-mac']) { status.textContent = st.text; btn.disabled = false; btn.textContent = 'Aus WhatsApp aktualisieren'; return; }
    status.textContent = 'Der Mac holt die Nachrichten aus der Gruppe „Gästeliste“ …';
    const bis = Date.now() + 150e3;
    while (Date.now() < bis) {
      await new Promise((r) => setTimeout(r, 3000));
      const { data: a } = await sb.from('tour_gaeste_abgleich').select('erledigt_at,info').eq('id', data.id).single();
      if (a?.erledigt_at) {
        await ladeGaeste().catch(() => {});
        renderGaesteSeite();
        const neu = document.querySelector(`[data-gaeste="${tid}"] [data-gstatus]`);
        if (neu) { neu.textContent = /Fehler/.test(a.info || '') ? a.info : `Aktualisiert um ${new Date(a.erledigt_at).toLocaleTimeString('de-DE', { timeStyle: 'short' })}.`; neu.classList.toggle('warn', /Fehler/.test(a.info || '')); }
        return;
      }
    }
    status.textContent = 'Der Mac hat noch nicht geantwortet. Ist er an und läuft Docker? Der Abgleich startet, sobald er erreichbar ist.';
    status.classList.add('warn'); btn.disabled = false; btn.textContent = 'Aus WhatsApp aktualisieren';
  }
}
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-ga-form]'); if (!f) return;
  e.preventDefault();
  const tid = f.closest('[data-gaeste]').dataset.gaeste;
  const feld = (n) => f.elements.namedItem(n); const name = feld('name').value.trim(); const begleitung = Math.max(0, Math.min(20, parseInt(feld('begleitung').value, 10) || 0));
  if (!name) return;
  const { data, error } = await sb.from('tour_gaeste').insert({ termin_id: tid, name, begleitung }).select('id,termin_id,name,begleitung,quelle,gesendet_am,bearbeitet').single();
  if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
  gaeste.push(data); gaesteNeuZeichnen(tid);
  document.querySelector(`[data-gaeste="${tid}"] .g-neu input[name="name"]`)?.focus();
});
/** Nachrichten aus der Gruppe, die keinem Termin zugeordnet werden konnten. */
function hinweisPanel(offen) {
  if (!hinweise.length) return '';
  return `<details class="panel g-hinweise"${offen ? ' open' : ''}><summary class="panel-h"><h2>Nicht erkannte Nachrichten aus „Gästeliste“</h2><span class="sub">${hinweise.length} zum Nachtragen</span></summary>
    <ul class="g-h-liste">${hinweise.map((h) => `<li><div><div class="g-h-text">${esc(h.text)}</div><div class="t-sub">${h.gesendet_am ? zeitKurz(h.gesendet_am) + ' · ' : ''}${esc(h.grund)}</div></div>
      <button type="button" class="btn ghost" data-ga="hinweis-erledigt" data-wa="${esc(h.wa_id)}">Erledigt</button></li>`).join('')}</ul>
    <p class="tour-hinweis" style="margin:0 16px 12px">Trag die Gäste beim passenden Termin von Hand ein und hake die Nachricht dann ab. Erkannt wird „Stadt: Name +1“, auch mehrere Namen mit Komma oder je Zeile.</p></details>`;
}

/** Unterpunkt „Gästelisten“: links die kommenden Termine mit Gästezahl, rechts die Liste des gewählten Termins. */
let gastTermin = null;
function renderGaesteSeite() {
  const box = $('#tour-gaeste'); if (!box) return;
  const heute = today();
  const kommend = termine.filter((t) => t.datum >= heute).sort((a, b) => (a.datum < b.datum ? -1 : 1));
  if (!kommend.length) { box.innerHTML = '<div class="empty">Keine kommenden Termine.</div>'; return; }
  if (!gastTermin || !termine.some((t) => t.id === gastTermin)) gastTermin = (kommend.find((t) => gaesteVon(t.id).length) || kommend[0]).id;
  const t = termine.find((x) => x.id === gastTermin);
  const liste = kommend.slice(0, 40).map((x) => { const n = personen(gaesteVon(x.id)); return `<li><button type="button" class="g-wahl" data-gast-termin="${x.id}"${x.id === gastTermin ? ' aria-current="true"' : ''}>
      <span><b>${esc(x.stadt)}</b>${flagge(x.stadt)}<span class="t-sub">${TAGE[weekday(x.datum)].slice(0, 2)}, ${dmy(x.datum)}</span></span><span class="g-n${n ? '' : ' leer'}">${n ? `${n}<small>Gäste</small>` : '–'}</span></button></li>`; }).join('');
  box.innerHTML = `${hinweisPanel(true)}
    <div class="g-seite">
      <section class="panel g-termine" aria-label="Termine"><div class="panel-h"><h2>Kommende Termine</h2><span class="g-anzahl">${kommend.length}</span></div><div class="g-scroll"><ul>${liste}</ul></div></section>
      <section class="panel g-detail"><div class="g-titel"><span class="g-ueber">Tourtermin</span><h2>${esc(t.stadt)}${flagge(t.stadt)}</h2><span class="g-datum">${TAGE[weekday(t.datum)]}, ${dmy(t.datum)}</span></div>
        <div class="panel-b t-gaeste" data-gaeste="${t.id}">${gaesteInhalt(t)}</div></section>
    </div>`;
  scrollHinweis(box.querySelector('.g-termine ul'));
}

/** Zeigt oben und unten einen weichen Rand, solange es in der Liste noch etwas zu scrollen gibt. */
function scrollHinweis(ul) {
  if (!ul) return;
  const box = ul.parentElement;
  const pruefen = () => {
    box.classList.toggle('mehr-oben', ul.scrollTop > 4);
    box.classList.toggle('mehr-unten', ul.scrollTop + ul.clientHeight < ul.scrollHeight - 4);
  };
  ul.addEventListener('scroll', pruefen, { passive: true });
  // nur die Liste selbst scrollen, nie die ganze Seite
  const akt = ul.querySelector('[aria-current]');
  if (akt) { const o = akt.getBoundingClientRect().top - ul.getBoundingClientRect().top + ul.scrollTop; if (o < ul.scrollTop || o + akt.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = o - 8; }
  pruefen();
}

/** Gästeliste eines Termins als Text in die Zwischenablage (für WhatsApp, Mail oder die Abendkasse). */
async function gaesteKopieren(tid) {
  const t = termine.find((x) => x.id === tid), liste = gaesteVon(tid);
  if (!t || !liste.length) return;
  const text = `Gästeliste ${t.stadt}, ${TAGE[weekday(t.datum)]} ${dmy(t.datum)}\n\n${liste.map((g) => g.name + (g.begleitung ? ` +${g.begleitung}` : '')).join('\n')}\n\n${anzahlText(liste)}`;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  toast(`Gästeliste ${t.stadt} kopiert: ${personen(liste)} Personen`);
}
