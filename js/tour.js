// Tour: Vorverkaufszahlen aus der Montags-Mail, Prognose der Auslastung je Termin, Maßnahmen und Aufgaben.
import { TAGE, today, addDays, weekday, diffDays, dmy, nf, esc, icon, $, toast } from './util.js';
import { mountBoard } from './projekte.js';

let sb;
let termine = [], vvk = [], importe = [], tourProjekt = null, merch = [];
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
/** Flagge auf die Leinwand zeichnen; x links, y Grundlinie, h Höhe. Gibt die Breite zurück. */
function flaggeMalen(c, land, x, y, h) {
  const w = land === 'ch' ? h : h * 1.5, top = y - h;
  c.save(); c.globalAlpha = 1;
  if (land === 'at') { c.fillStyle = '#c8102e'; c.fillRect(x, top, w, h); c.fillStyle = '#fff'; c.fillRect(x, top + h / 3, w, h / 3); }
  else { c.fillStyle = '#d52b1e'; c.fillRect(x, top, w, h); c.fillStyle = '#fff'; c.fillRect(x + w * 0.41, top + h * 0.2, w * 0.18, h * 0.6); c.fillRect(x + w * 0.2, top + h * 0.41, w * 0.6, h * 0.18); }
  c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = Math.max(1, h / 20); c.strokeRect(x, top, w, h);
  c.restore();
  return w;
}

const tourVon = (t) => t.tour || (t.datum <= '2027-06-12' ? 'Eine Reise zum Glück' : 'Lass uns leben');

export function initTour(client) {
  sb = client;
  initMerch();
  initTafel();
  $('#tour-body').addEventListener('click', (e) => {
    const f = e.target.closest('[data-tf]'); if (f) { S.filter = f.dataset.tf; save(); render(); return; }
    const so = e.target.closest('[data-ts]'); if (so) { S.sort = so.dataset.ts; save(); render(); return; }
    const tt = e.target.closest('[data-tt]'); if (tt) { S.tour = tt.dataset.tt; save(); render(); return; }
    const row = e.target.closest('tr[data-id]');
    if (row && !e.target.closest('select, input, textarea, button')) { row.classList.toggle('open'); const d = row.nextElementSibling; if (d?.classList.contains('tour-detail')) d.hidden = !d.hidden; }
  });
  $('#tour-body').addEventListener('change', async (e) => {
    const t = e.target; const id = t.closest('[data-id]')?.dataset.id; if (!id) return;
    const f = t.dataset.f; if (!f) return;
    const v = t.value.trim() || null;
    const it = termine.find((x) => x.id === id); if (it) it[f] = v;
    const { error } = await sb.from('tour_termine').update({ [f]: v, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    if (f === 'massnahme') render();
  });
}

// Tafelbild: alle kommenden Termine einer Tour als Bild (1080 × 1350). Vergangene Termine fallen automatisch weg.
let tafelTour = null;
function initTafel() {
  const dlg = $('#tafel-dlg');
  $('#tafel-btn').addEventListener('click', () => { tafelTour = S.tour !== 'alle' ? S.tour : tafelTour; dlg.showModal(); zeichneTafel(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg || e.target.closest('[data-tafel=zu]')) dlg.close();
    const b = e.target.closest('[data-tafeltour]'); if (b) { tafelTour = b.dataset.tafeltour; zeichneTafel(); }
  });
  $('#tafel-fuss').addEventListener('input', () => zeichneTafel());
}

function zeichneTafel() {
  const heute = today();
  const touren = [...new Set(termine.map(tourVon))];
  const mitKommenden = touren.filter((n) => termine.some((t) => tourVon(t) === n && t.datum >= heute));
  if (!tafelTour || !mitKommenden.includes(tafelTour)) tafelTour = mitKommenden[0] || touren[0];
  $('#tafel-tour').innerHTML = touren.map((n) => `<button type="button" data-tafeltour="${esc(n)}" aria-pressed="${n === tafelTour}">${esc(n)}</button>`).join('');
  const stand = importe[0]?.stand || vvk.at(-1)?.stand;
  const liste = termine.filter((t) => tourVon(t) === tafelTour && t.datum >= heute).map((t) => {
    const a = analyse(t, stand);
    return { t, aus: a.plaetze > 0 && a.verkauft >= a.plaetze, rest: a.plaetze > 0 && a.verkauft / a.plaetze >= 0.9 && a.verkauft < a.plaetze };
  });
  const cv = $('#tafel-cv'), c = cv.getContext('2d'), W = cv.width, H = cv.height;
  // Tafel: dunkelgrüner Grund mit leichter Kreidestruktur und Holzrahmen
  c.fillStyle = '#5b3b22'; c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, '#2d3b33'); g.addColorStop(1, '#1c2621');
  c.fillStyle = g; c.fillRect(28, 28, W - 56, H - 56);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`; c.fillRect(28 + rnd() * (W - 56), 28 + rnd() * (H - 56), 1 + rnd() * 3, 1 + rnd() * 2); }
  const kreide = '#f3efe4';
  c.textAlign = 'center'; c.fillStyle = kreide;
  c.font = '600 34px "Inter", system-ui, sans-serif'; c.globalAlpha = 0.75;
  c.fillText('BIYON KATTILATHU LIVE', W / 2, 120);
  c.globalAlpha = 1;
  c.font = 'italic 700 72px Georgia, "Times New Roman", serif';
  c.fillText(tafelTour || 'Tour', W / 2, 205);
  c.strokeStyle = 'rgba(243,239,228,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2 - 160, 240); c.lineTo(W / 2 + 160, 240); c.stroke();
  // Termine in einer oder zwei Spalten, Schrift wird kleiner, je mehr Termine es sind
  const top = 300, unten = H - 150, n = liste.length;
  const spalten = n > 14 ? 2 : 1, proSpalte = Math.ceil(n / spalten) || 1;
  const zh = Math.min(62, (unten - top) / proSpalte), fs = Math.max(19, Math.min(38, zh * 0.6));
  const sw = (W - 140) / spalten;
  liste.forEach(({ t, aus, rest }, i) => {
    const sp = Math.floor(i / proSpalte), z = i % proSpalte;
    const x = 70 + sp * sw, y = top + z * zh + zh * 0.7;
    const [jj, mm, tt] = t.datum.split('-');
    c.textAlign = 'left'; c.globalAlpha = aus ? 0.45 : 1; c.fillStyle = kreide;
    c.font = `600 ${fs}px "Inter", system-ui, sans-serif`;
    c.fillText(`${tt}.${mm}.${jj.slice(2)}`, x, y);
    c.font = `400 ${fs}px "Inter", system-ui, sans-serif`;
    c.font = `600 ${fs}px "Inter", system-ui, sans-serif`;
    const dw = c.measureText('00.00.00').width + fs * 0.7;
    c.font = `400 ${fs}px "Inter", system-ui, sans-serif`;
    const land = landVon(t.stadt), fh = fs * 0.62, fw = land ? (land === 'ch' ? fh : fh * 1.5) + fs * 0.35 : 0;
    const dx = x + dw, maxB = sw - dw - fw - (aus || rest ? fs * 4.6 : 20);
    let name = t.stadt.replace(/\s+(am|an der|in der|im)\s.+$/, ''); while (c.measureText(name).width > maxB && name.length > 4) name = name.slice(0, -2) + '…';
    c.fillText(name, dx, y);
    if (land) flaggeMalen(c, land, dx + c.measureText(name).width + fs * 0.3, y - fs * 0.04, fh);
    if (aus) { const w = c.measureText(name).width; c.globalAlpha = 0.9; c.strokeStyle = kreide; c.lineWidth = 2; c.beginPath(); c.moveTo(dx - 4, y - fs * 0.32); c.lineTo(dx + w + 4, y - fs * 0.32); c.stroke(); }
    if (aus || rest) {
      c.globalAlpha = 1; c.font = `700 ${fs * 0.55}px "Inter", system-ui, sans-serif`; c.fillStyle = aus ? '#f2b8a2' : '#f5d77a';
      c.textAlign = 'right'; c.fillText(aus ? 'AUSVERKAUFT' : 'RESTKARTEN', x + sw - 24, y - fs * 0.08);
    }
    c.globalAlpha = 1;
  });
  if (!n) { c.textAlign = 'center'; c.font = '400 34px system-ui'; c.fillText('Keine kommenden Termine', W / 2, H / 2); }
  c.textAlign = 'center'; c.fillStyle = kreide; c.font = '600 36px "Inter", system-ui, sans-serif';
  c.fillText($('#tafel-fuss').value.trim(), W / 2, H - 80);
  $('#tafel-info').textContent = `${n} kommende Termine ab ${dmy(heute)}${liste.some((x) => x.aus) ? ' · ausverkaufte sind durchgestrichen' : ''}`;
  cv.toBlob((b) => { const a = $('#tafel-dl'); if (a.href) URL.revokeObjectURL(a.href); a.href = URL.createObjectURL(b); a.download = `Tafelbild ${tafelTour} ${heute}.png`; });
}

export async function loadTour(quiet) {
  if (!quiet) $('#tour-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c, d, m] = await Promise.all([
    sb.from('tour_termine').select('*').order('datum'),
    sb.from('tour_vvk').select('*').order('stand'),
    sb.from('tour_import').select('*').order('stand', { ascending: false }).limit(1),
    sb.from('projekte').select('*').eq('bereich', 'tour').limit(1),
    sb.from('merch_abrechnungen').select('*').order('bis', { ascending: false, nullsFirst: false }),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#tour-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(err.message)}</span></div>`; return; }
  termine = a.data; vvk = b.data; importe = c.data; tourProjekt = d.data[0] || null; merch = m.error ? [] : m.data;
  render();
  renderMerch();
  if (tourProjekt && !$('#tour-board').dataset.pid) { $('#tour-board').dataset.pid = tourProjekt.id; mountBoard($('#tour-board'), tourProjekt.id); }
}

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

  const tourSeg = touren.length > 1 ? `<div class="seg tour-wahl" role="group" aria-label="Tour">${[['alle', 'Beide Touren'], ...touren.map((n) => [n, n])].map(([k, l]) => `<button type="button" data-tt="${esc(k)}" aria-pressed="${S.tour === k}">${esc(l)}</button>`).join('')}</div>` : '';
  $('#tour-body').innerHTML = `
    ${tourSeg}
    <div class="kpis tour-kpis">
      <div class="kpi"><div class="kpi-l"><span>Karten verkauft</span></div><div class="kpi-v">${nf.format(summe)}</div><div class="kpi-d">alle Termine mit aktuellem Stand</div></div>
      <div class="kpi"><div class="kpi-l"><span>Letzte Woche</span></div><div class="kpi-v up">+${nf.format(woche)}</div><div class="kpi-d">Ø ${kommend.length ? nf.format(Math.round(woche / kommend.length)) : 0} pro Termin</div></div>
      <div class="kpi"><div class="kpi-l"><span>Wird nicht voll</span></div><div class="kpi-v down">${rot.length}</div><div class="kpi-d">Prognose unter ${ROT} %${offenRot ? ` · ${offenRot} ohne Maßnahme` : ''}</div></div>
      <div class="kpi"><div class="kpi-l"><span>Knapp</span></div><div class="kpi-v warn">${gelb.length}</div><div class="kpi-d">Prognose ${ROT} bis ${GELB} %</div></div>
    </div>
    <div class="board-bar">
      <div class="seg" role="group" aria-label="Termine">${[['kommend', 'Kommende'], ['kritisch', 'Rot und gelb'], ['vorbei', 'Vorbei'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-tf="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>
      <div class="seg" role="group" aria-label="Sortierung">${[['datum', 'Nach Datum'], ['prognose', 'Schwächste zuerst']].map(([k, l]) => `<button type="button" data-ts="${k}" aria-pressed="${S.sort === k}">${l}</button>`).join('')}</div>
    </div>
    <div class="panel"><div class="tbl-wrap"><table class="t tour-t">
      <thead><tr><th>Termin</th><th class="num">Plätze</th><th class="num">Verkauft</th><th>Auslastung jetzt</th><th class="num">Letzte Woche</th><th class="num">Ø 4 Wochen</th><th class="num">Nötig pro Woche</th><th>Prognose</th><th>Maßnahme</th></tr></thead>
      <tbody>${mitTourKoepfen(list) || '<tr><td colspan="9" class="empty">Keine Termine in dieser Auswahl.</td></tr>'}</tbody>
    </table></div></div>
    <p class="tour-hinweis">Prognose: verkaufte Karten plus Ø der letzten 4 Wochen mal Wochen bis zur Show, höchstens die verfügbaren Plätze. Rot unter ${ROT} %, gelb bis ${GELB} %. „Plätze“ sind die verfügbaren Plätze aus der Liste (in Klammern), die Kapazität steht darunter.</p>`;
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
      <td><div class="t-stadt">${esc(t.stadt)}${flagge(t.stadt)}</div><div class="t-sub">${tag} · ${wochenBis}</div></td>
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
      <label class="t-notiz">Notiz<textarea class="input" rows="3" data-f="notiz" placeholder="z. B. Saal verkleinert auf 600, Verlosung über Radio">${esc(t.notiz || '')}</textarea></label></div>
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
