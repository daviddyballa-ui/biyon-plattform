// Erinnerung: finale Abrechnung des Veranstalters überfällig (7 Wochen nach dem letzten Termin eines Blocks noch keine Abrechnung).
// Wird auf dem Dashboard und im Wochenplan angezeigt.
import { darf } from './rechte.js';
import { today, addDays, diffDays, dmy, esc, icon } from './util.js';

const BLOCK_PAUSE = 4, UEBERFAELLIG = 49, ERWARTET = 42;

export function ueberfaellig(termine, abrechnungen, heute = today()) {
  const letzte = abrechnungen.map((x) => x.bis).filter(Boolean).sort().at(-1) || '0000-00-00';
  const gespielt = termine.filter((t) => t.datum > letzte && t.datum < heute && (t.kapazitaet || 0) > 0).sort((a, b) => (a.datum < b.datum ? -1 : 1));
  const bloecke = [];
  for (const t of gespielt) {
    const b = bloecke.at(-1);
    if (b && diffDays(b.bis, t.datum) <= BLOCK_PAUSE) { b.staedte.push(t.stadt); b.bis = t.datum; } else bloecke.push({ von: t.datum, bis: t.datum, staedte: [t.stadt] });
  }
  return bloecke.filter((b) => addDays(b.bis, UEBERFAELLIG) < heute).map((b) => ({ ...b, erwartet: addDays(b.bis, ERWARTET), tage: diffDays(addDays(b.bis, ERWARTET), heute) }));
}

export async function zeigeAbrechnungsErinnerung(sb, ziel) {
  if (!ziel || !darf('tour') || !darf('tour_finanzen')) return;
  const [t, a] = await Promise.all([
    sb.from('tour_termine').select('stadt, datum, kapazitaet').lt('datum', today()),
    sb.from('tour_abrechnungen').select('bis'),
  ]);
  if (t.error || a.error) { ziel.innerHTML = ''; return; }
  const offen = ueberfaellig(t.data || [], a.data || []);
  ziel.innerHTML = offen.length ? `<a class="erinnerung" href="#tour/abrechnungen">${icon('info')}<span><b>${offen.length === 1 ? 'Finale Abrechnung überfällig' : `${offen.length} finale Abrechnungen überfällig`}</b>${offen.map((b) => `${esc(b.staedte.join(', '))} (${dmy(b.von).slice(0, 6)}–${dmy(b.bis)}), erwartet seit ${dmy(b.erwartet)}`).join(' · ')}</span></a>` : '';
}
