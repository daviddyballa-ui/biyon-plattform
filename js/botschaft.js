// Botschaft des Tages auf der Anmeldung und oben auf der Übersicht: eigene kurze Texte, jeden Tag eine andere, nach zwei Monaten von vorn.
// Höchstens rund 80 Zeichen, damit sie auf dem Handy in vier Zeilen passt.
import { $ } from './util.js';

const BOTSCHAFTEN = [
  'Fang klein an. Heute zählt der erste Schritt.',
  'Sag heute jemandem, was du an ihm schätzt.',
  'Du darfst Pause machen, bevor du müde bist.',
  'Atme einmal tief durch. Dann das Nächste.',
  'Freundlichkeit kostet nichts und bleibt lange.',
  'Was du heute säst, darf in Ruhe wachsen.',
  'Hör heute einmal zu, ohne gleich zu antworten.',
  'Ein guter Tag braucht nur einen guten Moment.',
  'Sei so geduldig mit dir wie mit deinen Freunden.',
  'Mut fühlt sich am Anfang oft wie Zweifel an.',
  'Trink ein Glas Wasser und schau kurz aus dem Fenster.',
  'Du hast schon mehr geschafft, als auf deiner Liste steht.',
  'Schenk heute einem fremden Menschen ein Lächeln.',
  'Ein ehrliches Nein schützt ein echtes Ja.',
  'Heute reicht dein Bestes von heute.',
  'Bedank dich bei jemandem, der es nicht erwartet.',
  'Leg das Handy weg, wenn jemand mit dir spricht.',
  'Kleine Schritte bringen dich auch über große Berge.',
  'Verzeih dir gestern. Heute ist neu.',
  'Frag heute jemanden, wie es ihm wirklich geht.',
  'Du musst nicht alles heute lösen.',
  'Feier heute etwas, das sonst keiner bemerkt.',
  'Ruhe ist auch ein Fortschritt.',
  'Gute Worte finden immer ein Zuhause.',
  'Vertrau dem, was langsam wächst.',
  'Mach heute eine Sache nach der anderen.',
  'Wer um Hilfe bittet, ist schon einen Schritt weiter.',
  'Lach heute einmal über dich selbst.',
  'Nimm dir Zeit für das, was dir Kraft gibt.',
  'Manche Türen öffnen sich, wenn du aufhörst zu drücken.',
  'Schreib heute Abend drei Dinge auf, die gut waren.',
  'Dein Tempo ist genau richtig.',
  'Ein Anruf bei einem lieben Menschen dauert fünf Minuten.',
  'Lass los, was du sowieso nicht halten kannst.',
  'Auch leise Tage gehören zu einem guten Leben.',
  'Sprich heute so mit dir, wie du mit einem Kind sprichst.',
  'Geh ein paar Schritte an die frische Luft.',
  'Fehler zeigen, dass du etwas versucht hast.',
  'Heute darf etwas leicht sein.',
  'Umarme jemanden ein paar Sekunden länger als sonst.',
  'Du bist wichtiger als deine To-do-Liste.',
  'Neugier bringt dich weiter als Druck.',
  'Was dir heute schwerfällt, macht dich morgen sicherer.',
  'Schau zurück und sieh, wie weit du gekommen bist.',
  'Gib heute etwas weiter, das dir gutgetan hat.',
  'Du darfst deine Meinung ändern.',
  'Glück versteckt sich gern im Alltag.',
  'Sag heute klar, was du brauchst.',
  'Ein Neuanfang geht auch an einem ganz normalen Tag.',
  'Nimm Lob heute einfach an.',
  'Gemeinsam wird aus einer Idee etwas Großes.',
  'Gefühle dürfen da sein. Auch die unbequemen.',
  'Räum eine kleine Ecke auf. Der Kopf zieht mit.',
  'Wähl heute das Gespräch statt der Vermutung.',
  'Was du heute mit Liebe machst, spüren andere.',
  'Iss heute einmal ganz in Ruhe.',
  'Hab Geduld. Du bist mitten auf dem Weg.',
  'Du musst niemandem etwas beweisen.',
  'Bring heute jemanden zum Lachen.',
  'Schau heute einmal bewusst in den Himmel.',
  'Bleib neugierig auf die Menschen, die du gut kennst.',
  'Komm heute Abend gut bei dir selbst an.',
];

function zeige() {
  const jetzt = new Date();
  // Kalendertage seit 1970, damit die Botschaft um Mitternacht wechselt und an keinem Tag springt
  const tag = Math.round(Date.UTC(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()) / 864e5);
  document.querySelectorAll('[data-botschaft]').forEach((p) => { p.textContent = BOTSCHAFTEN[tag % BOTSCHAFTEN.length]; });
  $('#botschaft-tag').textContent = `Botschaft des Tages, ${jetzt.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`;
}

export function initBotschaft() {
  zeige();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) zeige(); });
}
