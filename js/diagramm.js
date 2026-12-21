// Gemeinsames Säulendiagramm im Stil der Oberfläche: Skala, Datumsachse, Werte beim Überfahren,
// Durchschnittslinie und markierte Tage (z. B. neue Podcast-Folge). Wird von Podcast, Kurse und Shop genutzt.
import { nf, tip } from './util.js';

/** Moderne, warme Diagrammfarben passend zur Glas-Oberfläche. */
export const DIAGRAMM_FARBEN = {
  rose: '#a8436a',
  apricot: '#e09a5f',
  salbei: '#7fa08f',
  pflaume: '#6d3a62',
  sand: '#c9a27c',
};

let zaehler = 0;
const kurz = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Mio.';
  if (a >= 1e4) return (v / 1e3).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Tsd.';
  return nf.format(Math.round(v));
};
function schoeneObergrenze(v) {
  if (v <= 1) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function heller(hex, anteil) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const m = (c) => Math.round(c + (255 - c) * anteil).toString(16).padStart(2, '0');
  return `#${m(r)}${m(g)}${m(b)}`;
}

/**
 * Zeichnet ein (gestapeltes) Säulendiagramm in `box`.
 * @param {HTMLElement} box
 * @param {object} o
 * @param {{d:string, werte:Object<string,number>, markiert?:boolean}[]} o.punkte  ein Eintrag je Tag oder Woche
 * @param {{k:string, name:string, farbe:string}[]} o.reihen  gestapelte Reihen von unten nach oben
 * @param {(d:string)=>string} o.achse      Beschriftung unter der Säule
 * @param {(p:object, summe:number)=>string} o.titel  HTML für den Hinweis beim Überfahren
 * @param {(v:number)=>string} [o.skala]    Beschriftung der Skala links
 * @param {boolean} [o.durchschnitt]        gestrichelte Durchschnittslinie zeigen
 * @param {string} [o.einheit]              z. B. "Streams" für die Durchschnittsbeschriftung
 * @param {number} [o.hoehe]
 */
export function saeulenDiagramm(box, o) {
  if (!box) return;
  const zeichnen = () => {
    const W = Math.max(280, box.clientWidth), H = o.hoehe || 220, L = 48, R = 8, T = 14, B = 26;
    const summe = (p) => o.reihen.reduce((s, r) => s + (p.werte[r.k] || 0), 0);
    const summen = o.punkte.map(summe);
    const max = Math.max(1, ...summen);
    const schritt = schoeneObergrenze(max / 4); const oben = schritt * Math.ceil(max / schritt);
    const y = (v) => T + (H - T - B) * (1 - v / oben);
    const bw = (W - L - R) / Math.max(1, o.punkte.length);
    const id = `sd${++zaehler}`;
    let svg = `<defs>${o.reihen.map((r) => `<linearGradient id="${id}-${r.k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${heller(r.farbe, 0.25)}"/><stop offset="1" stop-color="${r.farbe}"/></linearGradient>`).join('')}</defs>`;
    for (let v = 0; v <= oben + 1e-9; v += schritt) {
      const yy = y(v).toFixed(1);
      svg += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="rgba(120,90,60,${v ? 0.1 : 0.22})"/><text x="${L - 10}" y="${+yy + 4}" text-anchor="end">${(o.skala || kurz)(v)}</text>`;
    }
    const breit = Math.max(2, Math.min(bw * 0.62, 40)); const rad = Math.min(6, breit / 2);
    o.punkte.forEach((p, i) => {
      const x = L + i * bw + (bw - breit) / 2;
      svg += `<rect class="hit" data-i="${i}" x="${(L + i * bw + 1).toFixed(1)}" y="${T - 6}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${H - T - B + 6}" rx="8"/>`;
      let acc = 0; const da = o.reihen.filter((r) => p.werte[r.k]);
      da.forEach((r, k) => {
        const v = p.werte[r.k]; const top = y(acc + v); const bot = k ? y(acc) - 1.5 : y(acc); const hh = Math.max(1, bot - top);
        const rr = k === da.length - 1 ? Math.min(rad, hh) : 0;
        svg += `<path class="bar" d="M${x.toFixed(1)},${bot.toFixed(1)}V${(top + rr).toFixed(1)}Q${x.toFixed(1)},${top.toFixed(1)} ${(x + rr).toFixed(1)},${top.toFixed(1)}H${(x + breit - rr).toFixed(1)}Q${(x + breit).toFixed(1)},${top.toFixed(1)} ${(x + breit).toFixed(1)},${(top + rr).toFixed(1)}V${bot.toFixed(1)}Z" fill="url(#${id}-${r.k})"/>`;
        acc += v;
      });
      if (p.markiert) svg += `<circle class="mark" cx="${(x + breit / 2).toFixed(1)}" cy="${(y(acc) - 8).toFixed(1)}" r="3.5"/>`;
    });
    if (o.durchschnitt && summen.length) {
      const avg = summen.reduce((a, b) => a + b, 0) / summen.length; const ya = y(avg).toFixed(1);
      svg += `<line class="avg" x1="${L}" x2="${W - R}" y1="${ya}" y2="${ya}"/>`;
      const ziel = box.closest('.panel')?.querySelector('[data-avg]');
      if (ziel) ziel.textContent = `${(o.skala || kurz)(avg)}${o.einheit ? ' ' + o.einheit : ''}`;
    }
    const jede = Math.ceil(o.punkte.length / Math.max(2, Math.floor((W - L) / 70)));
    o.punkte.forEach((p, i) => { if (i % jede === 0) svg += `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle">${o.achse(p.d)}</text>`; });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${o.label || 'Säulendiagramm'}">${svg}</svg>`;
    const s = box.querySelector('svg');
    s.addEventListener('mousemove', (e) => {
      const h = e.target.closest('.hit'); if (!h) { tip(null); return; }
      const p = o.punkte[+h.dataset.i]; tip(o.titel(p, summe(p)), e.clientX, e.clientY);
    });
    s.addEventListener('mouseleave', () => tip(null));
  };
  zeichnen();
  // bei Größenänderung neu zeichnen (z. B. Seitenleiste ein/aus, Fenster schmaler)
  box._ro?.disconnect();
  let letzteBreite = box.clientWidth;
  box._ro = new ResizeObserver(() => { if (Math.abs(box.clientWidth - letzteBreite) > 8) { letzteBreite = box.clientWidth; zeichnen(); } });
  box._ro.observe(box);
}
