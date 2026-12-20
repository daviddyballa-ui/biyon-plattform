// Nur lokal (?demo auf localhost): Supabase-Attrappe mit Beispieldaten, um die Oberfläche ohne Login zu prüfen.
import { today, addDays, monday } from './util.js';

const uid = () => crypto.randomUUID();
const iso = (d, h = 18, m = 0) => `${d}T${String(h - 1).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+00:00`;

function seed() {
  const t = today(), wk = monday(t);
  const fmts = [['VIDEO', 'REELS'], ['VIDEO', 'REELS'], ['VIDEO', 'REELS'], ['IMAGE', 'FEED'], ['CAROUSEL_ALBUM', 'FEED']];
  const caps = ['Du bist genug. Genau so, wie du heute bist.', 'Drei Sätze, die mein Leben verändert haben', 'Wann hast du zuletzt etwas zum ersten Mal gemacht?', 'Lass uns leben, lieben, lachen. Tour 2027', 'Hinter den Kulissen in Wiesbaden', 'Kommentier GLÜCK und ich schick dir die Übung'];
  const ig_posts = [];
  for (let i = 0; i < 70; i++) {
    const d = addDays(t, -Math.floor(i * 2.6)); const [mt, pt] = fmts[i % 5];
    const likes = Math.round(800 + Math.random() * 9000 * (mt === 'VIDEO' ? 1.4 : 0.8));
    ig_posts.push({ id: String(1800000 + i), permalink: 'https://www.instagram.com/p/demo' + i, zeit: iso(d, 7 + (i * 5) % 14, 10), media_type: mt, product_type: pt, caption: caps[i % caps.length], likes, kommentare: Math.round(likes * (0.02 + Math.random() * 0.08)), media_url: '', thumbnail_url: null });
  }
  const ig_follower = [{ datum: addDays(t, -40), follower: 405200, quelle: 'manuell' }, { datum: addDays(t, -12), follower: 409800, quelle: 'manuell' }, { datum: t, follower: 412340, quelle: 'manuell' }];
  const ac_newsletter = [0, 3, 5, 8, 11].map((k, i) => ({ id: 800 + i, name: 'Rundmail Hauptliste: ' + ['Retreat ausgebucht, neues Retreat Februar', 'Tour-Termine 2027', 'Dein Wochenimpuls', 'Wiesbaden Pitch', 'Adventsgruß'][i], status: '5', gesendet_am: iso(addDays(t, -k), 18), geplant_fuer: null, empfaenger: 71000, oeffnungen: 22000 + i * 900 }));
  ac_newsletter.push({ id: 900, name: 'Rundmail Hauptliste: Jahresrückblick', status: '1', gesendet_am: null, geplant_fuer: iso(addDays(t, 3), 18), empfaenger: null, oeffnungen: null });
  const wp_legende = [['Podcast SFDS & MZM', '#9CC8FF'], ['Buch', '#FFE45C'], ['Tour', '#CDB4F5'], ['Ormma', '#9FE0B2']].map(([name, farbe], i) => ({ id: uid(), name, farbe, position: i + 1 }));
  const txt = ['P&G Call', 'Podcast aufnehmen', 'Buchkapitel 4 überarbeiten', 'Tourplakat freigeben', 'Werbung Story Ormma', 'Newsletter schreiben', 'Webinar LLL vorbereiten'];
  const wp_items = [];
  for (let tag = 0; tag < 7; tag++) for (let j = 0; j < 2 + (tag % 3); j++) {
    const k = (tag + j) % txt.length;
    wp_items.push({ id: uid(), woche: wk, tag, bereich: 'top', text: txt[k], erledigt: tag < 3 && j === 0, legende_id: k === 1 ? wp_legende[0].id : k === 2 ? wp_legende[1].id : k === 3 ? wp_legende[2].id : k === 4 ? wp_legende[3].id : null, farbe: k === 0 ? '#CFE8D2' : null, position: j + 1, prio: j === 0 && tag % 2 ? 1 : null });
  }
  wp_items.push({ id: uid(), woche: wk, tag: 0, bereich: 'routine', text: 'Instagram-Kommentare beantworten', erledigt: false, position: 1 });
  const rp_eintraege = [0, 1, 2, 4, 6, 8, 10, 13].map((k, i) => ({ datum: addDays(wk, k), videos: ['TOPIC: Selbstwert', 'Video Geschichte', 'BRIEF Wiesbaden', 'bleib Reel', 'Ben QA'][i % 5], videos_farbe: ['#CFE8D2', '#F3C9C4', '#CFE8D2', '#CFE8D2', '#FCE1C2'][i % 5], podcast: i % 3 === 0 ? 'Podcast' : null, newsletter: i === 1 ? 'Sauerland geschlossen' : null, story: i % 2 ? 'Story Tour' : null, notiz: null }));
  const termine = [];
  for (let k = -3; k < 40; k++) { const d = addDays(wk, k); const wd = (new Date(d).getUTCDay() + 6) % 7; if (wd === 4) termine.push({ id: 'pr' + k, kalender: 'Team Biyon', titel: 'Podcast Ready', beginn: iso(d, 17), ganztag: false }); if (wd === 5) termine.push({ id: 'rel' + k, kalender: 'Team Biyon', titel: 'PODCAST RELEASE', beginn: iso(d, 18), ganztag: false }); }
  const retreats = [
    { id: uid(), name: 'Dein nächstes Kapitel', ort: 'Wiesbaden', datum_von: '2027-02-01', datum_bis: null, plaetze: 50, preis: 1499, status: 'verkauf', lead_quelle: 'kapitel_leads', leads_ab: addDays(t, -5), notiz: 'Datum bitte prüfen', position: 1 },
    { id: uid(), name: 'Der nächste Schritt', ort: null, datum_von: '2027-01-01', plaetze: null, preis: null, status: 'ausgebucht', lead_quelle: null, leads_ab: null, notiz: 'Ausgebucht', position: 2 },
  ];
  const retreat_kampagnen = [
    { id: 'k1', retreat_id: retreats[0].id, name: 'Seminar Dein nächstes Kapitel Wiesbaden | META Leads | Feb 2027', status: 'ACTIVE', ausgaben: 6.48, leads: 0, tagesbudget: 20, aktualisiert: iso(t, 9) },
    { id: 'k2', retreat_id: retreats[1].id, name: 'Retreat Der nächste Schritt | META Leads | Jan 2027', status: 'PAUSED', ausgaben: 1100.65, leads: 386, tagesbudget: 50, aktualisiert: iso(t, 9) },
  ];
  const leads = Array.from({ length: 24 }, (_, i) => ({ id: uid(), created_at: iso(addDays(t, -(i % 5)), 8 + (i % 12), i), quelle: i % 9 === 0 ? 'meta' : 'formular', name: `Beispiel-Lead ${i + 1}`, status: i === 3 ? 'abgeschlossen' : 'neu', bearbeiter_name: i % 4 === 1 ? 'Kahled' : null, kontaktiert_at: i % 4 === 1 ? iso(t, 10) : null, kontaktversuche: i % 4 === 1 ? 1 : 0, gebucht_at: i === 3 ? iso(addDays(t, -1), 12) : null, betrag: i === 3 ? 1499 : null, zahlart: i === 3 ? 'PayPal' : null }));
  const projekte = [
    { id: uid(), name: 'Online-Community (Lebe Liebe Lache Club)', beschreibung: 'Was fehlt noch bis zum Start?', farbe: '#FFE45C', retreat_id: null, archiviert: false, position: 1 },
    { id: uid(), name: 'bleib.app', beschreibung: null, farbe: '#9CC8FF', retreat_id: null, archiviert: false, position: 2 },
    ...retreats.map((r, i) => ({ id: uid(), name: 'Retreat: ' + r.name, retreat_id: r.id, farbe: '#CDB4F5', archiviert: false, position: 100 + i })),
  ];
  const projekt_aufgaben = [
    ['Plattform auswählen', 'erledigt', 'David'], ['Preise festlegen', 'in_arbeit', 'Biyon'], ['Willkommensvideo drehen', 'offen', 'Biyon'], ['Zahlungsanbieter verbinden', 'offen', 'David'], ['Moderationsregeln schreiben', 'offen', null],
  ].map(([titel, status, zustaendig], i) => ({ id: uid(), projekt_id: projekte[0].id, titel, status, zustaendig, faellig: i === 2 ? addDays(t, -1) : i === 3 ? addDays(t, 6) : null, prio: i === 1 ? 1 : null, position: i + 1, erstellt_von: 'david@biyon.de' }))
    .concat([['Hotel bestätigen', 'offen', 'David'], ['Teilnehmerliste an Hotel', 'offen', 'Kahled']].map(([titel, status, zustaendig], i) => ({ id: uid(), projekt_id: projekte[2].id, titel, status, zustaendig, position: i + 1 })));
  const inspirationen = [
    { id: uid(), url: 'https://www.instagram.com/reel/demo1/', notiz: 'Hook in den ersten 2 Sekunden, Text oben. Für Tour nachmachen.', status: 'neu', erstellt_von: 'me@biyon.de', created_at: iso(t, 9) },
    { id: uid(), url: 'https://www.tiktok.com/@demo/video/123', notiz: 'Format „3 Sätze“ mit Publikum', status: 'geplant', erstellt_von: 'david@biyon.de', created_at: iso(addDays(t, -2), 15) },
  ];
  const trend_hashtags = ['persönlichkeitsentwicklung', 'motivation', 'mindset', 'achtsamkeit', 'selbstliebe'].map((tag, i) => ({ tag, position: i + 1 }));
  const plattform_sync = [{ quelle: 'instagram', letzter_lauf: iso(t, 8), info: 'Demo' }, { quelle: 'kalender', letzter_lauf: iso(t, 9), info: 'Team Biyon' }];
  return { ig_posts, ig_follower, ig_tage: [], ac_newsletter, wp_legende, wp_items, rp_eintraege, termine, retreats, retreat_kampagnen, projekte, projekt_aufgaben, inspirationen, trend_hashtags, trend_posts: [], trend_signale: [], plattform_sync, ig_stories: [], _leads: leads };
}

const PK = { rp_eintraege: 'datum', ig_follower: 'datum', trend_hashtags: 'tag', plattform_sync: 'quelle' };
const norm = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? (v.length > 10 ? Date.parse(v) : Date.parse(v + 'T00:00:00Z')) : v);
const cmp = (a, b) => { const x = norm(a), y = norm(b); return x < y ? -1 : x > y ? 1 : 0; };

class Q {
  constructor(db, t) { this.db = db; this.t = t; this.f = []; this.op = 'select'; this.one = false; this.lim = null; this.ord = null; }
  get rows() { return (this.db[this.t] ||= []); }
  select() { return this; }
  eq(c, v) { this.f.push((r) => r[c] == v); return this; }
  gte(c, v) { this.f.push((r) => r[c] != null && cmp(r[c], v) >= 0); return this; }
  lte(c, v) { this.f.push((r) => r[c] != null && cmp(r[c], v) <= 0); return this; }
  in(c, a) { this.f.push((r) => a.includes(r[c])); return this; }
  not(c, op, v) { this.f.push((r) => r[c] != null); return this; }
  order(c, o = {}) { this.ord = { c, asc: o.ascending !== false }; return this; }
  limit(n) { this.lim = n; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  insert(v) { this.op = 'insert'; this.v = [].concat(v); return this; }
  upsert(v) { this.op = 'upsert'; this.v = [].concat(v); return this; }
  update(v) { this.op = 'update'; this.v = v; return this; }
  delete() { this.op = 'delete'; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.run()).then(res, rej); }
  run() {
    const pk = PK[this.t] || 'id';
    const match = (r) => this.f.every((fn) => fn(r));
    let out;
    if (this.op === 'insert') { out = this.v.map((r) => ({ id: uid(), created_at: new Date().toISOString(), position: 0, ...r })); this.rows.push(...out); }
    else if (this.op === 'upsert') { out = this.v.map((r) => { const ex = this.rows.find((x) => x[pk] === r[pk]); if (ex) return Object.assign(ex, r); this.rows.push({ ...r }); return r; }); }
    else if (this.op === 'update') { out = this.rows.filter(match); out.forEach((r) => Object.assign(r, this.v)); }
    else if (this.op === 'delete') { out = this.rows.filter(match); this.db[this.t] = this.rows.filter((r) => !match(r)); }
    else {
      out = this.rows.filter(match);
      if (this.ord) { const { c, asc } = this.ord; out = [...out].sort((a, b) => cmp(a[c], b[c]) * (asc ? 1 : -1)); }
      if (this.lim) out = out.slice(0, this.lim);
      out = out.map((r) => ({ ...r }));
    }
    return { data: this.one ? out[0] ?? null : out, error: null };
  }
}

export function createDemoClient() {
  const db = seed();
  const session = { user: { email: 'david@biyon.de' } };
  const ch = { on() { return ch; }, subscribe() { return ch; } };
  return {
    from: (t) => new Q(db, t),
    rpc: async (fn) => (fn === 'is_plattform_team' ? { data: true, error: null } : fn === 'plattform_retreat_leads' ? { data: db._leads, error: null } : { data: null, error: null }),
    channel: () => ch,
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({}),
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
    },
  };
}
