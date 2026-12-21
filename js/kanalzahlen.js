// Zahlen auf den Kanalseiten Facebook, Threads und TikTok (Edge Function "kanal-zahlen", zweimal täglich).
// Facebook: Follower über Meta, Zahlen je Beitrag über scheduled.so. Threads und TikTok: Tagesstände über Storrito.
import { addDays, today, berlinDay, berlinTime, dmy, dm, days, nf, signed, esc, icon, weekday, TAGE, $ } from './util.js';
import { saeulenDiagramm, DIAGRAMM_FARBEN } from './diagramm.js';

export const MIT_ZAHLEN = new Set(['facebook', 'threads', 'tiktok']);
const Z = { tage: 28, sort: 'neu', daten: {} };
let sb;
export const initKanalZahlen = (client) => { sb = client; };

/** Klicks auf Zeitraum und Sortierung. */
export function zahlenKlick(e, k) {
  const z = e.target.closest('[data-kz]'); if (z) { Z.tage = Number(z.dataset.kz); zeichne(k); return true; }
  const s = e.target.closest('[data-kzs]'); if (s) { Z.sort = s.dataset.kzs; zeichne(k); return true; }
  return false;
}

export async function ladeZahlen(k, quiet) {
  const oben = $(`#kz-${k}`); if (!oben) return;
  if (!quiet && !Z.daten[k] && k !== 'tiktok') oben.innerHTML = `<div class="kpis vier" aria-hidden="true">${'<div class="kpi kn-lade"><i class="sk kurz"></i><i class="sk gross"></i><i class="sk"></i></div>'.repeat(4)}</div>`;
  const [t, b] = await Promise.all([
    sb.from('kanal_tage').select('*').eq('kanal', k).gte('datum', addDays(today(), -400)).order('datum'),
    k === 'facebook' ? sb.from('kanal_beitraege').select('*').eq('kanal', k).gte('veroeffentlicht_am', addDays(today(), -181)).order('veroeffentlicht_am', { ascending: false }).limit(1000) : { data: [] },
  ]);
  if (t.error || b.error) { oben.innerHTML = `<div class="note kn-note">${icon('info')}<span>Die Zahlen konnten nicht geladen werden: ${esc((t.error || b.error).message)}</span></div>`; return; }
  Z.daten[k] = { tage: t.data, beitraege: b.data.map((x) => ({ ...x, tag: berlinDay(x.veroeffentlicht_am) })) };
  zeichne(k);
}

const summe = (l, f) => l.reduce((s, x) => s + (x[f] || 0), 0);
const kpi = (l, v, d) => `<div class="kpi"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${d}</div></div>`;
const wahl = (n) => `<div class="board-bar"><div class="seg" role="group" aria-label="Zeitraum">${n.map((x) => `<button type="button" data-kz="${x}" aria-pressed="${Z.tage === x}">${x} Tage</button>`).join('')}</div></div>`;
const stand = (l) => { const x = l.at(-1); return x ? `Stand ${dmy(berlinDay(x.updated_at))}, ${berlinTime(x.updated_at)} Uhr. ` : ''; };

function zeichne(k) {
  const d = Z.daten[k], oben = $(`#kz-${k}`), unten = $(`#kzb-${k}`); if (!d || !oben) return;
  if (k === 'facebook') { facebook(d, oben, unten); return; }
  if (!d.tage.length) {
    oben.innerHTML = k === 'tiktok' ? `<div class="note kn-note">${icon('info')}<span><b>TikTok-Zahlen fehlen noch.</b> Geplant wird über scheduled.so, das gibt für TikTok aber keine Statistiken heraus. Sobald das TikTok-Konto zusätzlich in Storrito unter „Social Accounts“ verbunden ist, erscheinen die Zahlen hier von selbst.</span></div>` : '';
    return;
  }
  staende(k, d.tage, oben, unten);
}

/** Kanäle mit Tagesständen: Follower, Zuwachs, Beiträge. */
function staende(k, l, oben, unten) {
  const e = l.at(-1), wahlen = [7, 28, ...(l.length > 60 ? [90] : [])];
  if (!wahlen.includes(Z.tage)) Z.tage = 28;
  const plus = l.map((r, i) => (i ? { d: r.datum, n: r.follower - l[i - 1].follower, b: (r.beitraege ?? 0) - (l[i - 1].beitraege ?? 0), stand: r.follower } : null)).filter(Boolean);
  const von = addDays(e.datum, -Z.tage), jetzt = plus.filter((x) => x.d > von);
  const neu = summe(jetzt, 'n'), beitr = summe(jetzt, 'b'), n = Math.max(1, jetzt.length), bester = [...jetzt].sort((a, b) => b.n - a.n)[0];
  oben.innerHTML = `${wahl(wahlen)}<div class="kpis vier">
    ${kpi('Follower', nf.format(e.follower), `am ${dmy(e.datum)}`)}
    ${kpi('Neue Follower', `<span class="${neu >= 0 ? 'up' : 'down'}">${signed(neu)}</span>`, `Ø ${nf.format(Math.round(neu / n))} pro Tag`)}
    ${kpi('Neue Beiträge', nf.format(beitr), e.beitraege != null ? `${nf.format(e.beitraege)} insgesamt` : '&nbsp;')}
    ${kpi('Stärkster Tag', bester ? signed(bester.n) : '–', bester ? `${TAGE[weekday(bester.d)]}, ${dmy(bester.d)}` : '&nbsp;')}</div>`;
  if (!jetzt.length) { unten.innerHTML = ''; return; }
  unten.innerHTML = `<section class="panel"><div class="panel-h"><h2>Neue Follower pro Tag</h2><span class="chart-leg"><span><i class="strich"></i>Ø <b data-avg></b></span></span></div>
    <div class="panel-b"><div class="chart" id="kz-chart-${k}"></div></div></section>
    <p class="tour-hinweis">${stand(l)}Die Tagesstände kommen aus Storrito und reichen bis zum ${dmy(l[0].datum)} zurück.</p>`;
  saeulenDiagramm($(`#kz-chart-${k}`), {
    label: 'Neue Follower pro Tag', durchschnitt: true, einheit: 'pro Tag',
    punkte: jetzt.map((x) => ({ d: x.d, x, werte: { n: Math.max(0, x.n) } })), reihen: [{ k: 'n', name: 'Neue Follower', farbe: DIAGRAMM_FARBEN.rose }], achse: (d) => dm(d),
    titel: (p) => `<b>${TAGE[weekday(p.d)]}, ${dmy(p.d)}</b><br>${signed(p.x.n)} Follower<br>${nf.format(p.x.stand)} insgesamt<br>${nf.format(p.x.b)} ${p.x.b === 1 ? 'neuer Beitrag' : 'neue Beiträge'}`,
  });
}

const ART = { image: 'Bild', multi_assets: 'Karussell', video: 'Video', text: 'Text', link: 'Link' };
function facebook({ tage, beitraege }, oben, unten) {
  const t = today(), von = addDays(t, -(Z.tage - 1)), vorVon = addDays(von, -Z.tage);
  const jetzt = beitraege.filter((x) => x.tag >= von), vor = beitraege.filter((x) => x.tag >= vorVon && x.tag < von);
  const delta = (f) => { const a = f(jetzt), b = f(vor); return b ? `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))} %</span> ggü. ${Z.tage} Tagen davor` : '&nbsp;'; };
  const e = tage.at(-1), a = tage.filter((r) => r.datum <= addDays(e?.datum || t, -Z.tage)).at(-1) || tage[0];
  const imp = (l) => summe(l, 'impressionen'), rea = (l) => summe(l, 'reaktionen');
  oben.innerHTML = `${wahl([7, 28, 90])}<div class="kpis vier">
    ${kpi('Follower', e ? nf.format(e.follower) : '–', e && a !== e ? `${signed(e.follower - a.follower)} seit ${dmy(a.datum)}` : 'Der Verlauf wächst ab heute mit')}
    ${kpi('Impressionen', nf.format(imp(jetzt)), delta(imp))}
    ${kpi('Reaktionen', nf.format(rea(jetzt)), delta(rea))}
    ${kpi('Beiträge', nf.format(jetzt.length), jetzt.length ? `Ø ${nf.format(Math.round(imp(jetzt) / jetzt.length))} Impressionen` : '&nbsp;')}</div>`;
  const l = [...jetzt].sort(Z.sort === 'neu' ? (x, y) => y.veroeffentlicht_am.localeCompare(x.veroeffentlicht_am) : (x, y) => (y.impressionen || 0) - (x.impressionen || 0)).slice(0, 50);
  const zelle = (v) => `<td class="r num">${v ? nf.format(v) : '–'}</td>`;
  const je = new Map(); jetzt.forEach((x) => { const o = je.get(x.tag) || { i: 0, n: 0 }; o.i += x.impressionen || 0; o.n++; je.set(x.tag, o); });
  unten.innerHTML = `<section class="panel"><div class="panel-h"><h2>Impressionen nach Tag der Veröffentlichung</h2></div><div class="panel-b">${jetzt.length ? '<div class="chart" id="kz-chart-facebook"></div>' : '<div class="empty">Keine Beiträge in diesem Zeitraum.</div>'}</div></section>
    <section class="panel"><div class="panel-h"><h2>Beiträge</h2><span class="sub">${nf.format(jetzt.length)} in ${Z.tage} Tagen</span><span class="spacer"></span><div class="seg" role="group" aria-label="Sortierung">${[['neu', 'Neueste'], ['beliebt', 'Meiste Impressionen']].map(([n, x]) => `<button type="button" data-kzs="${n}" aria-pressed="${Z.sort === n}">${x}</button>`).join('')}</div></div>
      ${l.length ? `<div class="yt-tab"><table class="t"><thead><tr><th>Beitrag</th><th class="r">Impressionen</th><th class="r">Reaktionen</th><th class="r">Kommentare</th><th class="r">Geteilt</th></tr></thead><tbody>${l.map((x) => `<tr>
        <td><a class="yt-video" href="${esc(x.url || '#')}" target="_blank" rel="noopener"><span><b>${esc((x.text || '').split('\n').find((s) => s.trim()) || 'Ohne Text')}</b><span class="t-sub">${ART[x.art] || 'Beitrag'}, ${dmy(x.tag)}, ${berlinTime(x.veroeffentlicht_am)} Uhr</span></span></a></td>
        ${zelle(x.impressionen)}${zelle(x.reaktionen)}${zelle(x.kommentare)}${zelle(x.geteilt)}</tr>`).join('')}</tbody></table></div>` : '<div class="empty">Keine Beiträge in diesem Zeitraum.</div>'}</section>
    <p class="tour-hinweis">${stand(tage)}Die Zahlen je Beitrag kommen aus scheduled.so und zählen für den Tag, an dem der Beitrag erschienen ist. Kommentare zählt scheduled.so erst seit November 2026 mit.</p>`;
  if (jetzt.length) saeulenDiagramm($('#kz-chart-facebook'), {
    label: 'Impressionen nach Tag der Veröffentlichung',
    punkte: days(von, t).map((d) => ({ d, o: je.get(d) || { i: 0, n: 0 }, werte: { i: je.get(d)?.i || 0 } })), reihen: [{ k: 'i', name: 'Impressionen', farbe: DIAGRAMM_FARBEN.rose }], achse: (d) => dm(d),
    titel: (p) => `<b>${TAGE[weekday(p.d)]}, ${dmy(p.d)}</b><br>${nf.format(p.o.i)} Impressionen<br>${p.o.n} ${p.o.n === 1 ? 'Beitrag' : 'Beiträge'}`,
  });
}
