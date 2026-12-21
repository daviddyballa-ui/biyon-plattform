// Podcast: Zahlen aus Spotify for Creators (inoffizielle Schnittstelle, täglicher Abgleich über podcast-sync).
// Untermenü: Überblick (Kennzahlen + Verlauf) und Folgen.
import { addDays, today, dmy, nf, esc, icon, $ } from './util.js';

let sb, tage = [], folgen = [], sync = null, zeitraum = 30, sortierung = 'neu';

export function initPodcast(client) {
  sb = client;
  $('#podcast-body').addEventListener('click', (e) => {
    const z = e.target.closest('[data-pz]'); if (z) { zeitraum = Number(z.dataset.pz); render(); return; }
    const s = e.target.closest('[data-ps]'); if (s) { sortierung = s.dataset.ps; render(); }
  });
}

export async function loadPodcast(quiet) {
  if (!quiet) $('#podcast-body').innerHTML = '<div class="kpis">' + Array.from({ length: 4 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c] = await Promise.all([
    sb.from('podcast_tage').select('*').gte('datum', addDays(today(), -400)).order('datum'),
    sb.from('podcast_folgen').select('*').order('veroeffentlicht', { ascending: false, nullsFirst: false }).limit(500),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'podcast').maybeSingle(),
  ]);
  if (a.error) { $('#podcast-body').innerHTML = `<div class="note">${icon('info')}<span>${esc(a.error.message)}</span></div>`; return; }
  tage = a.data; folgen = b.data || []; sync = c.data;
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
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Folge</th><th>Veröffentlicht</th><th class="num">Länge</th><th class="num">Starts</th><th class="num">Streams</th><th class="num">Hörer</th></tr></thead><tbody>
      ${sortiert.map((f) => `<tr><td>${esc(f.name)}</td><td>${f.veroeffentlicht ? dmy(f.veroeffentlicht) : '–'}</td><td class="num">${dauer(f.dauer_s)}</td><td class="num">${f.starts != null ? nf.format(f.starts) : '–'}</td><td class="num">${f.streams != null ? nf.format(f.streams) : '–'}</td><td class="num">${f.hoerer != null ? nf.format(f.hoerer) : '–'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Noch keine Folgen.</td></tr>'}
      </tbody></table></div></section>
    <p class="tour-hinweis">${esc(hinweis.replace(/\.?$/, '.'))} Die Zahlen kommen über eine inoffizielle Spotify-Schnittstelle und zählen nur Spotify, keine anderen Podcast-Apps. Seit dem 11.06.2026 zählt Spotify einen Play erst ab 30 Sekunden.</p>`;
}
