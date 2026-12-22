// Wer darf was: Name, Rolle und freigegebene Bereiche der angemeldeten Person.
// Hier geht es nur um die Anzeige. Die eigentliche Sperre sitzt in der Datenbank (RLS mit public.darf).

// [Schlüssel, Name, Erklärung, sensibel]
export const BEREICHE = [
  ['Planen', [
    ['dashboard', 'Übersicht', 'Startseite, dazu die Meta-Werbekosten'],
    ['wochenplan', 'Wochenplan', 'mit Biyons Kalender und WhatsApp Daily', true],
    ['projekte', 'Projekte', 'alle Projekte und Aufgaben'],
    ['notizen', 'Notizen', 'alle gemeinsamen Notizen'],
  ]],
  ['Inhalte', [
    ['redaktionsplan', 'Social Media', 'Redaktionsplan, alle Kanäle mit Zahlen, Beiträge und Storys planen'],
    ['inspirationen', 'Inspirationen', 'gesammelte Beiträge'],
    ['trends', 'Trends', 'Hashtags und Ideen der Woche'],
    ['podcast', 'Podcast', 'Streams, Folgen und Themen'],
  ]],
  ['Geschäft', [
    ['tour', 'Tour', 'Termine, Kartenverkauf, Werbung, Gästelisten'],
    ['tour_finanzen', 'Tour-Abrechnungen', 'Merchandise und finale Abrechnungen', true],
    ['kurse', 'Online-Kurse', 'Verkäufe und Umsatz', true],
    ['retreats', 'Retreats', 'mit Namen der Interessenten und Umsatz', true],
    ['shop', 'Shop', 'Bestellungen und Umsatz', true],
    ['posten', 'Offene Posten', 'Rechnungen und Kontoeingänge', true],
    ['buchhaltung', 'Buchhaltung', 'Belege und Kontobewegungen beider Firmen, Abgleich', true],
  ]],
];

// Die Kanalseiten gehören zum Bereich Social Media
const GEHOERT_ZU = Object.fromEntries(['instagram', 'tiktok', 'facebook', 'youtube', 'threads', 'stories'].map((k) => [k, 'redaktionsplan']));

let ich = { email: '', name: '', admin: false, bereiche: new Set() };

/** Zeile aus mein_zugang() übernehmen. */
export function setzeZugang(z) {
  ich = { email: z.email, name: z.name || z.email.split('@')[0], admin: z.rolle === 'admin', bereiche: new Set(z.bereiche || []) };
}
export const zugang = () => ich;
export const vorname = () => ich.name.trim().split(/\s+/)[0];
/** Darf die Person diesen Bereich sehen? Team und Kosten sind nur für Admins. */
export const darf = (b) => ich.admin || (b !== 'team' && b !== 'kosten' && ich.bereiche.has(GEHOERT_ZU[b] || b));
