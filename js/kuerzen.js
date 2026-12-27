// Lange Listen auf dem Handy: die ersten 8 Einträge, darunter „Alle N zeigen“.
// Das Ausblenden macht css/mobil.css nur auf schmalen Bildschirmen; am Rechner bleibt alles sichtbar.
const LISTEN = '.p-folgen';
const AB = 10; // erst ab mehr als 10 Einträgen kürzen
const offen = new WeakSet();

function pruefen() {
  for (const liste of document.querySelectorAll(LISTEN)) {
    const n = liste.children.length;
    let knopf = liste.nextElementSibling?.classList.contains('kuerzen-mehr') ? liste.nextElementSibling : null;
    if (n <= AB || offen.has(liste)) {
      liste.removeAttribute('data-gekuerzt');
      knopf?.remove();
      continue;
    }
    if (!liste.hasAttribute('data-gekuerzt')) liste.setAttribute('data-gekuerzt', '');
    if (!knopf) {
      knopf = document.createElement('button');
      knopf.type = 'button';
      knopf.className = 'btn kuerzen-mehr';
      knopf.addEventListener('click', () => {
        offen.add(liste);
        liste.removeAttribute('data-gekuerzt');
        knopf.remove();
      });
      liste.after(knopf);
    }
    const text = `Alle ${n} zeigen`;
    if (knopf.textContent !== text) knopf.textContent = text;
  }
}

let geplant = false;
new MutationObserver(() => {
  if (geplant) return;
  geplant = true;
  requestAnimationFrame(() => { geplant = false; pruefen(); });
}).observe(document.body, { childList: true, subtree: true });
pruefen();
