// Podcast: Zahlen aus Spotify for Creators (inoffizielle Schnittstelle, täglicher Abgleich über podcast-sync).
// Untermenü: Überblick (Kennzahlen + Verlauf) und Folgen.
import { addDays, today, dmy, nf, esc, icon, toast, $ } from './util.js';

let sb, tage = [], folgen = [], vorschlaege = [], sync = null, zeitraum = 30, sortierung = 'neu', zeigeAlle = false;

export function initPodcast(client) {
  sb = client;
  $('#podcast-body').addEventListener('click', (e) => {
    const z = e.target.closest('[data-pz]'); if (z) { zeitraum = Number(z.dataset.pz); render(); return; }
    const s = e.target.closest('[data-ps]'); if (s) { sortierung = s.dataset.ps; render(); return; }
    const v = e.target.closest('[data-pv]'); if (v) { vorschlagStatus(v.dataset.id, v.dataset.pv); return; }
    if (e.target.closest('[data-pv-alle]')) { zeigeAlle = !zeigeAlle; render(); }
  });
  $('#podcast-body').addEventListener('change', async (e) => {
    const i = e.target.closest('input[data-thema]'); if (!i) return;
    const thema = i.value.trim() || null, f = folgen.find((x) => x.id === i.dataset.thema);
    const { error } = await sb.from('podcast_folgen').update({ thema }).eq('id', i.dataset.thema);
    if (error) { toast('Thema nicht gespeichert: ' + error.message); return; }
    if (f) f.thema = thema; toast('Thema gespeichert'); render();
  });
}

export async function loadPodcast(quiet) {
  if (!quiet) $('#podcast-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c, d] = await Promise.all([
    sb.from('podcast_tage').select('*').gte('datum', addDays(today(), -400)).order('datum'),
    sb.from('podcast_folgen').select('*').order('veroeffentlicht', { ascending: false, nullsFirst: false }).limit(500),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'podcast').maybeSingle(),
    sb.from('themen_vorschlaege').select('*').eq('bereich', 'podcast').order('erstellt_at', { ascending: false }).limit(60),
  ]);
  if (a.error) { $('#podcast-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(a.error.message)}</span></div>`; return; }
  tage = a.data; folgen = b.data || []; sync = c.data; vorschlaege = d.data || [];
  render();
}

const summe = (liste, f) => liste.reduce((s, x) => s + (Number(x[f]) || 0), 0);

function render() {
  const nichtVerbunden = !tage.length && !folgen.length;
  const hinweis = !sync ? 'Der Podcast ist noch nicht verbunden.' : `Letzter Abgleich ${new Date(sync.letzter_lauf).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}: ${sync.info}`;
  if (nichtVerbunden) {
    $('#podcast-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(hinweis)} Dafür das Spotify-Cookie „sp_dc“ von creators.spotify.com als Secret SPOTIFY_SP_DC in Supabase hinterlegen. Danach kommen die Zahlen jeden Morgen.</span></div>`;
    return;
  }
  const bis = tage.at(-1)?.datum || today();
  const von = addDays(bis, -(zeitraum - 1)), vorVon = addDays(von, -zeitraum), vorBis = addDays(von, -1);
  const jetzt = tage.filter((t) => t.datum >= von && t.datum <= bis), vor = tage.filter((t) => t.datum >= vorVon && t.datum <= vorBis);
  const delta = (j, v) => !v ? '&nbsp;' : `<span class="${j >= v ? 'up' : 'down'}">${j >= v ? '▲' : '▼'} ${Math.abs(Math.round(((j - v) / v) * 100))} %</span> ggü. ${zeitraum} Tagen davor`;
  const follower = [...tage].reverse().find((t) => t.follower != null)?.follower;
  const followerVor = [...tage].reverse().find((t) => t.follower != null && t.datum <= vorBis)?.follower;
  const kpi = (l, v, d) => `<div class="kpi"><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${d}</div></div>`;
  const hoererMax = Math.max(0, ...jetzt.map((t) => t.hoerer || 0));
  const neueFolgen = folgen.filter((f) => f.veroeffentlicht && f.veroeffentlicht >= von).length;

  const max = Math.max(1, ...jetzt.map((t) => t.streams || 0));
  const saeulen = jetzt.map((t) => `<div class="kc-col" title="${dmy(t.datum)}: ${nf.format(t.streams || 0)} Streams${t.starts != null ? `, ${nf.format(t.starts)} Starts` : ''}${t.hoerer != null ? `, ${nf.format(t.hoerer)} Hörer` : ''}"><i style="height:${((t.streams || 0) / max) * 100}%;background:var(--wine)"></i></div>`).join('');

  const sortiert = [...folgen].sort(sortierung === 'beliebt' ? (a, b) => (b.streams || 0) - (a.streams || 0) : (a, b) => String(b.veroeffentlicht || '').localeCompare(String(a.veroeffentlicht || '')));
  const dauer = (s) => s ? `${Math.round(s / 60)} Min.` : '–';

  $('#podcast-body').innerHTML = `
    <div data-sub="Überblick">
      <div class="board-bar"><div class="seg" role="group" aria-label="Zeitraum">${[[7, '7 Tage'], [30, '30 Tage'], [90, '90 Tage']].map(([k, l]) => `<button type="button" data-pz="${k}" aria-pressed="${zeitraum === k}">${l}</button>`).join('')}</div></div>
      <div class="kpis vier">
        ${kpi('Streams', nf.format(summe(jetzt, 'streams')), delta(summe(jetzt, 'streams'), summe(vor, 'streams')))}
        ${kpi('Starts', nf.format(summe(jetzt, 'starts')), delta(summe(jetzt, 'starts'), summe(vor, 'starts')))}
        ${kpi('Follower', follower != null ? nf.format(follower) : '–', follower != null && followerVor != null ? `${follower >= followerVor ? '+' : ''}${nf.format(follower - followerVor)} in ${zeitraum} Tagen` : '&nbsp;')}
        ${kpi('Neue Folgen', nf.format(neueFolgen), `${nf.format(folgen.length)} Folgen insgesamt`)}
      </div>
      <section class="panel"><div class="panel-h"><h2>Streams pro Tag</h2><span class="sub">${hoererMax ? `bis zu ${nf.format(hoererMax)} Hörer am Tag` : ''}</span></div>
        <div class="panel-b">${jetzt.length ? `<div class="kc">${saeulen}</div><div class="kc-ax"><span>${dmy(von)}</span><span>${dmy(bis)}</span></div>` : '<div class="empty">Keine Tageswerte in diesem Zeitraum.</div>'}</div></section>
    </div>
    <section class="panel" data-sub="Folgen"><div class="panel-h"><h2>Folgen</h2><span class="sub">Gesamtzahlen seit Veröffentlichung</span><span class="spacer"></span>
      <div class="seg" role="group" aria-label="Sortierung">${[['neu', 'Neueste'], ['beliebt', 'Meiste Streams']].map(([k, l]) => `<button type="button" data-ps="${k}" aria-pressed="${sortierung === k}">${l}</button>`).join('')}</div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Folge</th><th>Thema</th><th>Veröffentlicht</th><th class="num">Länge</th><th class="num">Starts</th><th class="num">Streams</th><th class="num">Hörer</th></tr></thead><tbody>
      ${sortiert.map((f) => `<tr><td>${esc(f.name)}</td><td><input class="p-thema" data-thema="${esc(f.id)}" value="${esc(f.thema || '')}" placeholder="–" list="p-themen" aria-label="Thema von ${esc(f.name)}"></td><td>${f.veroeffentlicht ? dmy(f.veroeffentlicht) : '–'}</td><td class="num">${dauer(f.dauer_s)}</td><td class="num">${f.starts != null ? nf.format(f.starts) : '–'}</td><td class="num">${f.streams != null ? nf.format(f.streams) : '–'}</td><td class="num">${f.hoerer != null ? nf.format(f.hoerer) : '–'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Noch keine Folgen.</td></tr>'}
      </tbody></table></div><datalist id="p-themen">${[...new Set(folgen.map((f) => f.thema).filter(Boolean))].sort().map((t) => `<option value="${esc(t)}">`).join('')}</datalist></section>
    ${themenSeite()}
    <p class="tour-hinweis">${esc(hinweis.replace(/\.?$/, '.'))} Die Zahlen kommen über eine inoffizielle Spotify-Schnittstelle und zählen nur Spotify, keine anderen Podcast-Apps. Seit dem 11.06.2026 zählt Spotify einen Play erst ab 30 Sekunden.</p>`;
}

/** Themen-Auswertung: Streams je Folge pro Thema. Folgen der letzten 14 Tage zählen nicht mit, weil sie noch Streams sammeln. */
function themenSeite() {
  const grenze = addDays(today(), -14);
  const reif = folgen.filter((f) => f.streams != null && (!f.veroeffentlicht || f.veroeffentlicht <= grenze));
  const schnitt = reif.length ? reif.reduce((s, f) => s + f.streams, 0) / reif.length : 0;
  const gruppen = new Map();
  for (const f of reif) { if (!f.thema) continue; (gruppen.get(f.thema) || gruppen.set(f.thema, []).get(f.thema)).push(f); }
  const themen = [...gruppen].map(([thema, l]) => {
    const summe = l.reduce((s, f) => s + f.streams, 0);
    return { thema, anzahl: l.length, summe, je: summe / l.length, beste: l.reduce((a, b) => (b.streams > a.streams ? b : a)) };
  }).sort((a, b) => b.je - a.je);
  const ohne = folgen.filter((f) => !f.thema).length;
  const max = Math.max(1, ...themen.map((t) => t.je));
  const index = (je) => { if (!schnitt) return ''; const p = Math.round((je / schnitt - 1) * 100); return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '+' : '–'}${Math.abs(p)} %</span>`; };
  const tabelle = themen.length ? `<div class="tbl-wrap"><table class="t p-themen-t"><thead><tr><th>Thema</th><th class="num">Folgen</th><th>Streams je Folge</th><th class="num">ggü. Schnitt</th><th>Stärkste Folge</th></tr></thead><tbody>
    ${themen.map((t) => `<tr><td><b>${esc(t.thema)}</b></td><td class="num">${t.anzahl}</td><td><div class="p-balken"><i style="width:${(t.je / max) * 100}%"></i><span>${nf.format(Math.round(t.je))}</span></div></td><td class="num">${index(t.je)}</td><td>${esc(t.beste.name)} <span class="t-sub">${nf.format(t.beste.streams)}</span></td></tr>`).join('')}
    </tbody></table></div>` : `<div class="empty">${folgen.length ? 'Die Folgen haben noch keine Themen. Die wöchentliche Auswertung ordnet sie zu, oder ihr tragt sie unter „Folgen“ selbst ein.' : 'Sobald Spotify verbunden ist, erscheinen hier die Themen.'}</div>`;

  const sichtbar = vorschlaege.filter((v) => zeigeAlle || v.status === 'neu' || v.status === 'gemerkt');
  const STATUS = { neu: '', gemerkt: 'Gemerkt', verworfen: 'Verworfen', umgesetzt: 'Umgesetzt' };
  const knopf = (v, st, l) => v.status === st ? '' : `<button type="button" class="btn ghost" data-pv="${st}" data-id="${v.id}">${l}</button>`;
  const liste = sichtbar.map((v) => `<li class="p-vor${v.status === 'gemerkt' ? ' gemerkt' : ''}${v.status === 'verworfen' || v.status === 'umgesetzt' ? ' erledigt' : ''}">
      <div><b>${esc(v.titel)}</b>${STATUS[v.status] ? ` <span class="pill">${STATUS[v.status]}</span>` : ''}
        ${v.begruendung ? `<p>${esc(v.begruendung)}</p>` : ''}
        <span class="t-sub">${new Date(v.erstellt_at).toLocaleDateString('de-DE')}${v.stichworte?.length ? ' · ' + v.stichworte.map(esc).join(', ') : ''}</span></div>
      <div class="p-vor-k">${v.status === 'gemerkt' ? knopf(v, 'neu', 'Nicht mehr merken') : knopf(v, 'gemerkt', 'Merken')}${knopf(v, 'umgesetzt', 'Umgesetzt')}${knopf(v, 'verworfen', 'Verwerfen')}</div></li>`).join('');

  return `<div data-sub="Themen">
    <section class="panel"><div class="panel-h"><h2>Welche Themen ziehen</h2><span class="sub">Streams je Folge seit Veröffentlichung${schnitt ? `, Schnitt ${nf.format(Math.round(schnitt))}` : ''}</span></div>
      ${tabelle}
      <p class="tour-hinweis">Folgen der letzten 14 Tage zählen noch nicht mit, weil sie noch Streams sammeln.${ohne ? ` ${ohne} ${ohne === 1 ? 'Folge hat' : 'Folgen haben'} noch kein Thema.` : ''}</p></section>
    <section class="panel"><div class="panel-h"><h2>Themenvorschläge</h2><span class="sub">jeden Montag neu, aus den stärksten Themen und aktuellen Trends</span><span class="spacer"></span>
      ${vorschlaege.some((v) => v.status === 'verworfen' || v.status === 'umgesetzt') ? `<button type="button" class="btn ghost" data-pv-alle>${zeigeAlle ? 'Erledigte ausblenden' : 'Erledigte zeigen'}</button>` : ''}</div>
      ${liste ? `<ul class="p-vor-liste">${liste}</ul>` : '<div class="empty">Noch keine Vorschläge. Die erste Runde kommt am Montag nach dem ersten Spotify-Abgleich.</div>'}</section>
  </div>`;
}

async function vorschlagStatus(id, status) {
  const { error } = await sb.from('themen_vorschlaege').update({ status }).eq('id', id);
  if (error) { toast('Nicht gespeichert: ' + error.message); return; }
  const v = vorschlaege.find((x) => x.id === id); if (v) v.status = status;
  render();
}
