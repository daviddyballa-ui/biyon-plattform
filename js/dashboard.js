// Dashboard: Instagram-Kennzahlen für einen wählbaren Zeitraum, Woche, Redaktionsplan, Newsletter.
import { darf, vorname } from './rechte.js';
import { zeigeAbrechnungsErinnerung } from './erinnerung.js';
import {
  dayLong, TAGE, berlinDay, berlinHour, berlinTime, today, addDays, weekday, monday, diffDays, dm, dmy, days, rangeLabel,
  nf, nf1, nf2, signed, esc, icon, debounce, $, $$, format, FORMAT_FARBE, FORMAT_CLASS, previewHtml, toast, tip,
} from './util.js';
import { mailAusListe } from './mail.js';

let sb;
let D = null;
const LS = 'biyon.dash';
const S = Object.assign({ preset: 30, from: null, to: null, format: '', compare: true, sort: 'eng', tKey: 'zeit', tDir: -1, tAll: false }, JSON.parse(localStorage.getItem(LS) || '{}'));
const save = () => localStorage.setItem(LS, JSON.stringify(S));

export function initDashboard(client) {
  sb = client;
  $('#nl-list').addEventListener('click', (e) => { const b = e.target.closest('[data-nl]'); if (b) mailAusListe(D?.nl || [], b.dataset.nl); });
  const pres = $('#range-presets');
  pres.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.days === 'custom') { S.preset = 'custom'; save(); syncControls(); $('#range-from').focus(); return; }
    S.preset = Number(b.dataset.days); applyPreset(); save(); render();
  });
  $('#range-from').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.from = e.target.value; if (S.from > S.to) S.to = S.from; save(); render(); });
  $('#range-to').addEventListener('change', (e) => { if (!e.target.value) return; S.preset = 'custom'; S.to = e.target.value; if (S.to < S.from) S.from = S.to; save(); render(); });
  $('#range-format').addEventListener('change', (e) => { S.format = e.target.value; save(); render(); });
  $('#range-compare').addEventListener('change', (e) => { S.compare = e.target.checked; save(); render(); });
  $('#top-sort').addEventListener('change', (e) => { S.sort = e.target.value; save(); renderTop(); });
  window.addEventListener('resize', debounce(() => { if (D && !$('#view-dashboard').hidden) renderCharts(); }, 150));
  if (S.preset !== 'custom' || !S.from) applyPreset();
  renderSkeleton();
}

function applyPreset() {
  const t = today();
  const n = typeof S.preset === 'number' ? S.preset : 30;
  S.to = t; S.from = addDays(t, -(n - 1));
}

function syncControls() {
  $$('#range-presets button').forEach((b) => b.setAttribute('aria-pressed', String(String(S.preset) === b.dataset.days)));
  const f = $('#range-from'), t = $('#range-to');
  f.value = S.from; t.value = S.to; f.max = today(); t.max = today();
  $('#range-format').value = S.format;
  $('#range-compare').checked = S.compare;
  $('#top-sort').value = S.sort;
}

// Zahlen rollen beim Wechsel des Zeitraums zum neuen Wert (NumberFlow), statt hart zu springen
const numberFlow = import('https://esm.sh/number-flow@0.6.2').catch(() => null);
const letzteZahl = new Map();
async function zahlenBeleben(root) {
  if (!(await numberFlow)) return;
  root.querySelectorAll('[data-nf]').forEach((el) => {
    const v = Number(el.dataset.nf), key = el.dataset.nfKey, alt = letzteZahl.get(key);
    const f = document.createElement('number-flow');
    f.locales = 'de-DE';
    // kurz und mit derselben Kurve wie der Rest der Oberfläche (Standard wären knapp 1 Sekunde)
    f.transformTiming = f.spinTiming = { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
    f.format = JSON.parse(el.dataset.nfFmt || '{}');
    if (el.dataset.nfSuf) f.numberSuffix = el.dataset.nfSuf;
    f.update(alt ?? v);
    el.replaceWith(f);
    if (alt != null && alt !== v) requestAnimationFrame(() => f.update(v));
    letzteZahl.set(key, v);
  });
}

/** Begrüßung nach Uhrzeit des Geräts. */
function gruss(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Guten Abend' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}
function begruessen() {
  $('#gruss').textContent = `${gruss()}, ${vorname()}`;
  const t = today();
  $('#gruss-tag').textContent = `${TAGE[weekday(t)]}, ${dayLong(t)}`;
}

export async function loadDashboard() {
  begruessen();
  zeigeAbrechnungsErinnerung(sb, $('#dash-erinnerung')).catch(() => {});
  if (S.preset !== 'custom') applyPreset();
  syncControls();
  const t = today(), wk = monday(t);
  const q = (p) => p.then((r) => { if (r.error) throw r.error; return r.data || []; });
  try {
    const [posts, follower, tage, nl, rp, wp, legende, termine] = await Promise.all([
      q(sb.from('ig_posts').select('*').order('zeit', { ascending: false }).limit(1000)),
      q(sb.from('ig_follower').select('*').order('datum')),
      q(sb.from('ig_tage').select('*').order('datum')),
      q(sb.from('ac_newsletter').select('*').order('id', { ascending: false }).limit(60)),
      q(sb.from('rp_eintraege').select('*').gte('datum', t).lte('datum', addDays(t, 20)).order('datum')),
      q(sb.from('wp_items').select('*').eq('woche', wk).order('position')),
      q(sb.from('wp_legende').select('*').order('position')),
      q(sb.from('termine').select('*').eq('kalender', 'Biyon David').gte('beginn', addDays(wk, -1)).lte('beginn', addDays(wk, 8)).order('beginn')),
    ]);
    posts.forEach((p) => { p._day = berlinDay(p.zeit); p._fmt = format(p); p._eng = eng(p); });
    // Werbung ist optional: fehlt sie, bleibt der Rest des Dashboards sichtbar
    const [kampagnen, adsTage] = await Promise.all([
      q(sb.from('meta_kampagnen').select('*').order('ausgaben', { ascending: false })).catch(() => []),
      q(sb.from('meta_ads_tage').select('*').order('datum')).catch(() => []),
    ]);
    D = { posts, follower, tage, nl, rp, wp, legende, termine, wk, kampagnen, adsTage };
    render();
  } catch (err) {
    console.error(err);
    $('#kpis').innerHTML = `<div class="note" style="grid-column:1/-1">${icon('info')}<span>Die Daten konnten nicht geladen werden. Bitte Seite neu laden. (${esc(err.message || err)})</span></div>`;
  }
}

const eng = (p) => (p.interaktionen != null ? p.interaktionen : (p.likes || 0) + (p.kommentare || 0) + (p.saves || 0) + (p.shares || 0));

function followerAt(d) {
  let v = null;
  for (const r of D.follower) { if (r.datum <= d) v = r; else break; }
  return v;
}
function latestFollower() { return D.follower.length ? D.follower[D.follower.length - 1] : null; }

function periodStats(a, b) {
  const posts = D.posts.filter((p) => p._day >= a && p._day <= b && (!S.format || p._fmt === S.format));
  const sum = (k) => posts.reduce((s, p) => s + (p[k] || 0), 0);
  const base = followerAt(b) || latestFollower();
  const fol = base?.follower || null;
  const rateOf = (p) => { const f = followerAt(p._day)?.follower || fol; return f ? (p._eng / f) * 100 : null; };
  const rates = posts.map(rateOf).filter((v) => v != null);
  const er = rates.length ? rates.reduce((s, v) => s + v, 0) / rates.length : null;
  // Wachstum: Differenz der Stände, sonst Summe neuer Follower aus Insights
  const start = followerAt(addDays(a, -1)) || D.follower.find((r) => r.datum >= a && r.datum <= b) || null;
  const end = followerAt(b);
  let growth = null;
  if (start && end && start.datum !== end.datum) growth = end.follower - start.follower;
  else {
    // Netto aus Folgen minus Entfolgen; ältere Tage ohne diese Werte zählen mit den neuen Followern
    const t = D.tage.filter((r) => r.datum >= a && r.datum <= b && (r.folgen != null || r.follower_neu != null));
    if (t.length) growth = t.reduce((s, r) => s + (r.folgen != null ? r.folgen - (r.entfolgen || 0) : r.follower_neu), 0);
  }
  const ins = posts.filter((p) => p.reichweite != null);
  return {
    posts, count: posts.length, likes: sum('likes'), kommentare: sum('kommentare'), eng: posts.reduce((s, p) => s + p._eng, 0),
    saves: sum('saves'), shares: sum('shares'), views: sum('views'), reichweite: sum('reichweite'), hasInsights: ins.length > 0,
    follower: end?.follower ?? (b >= today() ? latestFollower()?.follower : null) ?? null, followerDatum: end?.datum || latestFollower()?.datum,
    growth, er, rateOf,
  };
}

function series(a, b, fn) { return days(a, b).map(fn); }

/* ---------------- Rendering ---------------- */

function renderSkeleton() {
  $('#kpis').innerHTML = Array.from({ length: 6 }, () => `<div class="kpi"><div class="kpi-l"><span class="sk">Kennzahl</span></div><div class="kpi-v"><span class="sk">00.000</span></div><div class="kpi-d"><span class="sk">+0 % ggü. Vorzeitraum</span></div></div>`).join('');
  $('#top-posts').innerHTML = Array.from({ length: 5 }, () => `<div class="post"><div class="post-img sk"></div><div class="post-b"><div class="post-t sk">Beitrag wird geladen</div></div></div>`).join('');
}

function render() {
  if (!D) return;
  syncControls();
  const len = diffDays(S.from, S.to) + 1;
  const pa = addDays(S.from, -len), pb = addDays(S.from, -1);
  const cur = periodStats(S.from, S.to);
  const prev = periodStats(pa, pb);
  D.cur = cur; D.prev = prev; D.prevRange = [pa, pb];
  renderKpis(cur, prev);
  renderNetto();
  renderAds();
  renderCharts();
  renderTop();
  renderBreakdowns(cur);
  renderTable(cur);
  if (darf('wochenplan')) renderWeek();
  if (darf('redaktionsplan')) { renderUpNext(); renderNewsletter(); }
}

/** Netto-Follower für feste Zeiträume, unabhängig vom gewählten Zeitraum oben. */
function renderNetto() {
  const box = $('#netto'); if (!box) return;
  const gestern = addDays(today(), -1);
  const fenster = [[7, '7 Tage'], [30, '30 Tage'], [90, '90 Tage'], [365, '12 Monate']];
  const tiles = fenster.map(([n, l]) => {
    const von = addDays(today(), -n);
    // Instagram meldet die letzten ein, zwei Tage oft erst später: leere Tage am Ende nicht mitzählen
    const rows = D.tage.filter((r) => r.datum >= von && r.datum <= gestern && r.folgen != null && !(r.datum >= addDays(today(), -2) && !r.folgen && !r.entfolgen));
    // Wenn es Follower-Stände über den ganzen Zeitraum gibt, sind die genauer
    const a = followerAt(addDays(von, -1)), e = latestFollower();
    let netto = null, gef = null, ent = null, hinweis = '';
    // Erste Wahl: Instagrams Tageswerte (gefolgt minus entfolgt), wenn der Zeitraum fast vollständig ist.
    // Sonst die gespeicherten Follower-Stände, zuletzt die bisher geladenen Tage mit Hinweis.
    const sumGef = rows.reduce((s, r) => s + r.folgen, 0), sumEnt = rows.reduce((s, r) => s + (r.entfolgen || 0), 0);
    if (rows.length >= n - 2) { gef = sumGef; ent = sumEnt; netto = gef - ent; }
    else if (a && e && a.datum < von) { netto = e.follower - a.follower; hinweis = `aus den Follower-Ständen ${dmy(a.datum)} bis ${dmy(e.datum)}`; }
    else if (rows.length) { gef = sumGef; ent = sumEnt; netto = gef - ent; hinweis = `bisher ${rows.length} von ${n} Tagen geladen`; }
    const cls = netto == null ? '' : netto >= 0 ? 'up' : 'down';
    return `<div class="netto-t ${cls}"><div class="kpi-l"><span>${l}</span></div>
      <div class="kpi-v ${cls}">${netto == null ? '–' : signed(netto)}</div>
      <div class="kpi-d">${gef != null ? `${nf.format(gef)} gefolgt · ${nf.format(ent)} entfolgt` : netto == null ? 'noch keine Daten' : '&nbsp;'}</div>
      ${gef != null && gef + ent > 0 ? `<div class="netto-bar" aria-hidden="true"><i style="width:${((gef / (gef + ent)) * 100).toFixed(1)}%"></i></div>` : ''}
      ${hinweis ? `<div class="kpi-x">${hinweis}</div>` : ''}</div>`;
  });
  box.innerHTML = tiles.join('');
}

/** Meta-Werbung der letzten 30 Tage: Summen, Tagesausgaben und Kampagnen. */
function renderAds() {
  const box = $('#ads'); if (!box) return;
  const k = D.kampagnen || [], t = D.adsTage || [];
  if (!k.length && !t.length) { $('#ads-panel').hidden = true; return; }
  $('#ads-panel').hidden = false;
  const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const eur2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sum = (a, f) => a.reduce((s, r) => s + (Number(r[f]) || 0), 0);
  const ausgaben = t.length ? sum(t, 'ausgaben') : sum(k, 'ausgaben');
  const klicks = t.length ? sum(t, 'klicks') : sum(k, 'klicks');
  const impr = t.length ? sum(t, 'impressionen') : sum(k, 'impressionen');
  const arten = {}; k.forEach((c) => { if (c.ergebnis_art && c.ergebnisse) arten[c.ergebnis_art] = (arten[c.ergebnis_art] || 0) + c.ergebnisse; });
  const ergText = Object.entries(arten).map(([a, n]) => `${nf.format(n)} ${a}`).join(' · ') || '–';
  const stand = k[0]?.aktualisiert ? `Stand ${berlinTime(k[0].aktualisiert)} Uhr` : '';
  $('#ads-sub').textContent = `letzte 30 Tage${stand ? ' · ' + stand : ''}`;
  const STATUS = { ACTIVE: ['läuft', 'on'], PAUSED: ['pausiert', ''], CAMPAIGN_PAUSED: ['pausiert', ''], ARCHIVED: ['archiviert', ''], WITH_ISSUES: ['Problem', 'warn'], IN_PROCESS: ['in Prüfung', ''] };
  const rows = k.map((c) => {
    const [st, cls] = STATUS[c.status] || [c.status.toLowerCase(), ''];
    const ctr = c.impressionen ? (c.klicks / c.impressionen) * 100 : null;
    const kpe = c.ergebnisse ? c.ausgaben / c.ergebnisse : null;
    const tot = c.status === 'ACTIVE' && !c.ausgaben;
    return `<tr${tot ? ' class="muted"' : ''}><td class="ads-name" title="${esc(c.name)}">${esc(c.name)}</td><td><span class="ads-st ${cls}">${st}</span></td>
      <td class="num">${eur.format(c.ausgaben || 0)}</td><td class="num">${c.reichweite != null ? nf.format(c.reichweite) : '–'}</td>
      <td class="num">${c.klicks != null ? nf.format(c.klicks) : '–'}</td><td class="num">${ctr != null ? nf2.format(ctr) + ' %' : '–'}</td>
      <td class="num">${c.ergebnis_art ? `${nf.format(c.ergebnisse || 0)} <span class="unit">${esc(c.ergebnis_art)}</span>` : '–'}</td>
      <td class="num">${kpe != null ? eur2.format(kpe) : '–'}</td><td class="num">${c.tagesbudget ? eur.format(c.tagesbudget) : '–'}</td></tr>`;
  }).join('');
  box.innerHTML = `<div class="ads-kpis">
      <div><div class="kpi-l"><span>Ausgaben</span></div><div class="kpi-v">${eur.format(ausgaben)}</div><div style="margin-top:6px">${spark(t.map((r) => Number(r.ausgaben)))}</div></div>
      <div><div class="kpi-l"><span>Ergebnisse</span></div><div class="kpi-v ads-erg">${ergText}</div></div>
      <div><div class="kpi-l"><span>Link-Klicks</span></div><div class="kpi-v">${nf.format(klicks)}</div><div class="kpi-d">${impr ? `Klickrate ${nf2.format((klicks / impr) * 100)} %` : ''}</div></div>
      <div><div class="kpi-l"><span>Kampagnen</span></div><div class="kpi-v">${k.filter((c) => c.status === 'ACTIVE').length} aktiv</div><div class="kpi-d">${k.length} mit Ausgaben oder aktiv</div></div>
    </div>
    <div class="tbl-wrap"><table class="t ads-tbl"><thead><tr><th>Kampagne</th><th>Status</th><th class="num">Ausgaben</th><th class="num">Reichweite</th><th class="num">Klicks</th><th class="num">Klickrate</th><th class="num">Ergebnisse</th><th class="num">Kosten je Ergebnis</th><th class="num">Tagesbudget</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function delta(c, p, opts = {}) {
  if (!S.compare) return '';
  if (c == null || p == null) return `<span>kein Vergleich möglich</span>`;
  if (p === 0) return c === 0 ? `<span>wie im Vorzeitraum</span>` : `<span>davor keine Zahlen</span>`;
  const ch = ((c - p) / Math.abs(p)) * 100;
  const cls = ch > 0.05 ? 'up' : ch < -0.05 ? 'down' : '';
  const arrow = ch > 0.05 ? '▲' : ch < -0.05 ? '▼' : '';
  return `<b class="${cls}">${arrow} ${ch > 0 ? '+' : ''}${nf1.format(ch)} %</b> ggü. Vorzeitraum`;
}

let gradId = 0;
/** Glatte Kurve ohne Überschwinger (monotone kubische Interpolation, Fritsch-Carlson). */
function glatt(pts) {
  const f = (v) => v.toFixed(2);
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)},${f(y)}`).join('');
  const n = pts.length, dx = [], m = [], tg = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  tg[0] = m[0]; tg[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) tg[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { tg[i] = tg[i + 1] = 0; continue; }
    const a = tg[i] / m[i], b = tg[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); tg[i] = k * a * m[i]; tg[i + 1] = k * b * m[i]; }
  }
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
    d += `C${f(x0 + h)},${f(y0 + tg[i] * h)},${f(x1 - h)},${f(y1 - tg[i + 1] * h)},${f(x1)},${f(y1)}`;
  }
  return d;
}
/** Senkrechter Verlauf von Farbe (oben) zu durchsichtig (unten). */
function verlauf(id, farbe, oben = 0.24, unten = 0) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${farbe}" stop-opacity="${oben}"/><stop offset="1" stop-color="${farbe}" stop-opacity="${unten}"/></linearGradient>`;
}
/** Farbe mit Weiß aufhellen (für die Oberkante der Balken). */
function heller(hex, anteil) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const mix = (c) => Math.round(c + (255 - c) * anteil).toString(16).padStart(2, '0');
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

function spark(vals) {
  // Lange Zeiträume glätten: höchstens etwa 30 Punkte (Mittelwert je Gruppe), sonst wird die Linie zur Zickzack-Wand
  if (vals.length > 31) {
    const g = Math.ceil(vals.length / 30), out = [];
    for (let i = 0; i < vals.length; i += g) { const s = vals.slice(i, i + g).filter((v) => v != null); out.push(s.length ? s.reduce((a, b) => a + b, 0) / s.length : null); }
    vals = out;
  }
  const pts = vals.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (pts.length < 2) return '<svg class="spark" aria-hidden="true"></svg>';
  const n = vals.length - 1 || 1;
  const ys = pts.map(([, v]) => v); const lo = Math.min(...ys), hi = Math.max(...ys); const r = hi - lo || 1;
  const xy = pts.map(([i, v]) => [(i / n) * 100, 29 - ((v - lo) / r) * 25]);
  const line = glatt(xy);
  const area = `${line}L${xy[xy.length - 1][0].toFixed(2)},34L${xy[0][0].toFixed(2)},34Z`;
  const id = `sp${++gradId}`;
  return `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><defs>${verlauf(id, '#a8436a', 0.2, 0)}</defs><path d="${area}" fill="url(#${id})"/><path d="${line}" fill="none" stroke="#a8436a" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function renderKpis(c, p) {
  const ds = days(S.from, S.to);
  const byDay = (k) => { const m = new Map(); c.posts.forEach((x) => m.set(x._day, (m.get(x._day) || 0) + (k === '_eng' ? x._eng : x[k] || 0))); return ds.map((d) => m.get(d) || 0); };
  const erDay = ds.map((d) => { const ps = c.posts.filter((x) => x._day === d); const r = ps.map(c.rateOf).filter((v) => v != null); return r.length ? r.reduce((s, v) => s + v, 0) / r.length : null; });
  const folDay = ds.map((d) => followerAt(d)?.follower ?? null);
  const noFol = c.follower == null;

  const folForm = `<form class="fol-form" data-fol><label class="sr" for="fol-in">Aktuelle Follower</label><input class="input num" id="fol-in" inputmode="numeric" placeholder="z. B. 412.000" required><button class="btn" type="submit">Speichern</button></form>`;
  const tiles = [
    {
      l: 'Follower', v: noFol ? '–' : nf.format(c.follower), n: noFol ? null : c.follower,
      d: noFol ? '' : delta(c.follower, p.follower),
      x: noFol ? `<div class="kpi-x">Noch kein Stand. Bis die Instagram-Statistiken verbunden sind, hier eintragen:</div>${folForm}`
        : `<div class="kpi-x">Stand ${dmy(c.followerDatum)} · <button type="button" data-fol-open>aktualisieren</button></div>`,
      s: noFol ? '' : spark(folDay),
    },
    {
      l: 'Wachstum', v: c.growth == null ? '–' : signed(c.growth), n: c.growth, f: { signDisplay: 'exceptZero' },
      d: c.growth == null ? '' : delta(c.growth, p.growth),
      x: c.growth == null ? `<div class="kpi-x">Entsteht ab dem zweiten Follower-Stand oder mit den Instagram-Statistiken.</div>` : '',
      s: c.growth == null ? '' : spark(folDay.map((v, i) => (v == null || folDay[i - 1] == null ? null : v - folDay[i - 1]))),
    },
    {
      l: 'Interaktionsrate', v: c.er == null ? '–' : `${nf2.format(c.er)} %`, n: c.er, f: { minimumFractionDigits: 2, maximumFractionDigits: 2 }, suf: ' %',
      d: c.er == null ? '' : delta(c.er, p.er),
      x: c.er == null ? `<div class="kpi-x">${noFol ? 'Braucht die Follower-Zahl.' : 'Keine Beiträge im Zeitraum.'}</div>` : '',
      s: c.er == null ? '' : spark(erDay), title: 'Interaktionen pro Beitrag geteilt durch Follower, Durchschnitt aller Beiträge im Zeitraum',
    },
    { l: 'Interaktionen', v: nf.format(c.eng), n: c.eng, d: delta(c.eng, p.eng), s: spark(byDay('_eng')), title: 'Likes, Kommentare, gespeicherte und geteilte Beiträge' },
    { l: 'Likes', v: nf.format(c.likes), n: c.likes, d: delta(c.likes, p.likes), s: spark(byDay('likes')) },
    { l: 'Kommentare', v: nf.format(c.kommentare), n: c.kommentare, d: delta(c.kommentare, p.kommentare), s: spark(byDay('kommentare')) },
  ];
  $('#kpis').innerHTML = tiles.map((t) => `
    <div class="kpi"${t.title ? ` title="${esc(t.title)}"` : ''}>
      <div class="kpi-l"><span>${t.l}</span></div>
      <div class="kpi-v">${t.n != null ? `<span data-nf="${t.n}" data-nf-key="${esc(t.l)}" data-nf-fmt="${esc(JSON.stringify(t.f || {}))}" data-nf-suf="${t.suf || ''}">${t.v}</span>` : t.v}</div>
      <div class="kpi-d">${t.d || '&nbsp;'}</div>
      ${t.x || ''}${t.s || ''}
    </div>`).join('');
  zahlenBeleben($('#kpis'));

  const ins = $('#kpis-insights');
  if (c.hasInsights || p.hasInsights) {
    ins.hidden = false; $('#insights-note').hidden = true;
    ins.innerHTML = [['Reichweite', 'reichweite'], ['Aufrufe', 'views'], ['Gespeichert', 'saves'], ['Geteilt', 'shares']].map(([l, k]) => `
      <div class="kpi" style="min-height:0"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${nf.format(c[k])}</div><div class="kpi-d">${delta(c[k], p[k]) || '&nbsp;'}</div><div style="margin-top:8px">${spark(byDay(k))}</div></div>`).join('');
  } else { ins.hidden = true; $('#insights-note').hidden = false; }

  // Follower-Eingabe
  $('#kpis').querySelector('[data-fol-open]')?.addEventListener('click', (e) => {
    const x = e.target.closest('.kpi-x'); x.insertAdjacentHTML('afterend', folForm); e.target.remove(); bindFol(); $('#fol-in').focus();
  });
  bindFol();
}

function bindFol() {
  const f = $('#kpis form[data-fol]'); if (!f || f.dataset.bound) return; f.dataset.bound = '1';
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = parseInt($('#fol-in').value.replace(/\D/g, ''), 10);
    if (!n) { $('#fol-in').focus(); return; }
    const btn = f.querySelector('button'); btn.disabled = true;
    const { error } = await sb.from('ig_follower').upsert({ datum: today(), follower: n, quelle: 'manuell' });
    btn.disabled = false;
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    const i = D.follower.findIndex((r) => r.datum === today());
    if (i >= 0) D.follower[i].follower = n; else D.follower.push({ datum: today(), follower: n, quelle: 'manuell' });
    D.follower.sort((a, b) => (a.datum < b.datum ? -1 : 1));
    toast('Follower-Stand gespeichert');
    render();
  });
}

/* ---------- Charts ---------- */
function renderCharts() {
  if (!D?.cur) return;
  renderEngChart(D.cur);
  renderFolChart();
}

function renderEngChart(c) {
  const box = $('#chart-eng');
  const W = Math.max(280, box.clientWidth - 32), H = 220, L = 44, B = 24, T = 8, R = 4;
  let ds = days(S.from, S.to);
  const weekly = ds.length > 62;
  const key = (d) => (weekly ? monday(d) : d);
  const buckets = [...new Set(ds.map(key))];
  const fmts = ['Reel', 'Bild', 'Karussell'].filter((f) => !S.format || f === S.format);
  const m = new Map(buckets.map((b) => [b, { b, Reel: 0, Bild: 0, Karussell: 0, n: 0 }]));
  c.posts.forEach((p) => { const r = m.get(key(p._day)); if (r) { r[p._fmt] += p._eng; r.n++; } });
  const rows = buckets.map((b) => m.get(b));
  const max = Math.max(1, ...rows.map((r) => fmts.reduce((s, f) => s + r[f], 0)));
  const step = niceCeil(max / 4); const niceMax = step * Math.ceil(max / step); const nT = Math.round(niceMax / step);
  const bw = (W - L - R) / rows.length;
  const y = (v) => T + (H - T - B) * (1 - v / niceMax);
  let svg = '';
  const gid = `bar${++gradId}`;
  svg += `<defs>${fmts.map((f) => `<linearGradient id="${gid}-${f}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${heller(FORMAT_FARBE[f], 0.22)}"/><stop offset="1" stop-color="${FORMAT_FARBE[f]}"/></linearGradient>`).join('')}</defs>`;
  for (let i = 0; i <= nT; i++) { const v = step * i; const yy = y(v); svg += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="rgba(120,90,60,${i ? 0.1 : 0.22})" stroke-width="1"/><text x="${L - 10}" y="${yy + 4}" text-anchor="end">${short(v)}</text>`; }
  rows.forEach((r, i) => {
    svg += `<rect class="hit" data-i="${i}" x="${(L + i * bw + 1).toFixed(1)}" y="${T}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${H - T - B}" rx="8"/>`;
    let acc = 0; const w = Math.max(2, Math.min(bw * 0.58, 44)); const x = L + i * bw + (bw - w) / 2;
    const da = fmts.filter((f) => r[f]); const rad = Math.min(7, w / 2);
    da.forEach((f, k) => {
      const y0 = y(acc), y1 = y(acc + r[f]); const oben = k === da.length - 1;
      const top = y0 - Math.max(1, y0 - y1); const bot = k ? y0 - 2 : y0; const hh = Math.max(1, bot - top);
      const rr = oben ? Math.min(rad, hh) : 0;
      svg += `<path class="bar" d="M${x.toFixed(1)},${bot.toFixed(1)}V${(top + rr).toFixed(1)}Q${x.toFixed(1)},${top.toFixed(1)} ${(x + rr).toFixed(1)},${top.toFixed(1)}H${(x + w - rr).toFixed(1)}Q${(x + w).toFixed(1)},${top.toFixed(1)} ${(x + w).toFixed(1)},${(top + rr).toFixed(1)}V${bot.toFixed(1)}Z" fill="url(#${gid}-${f})"/>`;
      acc += r[f];
    });
  });
  const every = Math.ceil(rows.length / Math.max(2, Math.floor((W - L) / 64)));
  rows.forEach((r, i) => { if (i % every === 0) svg += `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${dm(r.b)}</text>`; });
  box.innerHTML = c.count ? `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Interaktionen ${weekly ? 'pro Woche' : 'pro Tag'} nach Format">${svg}</svg>`
    : `<div class="empty">Keine Beiträge in diesem Zeitraum.</div>`;
  $('#eng-sub').textContent = `${nf.format(c.count)} ${c.count === 1 ? 'Beitrag' : 'Beiträge'} · ${rangeLabel(S.from, S.to)}${weekly ? ' · pro Woche' : ''}`;
  $('#h-eng').textContent = weekly ? 'Interaktionen pro Woche' : 'Interaktionen pro Tag';
  $('#eng-legend').innerHTML = fmts.map((f) => `<span><i style="background:${FORMAT_FARBE[f]}"></i>${f}</span>`).join('');
  const s = box.querySelector('svg'); if (!s) return;
  s.addEventListener('mousemove', (e) => {
    const h = e.target.closest('.hit'); if (!h) { tip(null); return; }
    const r = rows[+h.dataset.i]; const tot = fmts.reduce((a, f) => a + r[f], 0);
    const label = weekly ? `Woche ab ${TAGE[0]}, ${dm(r.b)}` : `${TAGE[weekday(r.b)]}, ${dmy(r.b)}`;
    tip(`<b>${label}</b><br>${nf.format(tot)} Interaktionen · ${r.n} ${r.n === 1 ? 'Beitrag' : 'Beiträge'}${fmts.filter((f) => r[f]).map((f) => `<br>${f}: ${nf.format(r[f])}`).join('')}`, e.clientX, e.clientY);
  });
  s.addEventListener('mouseleave', () => tip(null));
}

function renderFolChart() {
  const box = $('#chart-fol');
  const pts = D.follower.filter((r) => r.datum >= S.from && r.datum <= S.to);
  const before = followerAt(addDays(S.from, -1));
  if (before && (!pts.length || pts[0].datum !== before.datum)) pts.unshift({ ...before, datum: S.from, _carried: true });
  $('#fol-sub').textContent = D.follower.length ? `${nf.format(D.follower.length)} ${D.follower.length === 1 ? 'Stand' : 'Stände'} gespeichert` : '';
  if (pts.length < 2) {
    box.innerHTML = `<div class="empty">${D.follower.length ? 'Der Verlauf erscheint, sobald es im Zeitraum mindestens zwei Follower-Stände gibt.' : 'Noch keine Follower-Stände.'}<br>Mit den Instagram-Statistiken wird der Stand jeden Tag automatisch gespeichert. Bis dahin oben im Feld „Follower“ eintragen.</div>`;
    return;
  }
  const W = Math.max(260, box.clientWidth - 32), H = 220, L = 56, B = 24, T = 10, R = 8;
  const n = diffDays(S.from, S.to) || 1;
  const vals = pts.map((p) => p.follower); let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max(10, (hi - lo) * 0.15); lo -= pad; hi += pad;
  const x = (d) => L + (W - L - R) * (diffDays(S.from, d) / n);
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let svg = '';
  for (let i = 0; i <= 3; i++) { const v = lo + ((hi - lo) / 3) * i; svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(120,90,60,${i ? 0.1 : 0.22})"/><text x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`; }
  const xy = pts.map((p) => [x(p.datum), y(p.follower)]);
  const d = glatt(xy);
  const id = `fol${++gradId}`;
  const unten = H - B;
  svg += `<defs>${verlauf(id, '#a8436a', 0.22, 0)}</defs>`;
  svg += `<path d="${d}L${xy[xy.length - 1][0].toFixed(1)},${unten}L${xy[0][0].toFixed(1)},${unten}Z" fill="url(#${id})"/>`;
  svg += `<path d="${d}" fill="none" stroke="#a8436a" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/>`;
  pts.forEach((p, i) => {
    if (p._carried) return;
    const letzter = i === pts.length - 1; const cx = x(p.datum), cy = y(p.follower);
    if (letzter) svg += `<circle cx="${cx}" cy="${cy}" r="9" fill="#a8436a" fill-opacity=".12"/>`;
    svg += `<circle cx="${cx}" cy="${cy}" r="${letzter ? 4.5 : 3}" fill="${letzter ? '#a8436a' : '#fffdf9'}" stroke="${letzter ? '#fffdf9' : '#a8436a'}" stroke-width="2"><title>${dmy(p.datum)}: ${nf.format(p.follower)}</title></circle>`;
  });
  svg += `<text x="${L}" y="${H - 6}">${dm(S.from)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${dm(S.to)}</text>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Follower-Verlauf">${svg}</svg>`;
}

function niceCeil(v) { if (v <= 1) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
function short(v) { if (Math.abs(v) >= 1e6) return nf1.format(v / 1e6) + ' Mio.'; if (Math.abs(v) >= 1e4) return nf1.format(v / 1e3).replace(',0', '') + ' Tsd.'; return nf.format(Math.round(v)); }

/* ---------- Top posts ---------- */
function renderTop() {
  const c = D?.cur; if (!c) return;
  const metric = { eng: (p) => p._eng, likes: (p) => p.likes || 0, kommentare: (p) => p.kommentare || 0, er: (p) => c.rateOf(p) || 0 }[S.sort];
  const top = [...c.posts].sort((a, b) => metric(b) - metric(a)).slice(0, 5);
  $('#top-sub').textContent = c.count ? `aus ${nf.format(c.count)} Beiträgen` : '';
  if (!top.length) { $('#top-posts').innerHTML = `<div class="empty" style="grid-column:1/-1">Keine Beiträge in diesem Zeitraum. Wähle oben einen längeren Zeitraum.</div>`; return; }
  $('#top-posts').innerHTML = top.map((p, i) => {
    const r = c.rateOf(p);
    return `<a class="post" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener">
      <div class="post-img">${previewHtml(p, (p.caption || '').slice(0, 80))}<span class="rank">${i + 1}</span></div>
      <div class="post-b">
        <div class="post-t">${esc(firstLine(p.caption) || 'Ohne Text')}</div>
        <div class="post-m"><span class="chip ${FORMAT_CLASS[p._fmt]}">${p._fmt}</span><span>${TAGE[weekday(p._day)]}, ${dm(p._day)}</span></div>
        <div class="post-s">
          <div><b>${nf.format(p.likes || 0)}</b><span>Likes</span></div>
          <div><b>${nf.format(p.kommentare || 0)}</b><span>Kommentare</span></div>
          <div><b>${r == null ? '–' : nf2.format(r) + ' %'}</b><span>Rate</span></div>
        </div>
      </div></a>`;
  }).join('');
}
const firstLine = (s) => (s || '').split('\n').map((x) => x.trim()).find(Boolean) || '';

/* ---------- Aufschlüsselungen ---------- */
function hbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return rows.map((r) => `<div class="hbar"><div class="lab">${r.l}<small>${r.n} ${r.n === 1 ? 'Beitrag' : 'Beiträge'}</small></div><div class="track"><div class="fill" style="width:${(r.v / max) * 100}%;${r.c ? `background:${r.c}` : ''}"></div></div><div class="v">${r.n ? nf.format(Math.round(r.v)) : '–'}</div></div>`).join('');
}
function avgBy(posts, keyFn, keys) {
  return keys.map((k) => { const ps = posts.filter((p) => keyFn(p) === k); return { k, n: ps.length, v: ps.length ? ps.reduce((s, p) => s + p._eng, 0) / ps.length : 0 }; });
}
function renderBreakdowns(c) {
  const fm = avgBy(c.posts, (p) => p._fmt, ['Reel', 'Bild', 'Karussell']).filter((r) => !S.format || r.k === S.format);
  $('#by-format').innerHTML = c.count ? hbars(fm.map((r) => ({ l: r.k, n: r.n, v: r.v, c: FORMAT_FARBE[r.k] }))) : '<div class="empty">Keine Beiträge.</div>';
  const wd = avgBy(c.posts, (p) => weekday(p._day), [0, 1, 2, 3, 4, 5, 6]);
  $('#by-weekday').innerHTML = c.count ? hbars(wd.map((r) => ({ l: TAGE[r.k], n: r.n, v: r.v }))) : '<div class="empty">Keine Beiträge.</div>';
  const slots = [[6, 9], [9, 12], [12, 15], [15, 18], [18, 21], [21, 24], [0, 6]];
  const slotOf = (p) => { const h = berlinHour(p.zeit); return slots.findIndex(([a, b]) => h >= a && h < b); };
  const hr = avgBy(c.posts, slotOf, slots.map((_, i) => i));
  $('#by-hour').innerHTML = c.count ? hbars(hr.map((r) => ({ l: `${slots[r.k][0]}–${slots[r.k][1]} Uhr`, n: r.n, v: r.v }))) : '<div class="empty">Keine Beiträge.</div>';
}

/* ---------- Tabelle ---------- */
function renderTable(c) {
  const cols = [
    ['zeit', 'Datum', (p) => p.zeit], ['fmt', 'Format', (p) => p._fmt], ['caption', 'Text', (p) => p.caption || ''],
    ['likes', 'Likes', (p) => p.likes || 0, 'n'], ['kommentare', 'Kommentare', (p) => p.kommentare || 0, 'n'],
    ['eng', 'Interaktionen', (p) => p._eng, 'n'], ['er', 'Rate', (p) => c.rateOf(p) ?? -1, 'n'],
  ];
  const col = cols.find((x) => x[0] === S.tKey) || cols[0];
  const rows = [...c.posts].sort((a, b) => { const va = col[2](a), vb = col[2](b); return (va < vb ? -1 : va > vb ? 1 : 0) * S.tDir; });
  const shown = S.tAll ? rows : rows.slice(0, 25);
  $('#all-sub').textContent = c.count ? `${nf.format(c.count)} ${c.count === 1 ? 'Beitrag' : 'Beiträge'}` : '';
  if (!c.count) { $('#all-posts').innerHTML = '<div class="empty">Keine Beiträge in diesem Zeitraum.</div>'; return; }
  const arrow = (k) => (S.tKey === k ? (S.tDir < 0 ? ' ↓' : ' ↑') : '');
  $('#all-posts').innerHTML = `<table class="t"><thead><tr>${cols.map(([k, l, , n]) => `<th class="${n || ''}" aria-sort="${S.tKey === k ? (S.tDir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-k="${k}">${l}${arrow(k)}</button></th>`).join('')}<th><span class="sr">Link</span></th></tr></thead><tbody>
    ${shown.map((p) => { const r = c.rateOf(p); return `<tr>
      <td style="white-space:nowrap">${TAGE[weekday(p._day)]}, ${dmy(p._day)}<br><span style="color:var(--muted)">${berlinTime(p.zeit)} Uhr</span></td>
      <td><span class="chip ${FORMAT_CLASS[p._fmt]}">${p._fmt}</span></td>
      <td><div class="cap">${esc(firstLine(p.caption) || 'Ohne Text')}</div></td>
      <td class="n">${nf.format(p.likes || 0)}</td><td class="n">${nf.format(p.kommentare || 0)}</td><td class="n">${nf.format(p._eng)}</td>
      <td class="n">${r == null ? '–' : nf2.format(r) + ' %'}</td>
      <td>${p.permalink ? `<a class="btn ghost icon" href="${esc(p.permalink)}" target="_blank" rel="noopener" aria-label="Auf Instagram öffnen" title="Auf Instagram öffnen">${icon('ext')}</a>` : ''}</td></tr>`; }).join('')}
  </tbody></table>${rows.length > 25 ? `<div style="padding-top:12px"><button class="btn" type="button" data-all>${S.tAll ? 'Weniger anzeigen' : `Alle ${nf.format(rows.length)} anzeigen`}</button></div>` : ''}`;
  $$('#all-posts th button').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.k; if (S.tKey === k) S.tDir *= -1; else { S.tKey = k; S.tDir = k === 'caption' || k === 'fmt' ? 1 : -1; } save(); renderTable(c); }));
  $('#all-posts [data-all]')?.addEventListener('click', () => { S.tAll = !S.tAll; save(); renderTable(c); });
}

/* ---------- Woche, Redaktionsplan, Newsletter ---------- */
function renderWeek() {
  const t = today();
  const lg = new Map(D.legende.map((l) => [l.id, l]));
  $('#week-sub').textContent = rangeLabel(D.wk, addDays(D.wk, 6));
  $('#week-mini').innerHTML = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addDays(D.wk, i);
    const tm = D.termine.filter((x) => berlinDay(x.beginn) === d);
    const its = D.wp.filter((x) => x.tag === i && x.bereich === 'top').sort((a, b) => (a.prio ?? 9) - (b.prio ?? 9) || a.position - b.position);
    const show = its.slice(0, 5);
    return `<div class="${d === t ? 'today' : ''}"><h3>${TAGE[i]}<span>${dm(d)}</span></h3><ul>
      ${tm.map((x) => `<li>${icon('clock')}<span><b class="num">${x.ganztag ? 'ganztägig' : berlinTime(x.beginn)}</b> ${esc(x.titel)}</span></li>`).join('')}
      ${show.map((x) => { const c = x.farbe || lg.get(x.legende_id)?.farbe; return `<li class="${x.erledigt ? 'done' : ''}"><span class="sw" style="background:${c || 'transparent'}"></span><span>${x.prio ? `<span class="prio p${x.prio}">P${x.prio}</span> ` : ''}${esc(x.text)}</span></li>`; }).join('')}
      ${its.length > 5 ? `<li class="more">+ ${its.length - 5} weitere</li>` : ''}
      ${!tm.length && !its.length ? '<li class="more">Nichts geplant</li>' : ''}
    </ul></div>`;
  }).join('');
}

function renderUpNext() {
  const fields = [['videos', 'Video'], ['podcast', 'Podcast'], ['newsletter', 'Newsletter'], ['story', 'Story']];
  const rows = D.rp.filter((r) => fields.some(([k]) => r[k])).slice(0, 6);
  $('#up-next').innerHTML = rows.length ? rows.map((r) => `<li><div class="d"><b>${TAGE[weekday(r.datum)]}</b>${dmy(r.datum)}</div><div class="x">${fields.filter(([k]) => r[k]).map(([k, l]) => `<div><span class="tag">${l}</span>${esc(r[k])}</div>`).join('')}</div></li>`).join('')
    : '<li class="empty" style="display:block">In den nächsten drei Wochen ist noch nichts eingetragen.</li>';
}

const nlName = (s) => (s || '').replace(/^Rundmail Hauptliste:\s*/i, '');
function renderNewsletter() {
  const now = Date.now();
  const planned = D.nl.filter((n) => !n.gesendet_am && n.geplant_fuer && Date.parse(n.geplant_fuer) > now).sort((a, b) => Date.parse(a.geplant_fuer) - Date.parse(b.geplant_fuer));
  const sent = D.nl.filter((n) => n.gesendet_am).sort((a, b) => Date.parse(b.gesendet_am) - Date.parse(a.gesendet_am)).slice(0, Math.max(2, 5 - planned.length));
  const li = (n, isPlanned) => { const ts = isPlanned ? n.geplant_fuer : n.gesendet_am; const d = berlinDay(ts); const rate = n.empfaenger ? (n.oeffnungen / n.empfaenger) * 100 : null;
    return `<li><div class="d"><b>${TAGE[weekday(d)]}</b>${dmy(d)}, ${berlinTime(ts)}</div><div class="x"><button type="button" class="nl-open" data-nl="${n.id}" title="E-Mail ansehen">${esc(nlName(n.name))}</button><div style="color:var(--muted);font-size:12.5px">${isPlanned ? 'geplant' : `${nf.format(n.empfaenger || 0)} Empfänger${rate != null ? ` · ${nf1.format(rate)} % Öffnungen` : ''}`}</div></div></li>`; };
  $('#nl-list').innerHTML = (planned.length ? '' : '<li class="empty" style="display:block;padding:4px 0 10px">Aktuell ist kein Newsletter geplant.</li>') + planned.map((n) => li(n, true)).join('') + sent.map((n) => li(n, false)).join('');
}
