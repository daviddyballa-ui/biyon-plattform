// Der Editor einer Instagram-Automation: eine Leinwand mit Karten, verbunden durch Kurven.
// Übernommen aus fewchat src/flow_editor.ts (MIT-Lizenz, Copyright (c) 2026 Jason Cooperson), mit deutschen Namen.
// Karte ziehen = verschieben, von einem Anschluss (Nächster Schritt, ein Knopf, eine Schnellantwort, Ja / Sonst, eine
// Variante) auf eine Karte ziehen = verbinden, auf leere Fläche ziehen = dort den nächsten Schritt anlegen; Karte
// antippen = rechts bearbeiten (auf dem Handy von unten). Maus, Trackpad (zwei Finger bewegen, zusammenziehen zoomt)
// und Touch gehen alle über Pointer-Events. Speichert den Entwurf von selbst; „Veröffentlichen“ schaltet ihn live.
// Eine veröffentlichte Automation öffnet zuerst in der Ansicht: nur lesen, ein Hinweis „Du siehst die veröffentlichte
// Version“ mit „Bearbeiten“ und links die Kennzahlen. Ein nie veröffentlichter Entwurf öffnet direkt im Editor.
const sprite = (id) => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const ICONS = {
  dots: sprite('dots'), close: sprite('close'),
  ig: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></svg>',
  clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  split: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3v6a6 6 0 0 0 6 6h6M18 15l-3-3M18 15l-3 3M6 9v12"/></svg>',
  bolt: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  shuffle: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
  link: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
  pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14.5 7.5 3 3"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  chevl: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m14 6-6 6 6 6"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  plusbig: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  help: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 2.2-2.5 3.7"/><path d="M12 17h.01"/></svg>',
  drag: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="8" width="12" height="20" rx="6"/><path d="M20 8v7M14 15h12"/><path d="M4 18h6M4 18l2.5-2.5M4 18l2.5 2.5M36 18h-6M36 18l-2.5-2.5M36 18l-2.5 2.5"/></svg>',
  wheel: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="16" y="8" width="12" height="20" rx="6"/><path d="M22 12v5"/><path d="M8 10v16M8 10l-2.5 2.5M8 10l2.5 2.5M8 26l-2.5-2.5M8 26l2.5-2.5"/></svg>',
  pad: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="9" width="28" height="20" rx="3"/><circle cx="16" cy="19" r="2"/><circle cx="24" cy="19" r="2"/></svg>',
  pinch: '<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="9" width="28" height="20" rx="3"/><path d="M13 24l5-5M13 24v-3.5M13 24h3.5M27 14l-5 5M27 14v3.5M27 14h-3.5"/></svg>',
};
const ARTEN = {
  message: { t: 'Nachricht senden', d: 'Text, Knöpfe und Schnellantworten', ic: 'ig' },
  delay: { t: 'Warten', d: 'Warten, dann weiter', ic: 'clock' },
  condition: { t: 'Bedingung', d: 'Aufteilen nach Tag, Stufe, Stichwort, Folgen', ic: 'split' },
  action: { t: 'Aktionen', d: 'Tag, Stufe, andere Automation starten', ic: 'bolt' },
  randomizer: { t: 'Zufallsweiche', d: 'A/B-Aufteilung', ic: 'shuffle' },
};
export const QUELLEN = {
  comment: 'Jemand kommentiert deinen Beitrag oder dein Reel',
  dm: 'Jemand schickt dir eine DM',
  story: 'Jemand antwortet auf deine Story',
  mention: 'Jemand erwähnt dich in seiner Story',
  welcome: 'Neues Gespräch (die allererste Nachricht)',
  none: 'Nur über einen Knopf, einen Gesprächsstarter oder eine andere Automation',
};
const FELDER = { tag: 'Tag', stage: 'Stufe', keyword: 'Letzte Nachricht enthält', follows: 'Folgt dir', clicked: 'Hat in dieser Automation geklickt' };
const AKTIONEN = { add_tag: 'Tag hinzufügen', remove_tag: 'Tag entfernen', set_stage: 'Stufe setzen', start_automation: 'Andere Automation starten' };
export const STUFEN = { erstkontakt: 'Erstkontakt', lead: 'Lead', qualifiziert: 'Qualifiziert', angebot: 'Angebot', link_gesendet: 'Link gesendet', gekauft: 'Gekauft', abgeschlossen: 'Abgeschlossen' };
const EINHEITEN = { s: ['Sekunde', 'Sekunden', 1], m: ['Minute', 'Minuten', 60], h: ['Stunde', 'Stunden', 3600], d: ['Tag', 'Tage', 86400] };
const nfz = new Intl.NumberFormat('de-DE');
const nfp = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export const statusVon = (a) => (a.aktiv && a.ablauf ? 'live' : a.veroeffentlicht_am ? 'off' : 'draft');
const NAME_STANDARD = { mention: 'Antwort auf Story-Erwähnung', welcome: 'Willkommensnachricht', none: 'Automation nur per Knopf' };
export const nameVon = (a) => {
  const t = (a.entwurf || a.ablauf || {}).trigger || {};
  return a.name || NAME_STANDARD[t.source] || (t.keyword && t.keyword !== '*' ? t.keyword : '') || 'Automation ohne Namen';
};

/* ---------- kleiner DOM-Helfer ---------- */
function el(tag, a, kinder) {
  const e = document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'icon') e.innerHTML = ICONS[v] || '';
    else if (k === 'value') e.value = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  dazu(e, kinder);
  return e;
}
function dazu(e, kinder) {
  if (kinder == null || kinder === false) return;
  if (Array.isArray(kinder)) kinder.forEach((k) => dazu(e, k));
  else e.appendChild(typeof kinder === 'object' ? kinder : document.createTextNode(String(kinder)));
}
const rid = (p) => p + Math.random().toString(36).slice(2, 8);
const kopie = (x) => JSON.parse(JSON.stringify(x));
const leererAblauf = () => ({ trigger: { source: 'dm', keyword: '', media_id: null, public_reply: null }, more: [], nodes: [{ id: 'trigger', kind: 'trigger', x: 0, y: 0, data: {} }], edges: [] });

// Öffnet den Editor über der Seite. o = { sb, rufe, zeile, alle, konto, schliessen }
export async function oeffneEditor(o) {
  const { sb, rufe } = o;
  const zeile = o.zeile;
  const id = zeile.id;
  const zahlenLaden = async (ueber) => {
    const { data } = await sb.rpc('ig_editor_zahlen', { a: id, ueber: ueber || null });
    return data || { stats: {}, metrics: {}, tags: [] };
  };
  const z = await zahlenLaden(null);
  const D = {
    id,
    name: nameVon(zeile),
    ordner: zeile.ordner,
    status: statusVon(zeile),
    hatEntwurf: Boolean(zeile.entwurf),
    ro: false,
    ablauf: kopie(zeile.entwurf || zeile.ablauf || leererAblauf()),
    // Mit nicht veröffentlichten Änderungen zeigt die Ansicht das, was live ist, nicht den Entwurf
    veroeffentlicht: zeile.entwurf && zeile.ablauf ? kopie(zeile.ablauf) : null,
    metrics: z.metrics || {},
    stats: z.stats || {},
    media: [],
    stories: [],
    automationen: (o.alle || []).filter((a) => !a.geloescht_am).map((a) => ({ id: a.id, name: nameVon(a) })),
    tags: z.tags || [],
    konto: o.konto?.name || null,
  };

  const wurzel = el('div', { class: 'fe', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Automation bearbeiten' });
  const ab = new AbortController();
  const an = { signal: ab.signal };
  // DARF = darf überhaupt bearbeiten. Eine veröffentlichte Automation öffnet in der Ansicht (nur lesen, zeigt was live
  // ist, auch wenn ein Entwurf wartet); „Automation bearbeiten“ wechselt in den Editor auf dem Entwurf.
  const DARF = !D.ro;
  let ansehen = D.status !== 'draft' || !DARF;
  let nurLesen = ansehen;
  let A = ansehen && D.veroeffentlicht ? D.veroeffentlicht : D.ablauf;
  let kmZu = window.innerWidth < 768;
  try { if (localStorage.getItem('biyon.ia.km') === 'zu') kmZu = true; } catch { /* egal */ }
  const ansicht = { x: 60, y: 60, z: 1 };
  let gewaehlt = null, gewaehlteKante = null, auswahlEl = null;
  let aktAusloeser = 'main';
  let kmUeber = ''; // Auslöser-Auswahl der Kennzahlen: "" = alle
  let status = D.status, entwurfDa = D.hatEntwurf, probleme = [];
  let zurueckStapel = [], vorStapel = [], letzterStand = JSON.stringify(A), standT = null, speicherT = null;
  // Jede Änderung erhöht die Version; gespeichert ist, was in der Datenbank liegt. Kommt während des Speicherns etwas
  // dazu, wird danach noch einmal gespeichert (wie queueSave bei fewchat).
  let version = 0, gespeichertVersion = 0, laufend = null, speicherStand = 'gespeichert';
  let zu = false;

  const knoten = (k) => A.nodes.find((n) => n.id === k) || null;
  // Die Auslöser der „Wenn…“-Karte: der Hauptauslöser (A.trigger, der Kommentar-Auslöser, wenn es einen gibt) und die
  // weiteren (A.more: DM-Stichwörter, Story-Antworten, Erwähnungen), jeder mit einer ID („main“ für den ersten).
  const weitere = () => A.more || (A.more = []);
  const alleAusloeser = () => [{ id: 'main', ...A.trigger }].concat(weitere());
  const ausloeserName = (t) => QUELLEN[t.source] + ((t.source === 'comment' || t.source === 'dm' || t.source === 'story') && t.keyword && t.keyword !== '*' ? ': ' + t.keyword : '');
  function kennzahlenLaden() {
    zahlenLaden(kmUeber).then((m) => { D.metrics = m.metrics || {}; zeichneRahmen(); }).catch(() => { /* die Kacheln behalten die letzten Zahlen */ });
  }
  const ausloeserMitId = (k) => weitere().find((x) => x.id === k) || A.trigger;
  const kanteVon = (k, p) => A.edges.find((e) => e.from === k && e.port === p) || null;
  const zahl = (k) => (D.stats && D.stats[k]) || {};
  const prozent = (a, b) => (b ? nfp.format((100 * a) / b) + ' %' : '–');
  const zahlText = (n) => nfz.format(n || 0);
  function dauer(s) {
    if (s % 86400 === 0) return [s / 86400, 'd'];
    if (s % 3600 === 0) return [s / 3600, 'h'];
    if (s % 60 === 0) return [s / 60, 'm'];
    return [s, 's'];
  }
  const dauerText = (s) => { const d = dauer(s); return d[0] + ' ' + EINHEITEN[d[1]][d[0] === 1 ? 0 : 1]; };
  const automationsName = (k) => (D.automationen.find((a) => String(a.id) === String(k)) || {}).name || '(bitte wählen)';

  /* ---------- Aufbau ---------- */
  const kopfEl = el('div', { class: 'fe-top' });
  const problemEl = el('div', { class: 'fe-probs', hidden: true, role: 'alert' });
  const vp = el('div', { class: 'fe-vp' });
  const welt = el('div', { class: 'fe-w' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const gEl = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svg.appendChild(gEl);
  welt.appendChild(svg);
  const knotenEl = el('div');
  welt.appendChild(knotenEl);
  vp.appendChild(welt);
  const feld = el('div', { class: 'fe-pn', hidden: true });
  const zoomEl = el('div', { class: 'fe-zoom' }, [
    el('button', { type: 'button', class: 'btn icon', title: 'Hineinzoomen', 'aria-label': 'Hineinzoomen', icon: 'plus', onclick: () => zoomen(null, null, 1.2) }),
    el('button', { type: 'button', class: 'btn icon', title: 'Herauszoomen', 'aria-label': 'Herauszoomen', icon: 'minus', onclick: () => zoomen(null, null, 1 / 1.2) }),
  ]);
  vp.appendChild(zoomEl);
  vp.appendChild(el('button', { type: 'button', class: 'btn icon fe-help', title: 'Bewegen und Zoomen', 'aria-label': 'Hilfe: Bewegen und Zoomen', icon: 'help', onclick: (e) => { e.stopPropagation(); hilfeOeffnen(); } }));
  const plusKnopf = el('button', { type: 'button', class: 'btn primary fe-add', title: 'Schritt hinzufügen', onclick: (e) => {
    e.stopPropagation();
    const r = vp.getBoundingClientRect();
    auswahlOeffnen(r.left + r.width / 2 - 130, r.top + 80, zurWelt(r.left + r.width / 2 - 150, r.top + r.height / 2 - 80), null);
  } }, [el('span', { icon: 'plus', style: 'display:grid' }), el('span', { text: 'Schritt' })]);
  vp.appendChild(plusKnopf);
  const hinweisEl = el('div', { class: 'fe-ban', hidden: true });
  vp.appendChild(hinweisEl);
  const mitte = el('div', { class: 'fe-mid' });
  const km = el('aside', { class: 'fe-km', 'aria-label': 'Kennzahlen', hidden: true });
  const kmGriff = el('button', { type: 'button', class: 'btn icon fe-kmh', icon: 'chevl', hidden: true, onclick: (e) => {
    e.stopPropagation();
    kmZu = !kmZu;
    try { localStorage.setItem('biyon.ia.km', kmZu ? 'zu' : 'auf'); } catch { /* egal */ }
    zeichneRahmen();
  } });
  wurzel.appendChild(kopfEl);
  wurzel.appendChild(problemEl);
  wurzel.appendChild(mitte);
  mitte.appendChild(vp);
  mitte.appendChild(km);
  mitte.appendChild(kmGriff);
  vp.appendChild(feld);

  /* ---------- Veröffentlichte Ansicht: Hinweis, Kennzahlen und die Kontakte dahinter ---------- */
  const veroeffentlichteAnsicht = () => ansehen && status !== 'draft';
  function zeichneRahmen() {
    const pub = veroeffentlichteAnsicht();
    plusKnopf.hidden = nurLesen;
    hinweisEl.hidden = !pub;
    hinweisEl.className = 'fe-ban' + (kmZu ? ' wide' : '');
    hinweisEl.innerHTML = '';
    if (pub) dazu(hinweisEl, [el('span', { text: 'Du siehst die veröffentlichte Version' }), DARF ? el('button', { type: 'button', class: 'btn sm primary', text: 'Bearbeiten', onclick: bearbeitenStarten }) : null]);
    km.hidden = kmGriff.hidden = !pub;
    km.className = 'fe-km' + (kmZu ? ' shut' : '');
    kmGriff.className = 'btn icon fe-kmh' + (kmZu ? ' shut' : '');
    kmGriff.setAttribute('aria-label', kmZu ? 'Kennzahlen zeigen' : 'Kennzahlen ausblenden');
    kmGriff.setAttribute('aria-expanded', String(!kmZu));
    kmGriff.title = kmZu ? 'Kennzahlen zeigen' : 'Kennzahlen ausblenden';
    if (!pub) return;
    const m = D.metrics || {};
    const kachel = (titel, wert, einheit, menge) => el('button', { type: 'button', class: 'tile', onclick: () => kontakteOeffnen(menge, titel, wert) }, [
      el('span', { class: 'lb', text: titel }),
      el('span', { class: 'v' }, [zahlText(wert), einheit ? el('small', { text: einheit }) : null]),
      el('span', { class: 'go', icon: 'chev' }),
    ]);
    km.innerHTML = '';
    dazu(km, [
      el('h2', { text: 'Kennzahlen' }),
      alleAusloeser().length > 1
        ? el('select', { class: 'select kmv', 'aria-label': 'Auslöser', onchange: (e) => { kmUeber = e.target.value; kennzahlenLaden(); } },
          [el('option', { value: '', text: 'Alle Auslöser' })].concat(alleAusloeser().map((t) => el('option', { value: t.id, text: ausloeserName(t), selected: kmUeber === t.id }))))
        : el('p', { class: 'trg', text: QUELLEN[A.trigger.source] || '' }),
      el('div', { class: 'tiles' }, [
        kachel('Gesendet', m.sends, 'mal', 'all'),
        kachel('Kontakte', m.contacts, null, 'all'),
        kachel('Geöffnet', m.opened, m.contacts ? prozent(m.opened, m.contacts) : null, 'opened'),
        kachel('Geklickt', m.clicked, m.contacts ? prozent(m.clicked, m.contacts) : null, 'clicked'),
      ]),
      el('p', { class: 'hint', text: 'Geöffnet zählt Lesebestätigungen, die nur manche teilen, also „mindestens“. Geklickt sind alle, die einen Knopf oder Link getippt haben.' }),
    ]);
  }
  function dialogOeffnen(titel, extra) {
    const d = el('dialog', { class: 'fe-dlg', 'aria-label': titel });
    const x = el('button', { type: 'button', class: 'btn ghost icon x', 'aria-label': 'Schließen', icon: 'close', onclick: () => d.close() });
    dazu(d, el('div', { class: 'hd' }, [el('h3', { text: titel }), extra || null, x]));
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    wurzel.appendChild(d);
    d.showModal();
    return d;
  }
  // Die Kontakte hinter einer Kennzahl. Namen speichert die Plattform nicht, deshalb gibt es keine Liste,
  // aber alle diese Kontakte lassen sich taggen (wie „Tag These Contacts“ bei fewchat).
  function kontakteOeffnen(menge, titel, wert) {
    const notiz = el('span', { text: '' });
    const eingabe = el('input', { class: 'input', placeholder: 'Diese Kontakte taggen', maxlength: 40, 'aria-label': 'Diese Kontakte taggen' });
    const form = DARF ? el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const tag = eingabe.value.trim();
      if (!tag) return;
      const { data, error } = await sb.rpc('ig_kontakte_taggen', { a: D.id, menge, ueber: kmUeber || null, tag });
      notiz.textContent = error ? 'Taggen ging nicht. Bitte noch einmal versuchen.' : `Alle hier haben jetzt den Tag „${tag}“` + (data ? ` (${zahlText(data)} neu)` : ' (hatten ihn schon alle)');
      if (!error) eingabe.value = '';
    } }, eingabe) : null;
    const d = dialogOeffnen('Kontakte', form);
    dazu(d, [
      el('div', { class: 'bd' }, el('div', { class: 'msg' }, [el('b', { text: `${titel}: ${zahlText(wert)} ${wert === 1 ? 'Person' : 'Personen'}` }), el('br'),
        'Namen und Nachrichten speichert die Plattform nicht, deshalb steht hier keine Liste. Du kannst alle diese Kontakte aber taggen und den Tag dann in einer Bedingung nutzen.'])),
      el('div', { class: 'ft' }, [notiz]),
    ]);
  }
  // Die Karte „Bewegen und Zoomen“: wie sich die Leinwand mit Maus und Trackpad verhält
  function hilfeOeffnen() {
    const d = dialogOeffnen('Bewegen und Zoomen');
    const zeilen = {
      maus: [['drag', 'Herumbewegen', 'Linksklick und ziehen auf der Leinwand, oder das Mausrad drehen'], ['wheel', 'Zoomen', 'Strg (oder ⌘) und Mausrad, oder die Knöpfe + und −']],
      trackpad: [['pad', 'Herumbewegen', 'Mit zwei Fingern wischen'], ['pinch', 'Zoomen', 'Mit zwei Fingern zusammen- oder auseinanderziehen']],
    };
    const inhalt = el('div', { class: 'bd' });
    const reiter = el('div', { class: 'seg dtabs', role: 'group', 'aria-label': 'Gerät' });
    function zeigen(k) {
      reiter.innerHTML = '';
      [['maus', 'Maus'], ['trackpad', 'Trackpad']].forEach((t) => reiter.appendChild(el('button', { type: 'button', 'aria-pressed': String(t[0] === k), text: t[1], onclick: () => zeigen(t[0]) })));
      inhalt.innerHTML = '';
      zeilen[k].forEach((r) => dazu(inhalt, el('div', { class: 'hrow' }, [el('span', { icon: r[0] }), el('div', null, [el('b', { text: r[1] }), el('small', { text: r[2] })])])));
    }
    zeigen('maus');
    dazu(d, [reiter, inhalt, el('div', { class: 'ft' }, [el('span', { text: 'Den Ablauf verloren?' }), el('button', { type: 'button', class: 'btn ghost sm', text: 'An Bildschirm anpassen', onclick: () => { einpassen(); zeichnen(); d.close(); } })])]);
  }
  function bearbeitenStarten() {
    if (!DARF || !ansehen) return;
    ansehen = false; nurLesen = false;
    A = kopie(D.ablauf);
    letzterStand = JSON.stringify(A); zurueckStapel = []; vorStapel = [];
    gewaehlt = null; gewaehlteKante = null;
    allesZeichnen();
    requestAnimationFrame(() => { einpassen(); zeichnen(); });
  }
  // Zurück zur veröffentlichten Ansicht, sobald das Gezeigte das ist, was live ist
  function veroeffentlichtZeigen() {
    D.ablauf = kopie(A); D.veroeffentlicht = null;
    ansehen = true; nurLesen = true;
    gewaehlt = null; gewaehlteKante = null;
    auswahlSchliessen();
    allesZeichnen();
    requestAnimationFrame(() => { einpassen(); zeichnen(); });
  }
  function allesZeichnen() { kopfZeichnen(); zeichneRahmen(); knotenZeichnen(); feldZeichnen(); problemeZeichnen(); }

  /* ---------- Kopfzeile ---------- */
  function kopfZeichnen() {
    kopfEl.innerHTML = '';
    const name = el('input', { class: 'nm', value: D.name, maxlength: 80, disabled: !DARF, 'aria-label': 'Name der Automation' });
    // So breit wie der Text, damit der Stift direkt hinter dem Namen sitzt
    function nameBreite() {
      const c = nameBreite.c || (nameBreite.c = document.createElement('canvas').getContext('2d'));
      c.font = getComputedStyle(name).font || '500 14px sans-serif';
      name.style.width = Math.ceil(c.measureText(name.value || ' ').width) + 12 + 'px';
    }
    name.addEventListener('input', nameBreite);
    name.addEventListener('change', async () => {
      D.name = name.value.trim() || D.name;
      await sb.from('ig_automationen').update({ name: D.name, geaendert_am: new Date().toISOString() }).eq('id', D.id);
    });
    const etikett = { live: 'Live', off: 'Aus', draft: 'Entwurf' }[status];
    const gespeichert = !DARF ? 'Nur ansehen' : speicherStand === 'speichert' ? 'Wird gespeichert …' : speicherStand === 'fehler' ? 'Speichern ging nicht, neuer Versuch' : entwurfDa && status !== 'draft' ? 'Nicht veröffentlichte Änderungen' : 'Gespeichert';
    const menueBox = el('div', { class: 'pop', hidden: true, role: 'menu' });
    const menue = el('div', { class: 'fe-menu' }, [el('button', { type: 'button', class: 'btn ghost icon', title: 'Mehr', 'aria-label': 'Mehr', 'aria-haspopup': 'menu', icon: 'dots', onclick: (e) => { e.stopPropagation(); menueBox.hidden = !menueBox.hidden; } }), menueBox]);
    if (status !== 'draft') dazu(menueBox, el('button', { type: 'button', class: 'opt', role: 'menuitem', onclick: liveUmschalten }, status === 'live' ? 'Ausschalten' : 'Einschalten'));
    if (entwurfDa && status !== 'draft') dazu(menueBox, el('button', { type: 'button', class: 'opt', role: 'menuitem', onclick: verwerfen }, 'Nicht veröffentlichte Änderungen verwerfen'));
    dazu(menueBox, el('button', { type: 'button', class: 'opt', role: 'menuitem', onclick: () => rueckgaengig() }, 'Rückgängig'));
    dazu(menueBox, el('button', { type: 'button', class: 'opt', role: 'menuitem', onclick: () => wiederholen() }, 'Wiederholen'));
    dazu(menueBox, el('button', { type: 'button', role: 'menuitem', class: 'opt danger', onclick: inPapierkorb }, 'In den Papierkorb'));
    dazu(kopfEl, [
      el('button', { type: 'button', class: 'btn ghost bk', 'aria-label': 'Zurück zu den Automationen', onclick: schliessen }, [el('span', { icon: 'chev', style: 'display:grid' }), el('span', { text: 'Automationen' })]),
      el('span', { class: 'sep', icon: 'chev' }),
      name,
      DARF ? el('span', { class: 'pen', icon: 'pen', title: 'Umbenennen', onclick: () => { name.focus(); name.select(); } }) : null,
      el('span', { class: 'st-b ' + status, text: etikett }),
      el('span', { class: 'sp' }),
      ansehen
        ? (DARF ? el('button', { type: 'button', class: 'btn', onclick: bearbeitenStarten }, [el('span', { icon: 'pen', style: 'display:grid' }), 'Automation bearbeiten']) : el('span', { class: 'saved', text: gespeichert }))
        : [
          el('span', { class: 'saved', text: gespeichert }),
          menue,
          el('button', { type: 'button', class: 'btn ghost', onclick: testOeffnen, title: 'Mit einer DM an dir selbst ausprobieren' }, 'Testen'),
          el('button', { type: 'button', class: 'btn primary', onclick: veroeffentlichen, disabled: status === 'live' && !entwurfDa }, status === 'draft' ? 'Live schalten' : 'Veröffentlichen'),
        ],
    ]);
    nameBreite();
  }
  document.addEventListener('click', () => { const m = kopfEl.querySelector('.fe-menu>div'); if (m) m.hidden = true; }, an);
  document.addEventListener('keydown', (e) => { const m = kopfEl.querySelector('.fe-menu>div'); if (e.key === 'Escape' && m && !m.hidden) { m.hidden = true; kopfEl.querySelector('.fe-menu>button')?.focus(); } }, an);

  // Testen: ein 3-stelliger Code, den man von einem anderen Konto per DM schickt; die Automation läuft dann so, wie
  // sie gerade ist, bei dem, der ihn geschickt hat. Neu anfordern gibt einen frischen Code (mit den neuesten Änderungen).
  function testOeffnen() {
    wurzel.querySelector('.fe-test')?.remove();
    const codeEl = el('div', { class: 'code', text: '···' });
    const an_ = el('span', { text: D.konto ? '@' + D.konto : 'Biyons Instagram-Konto' });
    const notiz = el('p', { class: 'nt', text: '' });
    const box = el('div', { class: 'fe-test', role: 'dialog', 'aria-label': 'Diese Automation testen' }, [
      el('div', { class: 'card' }, [
        el('button', { type: 'button', class: 'btn ghost icon x', 'aria-label': 'Schließen', icon: 'close', onclick: () => box.remove() }),
        el('h3', { text: 'Diese Automation testen' }),
        el('p', null, ['Schick diesen Code von einem anderen Instagram-Konto per DM an ', an_, '. Die Automation läuft sofort bei dir, genau so wie hier, auch mit nicht veröffentlichten Änderungen.']),
        el('div', { class: 'row' }, [codeEl, el('button', { type: 'button', class: 'btn rf', title: 'Neuer Code', onclick: laden }, 'Neuer Code')]),
        notiz,
        el('p', { class: 'nt', text: 'Der Code gilt 15 Minuten und beliebig oft. Testläufe zählen nicht in der Statistik.' }),
      ]),
    ]);
    box.addEventListener('click', (e) => { if (e.target === box) box.remove(); });
    wurzel.appendChild(box);
    async function laden() {
      codeEl.textContent = '···';
      await speichern();
      const j = await rufe('testcode', { id: D.id });
      if (!j.ok || !j.code) { codeEl.textContent = '—'; notiz.textContent = j.reason || 'Es gab keinen Code. Bitte noch einmal versuchen.'; return; }
      codeEl.textContent = j.code;
      if (j.konto) an_.textContent = '@' + j.konto;
      notiz.textContent = A.trigger.source === 'comment' ? 'Diese Automation startet mit einem Kommentar. Im Test kommt die erste Nachricht als normale DM statt als Antwort auf einen Kommentar.' : '';
    }
    laden();
  }

  function problemeZeichnen() {
    problemEl.hidden = !probleme.length;
    problemEl.innerHTML = '';
    if (probleme.length) dazu(problemEl, [el('b', { text: 'Noch nicht veröffentlichbar:' }), el('ul', null, probleme.map((p) => el('li', { text: p })))]);
  }

  /* ---------- Karten ---------- */
  const anschluss = (k, p) => el('span', { class: 'pt' + (kanteVon(k, p) ? ' on' : ''), 'data-n': k, 'data-p': p, title: nurLesen ? null : 'Zum nächsten Schritt ziehen' });
  const zahlenZeile = (items) => el('div', { class: 'stats' }, items.map((i) => el('div', null, [String(i[0]), el('small', { text: i[1] })])));
  const text = (t) => (t ? t : el('span', { class: 'ph', text: 'Text hinzufügen' }));
  const chips = (kw) => kw.split(',').map((k) => k.trim()).filter(Boolean).map((k) => el('span', { class: 'chip', text: k === '*' ? 'alles' : k }));
  function ausloeserText(t) {
    const alles = t.keyword.split(',').some((k) => k.trim() === '*') || !t.keyword.trim();
    switch (t.source) {
      case 'comment': return [(t.media_id === 'next' ? 'Jemand kommentiert den nächsten Beitrag oder das nächste Reel' : t.media_id ? 'Jemand kommentiert einen bestimmten Beitrag' : 'Jemand kommentiert einen Beitrag oder ein Reel') + (alles ? '' : ' und der Kommentar enthält '), alles ? null : chips(t.keyword)];
      case 'dm': return ['Jemand schickt eine Nachricht' + (alles ? '' : ' mit '), alles ? null : chips(t.keyword)];
      case 'story': return [(t.media_id ? 'Jemand antwortet auf eine bestimmte Story' : 'Jemand antwortet auf deine Story') + (alles ? '' : ' mit '), alles ? null : chips(t.keyword)];
      default: return [QUELLEN[t.source]];
    }
  }
  function kopf(n) {
    if (n.kind === 'trigger') return el('div', { class: 'hd' }, [el('span', { class: 'ic', icon: 'bolt' }), 'Wenn…']);
    const k = ARTEN[n.kind];
    let titel = k.t;
    if (n.kind === 'message') titel += ' #' + (A.nodes.filter((x) => x.kind === 'message').indexOf(n) + 1);
    return el('div', { class: 'hd' }, [el('span', { class: 'ic', icon: k.ic }), el('div', null, [n.kind === 'message' ? el('small', { text: 'Instagram' }) : null, titel])]);
  }
  const weiterZeile = (n, titel) => el('div', { class: 'ft' }, [titel || 'Nächster Schritt', anschluss(n.id, 'next')]);

  function karte(n) {
    const st = zahl(n.id), d = n.data, inhalt = [];
    let fuss = null;
    if (n.kind === 'trigger') {
      inhalt.push(zahlenZeile([[zahlText(st.sent), 'Läufe']]));
      const viele = alleAusloeser().length > 1;
      alleAusloeser().forEach((t) => {
        inhalt.push(el('div', { class: 'trg' + (viele && gewaehlt === 'trigger' && aktAusloeser === t.id ? ' cur' : ''), 'data-trig': t.id }, ausloeserText(t).concat(t.auto ? [el('small', { class: 'auto', text: 'Automatisch ergänzt' })] : [])));
      });
      if (!nurLesen && alleAusloeser().length < 10) inhalt.push(el('div', { class: 'add-trig', text: '+ Neuer Auslöser' }));
      fuss = weiterZeile(n, 'Dann');
    } else if (n.kind === 'message') {
      const gesendet = st.sent || 0, ports = st.ports || {};
      inhalt.push(zahlenZeile([[zahlText(gesendet), 'Gesendet'], [prozent(st.opened || 0, gesendet), 'Geöffnet'], [prozent(st.clicked || 0, gesendet), 'Geklickt']]));
      d.bubbles.forEach((b) => {
        inhalt.push(el('div', { class: 'bb' }, [el('div', { class: 'tx' }, text(b.text))].concat(b.buttons.map((x) => el('div', { class: 'bt' }, [
          x.title || 'Knopf', x.url !== undefined ? el('span', { icon: 'link' }) : null, gesendet ? el('small', { text: 'Klickrate ' + prozent(ports[x.id] || 0, gesendet) }) : null, x.url === undefined ? anschluss(n.id, x.id) : null,
        ])))));
      });
      d.quick_replies.forEach((q) => inhalt.push(el('div', { class: 'qr' }, [q.title || 'Schnellantwort', gesendet ? el('small', { text: prozent(ports[q.id] || 0, gesendet) }) : null, anschluss(n.id, q.id)])));
      fuss = weiterZeile(n);
    } else if (n.kind === 'delay') {
      inhalt.push(zahlenZeile([[zahlText((st.waiting || 0) + (st.passed || 0)), 'Gesamt'], [zahlText(st.waiting), 'Wartet'], [zahlText(st.passed), 'Weiter']]));
      inhalt.push(el('div', { class: 'ln' }, ['Warte ', el('b', { text: dauerText(d.seconds) }), ' und mach dann weiter']));
      inhalt.push(el('div', { class: 'ln' }, el('small', { text: 'Entfällt, wenn die Person in der Zwischenzeit schreibt' })));
      fuss = weiterZeile(n);
    } else if (n.kind === 'condition') {
      const p = st.ports || {};
      inhalt.push(el('div', { class: 'ln' }, el('small', { text: d.match === 'any' ? 'Eine davon' : 'Alle diese' })));
      d.rules.forEach((r) => inhalt.push(el('div', { class: 'ln', text: regelText(r) })));
      inhalt.push(el('div', { class: 'br' }, [el('span', null, ['Ja ', el('small', { text: zahlText(p.yes) })]), anschluss(n.id, 'yes')]));
      inhalt.push(el('div', { class: 'br' }, [el('span', null, ['Sonst ', el('small', { text: zahlText(p.no) })]), anschluss(n.id, 'no')]));
    } else if (n.kind === 'action') {
      d.actions.forEach((a) => inhalt.push(el('div', { class: 'ln' }, [el('small', { text: AKTIONEN[a.type] }), el('div', { text: aktionText(a) })])));
      fuss = weiterZeile(n);
    } else if (n.kind === 'randomizer') {
      const vp2 = st.ports || {}, summe = d.variants.reduce((s, v) => s + v.weight, 0);
      d.variants.forEach((v) => inhalt.push(el('div', { class: 'br' }, [el('span', null, [v.label + ' ', el('small', { text: (summe ? Math.round((100 * v.weight) / summe) : 0) + ' % · ' + zahlText(vp2[v.id]) })]), anschluss(n.id, v.id)])));
    }
    const e = el('div', { class: 'nd ' + n.kind + (gewaehlt === n.id ? ' sel' : ''), 'data-id': n.id }, [el('span', { class: 'in' }), kopf(n), el('div', { class: 'bd' }, inhalt), fuss]);
    e.style.left = n.x + 'px';
    e.style.top = n.y + 'px';
    return e;
  }
  function regelText(r) {
    const nicht = r.op === 'not';
    switch (r.field) {
      case 'tag': return 'Hat den Tag ' + (r.value || '…') + (nicht ? ' nicht' : '');
      case 'stage': return 'Stufe ist ' + (nicht ? 'nicht ' : '') + (STUFEN[r.value] || r.value || '…');
      case 'keyword': return 'Letzte Nachricht enthält ' + (nicht ? 'nicht ' : '') + (r.value || '…');
      case 'follows': return nicht ? 'Folgt dir nicht' : 'Folgt dir';
      case 'clicked': return nicht ? 'Hat noch nichts geklickt' : 'Hat schon etwas geklickt';
    }
    return '';
  }
  function aktionText(a) {
    if (a.type === 'start_automation') return automationsName(a.value);
    if (a.type === 'set_stage') return STUFEN[a.value] || '…';
    return a.value || '…';
  }
  function knotenZeichnen() {
    knotenEl.innerHTML = '';
    A.nodes.forEach((n) => knotenEl.appendChild(karte(n)));
    zeichnen();
  }

  /* ---------- Verbindungen ---------- */
  let tmp = null; // {from, port, x, y} beim Ziehen einer neuen Verbindung
  function anschlussPunkt(k, p) {
    const e0 = knotenEl.querySelector('.pt[data-n="' + k + '"][data-p="' + p + '"]');
    const n = knoten(k);
    if (!e0 || !n) return null;
    let x = e0.offsetWidth / 2, y = e0.offsetHeight / 2, e = e0;
    while (e && !e.classList.contains('nd')) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    return { x: n.x + x, y: n.y + y };
  }
  function kurve(a, b) {
    const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
    return 'M' + a.x + ' ' + a.y + ' C' + (a.x + dx) + ' ' + a.y + ' ' + (b.x - dx) + ' ' + b.y + ' ' + b.x + ' ' + b.y;
  }
  // Eine Verbindung zu einer Karte, die nicht rechts liegt (eine Schleife wie „Ich folge dir“ → wieder zur Prüfung,
  // oder eine Karte darunter), würde hinter Karten laufen. Deshalb geht sie außen herum: nach rechts raus, durch die
  // Lücke zwischen den Karten (oder unter beiden durch, wenn sie sich überlappen) und von links in den Eingang.
  function rechtecke() {
    const aus = {};
    knotenEl.querySelectorAll('.nd').forEach((e) => { const n = knoten(e.dataset.id); aus[n.id] = { l: n.x - 12, r: n.x + e.offsetWidth + 12, t: n.y - 12, b: n.y + e.offsetHeight + 12 }; });
    return aus;
  }
  function abgerundet(p) {
    let d = 'M' + p[0].x + ' ' + p[0].y;
    for (let i = 1; i < p.length - 1; i++) {
      const a = p[i - 1], c = p[i], n = p[i + 1];
      const l1 = Math.hypot(c.x - a.x, c.y - a.y), l2 = Math.hypot(n.x - c.x, n.y - c.y), r = Math.min(18, l1 / 2, l2 / 2);
      if (!l1 || !l2) continue;
      d += ' L' + (c.x - ((c.x - a.x) / l1) * r) + ' ' + (c.y - ((c.y - a.y) / l1) * r) + ' Q' + c.x + ' ' + c.y + ' ' + (c.x + ((n.x - c.x) / l2) * r) + ' ' + (c.y + ((n.y - c.y) / l2) * r);
    }
    const z = p[p.length - 1];
    return d + ' L' + z.x + ' ' + z.y;
  }
  function drumherum(a, b, von, nach, R) {
    const s = R[von], t = R[nach], x1 = a.x + 26, x2 = b.x - 26, lo = Math.min(x1, x2), hi = Math.max(x1, x2);
    function frei(y) {
      for (const k in R) {
        const c = R[k];
        if (c.t < y && y < c.b && c.l < hi && c.r > lo) return false; // die Strecke entlang y
        if (k !== von && c.l < x1 && x1 < c.r && c.t < Math.max(a.y, y) && c.b > Math.min(a.y, y)) return false; // raus
        if (k !== nach && c.l < x2 && x2 < c.r && c.t < Math.max(b.y, y) && c.b > Math.min(b.y, y)) return false; // rein
      }
      return true;
    }
    let unten = -1e9, oben = 1e9;
    for (const k in R) if (R[k].l < hi && R[k].r > lo) { unten = Math.max(unten, R[k].b); oben = Math.min(oben, R[k].t); }
    const versuche = [];
    if (t.t > s.b) versuche.push((s.b + t.t) / 2);
    if (s.t > t.b) versuche.push((t.b + s.t) / 2);
    versuche.push(unten + 24, oben - 24);
    let y = versuche.filter(frei)[0];
    if (y === undefined) y = unten + 24;
    return { d: abgerundet([a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]), mid: { x: (x1 + x2) / 2, y }, pts: [{ x: x1, y }, { x: x2, y }] };
  }
  function zeichnen() {
    const pfade = [], pts = [];
    let R = null;
    A.edges.forEach((e) => {
      const a = anschlussPunkt(e.from, e.port), t = knoten(e.to);
      if (!a || !t) return;
      const b = { x: t.x - 1, y: t.y + 27 };
      if (b.x < a.x + 30) {
        const l = drumherum(a, b, e.from, e.to, R || (R = rechtecke()));
        pfade.push({ d: l.d, e, mid: l.mid });
        pts.push(a, b, l.pts[0], l.pts[1]);
        return;
      }
      pfade.push({ d: kurve(a, b), e, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
      pts.push(a, b);
    });
    if (tmp) { const a = anschlussPunkt(tmp.from, tmp.port); if (a) { pfade.push({ d: kurve(a, tmp), tmp: true }); pts.push(a, tmp); } }
    let minX = 0, minY = 0, maxX = 1, maxY = 1;
    pts.forEach((p) => { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
    minX -= 200; minY -= 200; maxX += 200; maxY += 200;
    svg.style.left = minX + 'px'; svg.style.top = minY + 'px';
    svg.setAttribute('width', maxX - minX); svg.setAttribute('height', maxY - minY);
    gEl.setAttribute('transform', 'translate(' + -minX + ',' + -minY + ')');
    gEl.innerHTML = '';
    welt.querySelector('.edel')?.remove();
    pfade.forEach((p) => {
      const on = gewaehlteKante && p.e && gewaehlteKante.from === p.e.from && gewaehlteKante.port === p.e.port;
      const v = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      v.setAttribute('d', p.d);
      v.setAttribute('class', p.tmp ? 'tmp' : 'e' + (on ? ' on' : ''));
      gEl.appendChild(v);
      if (p.tmp || nurLesen) return;
      const treffer = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      treffer.setAttribute('d', p.d);
      treffer.setAttribute('class', 'hit');
      treffer.dataset.from = p.e.from;
      treffer.dataset.port = p.e.port;
      gEl.appendChild(treffer);
      if (on) {
        const weg = el('button', { type: 'button', class: 'edel', title: 'Diese Verbindung entfernen', 'aria-label': 'Diese Verbindung entfernen', onpointerdown: (ev) => ev.stopPropagation(), onclick: () => kanteEntfernen(p.e.from, p.e.port) }, '×');
        weg.style.left = p.mid.x + 'px';
        weg.style.top = p.mid.y + 'px';
        welt.appendChild(weg);
      }
    });
  }
  function kanteSetzen(von, p, nach) {
    A.edges = A.edges.filter((e) => !(e.from === von && e.port === p));
    A.edges.push({ from: von, port: p, to: nach });
    geaendert(true);
  }
  function kanteEntfernen(von, p) {
    A.edges = A.edges.filter((e) => !(e.from === von && e.port === p));
    gewaehlteKante = null;
    geaendert(true);
  }

  /* ---------- Ansicht ---------- */
  const ansichtAnwenden = () => { welt.style.transform = 'translate(' + ansicht.x + 'px,' + ansicht.y + 'px) scale(' + ansicht.z + ')'; };
  const zurWelt = (cx, cy) => { const r = vp.getBoundingClientRect(); return { x: (cx - r.left - ansicht.x) / ansicht.z, y: (cy - r.top - ansicht.y) / ansicht.z }; };
  function zoomen(cx, cy, f) {
    const r = vp.getBoundingClientRect();
    const px = cx == null ? r.width / 2 : cx - r.left, py = cy == null ? r.height / 2 : cy - r.top;
    const z = Math.min(2, Math.max(0.2, ansicht.z * f));
    const wx = (px - ansicht.x) / ansicht.z, wy = (py - ansicht.y) / ansicht.z;
    ansicht.z = z;
    ansicht.x = px - wx * z;
    ansicht.y = py - wy * z;
    ansichtAnwenden();
  }
  function einpassen() {
    const r = vp.getBoundingClientRect();
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    knotenEl.querySelectorAll('.nd').forEach((e) => {
      const n = knoten(e.dataset.id);
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + e.offsetWidth + 30); maxY = Math.max(maxY, n.y + e.offsetHeight);
    });
    if (minX > maxX) return;
    const handy = r.width < 768, links = veroeffentlichteAnsicht() && !kmZu && !handy ? 380 : 0; // die Kennzahlen verdecken den linken Rand
    const rand = handy ? 24 : 40, w = r.width - links - 2 * rand - (handy ? 0 : 60), hh = r.height - 2 * rand - (handy ? 80 : 0);
    const W = maxX - minX, H = maxY - minY;
    // Weiter herausgezoomt wäre es nicht mehr lesbar: ein langer Ablauf beginnt dann bei seiner „Wenn…“-Karte
    ansicht.z = Math.min(1, Math.max(handy ? 0.5 : 0.3, Math.min(w / W, hh / H)));
    ansicht.x = links + (W * ansicht.z <= w ? rand + (w - W * ansicht.z) / 2 - minX * ansicht.z : rand - minX * ansicht.z);
    ansicht.y = H * ansicht.z <= hh ? rand + (hh - H * ansicht.z) / 2 - minY * ansicht.z : rand - minY * ansicht.z;
    ansichtAnwenden();
  }

  /* ---------- Gesten: bewegen, zoomen, Karten ziehen, Anschlüsse verbinden ---------- */
  // Jeder Zeiger, der auf der Leinwand aufsetzt, wird von ihr festgehalten: Bewegen und Loslassen kommen hier an, auch
  // über der Kopfzeile, dem Seitenfeld oder außerhalb des Fensters. Ein Loslassen, das nie ankommt, beendet die Geste
  // an der zuletzt gesehenen Stelle.
  const finger = {};
  let geste = null;
  const anzahl = () => Object.keys(finger).length;
  vp.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || e.target.closest('.fe-zoom,.fe-help,.fe-ban,.fe-add,.fe-pn,.edel,.fe-pick')) return;
    auswahlSchliessen();
    if (tmp) { tmp = null; zeichnen(); }
    finger[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { vp.setPointerCapture(e.pointerId); } catch { /* künstlich oder schon weg */ }
    if (anzahl() === 2) {
      const ids = Object.keys(finger), a = finger[ids[0]], b = finger[ids[1]];
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      geste = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: ansicht.z, w: zurWelt(m.x, m.y) };
      tmp = null;
      zeichnen();
      return;
    }
    if (anzahl() > 2) return;
    const t = e.target, pt = t.closest('.pt'), nd = t.closest('.nd'), treffer = t.closest('path.hit');
    const basis = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY };
    if (pt && !nurLesen) geste = { ...basis, type: 'connect', from: pt.dataset.n, port: pt.dataset.p, pt };
    else if (nd) {
      const n = knoten(nd.dataset.id), tr = t.closest('[data-trig]');
      geste = { ...basis, type: 'node', id: n.id, el: nd, ox: n.x, oy: n.y, trig: tr ? tr.dataset.trig : null, addTrig: !!t.closest('.add-trig') };
    } else if (treffer) { gewaehlteKante = { from: treffer.dataset.from, port: treffer.dataset.port }; zeichnen(); geste = null; return; }
    else geste = { ...basis, type: 'pan', ox: ansicht.x, oy: ansicht.y };
    e.preventDefault();
  });
  function bewegen(e) {
    if (!finger[e.pointerId]) return;
    // Eine Maus, die sich ohne gedrückte Taste bewegt, wurde irgendwo losgelassen, wo wir es nicht gehört haben
    if (e.pointerType === 'mouse' && e.buttons === 0 && geste && geste.type !== 'pinch') { loslassen(e); return; }
    finger[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (!geste) return;
    if (geste.type === 'pinch') {
      if (anzahl() < 2) return;
      const ids = Object.keys(finger), a = finger[ids[0]], b = finger[ids[1]];
      const r = vp.getBoundingClientRect(), m = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      ansicht.z = Math.min(2, Math.max(0.2, (geste.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / geste.d0));
      ansicht.x = m.x - geste.w.x * ansicht.z;
      ansicht.y = m.y - geste.w.y * ansicht.z;
      ansichtAnwenden();
      return;
    }
    if (e.pointerId !== geste.pid) return;
    geste.lx = e.clientX;
    geste.ly = e.clientY;
    const dx = e.clientX - geste.sx, dy = e.clientY - geste.sy;
    if (!geste.moved && Math.hypot(dx, dy) < 5) return;
    geste.moved = true;
    if (geste.type === 'pan') { vp.classList.add('panning'); ansicht.x = geste.ox + dx; ansicht.y = geste.oy + dy; ansichtAnwenden(); }
    else if (geste.type === 'node' && !nurLesen) {
      const n = knoten(geste.id);
      n.x = Math.round(geste.ox + dx / ansicht.z);
      n.y = Math.round(geste.oy + dy / ansicht.z);
      geste.el.style.left = n.x + 'px';
      geste.el.style.top = n.y + 'px';
      zeichnen();
    } else if (geste.type === 'connect') {
      const w = zurWelt(e.clientX, e.clientY);
      tmp = { from: geste.from, port: geste.port, x: w.x, y: w.y };
      zeichnen();
    }
  }
  function loslassen(e) {
    if (!finger[e.pointerId]) return;
    delete finger[e.pointerId];
    try { if (vp.hasPointerCapture(e.pointerId)) vp.releasePointerCapture(e.pointerId); } catch { /* gut */ }
    vp.classList.remove('panning');
    const g = geste;
    if (g && g.type === 'pinch') { if (!anzahl()) geste = null; return; }
    if (!g || g.pid !== e.pointerId) return;
    geste = null;
    // Abgebrochen oder dort losgelassen, wo wir es nicht sehen: die letzte Stelle zählt, eine Verbindung entsteht nicht
    const verloren = e.type === 'pointercancel' || e.type === 'lostpointercapture' || (e.pointerType === 'mouse' && e.type === 'pointermove');
    const x = verloren ? g.lx : e.clientX, y = verloren ? g.ly : e.clientY;
    if (g.type === 'pan' && !g.moved) { waehlen(null); gewaehlteKante = null; zeichnen(); }
    else if (g.type === 'node') {
      if (g.moved) { if (!nurLesen) geaendert(false); }
      else if (!verloren && g.addTrig && !nurLesen) ausloeserHinzufuegen();
      else if (!verloren) { if (g.trig) aktAusloeser = g.trig; waehlen(g.id); if (g.id === 'trigger') knotenZeichnen(); }
    } else if (g.type === 'connect') {
      tmp = null;
      zeichnen();
      if (e.type === 'pointercancel') return;
      const w = zurWelt(x, y);
      if (!g.moved) { const r = g.pt.getBoundingClientRect(); auswahlOeffnen(r.right + 12, r.top - 20, { x: w.x + 70, y: w.y - 30 }, { from: g.from, port: g.port }); return; }
      const ueber = document.elementFromPoint(x, y), nd = ueber && ueber.closest('.nd');
      if (nd && nd.dataset.id !== g.from && nd.dataset.id !== 'trigger') kanteSetzen(g.from, g.port, nd.dataset.id);
      else if (!nd && ueber && vp.contains(ueber) && !ueber.closest('.fe-zoom,.fe-help,.fe-ban,.fe-add,.fe-pn')) auswahlOeffnen(x + 8, y - 20, { x: w.x + 20, y: w.y - 30 }, { from: g.from, port: g.port });
    }
  }
  window.addEventListener('pointermove', bewegen, an);
  window.addEventListener('pointerup', loslassen, an);
  window.addEventListener('pointercancel', loslassen, an);
  vp.addEventListener('lostpointercapture', loslassen);
  vp.addEventListener('wheel', (e) => {
    if (e.target.closest('.fe-pn,.fe-pick')) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomen(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
    else { ansicht.x -= e.deltaX; ansicht.y -= e.deltaY; ansichtAnwenden(); }
  }, { passive: false });
  // Zusammenziehen auf dem Trackpad in Safari
  vp.addEventListener('gesturestart', (e) => { e.preventDefault(); geste = { type: 'gesture', z0: ansicht.z }; });
  vp.addEventListener('gesturechange', (e) => { e.preventDefault(); if (geste && geste.type === 'gesture') zoomen(e.clientX, e.clientY, (geste.z0 * e.scale) / ansicht.z); });
  document.addEventListener('keydown', (e) => {
    if (wurzel.querySelector('dialog[open]')) return;
    const tippt = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !tippt && !nurLesen) { e.preventDefault(); if (e.shiftKey) wiederholen(); else rueckgaengig(); return; }
    if (e.key === 'Escape') { if (wurzel.querySelector('.fe-test')) { wurzel.querySelector('.fe-test').remove(); return; } auswahlSchliessen(); waehlen(null); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !tippt && !nurLesen) {
      if (gewaehlteKante) kanteEntfernen(gewaehlteKante.from, gewaehlteKante.port);
      else if (gewaehlt && gewaehlt !== 'trigger') knotenEntfernen(gewaehlt);
    }
  }, an);

  /* ---------- Schritte hinzufügen ---------- */
  function auswahlSchliessen() { if (auswahlEl) { auswahlEl.remove(); auswahlEl = null; } }
  function auswahlOeffnen(cx, cy, wo, verbindung) {
    auswahlSchliessen();
    const r = wurzel.getBoundingClientRect();
    auswahlEl = el('div', { class: 'pop fe-pick', role: 'menu' }, Object.keys(ARTEN).map((k) => el('button', { type: 'button', class: 'opt', role: 'menuitem', onclick: () => { auswahlSchliessen(); knotenHinzufuegen(k, wo, verbindung); } },
      [el('span', { class: 'ic', icon: ARTEN[k].ic }), el('div', null, [ARTEN[k].t, el('small', { text: ARTEN[k].d })])])));
    auswahlEl.style.left = Math.max(8, Math.min(cx - r.left, r.width - 280)) + 'px';
    wurzel.appendChild(auswahlEl);
    auswahlEl.style.top = Math.max(60, Math.min(cy - r.top, r.height - auswahlEl.offsetHeight - 8)) + 'px';
  }
  function leer(art) {
    switch (art) {
      case 'message': return { bubbles: [{ text: '', buttons: [] }], quick_replies: [] };
      case 'delay': return { seconds: 3600 };
      case 'condition': return { match: 'all', rules: [{ field: 'tag', op: 'is', value: '' }] };
      case 'action': return { actions: [{ type: 'add_tag', value: '' }] };
      case 'randomizer': return { variants: [{ id: rid('v'), label: 'A', weight: 50 }, { id: rid('v'), label: 'B', weight: 50 }] };
    }
  }
  function knotenHinzufuegen(art, wo, verbindung) {
    const n = { id: rid('n'), kind: art, x: Math.round(wo.x), y: Math.round(wo.y), data: leer(art) };
    A.nodes.push(n);
    if (verbindung) A.edges = A.edges.filter((e) => !(e.from === verbindung.from && e.port === verbindung.port)).concat([{ from: verbindung.from, port: verbindung.port, to: n.id }]);
    gewaehlt = n.id;
    geaendert(true);
  }
  function knotenEntfernen(k) {
    A.nodes = A.nodes.filter((n) => n.id !== k);
    A.edges = A.edges.filter((e) => e.from !== k && e.to !== k);
    if (gewaehlt === k) gewaehlt = null;
    geaendert(true);
  }
  function duplizieren(k) {
    const c = kopie(knoten(k));
    c.id = rid('n'); c.x += 40; c.y += 40;
    (c.data.bubbles || []).forEach((b) => b.buttons.forEach((x) => { x.id = rid('b'); }));
    (c.data.quick_replies || []).forEach((q) => { q.id = rid('q'); });
    (c.data.variants || []).forEach((v) => { v.id = rid('v'); });
    A.nodes.push(c);
    gewaehlt = c.id;
    geaendert(true);
  }
  // Anschlüsse, die es nicht mehr gibt (ein entfernter Knopf), verlieren ihre Verbindungen
  function aufraeumen() {
    const ok = {};
    A.nodes.forEach((n) => {
      let ps = ['next'];
      if (n.kind === 'message') { n.data.bubbles.forEach((b) => b.buttons.forEach((x) => { if (x.url === undefined) ps.push(x.id); })); n.data.quick_replies.forEach((q) => ps.push(q.id)); }
      if (n.kind === 'condition') ps = ['yes', 'no'];
      if (n.kind === 'randomizer') ps = n.data.variants.map((v) => v.id);
      ps.forEach((p) => { ok[n.id + ' ' + p] = 1; });
    });
    A.edges = A.edges.filter((e) => ok[e.from + ' ' + e.port] && knoten(e.to));
  }

  /* ---------- Das Seitenfeld ---------- */
  function waehlen(k) {
    gewaehlt = k;
    knotenEl.querySelectorAll('.nd').forEach((e) => e.classList.toggle('sel', e.dataset.id === k));
    feldZeichnen();
  }
  function eingabe(wert, bei, a) {
    const mehrzeilig = a && a.rows;
    const e = el(mehrzeilig ? 'textarea' : 'input', { class: 'input', value: wert == null ? '' : wert, disabled: nurLesen, ...(a || {}) });
    e.addEventListener('input', () => { bei(e.value); geaendert(false); });
    return e;
  }
  function auswahl(wert, optionen, bei, a) {
    const e = el('select', { class: 'select', disabled: nurLesen, ...(a || {}) }, Object.keys(optionen).map((k) => el('option', { value: k, selected: String(k) === String(wert) }, optionen[k])));
    e.addEventListener('change', () => { bei(e.value); geaendert(true); });
    return e;
  }
  const beschriftung = (t, extra) => el('label', null, [t, extra || null]);
  const entfernenKnopf = (bei, titel) => (nurLesen ? null : el('button', { type: 'button', class: 'btn ghost icon sm x', title: titel || 'Entfernen', 'aria-label': titel || 'Entfernen', icon: 'close', onclick: () => { bei(); geaendert(true); } }));
  const mehrKnopf = (t, bei, aus) => (nurLesen ? null : el('button', { type: 'button', class: 'btn sm lnk', disabled: !!aus, onclick: () => { bei(); geaendert(true); } }, t));
  const tagListe = () => el('datalist', { id: 'fe-tags' }, D.tags.map((t) => el('option', { value: t })));
  const automationOptionen = () => { const o = { '': 'Automation wählen' }; D.automationen.forEach((a) => { if (String(a.id) !== String(D.id)) o[a.id] = a.name; }); return o; };

  function ausloeserHinzufuegen() {
    const x = { id: rid('t'), source: 'dm', keyword: '', media_id: null, public_reply: null };
    weitere().push(x);
    aktAusloeser = x.id;
    gewaehlt = 'trigger';
    geaendert(true);
  }
  function ausloeserEntfernen() {
    if (aktAusloeser === 'main') {
      const erster = weitere().shift();
      A.trigger = { source: erster.source, keyword: erster.keyword, media_id: erster.media_id, public_reply: erster.public_reply };
    } else A.more = weitere().filter((x) => x.id !== aktAusloeser);
    aktAusloeser = 'main';
    geaendert(true);
  }
  // Ein weiterer Auslöser kann ein DM-Stichwort, eine Story-Antwort oder eine Erwähnung sein. Wählt man dort
  // „Kommentar“, wird er der Hauptauslöser (ein Kommentar-Auslöser je Automation) und der alte rückt an seine Stelle.
  function quelleSetzen(t, v) {
    if (v === 'comment' && t !== A.trigger) {
      const alt = A.trigger;
      A.trigger = { source: 'comment', keyword: t.keyword === '*' ? '' : t.keyword, media_id: null, public_reply: null };
      t.source = alt.source; t.keyword = alt.keyword; t.media_id = alt.media_id; t.public_reply = null;
      delete t.auto; // die Zeile hält jetzt den alten Hauptauslöser, den niemand automatisch ergänzt hat
      aktAusloeser = 'main';
      return;
    }
    if (v !== t.source) t.media_id = null;
    t.source = v;
    if (v === 'mention' || v === 'welcome' || v === 'none') t.keyword = '*'; else if (t.keyword === '*') t.keyword = '';
  }
  function ausloeserFormular() {
    const t = ausloeserMitId(aktAusloeser), aus = [], liste = alleAusloeser(), haupt = t === A.trigger;
    if (haupt) aktAusloeser = 'main';
    let optionen = QUELLEN;
    if (!haupt || liste.length > 1) {
      optionen = {};
      Object.keys(QUELLEN).forEach((k) => {
        if (haupt ? k !== 'welcome' && k !== 'none' : k === 'dm' || k === 'story' || k === 'mention' || (k === 'comment' && A.trigger.source !== 'comment')) optionen[k] = QUELLEN[k];
      });
    }
    aus.push(beschriftung(liste.length > 1 ? 'Auslöser ' + (liste.map((x) => x.id).indexOf(aktAusloeser) + 1) + ' von ' + liste.length : 'Wenn…'), auswahl(t.source, optionen, (v) => quelleSetzen(t, v)));
    if (t.auto) aus.push(el('p', { class: 'hint', text: 'Das hat die Plattform ergänzt, als Instagram die Kommentar-Nachrichten zu diesem Beitrag gebremst hat, weil die öffentliche Antwort bittet, das Stichwort per DM zu schicken. Es reagiert nur auf eine DM, die genau aus diesem Wort besteht, nicht auf einen Satz mit dem Wort. Entferne es, wenn du es nicht willst.' }));
    if (t.source === 'dm') aus.push(el('p', { class: 'hint', text: 'Ein DM-Stichwort kann nur eine Live-Automation starten, dasselbe Wort geht also nicht auf zwei.' }));
    if (t.source === 'comment' || t.source === 'dm' || t.source === 'story') {
      aus.push(beschriftung('Stichwörter'), eingabe(t.keyword === '*' && t.source !== 'story' ? '*' : t.keyword, (v) => { t.keyword = v; }, { placeholder: 'buch, link   (* = alles)' }));
      aus.push(el('p', { class: 'hint', text: 'Mit Komma trennen. Ganze Wörter, Groß- und Kleinschreibung egal. * passt auf alles.' }));
    }
    if (t.source === 'comment') {
      const medien = { '': 'Jeder Beitrag oder jedes Reel', next: 'Nächster Beitrag oder nächstes Reel' };
      D.media.forEach((m) => { medien[m.id] = m.label; });
      if (t.media_id && !medien[t.media_id]) medien[t.media_id] = 'Beitrag ' + t.media_id;
      aus.push(beschriftung('Welcher Beitrag'), auswahl(t.media_id || '', medien, (v) => { t.media_id = v || null; }));
      if (!D.media.length) aus.push(el('p', { class: 'hint', text: D.medienGeladen ? 'Keine Beiträge gefunden. Ist Instagram verbunden?' : 'Die Beiträge werden geladen …' }));
      if (t.media_id === 'next') aus.push(el('p', { class: 'hint', text: 'Wartet auf den ersten Beitrag oder das erste Reel, das nach dem Veröffentlichen erscheint, und bleibt dann dabei. Nur eine Automation kann gleichzeitig auf den nächsten Beitrag warten.' }));
      aus.push(beschriftung('Öffentliche Antwort unter dem Kommentar (freiwillig, eine pro Zeile, zufällig gewählt)'), eingabe(t.public_reply || '', (v) => { t.public_reply = v || null; }, { rows: 3, placeholder: 'Schau in deine DMs 📩\nIst unterwegs zu dir ✨' }));
      aus.push(el('p', { class: 'hint', text: 'Instagram erlaubt eine private Antwort je Kommentar: Der erste Text der ersten Nachricht geht raus, der Rest des Ablaufs wartet, bis die Person einen Knopf tippt oder antwortet.' }));
    }
    if (t.source === 'story') {
      const hoch = D.stories.slice().reverse(), storys = { '': 'Jede Story' }; // älteste zuerst, nummeriert in der Reihenfolge des Postens
      hoch.forEach((s, i) => {
        storys[s.id] = 'Story ' + (i + 1) + ' von ' + hoch.length + (s.at ? ' · ' + new Date(s.at).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) : '') + (s.video ? ' · Video' : '');
      });
      if (t.media_id && !storys[t.media_id]) storys[t.media_id] = 'Story ' + t.media_id + ' (nicht mehr online)';
      aus.push(beschriftung('Welche Story'), auswahl(t.media_id || '', storys, (v) => { t.media_id = v || null; }));
      const gezeigt = hoch.find((s) => s.id === t.media_id && s.img);
      if (gezeigt) aus.push(el('img', { class: 'story-prev', src: gezeigt.img, alt: '' }));
      aus.push(el('p', { class: 'hint', text: 'Storys, die gerade online sind (die letzten 24 Stunden). Wähl eine, dann startet das nur bei Antworten auf diese Story; Stichwort * startet bei jeder Antwort darauf.' }));
    }
    if (t.source === 'welcome') aus.push(el('p', { class: 'hint', text: 'Läuft bei der allerersten DM einer Person, wenn keine Stichwort-Automation passt.' }));
    if (t.source === 'none') aus.push(el('p', { class: 'hint', text: 'Startet nur über eine Schnellantwort, einen Gesprächsstarter, einen Menüpunkt oder die Aktion „Andere Automation starten“.' }));
    return aus;
  }
  function nachrichtFormular(n) {
    const d = n.data, aus = [];
    d.bubbles.forEach((b, i) => {
      const cnt = el('span', { class: 'cnt' });
      const zaehlen = () => { const max = b.buttons.length ? 640 : 1000; cnt.textContent = b.text.length + ' / ' + max; cnt.className = 'cnt' + (b.text.length > max ? ' bad' : ''); };
      zaehlen();
      const ta = eingabe(b.text, (v) => { b.text = v; zaehlen(); }, { rows: 4, maxlength: 1000, placeholder: 'Hey, schön, dass du da bist! Tipp unten und ich schick es dir 👇' });
      const g = el('div', { class: 'grp' }, [
        el('div', { class: 'rw' }, [beschriftung('Text ' + (i + 1), cnt), d.bubbles.length > 1 ? entfernenKnopf(() => d.bubbles.splice(i, 1), 'Diesen Text entfernen') : null]),
        ta,
      ]);
      b.buttons.forEach((x, j) => {
        g.appendChild(el('div', { class: 'rw' }, [
          eingabe(x.title, (v) => { x.title = v; }, { maxlength: 20, placeholder: 'Knopf-Text' }),
          auswahl(x.url === undefined ? 'next' : 'url', { next: 'Nächster Schritt', url: 'Link öffnen' }, (v) => { if (v === 'url') x.url = x.url || ''; else delete x.url; }),
          entfernenKnopf(() => b.buttons.splice(j, 1)),
        ]));
        if (x.url !== undefined) g.appendChild(eingabe(x.url, (v) => { x.url = v; }, { placeholder: 'https://…', inputmode: 'url' }));
      });
      dazu(g, mehrKnopf('+ Knopf', () => b.buttons.push({ id: rid('b'), title: '' }), b.buttons.length >= 3));
      aus.push(g);
    });
    aus.push(mehrKnopf('+ Text', () => d.bubbles.push({ text: '', buttons: [] }), d.bubbles.length >= 10));
    const q = el('div', { class: 'grp' }, [beschriftung('Schnellantworten'), el('p', { class: 'hint', text: 'Antippbare Vorschläge unter dem letzten Text (höchstens 13, je 20 Zeichen). Nur in der Instagram-App, nicht am Computer. Hat dieser Text einen Knopf, erscheinen sie stattdessen als Knöpfe (zusammen höchstens 3).' })]);
    d.quick_replies.forEach((r, j) => q.appendChild(el('div', { class: 'rw' }, [eingabe(r.title, (v) => { r.title = v; }, { maxlength: 20, placeholder: 'Ja, gern' }), entfernenKnopf(() => d.quick_replies.splice(j, 1))])));
    dazu(q, mehrKnopf('+ Schnellantwort', () => d.quick_replies.push({ id: rid('q'), title: '' }), d.quick_replies.length >= 13));
    aus.push(q);
    aus.push(el('p', { class: 'hint', text: 'Weiter-Knöpfe und Schnellantworten haben auf der Karte je einen eigenen Anschluss: Zieh ihn zu dem, was nach dem Tippen passieren soll. „Nächster Schritt“ läuft direkt nach dem Senden.' }));
    return aus;
  }
  function warteFormular(n) {
    const d = dauer(n.data.seconds);
    let einheit = d[1], wert = d[0];
    const setzen = () => { n.data.seconds = Math.max(1, Math.round(Number(wert) || 1)) * EINHEITEN[einheit][2]; };
    return [beschriftung('Warten für'), el('div', { class: 'rw' }, [
      eingabe(wert, (v) => { wert = v; setzen(); }, { type: 'number', min: 1, 'aria-label': 'Dauer' }),
      auswahl(einheit, { s: 'Sekunden', m: 'Minuten', h: 'Stunden', d: 'Tage' }, (v) => { einheit = v; setzen(); }, { 'aria-label': 'Einheit' }),
    ]), el('p', { class: 'hint', text: 'Danach geht es bei „Nächster Schritt“ weiter. Entfällt, wenn die Person in der Zwischenzeit schreibt (das Gespräch ist weitergegangen), und außerhalb des 24-Stunden-Fensters von Instagram geht nichts raus.' })];
  }
  function bedingungFormular(n) {
    const d = n.data, aus = [beschriftung('Zu „Ja“, wenn'), auswahl(d.match, { all: 'Alle diese zutreffen', any: 'Eine davon zutrifft' }, (v) => { d.match = v; }), tagListe()];
    d.rules.forEach((r, i) => {
      const reihe = [auswahl(r.field, FELDER, (v) => { r.field = v; r.value = ''; }, { 'aria-label': 'Feld' }), auswahl(r.op, { is: 'ist / ja', not: 'ist nicht / nein' }, (v) => { r.op = v; }, { 'aria-label': 'Vergleich' })];
      const wert = r.field === 'stage' ? auswahl(r.value || '', { '': 'Stufe wählen', ...STUFEN }, (v) => { r.value = v; })
        : r.field === 'tag' ? eingabe(r.value, (v) => { r.value = v; }, { list: 'fe-tags', placeholder: 'Tag' })
          : r.field === 'keyword' ? eingabe(r.value, (v) => { r.value = v; }, { placeholder: 'preis, kosten' }) : null;
      aus.push(el('div', { class: 'grp' }, [el('div', { class: 'rw' }, reihe.concat([entfernenKnopf(() => d.rules.splice(i, 1))])), wert,
        r.field === 'follows' ? el('p', { class: 'hint', text: 'Fragt Instagram direkt. Das ist erst bekannt, wenn die Person eine DM geschickt oder etwas getippt hat; ein Lauf aus einem Kommentar zählt also als nein.' }) : null]));
    });
    aus.push(mehrKnopf('+ Bedingung', () => d.rules.push({ field: 'tag', op: 'is', value: '' }), d.rules.length >= 10));
    return aus;
  }
  function aktionFormular(n) {
    const d = n.data, aus = [tagListe()];
    d.actions.forEach((a, i) => {
      const wert = a.type === 'add_tag' || a.type === 'remove_tag' ? eingabe(a.value, (v) => { a.value = v; }, { list: 'fe-tags', placeholder: 'Tag' })
        : a.type === 'set_stage' ? auswahl(a.value || '', { '': 'Stufe wählen', ...STUFEN }, (v) => { a.value = v; })
          : a.type === 'start_automation' ? auswahl(a.value || '', automationOptionen(), (v) => { a.value = v; }) : null;
      aus.push(el('div', { class: 'grp' }, [el('div', { class: 'rw' }, [auswahl(a.type, AKTIONEN, (v) => { a.type = v; a.value = ''; }, { 'aria-label': 'Aktion' }), entfernenKnopf(() => d.actions.splice(i, 1))]), wert]));
    });
    aus.push(mehrKnopf('+ Aktion', () => d.actions.push({ type: 'add_tag', value: '' }), d.actions.length >= 10));
    aus.push(el('p', { class: 'hint', text: 'Die Aktionen laufen nacheinander, danach geht es bei „Nächster Schritt“ weiter. Eine andere Automation startet im Test nicht.' }));
    return aus;
  }
  function zufallFormular(n) {
    const d = n.data, aus = [];
    const summe = d.variants.reduce((s, v) => s + (Number(v.weight) || 0), 0);
    d.variants.forEach((v, i) => {
      aus.push(el('div', { class: 'rw' }, [eingabe(v.label, (x) => { v.label = x; }, { maxlength: 30, 'aria-label': 'Name der Variante' }), eingabe(v.weight, (x) => { v.weight = Math.max(0, Math.min(100, Math.round(Number(x) || 0))); }, { type: 'number', min: 0, max: 100, 'aria-label': 'Anteil' }), d.variants.length > 2 ? entfernenKnopf(() => d.variants.splice(i, 1)) : null]));
    });
    aus.push(el('p', { class: 'hint', text: 'Anteile von ' + summe + '. Jede Variante bekommt einen eigenen Anschluss.' }));
    aus.push(mehrKnopf('+ Variante', () => d.variants.push({ id: rid('v'), label: String.fromCharCode(65 + d.variants.length), weight: 50 }), d.variants.length >= 6));
    return aus;
  }
  function feldZeichnen() {
    const n = gewaehlt && knoten(gewaehlt);
    feld.hidden = !n;
    feld.innerHTML = '';
    if (!n) return;
    const k = n.kind === 'trigger' ? { t: 'Wenn…', ic: 'bolt' } : ARTEN[n.kind];
    const inhalt = n.kind === 'trigger' ? ausloeserFormular() : n.kind === 'message' ? nachrichtFormular(n) : n.kind === 'delay' ? warteFormular(n) : n.kind === 'condition' ? bedingungFormular(n) : n.kind === 'action' ? aktionFormular(n) : zufallFormular(n);
    dazu(feld, [
      el('div', { class: 'ph' }, [el('span', { class: 'ic', icon: k.ic }), k.t, el('button', { type: 'button', class: 'btn ghost icon x', 'aria-label': 'Schließen', icon: 'close', onclick: () => waehlen(null) })]),
      el('div', { class: 'pb' }, inhalt),
      !nurLesen && n.kind === 'trigger' && alleAusloeser().length > 1 ? el('div', { class: 'foot' }, [el('span'), el('button', { type: 'button', class: 'btn ghost-danger dz', onclick: ausloeserEntfernen }, 'Auslöser löschen')]) : null,
      nurLesen || n.kind === 'trigger' ? null : el('div', { class: 'foot' }, [
        el('button', { type: 'button', class: 'btn ghost', onclick: () => duplizieren(n.id) }, 'Duplizieren'),
        el('button', { type: 'button', class: 'btn ghost-danger dz', onclick: () => knotenEntfernen(n.id) }, 'Schritt löschen'),
      ]),
    ]);
  }

  /* ---------- Änderungen, Rückgängig, selbst speichern, veröffentlichen ---------- */
  function geaendert(strukturell) {
    if (nurLesen) return;
    if (strukturell) { aufraeumen(); knotenZeichnen(); feldZeichnen(); } else knotenZeichnen();
    probleme = [];
    problemeZeichnen();
    clearTimeout(standT);
    standT = setTimeout(schnappschuss, strukturell ? 0 : 600);
    entwurfDa = true;
    speichernPlanen();
  }
  function schnappschuss() {
    const jetzt = JSON.stringify(A);
    if (jetzt === letzterStand) return;
    zurueckStapel.push(letzterStand);
    if (zurueckStapel.length > 100) zurueckStapel.shift();
    vorStapel = [];
    letzterStand = jetzt;
  }
  function wiederherstellen(json) { A = JSON.parse(json); letzterStand = json; if (gewaehlt && !knoten(gewaehlt)) gewaehlt = null; gewaehlteKante = null; knotenZeichnen(); feldZeichnen(); entwurfDa = true; speichernPlanen(); }
  function rueckgaengig() { clearTimeout(standT); schnappschuss(); if (!zurueckStapel.length) return; vorStapel.push(letzterStand); wiederherstellen(zurueckStapel.pop()); }
  function wiederholen() { if (!vorStapel.length) return; zurueckStapel.push(letzterStand); wiederherstellen(vorStapel.pop()); }
  function speichernPlanen() { version++; clearTimeout(speicherT); speicherT = setTimeout(speichern, 800); if (!laufend) { speicherStand = 'wartet'; kopfZeichnen(); } }
  async function speichern() {
    clearTimeout(speicherT);
    while (laufend) await laufend;
    if (nurLesen || version === gespeichertVersion) return;
    const v = version;
    speicherStand = 'speichert';
    if (!zu) kopfZeichnen();
    laufend = sb.from('ig_automationen').update({ entwurf: A, geaendert_am: new Date().toISOString() }).eq('id', D.id).then((r) => r.error, (e) => e || true);
    const fehler = await laufend;
    laufend = null;
    if (fehler) { speicherStand = 'fehler'; if (!zu) speicherT = setTimeout(speichern, 4000); }
    else { gespeichertVersion = v; speicherStand = 'gespeichert'; if (version !== v && !zu) speichernPlanen(); }
    if (!zu) kopfZeichnen();
  }
  async function veroeffentlichen() {
    await speichern();
    const j = await rufe('veroeffentlichen', { id: D.id });
    if (!j.ok) { probleme = j.fehler || [j.reason || 'Veröffentlichen ging nicht. Bitte noch einmal versuchen.']; problemeZeichnen(); return; }
    status = 'live'; entwurfDa = false; probleme = [];
    veroeffentlichtZeigen();
    o.toast?.(`„${D.name}“ ist live`);
  }
  async function verwerfen() {
    if (!confirm('Die nicht veröffentlichten Änderungen verwerfen und zur Live-Version zurückkehren?')) return;
    clearTimeout(speicherT);
    version = gespeichertVersion;
    await sb.from('ig_automationen').update({ entwurf: null }).eq('id', D.id);
    await schliessen(true);
    o.wiederOeffnen?.(D.id);
  }
  async function liveUmschalten() {
    const aktiv = status !== 'live';
    if (aktiv && !o.konto?.verbunden) { alert('Erst Instagram verbinden, dann einschalten.'); return; }
    const { error } = await sb.from('ig_automationen').update({ aktiv, geaendert_am: new Date().toISOString() }).eq('id', D.id);
    if (!error) { status = aktiv ? 'live' : 'off'; kopfZeichnen(); }
  }
  async function inPapierkorb() {
    if (!confirm('Diese Automation in den Papierkorb legen? Sie läuft dann nicht mehr.')) return;
    clearTimeout(speicherT);
    await sb.from('ig_automationen').update({ geloescht_am: new Date().toISOString(), aktiv: false }).eq('id', D.id);
    o.toast?.(`„${D.name}“ liegt im Papierkorb`);
    schliessen();
  }
  const vorDemVerlassen = (e) => { if (version !== gespeichertVersion || laufend) { speichern(); e.preventDefault(); } };
  window.addEventListener('beforeunload', vorDemVerlassen, an);
  window.addEventListener('resize', () => zeichnen(), an);

  // Schließen: Ausstehendes speichern, Zuhörer abmelden, die Liste neu laden
  async function schliessen(still) {
    if (zu) return;
    zu = true;
    if (version !== gespeichertVersion || laufend) await speichern();
    clearTimeout(speicherT); clearTimeout(standT);
    ab.abort();
    wurzel.remove();
    if (!still) o.schliessen?.();
  }

  document.body.appendChild(wurzel);
  allesZeichnen();
  requestAnimationFrame(() => { einpassen(); zeichnen(); });
  // Beiträge und Storys für die Auswahl im Auslöser kommen nach, Instagram braucht dafür einen Moment
  if (o.konto?.verbunden) {
    Promise.all([o.beitraege(), rufe('stories')]).then(([b, s]) => {
      D.media = (b || []).map((m) => ({ id: m.id, label: `${(m.text || '').replace(/\s+/g, ' ').slice(0, 50) || '(ohne Text)'} · ${m.am ? new Date(m.am).toLocaleDateString('de-DE') : ''}` }));
      D.stories = s.ok ? s.stories.map((x) => ({ id: x.id, at: x.am, video: x.video, img: x.bild })) : [];
      D.medienGeladen = true;
      if (!zu && gewaehlt === 'trigger') feldZeichnen();
    });
  } else D.medienGeladen = true;
  return { schliessen, id: D.id };
}
