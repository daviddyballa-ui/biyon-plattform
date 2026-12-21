// Zitate neben der Anmeldung. Alle stammen wörtlich aus Biyons eigenen Instagram-Beiträgen.
import { $ } from './util.js';

const ZITATE = [
  'Du musst nirgendwo ankommen, um genug zu sein.',
  'Ein schlechter Moment macht noch kein schlechtes Leben.',
  'Verständnis ist der Schlüssel zu jedem Herzen.',
  'Neue Wege sind keine Fehler. Manchmal berechnet das Leben nur die Route neu.',
  'Jedes Gefühl klopft so lange an, bis du öffnest.',
  'Spar dein Wasser für das, was wirklich blühen kann.',
  'Du musst nicht alles tragen, was man dir in die Arme legt.',
  'Die wichtigste Beziehung in deinem Leben ist die zu dir selbst.',
  'Umgib dich mit den richtigen Menschen und bleib dir treu.',
  'Eine echte Umarmung macht sofort glücklicher.',
];
const DAUER = 9000, AUSBLENDEN = 600; // wie die Dauer in der CSS-Regel .login-zitat

export function initZitate() {
  const feld = $('#login-zitat-text'), figur = feld.closest('figure'), flaeche = $('#login-bild');
  // Bei jedem Besuch mit einem anderen Zitat anfangen
  let i = (Number(localStorage.getItem('biyon.zitat')) || 0) % ZITATE.length;
  localStorage.setItem('biyon.zitat', String(i + 1));
  feld.textContent = ZITATE[i];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  setInterval(() => {
    // Nicht wechseln, solange niemand hinsieht oder jemand gerade mit der Maus darauf liest
    if (document.hidden || $('#login').hidden || flaeche.matches(':hover')) return;
    figur.classList.add('weg');
    setTimeout(() => { i = (i + 1) % ZITATE.length; feld.textContent = ZITATE[i]; figur.classList.remove('weg'); }, AUSBLENDEN);
  }, DAUER);
}
