// Instagram-Automationen (Unterreiter „Automationen“ der Instagram-Seite), aufgebaut wie fewchat
// (MIT-Lizenz, Copyright (c) 2026 Jason Cooperson, github.com/jasonc00person/fewchat), mit deutschen Namen:
// Übersicht (home.ts), Meine Automationen mit Ordnern und Papierkorb (admin_flows.ts listTab / trashTab), Basis (basicTab)
// und der Editor auf der Leinwand (js/ig-editor.js). Die Arbeit macht die Edge Function „ig-automation“.
// Ohne Posteingang und ohne KI: gespeichert wird nur die Instagram-ID einer Person, keine Namen und keine Nachrichten.
import { $, $$, esc, icon, toast, nf, today, addDays, berlinDay, popover, closePop, debounce } from './util.js';
import { darf, zugang } from './rechte.js';
import { oeffneEditor, statusVon, nameVon } from './ig-editor.js';

let sb, box, dlg;
let konto = null, liste = [], zahlen = {}, ordnerListe = [], einrichtung = null, profil = null, start = null;
let beitraegeP = null, editor = null, oeffnet = false;
const beitragName = new Map();
const ui = { reiter: 'liste', ordner: null, papierkorb: false, q: '', quelle: '', zustand: '', sort: 'geaendert', abwaerts: true, bereich: 30 };
try { const r = sessionStorage.getItem('biyon.ia.reiter'); if (['start', 'liste', 'basis'].includes(r)) ui.reiter = r; } catch { /* egal */ }
// Mehrere Instagram-Konten: das gewählte geht bei jedem Aufruf mit, Liste und Übersicht zeigen nur seine Automationen
let kontoWahl = null;
try { kontoWahl = localStorage.getItem('biyon.ia.konto'); } catch { /* egal */ }

const rufe = async (action, extra = {}) => {
  const { data, error } = await sb.functions.invoke('ig-automation', { body: { action, konto: kontoWahl, ...extra } });
  return data || { ok: false, reason: error?.message || 'Keine Verbindung' };
};
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const pz = (v) => (v === null || v === undefined ? '–' : `${nf1.format(v)} %`);
const prozent = (n, von) => (von ? pz((100 * n) / von) : '–');
const rtf = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
function vor(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  const e = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']].find(([n]) => s >= n);
  return e ? rtf.format(-Math.floor(s / e[0]), e[1]) : 'gerade eben';
}
const svg = (d, w = 16) => `<svg class="i" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ORDNER = svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', 18);
const KORB = svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>');
const AUF = svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 12);
const AB = svg('<path d="M12 5v14M6 13l6 6 6-6"/>', 12);

/* ---------- Was eine Automation auslöst ---------- */
const ablaufVon = (a) => a.ablauf || a.entwurf || { trigger: { source: 'dm', keyword: '', media_id: null }, more: [] };
const ausloeserVon = (a) => { const g = ablaufVon(a); return [{ id: 'main', ...g.trigger }].concat(g.more || []); };
const QUELLE_KURZ = { comment: 'Kommentar-Stichwort', dm: 'DM-Stichwort', story: 'Story-Antwort', mention: 'Story-Erwähnung', welcome: 'Willkommensnachricht', none: 'Nur per Knopf' };
const chips = (kw) => kw.split(',').map((k) => k.trim()).filter(Boolean).map((k) => `<span class="chip">${esc(k === '*' ? 'alles' : k)}</span>`).join(' ');
function ausloeserZeile(t) {
  const kw = t.keyword || '';
  const alles = kw.split(',').some((k) => k.trim() === '*') || !kw.trim();
  switch (t.source) {
    case 'comment': {
      const wo = t.media_id === 'next' ? 'den nächsten Beitrag oder das nächste Reel' : t.media_id ? `einen bestimmten Beitrag <small>(${esc(beitragName.get(t.media_id) || t.media_id)})</small>` : 'einen Beitrag oder ein Reel';
      return `Jemand kommentiert ${wo}${alles ? '' : ` und der Kommentar enthält ${chips(kw)}`}`;
    }
    case 'dm': return `Jemand schickt eine Nachricht${alles ? '' : ` mit ${chips(kw)}`}`;
    case 'story': return `Jemand antwortet auf ${t.media_id ? 'eine bestimmte Story' : 'deine Story'}${alles ? '' : ` mit ${chips(kw)}`}`;
    case 'mention': return 'Jemand erwähnt dich in seiner Story';
    case 'welcome': return 'Neues Gespräch: die allererste Nachricht';
    default: return 'Nur über einen Knopf, einen Gesprächsstarter oder eine andere Automation';
  }
}
const ETIKETT = { live: 'Live', off: 'Aus', draft: 'Entwurf' };
const abzeichen = (a) => { const s = statusVon(a); return `<span class="st-b ${s}">${ETIKETT[s]}</span>`; };
const aktive = () => liste.filter((a) => !a.geloescht_am);
function livezahl() {
  const n = aktive().filter((a) => statusVon(a) === 'live').length, alle = aktive().length;
  return `<span class="ia-livezahl"><span class="st-b live">Live</span><span><b>${nf.format(n)}</b> von ${nf.format(alle)} ${alle === 1 ? 'Automation' : 'Automationen'} ${n === 1 ? 'ist' : 'sind'} live</span></span>`;
}

/* ---------- Vorlagen für „Neue Automation“ (TEMPLATES) ---------- */
const nachricht = (id, x, y, blasen, schnell = []) => ({ id, kind: 'message', x, y, data: { bubbles: blasen.map((b) => ({ text: b.text, buttons: b.buttons || [] })), quick_replies: schnell.map((t, i) => ({ id: `${id}q${i}`, title: t })) } });
const aktion = (id, x, y, actions) => ({ id, kind: 'action', x, y, data: { actions } });
const vorlage = (source, keyword, knoten, kanten, public_reply = null) => ({
  trigger: { source, keyword, media_id: null, public_reply }, more: [],
  nodes: [{ id: 'trigger', kind: 'trigger', x: 0, y: 0, data: {} }].concat(knoten),
  edges: kanten.map(([from, port, to]) => ({ from, port, to })),
});
export const VORLAGEN = {
  comment: { name: 'Kommentar-Stichwort → Link per DM', em: '💬', text: 'Jemand kommentiert ein Stichwort und bekommt eine DM mit einem Knopf, der den Link schickt.',
    ablauf: () => vorlage('comment', 'LINK', [
      nachricht('m1', 380, 0, [{ text: 'Schön, dass du da bist! Tipp unten und ich schick dir den Link 👇', buttons: [{ id: 'send', title: 'Link senden' }] }]),
      nachricht('m2', 760, 0, [{ text: 'Hier ist dein Link. Viel Freude damit 💛', buttons: [{ id: 'open', title: 'Öffnen', url: '' }] }]),
    ], [['trigger', 'next', 'm1'], ['m1', 'send', 'm2']], 'Schau in deine Nachrichten 📩\nIst unterwegs zu dir ✨') },
  followers: { name: 'Kommentar-Stichwort → Link nur für Follower', em: '🔒', text: 'Der Link geht nur an Menschen, die dir folgen. Alle anderen werden gebeten, dir zuerst zu folgen.',
    ablauf: () => vorlage('comment', 'GESCHENK', [
      nachricht('m1', 380, 0, [{ text: 'Hey! Tipp unten und ich schick es dir 👇', buttons: [{ id: 'send', title: 'Schick es mir' }] }]),
      { id: 'c1', kind: 'condition', x: 760, y: 0, data: { match: 'all', rules: [{ field: 'follows', op: 'is', value: '' }] } },
      nachricht('m2', 1140, -120, [{ text: 'Hier ist es 🎁', buttons: [{ id: 'open', title: 'Öffnen', url: '' }] }]),
      nachricht('m3', 1140, 200, [{ text: 'Folg mir kurz, damit du nichts verpasst, und tipp dann unten 👇', buttons: [{ id: 'done', title: 'Ich folge dir' }] }]),
    ], [['trigger', 'next', 'm1'], ['m1', 'send', 'c1'], ['c1', 'yes', 'm2'], ['c1', 'no', 'm3'], ['m3', 'done', 'c1']], 'Schau in deine Nachrichten 📩') },
  dm: { name: 'DM-Stichwort → Link und Nachfrage', em: '✉️', text: 'Wer das Stichwort per DM schickt, bekommt den Link und eine Stunde später eine kurze Nachfrage, wenn es still bleibt.',
    ablauf: () => vorlage('dm', 'BUCH', [
      nachricht('m1', 380, 0, [{ text: 'Sehr gern! Hier ist der Link 👇', buttons: [{ id: 'open', title: 'Zum Link', url: '' }] }]),
      { id: 'd1', kind: 'delay', x: 760, y: 0, data: { seconds: 3600 } },
      nachricht('m2', 1140, 0, [{ text: 'Konntest du schon reinschauen? Ich bin gespannt, was du denkst.' }]),
    ], [['trigger', 'next', 'm1'], ['m1', 'next', 'd1'], ['d1', 'next', 'm2']]) },
  story: { name: 'Story-Antwort → nachfragen und taggen', em: '📸', text: 'Bedank dich bei allen, die auf deine Story antworten, frag, was sie gerade bewegt, und tagge sie.',
    ablauf: () => vorlage('story', '*', [
      nachricht('m1', 380, 0, [{ text: 'Danke dir 🙏 Was beschäftigt dich gerade am meisten?' }], ['Mehr Ruhe im Alltag', 'Mehr Selbstvertrauen']),
      aktion('a1', 760, -60, [{ type: 'add_tag', value: 'ruhe' }]),
      aktion('a2', 760, 200, [{ type: 'add_tag', value: 'selbstvertrauen' }]),
    ], [['trigger', 'next', 'm1'], ['m1', 'm1q0', 'a1'], ['m1', 'm1q1', 'a2']]) },
  welcome: { name: 'Willkommensnachricht', em: '👋', text: 'Die allererste DM, und kein Stichwort passt: Hallo sagen und mit Schnellantworten sortieren.',
    ablauf: () => vorlage('welcome', '*', [
      nachricht('m1', 380, 0, [{ text: 'Hey, schön, dass du mir schreibst 👋 Was führt dich zu mir?' }], ['Deine Bücher', 'Deine Vorträge', 'Einfach so']),
      aktion('a1', 760, -120, [{ type: 'add_tag', value: 'buecher' }]),
      aktion('a2', 760, 120, [{ type: 'add_tag', value: 'vortraege' }]),
    ], [['trigger', 'next', 'm1'], ['m1', 'm1q0', 'a1'], ['m1', 'm1q1', 'a2']]) },
  mention: { name: 'Antwort auf Story-Erwähnung', em: '🙌', text: 'Bedank dich bei allen, die dich in ihrer Story erwähnen.',
    ablauf: () => vorlage('mention', '*', [nachricht('m1', 380, 0, [{ text: 'Danke, dass du mich erwähnt hast 🙏 Das bedeutet mir viel.' }])], [['trigger', 'next', 'm1']]) },
  blank: { name: 'Automation ohne Namen', em: '✨', text: 'Fang auf einer leeren Leinwand an.',
    ablauf: () => vorlage('dm', '', [nachricht('m1', 380, 0, [{ text: '' }])], [['trigger', 'next', 'm1']]) },
};

/* ---------- Start ---------- */
export function initAutomationen(client) {
  sb = client;
  box = $('#ig-auto');
  if (!box) return;
  if (!darf('redaktionsplan')) { box.remove(); return; }
  dlg = document.createElement('dialog');
  dlg.className = 'ia-dlg';
  dlg.setAttribute('aria-labelledby', 'ia-dlg-h');
  document.body.append(dlg);
  box.addEventListener('click', klick);
  box.addEventListener('change', aenderung);
  box.addEventListener('input', debounce((e) => { if (e.target.id === 'ia-q') { ui.q = e.target.value; bereichNeu(); } }, 150));
  dlg.addEventListener('click', dialogKlick);
  dlg.addEventListener('submit', dialogSenden);
  window.addEventListener('popstate', () => { if (editor && !history.state?.iaEditor) editor.schliessen(); });
  // Rückkehr vom Instagram-Login
  const q = new URLSearchParams(location.search), r = q.get('ig');
  if (r) {
    toast({ ok: 'Instagram ist verbunden. Automationen können jetzt antworten.', abgebrochen: 'Verbinden abgebrochen.', abgelaufen: 'Der Login hat zu lange gedauert. Bitte noch einmal verbinden.', keinkonto: 'Beim Login wurde kein Instagram-Konto freigegeben. Bitte noch einmal verbinden und die Konten auswählen.' }[r] || 'Verbinden hat nicht geklappt. Bitte noch einmal versuchen.');
    q.delete('ig'); history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`);
  }
}

export async function loadAutomationen() {
  if (!box) return;
  if (!konto) box.innerHTML = '<div class="ia"><div class="ia-main"><span class="sk" style="height:32px;width:40%;display:block">.</span></div></div>';
  const [k, a, z, o] = await Promise.all([
    rufe('status'),
    sb.from('ig_automationen').select('*').order('erstellt_am', { ascending: false }),
    sb.rpc('ig_liste_zahlen'),
    sb.from('ig_ordner').select('name'),
  ]);
  konto = k; zahlen = z.data || {}; ordnerListe = (o.data || []).map((x) => x.name);
  if (k?.id && k.id !== kontoWahl) { kontoWahl = k.id; try { localStorage.setItem('biyon.ia.konto', k.id); } catch { /* egal */ } }
  // Automationen ohne Konto (vor dem ersten Verbinden angelegt) zeigt jedes Konto, bis sie veröffentlicht sind
  liste = (a.data || []).filter((x) => !x.konto || !kontoWahl || x.konto === kontoWahl);
  if (ui.reiter === 'start') startLaden();
  if (ui.reiter === 'basis' && !profil) profilLaden();
  zeichne();
  // Bestimmte Beiträge zeigen in der Liste ihren Text statt der Nummer
  if (konto?.verbunden && aktive().some((x) => ausloeserVon(x).some((t) => t.source === 'comment' && t.media_id && t.media_id !== 'next'))) {
    ladeBeitraege().then(() => { if (ui.reiter === 'liste' && !ui.papierkorb) bereichNeu(); });
  }
  // Nach dem Neuladen der Seite war der Editor offen: wieder öffnen
  if (!editor && history.state?.iaEditor) { const x = liste.find((y) => y.id === history.state.iaEditor); if (x) oeffnen(x); }
}
function ladeBeitraege() {
  if (!beitraegeP) {
    beitraegeP = rufe('beitraege').then((r) => {
      const b = r.ok ? r.beitraege : [];
      b.forEach((m) => beitragName.set(m.id, `${(m.text || '').replace(/\s+/g, ' ').slice(0, 40) || m.art}${m.am ? ` · ${new Date(m.am).toLocaleDateString('de-DE')}` : ''}`));
      return b;
    });
  }
  return beitraegeP;
}

/* ---------- Gerüst ---------- */
function zeichne() {
  closePop();
  const nav = [['start', 'Übersicht', 'chart'], ['liste', 'Meine Automationen', 'board'], ['basis', 'Basis', 'spark']]
    .map(([k, l, ic]) => `<button type="button" data-reiter="${k}"${ui.reiter === k ? ' aria-current="page"' : ''}>${icon(ic)}${l}</button>`).join('');
  const inhalt = ui.reiter === 'start' ? startHtml() : ui.reiter === 'basis' ? basisHtml() : ui.papierkorb ? korbHtml() : listeHtml();
  box.innerHTML = `<div class="ia"><nav class="ia-nav" aria-label="Automationen">${nav}</nav><div class="ia-main">${kontoHtml()}${einrichtungHtml()}${inhalt}</div></div>`;
  if (ui.reiter === 'start') kurveVerbinden();
}
function kontoHtml() {
  const admin = zugang().admin;
  const konten = konto?.konten || [];
  const wahl = konten.length > 1
    ? `<select class="select" id="ia-konto" aria-label="Instagram-Konto wählen">${konten.map((x) => `<option value="${esc(x.id)}"${x.id === kontoWahl ? ' selected' : ''}>@${esc(x.name || x.id)}</option>`).join('')}</select>`
    : `<b>@${esc(konto?.name || 'instagram')}</b>`;
  if (konto?.verbunden) return `<p class="th-konto">${icon('check')}<span>Antwortet als</span>${wahl}${admin ? `<button type="button" class="btn ghost icon sm" data-ia="konto-menue" aria-label="Einstellungen für Instagram" aria-haspopup="menu">${icon('dots')}</button>` : ''}</p>`;
  const text = !konto?.eingerichtet
    ? 'Die Meta-App für Instagram ist noch nicht eingetragen. Solange laufen keine Automationen, ManyChat kann weiterlaufen.'
    : 'Instagram ist noch nicht verbunden. Solange laufen keine Automationen.';
  return `<div class="note th-verbinden">${icon('info')}<span>${text}</span>${admin ? `<button type="button" class="btn" data-ia="einrichtung">Einrichtung</button>${konto?.eingerichtet ? '<button type="button" class="btn primary" data-ia="verbinden">Mit Instagram verbinden</button>' : ''}` : ''}</div>`;
}
function einrichtungHtml() {
  if (!einrichtung) return '';
  const zeile = (l, v, id) => `<div class="ia-kopie"><span class="gp-l">${l}</span><code id="${id}">${esc(v)}</code><button type="button" class="btn ghost" data-kopie="${id}">Kopieren</button></div>`;
  return `<section class="panel ia-einr" aria-labelledby="ia-einr-h"><div class="panel-h"><h2 id="ia-einr-h">Einrichtung in der Meta-App</h2><span class="spacer"></span><button type="button" class="btn ghost icon" data-ia="einrichtung-zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="panel-b"><ol class="ia-schritte">
      <li>In der Meta-App unter <b>Anwendungsfälle → Instagram API → API setup with Unified login</b> eine Konfiguration erstellen und diese Adresse als Weiterleitungs-URL eintragen.</li>
      <li>Bei <b>Webhooks</b> diese Adresse und das Prüfwort eintragen, dann <b>comments</b>, <b>live_comments</b>, <b>messages</b>, <b>messaging_postbacks</b>, <b>messaging_seen</b> und <b>standby</b> abonnieren.</li>
      <li>In Supabase speichern: <b>IG_APP_ID</b> (App-ID aus App-Einstellungen → Allgemein), <b>IG_APP_SECRET</b> (App-Geheimcode) und <b>IG_CONFIG_ID</b> (Konfigurations-ID). Danach hier „Mit Instagram verbinden“.</li>
    </ol>
    ${zeile('Adresse', einrichtung.adresse, 'ia-adr')}${zeile('Prüfwort', einrichtung.pruefwort, 'ia-wort')}</div></section>`;
}

/* ---------- Meine Automationen (listTab) ---------- */
const alleOrdner = () => [...new Set(ordnerListe.concat(aktive().map((a) => a.ordner).filter(Boolean)))].sort((x, y) => x.localeCompare(y, 'de'));
const listenTitel = () => (ui.ordner ? `<button type="button" data-ia="ordner-zu">Meine Automationen</button> › ${esc(ui.ordner)}` : ui.q.trim() ? 'Suchergebnisse' : 'Meine Automationen');
function listeHtml() {
  const zustaende = [['live', 'Live'], ['off', 'Aus'], ['draft', 'Entwurf oder nicht veröffentlicht']];
  return `<div class="ia-h"><h2 id="ia-titel">${listenTitel()}</h2><div class="rechts">${livezahl()}<button type="button" class="btn primary" data-ia="neu">${icon('plus')}Neue Automation</button></div></div>
    <div class="ia-f" role="search"><div class="srch">${icon('search')}<input type="search" class="input" id="ia-q" value="${esc(ui.q)}" placeholder="Alle Automationen durchsuchen" aria-label="Alle Automationen durchsuchen"></div>
      <select class="select" id="ia-quelle" aria-label="Auslöser"><option value="">Jeder Auslöser</option>${Object.entries(QUELLE_KURZ).map(([k, l]) => `<option value="${k}"${ui.quelle === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <select class="select" id="ia-zustand" aria-label="Zustand"><option value="">Jeder Zustand</option>${zustaende.map(([k, l]) => `<option value="${k}"${ui.zustand === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    <div id="ia-bereich">${bereichHtml()}</div>`;
}
function bereichNeu() {
  const b = $('#ia-bereich', box);
  if (!b) return;
  closePop();
  b.innerHTML = bereichHtml();
  $('#ia-titel', box).innerHTML = listenTitel();
}
function bereichHtml() {
  const q = ui.q.trim().toLowerCase();
  // Die Suche geht über alle Ordner, sonst zeigt die Liste den offenen Ordner
  let l = aktive().filter((a) => (q ? `${nameVon(a)} ${ausloeserVon(a).map((t) => t.keyword || '').join(' ')}`.toLowerCase().includes(q) : (a.ordner || null) === ui.ordner));
  if (ui.quelle) l = l.filter((a) => ausloeserVon(a).some((t) => t.source === ui.quelle));
  if (ui.zustand === 'live') l = l.filter((a) => statusVon(a) === 'live');
  if (ui.zustand === 'off') l = l.filter((a) => statusVon(a) === 'off');
  if (ui.zustand === 'draft') l = l.filter((a) => statusVon(a) === 'draft' || a.entwurf);
  const zahl = (a) => zahlen[a.id] || { laeufe: 0, klicks: 0 };
  const wert = (a) => (ui.sort === 'name' ? nameVon(a).toLowerCase() : ui.sort === 'laeufe' ? zahl(a).laeufe : a.geaendert_am || a.erstellt_am || '');
  l.sort((a, b) => { const x = wert(a), y = wert(b), c = x < y ? -1 : x > y ? 1 : 0; return ui.abwaerts ? -c : c; });
  const zeilen = l.map((a) => zeileHtml(a, q)).join('');
  const anzahl = new Map();
  aktive().forEach((a) => { if (a.ordner) anzahl.set(a.ordner, (anzahl.get(a.ordner) || 0) + 1); });
  const kacheln = ui.ordner || q ? '' : `<div class="ia-fds">${alleOrdner().map((f) => `<div class="ia-fd"><button type="button" class="auf" data-ordner="${esc(f)}">${ORDNER}<span>${esc(f)}</span> <small>${anzahl.get(f) || 0}</small></button><button type="button" class="btn ghost icon sm" data-ordnermenue="${esc(f)}" aria-label="Menü für den Ordner ${esc(f)}" aria-haspopup="menu">${icon('dots')}</button></div>`).join('')}<button type="button" class="btn ia-fd-neu" data-ia="ordner-neu">${icon('plus')}Neuer Ordner</button></div>`;
  const korb = ui.ordner || q ? '' : `<div class="ia-tr"><button type="button" class="btn ghost sm" data-ia="korb">${KORB}Papierkorb</button></div>`;
  const sortKnopf = (k, l2, cls = '') => { const an = ui.sort === k; return `<button type="button" class="${[cls, an ? 'on' : ''].filter(Boolean).join(' ')}" data-sort="${k}">${l2}${an ? (ui.abwaerts ? ' ↓' : ' ↑') : ' ↕'}</button>`; };
  const leer = q || ui.quelle || ui.zustand ? 'Nichts gefunden.' : ui.ordner ? 'Dieser Ordner ist leer.' : 'Noch keine Automationen. Kommentar- und DM-Stichwörter, Story-Antworten und Erwähnungen fangen alle hier an.';
  const ziele = alleOrdner().map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join('');
  return `${kacheln}${korb}${zeilen ? `<div class="ia-cols"><span></span>${sortKnopf('name', 'Name')}<span></span>${sortKnopf('laeufe', 'Läufe', 'r')}<span class="r">Klickrate</span>${sortKnopf('geaendert', 'Geändert')}<span></span></div>${zeilen}` : `<div class="ia-empty">${leer}</div>`}
    <div class="ia-bulk" role="region" aria-label="Ausgewählte Automationen"><span>Ausgewählt:</span><select class="select" id="ia-bulk-ordner" aria-label="Ordner"><option value="">Verschieben nach …</option><option value="/">Oberste Ebene</option>${ziele}</select>
      <button type="button" class="btn ghost" data-ia="bulk-verschieben">Verschieben</button><button type="button" class="btn ghost-danger" data-ia="bulk-loeschen">In den Papierkorb</button></div>`;
}
// Zwei Zeilen auf einem Raster: die Automation, dann ihre Auslöser mit dem Schalter und den Zahlen je Auslöser
function zeileHtml(a, q) {
  const s = zahlen[a.id] || { laeufe: 0, klicks: 0, via: {} };
  const name = nameVon(a);
  const schalter = statusVon(a) === 'draft' ? '' : `<label class="toggle" title="${a.aktiv ? 'Live: zum Ausschalten tippen' : 'Aus: zum Einschalten tippen'}"><input type="checkbox" role="switch" data-aktiv="${a.id}"${a.aktiv ? ' checked' : ''} aria-label="${esc(name)} an oder aus"></label>`;
  const ausl = ausloeserVon(a).map((t, i, alle) => {
    const n = alle.length > 1 ? (s.via?.[t.id] || { laeufe: 0, klicks: 0 }) : s;
    const notiz = i ? '' : `${a.entwurf && a.veroeffentlicht_am ? ' · <i>nicht veröffentlichte Änderungen</i>' : ''}${q && a.ordner ? ` · in ${esc(a.ordner)}` : ''}`;
    return `<span class="sp"></span><div class="trg">${icon('instagram', 'i ig-i')}${ausloeserZeile(t)}${notiz}</div><div class="sw">${i ? '' : schalter}</div><div class="sub">${nf.format(n.laeufe)}</div><div class="sub">${prozent(n.klicks, n.laeufe)}</div><span class="sp"></span><span class="sp"></span>`;
  }).join('');
  return `<article class="ia-row" data-id="${a.id}"><span class="cb"><input type="checkbox" data-wahl="${a.id}" aria-label="${esc(name)} auswählen"></span>
    <div class="nmc"><button type="button" class="nm" data-oeffnen="${a.id}">${abzeichen(a)}<span>${esc(name)}</span></button></div><span class="sp"></span>
    <div class="ia-num runs">${nf.format(s.laeufe)}</div><div class="ia-num ctr">${prozent(s.klicks, s.laeufe)}</div><div class="mod">${vor(a.geaendert_am || a.erstellt_am)}</div>
    <button type="button" class="btn ghost icon sm ia-m" data-menue="${a.id}" aria-label="Mehr zu ${esc(name)}" aria-haspopup="menu">${icon('dots')}</button>${ausl}</article>`;
}

/* ---------- Papierkorb (trashTab) ---------- */
function korbHtml() {
  const l = liste.filter((a) => a.geloescht_am).sort((a, b) => b.geloescht_am.localeCompare(a.geloescht_am));
  const zeilen = l.map((a) => `<article class="ia-row"><span class="cb"></span><div class="nmc"><span class="nm">${abzeichen(a)}<span>${esc(nameVon(a))}</span></span></div>
    <span class="sp"></span><span class="sp"></span><span class="sp"></span><div class="mod">gelöscht ${vor(a.geloescht_am)}</div><button type="button" class="btn ghost icon sm ia-m" data-korbmenue="${a.id}" aria-label="Mehr zu ${esc(nameVon(a))}" aria-haspopup="menu">${icon('dots')}</button>
    <span class="sp"></span><div class="trg">${icon('instagram', 'i ig-i')}${ausloeserZeile(ausloeserVon(a)[0])}</div></article>`).join('');
  return `<div class="ia-h"><h2><button type="button" data-ia="korb-zu">Meine Automationen</button> › Papierkorb</h2></div>${zeilen || '<div class="ia-empty">Der Papierkorb ist leer.</div>'}`;
}

/* ---------- Basis (basicTab) ---------- */
function basisHtml() {
  const vonQuelle = (q) => aktive().filter((a) => ablaufVon(a).trigger?.source === q).sort((x, y) => Number(statusVon(y) === 'live') - Number(statusVon(x) === 'live'))[0];
  const knopf = (a, v) => (a
    ? `<span class="rechts">${abzeichen(a)}<button type="button" class="btn sm" data-oeffnen="${a.id}">Bearbeiten</button></span>`
    : `<button type="button" class="btn sm" data-vorlage="${v}">Einrichten</button>`);
  const reihe = (titel, text, rechts) => `<div class="row"><div><b>${titel}</b><p>${text}</p></div>${rechts}</div>`;
  const erste = (s, trenner) => s.split('\n').map((l) => l.split(trenner)[0].trim()).filter(Boolean).join(' · ');
  const prof = (art, leer, trenner) => {
    if (!profil) return [leer, '<span class="rechts"><span class="sk" style="width:84px;height:28px;display:block">.</span></span>'];
    const s = profil[art] || '';
    return [s ? esc(erste(s, trenner)) : leer, s ? `<span class="rechts"><span class="st-b live">Live</span><button type="button" class="btn sm" data-profil="${art}">Bearbeiten</button></span>` : `<button type="button" class="btn sm" data-profil="${art}">Einrichten</button>`];
  };
  const [eisText, eisKnopf] = prof('eisbrecher', 'Bis zu 4 Fragen im leeren Chat. Am Computer nicht zu sehen.', /\s*>\s*/);
  const [menText, menKnopf] = prof('menue', 'Links und Abkürzungen, die man jederzeit öffnen kann.', /\s*[>|]\s*/);
  return `<div class="ia-h"><h2>Basis</h2></div><div class="ia-card ia-basic">
    ${reihe('Willkommensnachricht: der erste Eindruck in einem ganz neuen Gespräch', 'Geht sofort raus, wenn dir jemand zum ersten Mal schreibt und kein Stichwort passt.', knopf(vonQuelle('welcome'), 'welcome'))}
    ${reihe('Gesprächsstarter: Fragen, die man vor der ersten DM antippen kann', eisText, eisKnopf)}
    ${reihe('Hauptmenü: der Menüknopf in jedem Chat', menText, menKnopf)}
    ${reihe('Antwort auf Story-Erwähnung: bedank dich bei allen, die dich in ihrer Story erwähnen', 'Sag Danke oder starte einen Ablauf, wenn dich jemand markiert.', knopf(vonQuelle('mention'), 'mention'))}
    ${reihe('Neue Follower begrüßen', 'Instagram meldet neue Follower nicht über die Schnittstelle, deshalb lässt sich das hier nicht bauen.', '<span class="st-b off">Nicht möglich</span>')}
  </div>`;
}
async function profilLaden() {
  const r = await rufe('profil');
  profil = r.ok ? { eisbrecher: r.eisbrecher || '', menue: r.menue || '' } : { eisbrecher: '', menue: '' };
  if (ui.reiter === 'basis') zeichne();
}

/* ---------- Übersicht (home.ts) ---------- */
const tagZeit = (d) => `${d} 00:00:00 Europe/Berlin`;
async function startLaden() {
  const heute = today(), n = ui.bereich;
  let vonTag, frueher = null;
  if (n === 'alle') { const erst = liste.map((a) => a.erstellt_am).filter(Boolean).sort()[0]; vonTag = erst ? berlinDay(erst) : addDays(heute, -29); }
  else { vonTag = addDays(heute, -(n - 1)); frueher = addDays(vonTag, -n); }
  const bis = tagZeit(addDays(heute, 1));
  const [j, v] = await Promise.all([
    sb.rpc('ig_statistik_start', { von: tagZeit(vonTag), bis, p_konto: kontoWahl }),
    frueher ? sb.rpc('ig_statistik_start', { von: tagZeit(frueher), bis: tagZeit(vonTag), p_konto: kontoWahl }) : Promise.resolve({ data: null }),
  ]);
  if (n !== ui.bereich) return; // inzwischen anderer Zeitraum gewählt
  start = { jetzt: j.data, vorher: v.data, tage: n, fehler: j.error ? j.error.message : (!j.data ? 'leer' : null) };
  if (ui.reiter === 'start') zeichne();
}
const BEREICHE = [[7, '7 Tage'], [30, '30 Tage'], [90, '90 Tage'], ['alle', 'Gesamt']];
const rate = (a, b) => (b ? (100 * a) / b : null);
// „+12 %“ in der Farbe der Richtung, verglichen mit genauso vielen Tagen davor. Raten vergleichen in Prozentpunkten.
function delta(jetzt, vorher, art) {
  if (start.tage === 'alle' || vorher === undefined) return '<small>Gesamt</small>';
  if (jetzt === null || vorher === null) return '<small>Keine früheren Zahlen</small>';
  if (art === 'zahl' && !vorher) return jetzt ? `<small class="up">${AUF}von 0 gestiegen</small>` : '<small>Keine Änderung</small>';
  const d = art === 'pkt' ? Math.round((jetzt - vorher) * 10) / 10 : Math.round((100 * (jetzt - vorher)) / vorher);
  if (!d) return '<small>Keine Änderung</small>';
  return `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? AUF : AB}${d > 0 ? '+' : '−'}${nf1.format(Math.abs(d))}${art === 'pkt' ? ' Pkt.' : ' %'}</small>`;
}
function balken(label, zahl, anteil, notiz = '', leise = false) {
  const breite = anteil === null ? 0 : Math.max(zahl > 0 ? 1 : 0, Math.min(100, Math.round(anteil * 1000) / 10));
  return `<div class="ia-bar${leise ? ' leise' : ''}"><div class="kopf"><span>${esc(label)}${notiz ? ` <small>${esc(notiz)}</small>` : ''}</span><span><b>${nf.format(zahl)}</b><small>${anteil === null ? '' : pz(anteil * 100)}</small></span></div><div class="spur"><i style="width:${breite}%"></i></div></div>`;
}
function startHtml() {
  const kopf = `<div class="ia-h ia-h-start"><h2>Übersicht</h2><div class="rechts"><div class="seg" role="group" aria-label="Zeitraum">${BEREICHE.map(([k, l]) => `<button type="button" data-bereich="${k}" aria-pressed="${String(ui.bereich) === String(k)}">${l}</button>`).join('')}</div></div></div>`;
  if (!start) return `${kopf}<div class="ia-stats">${'<div class="ia-stat"><span class="sk" style="height:56px;display:block">.</span></div>'.repeat(6)}</div>`;
  if (start.fehler) return `${kopf}<div class="ia-empty">Die Zahlen ließen sich nicht laden. Bitte die Seite neu laden.</div>`;
  const J = start.jetzt, V = start.vorher || undefined;
  const kachel = (name, wert, unter) => `<div class="ia-stat"><div class="lbl">${name}</div><b>${wert}</b>${unter}</div>`;
  const antw = rate(J.geantwortet, J.erreicht), klick = rate(J.getippt, J.erreicht);
  const kacheln = [
    kachel('Empfangene Nachrichten', nf.format(J.empfangen), delta(J.empfangen, V?.empfangen, 'zahl')),
    kachel('Personen, die geschrieben haben', nf.format(J.personen), delta(J.personen, V?.personen, 'zahl')),
    kachel('Neue Kontakte', nf.format(J.neue_kontakte), delta(J.neue_kontakte, V?.neue_kontakte, 'zahl')),
    kachel('Mit Automationen erreicht', nf.format(J.erreicht), delta(J.erreicht, V?.erreicht, 'zahl')),
    kachel('Antwortrate', pz(antw), delta(antw, V ? rate(V.geantwortet, V.erreicht) : undefined, 'pkt')),
    kachel('Klickrate', pz(klick), delta(klick, V ? rate(V.getippt, V.erreicht) : undefined, 'pkt')),
  ].join('');
  const kv = kurveDaten(J.tage || []);
  const anteil = (n) => (J.erreicht ? n / J.erreicht : null);
  const trichter = J.erreicht ? [
    balken('Haben eine Automations-DM bekommen', J.erreicht, 1),
    balken('Haben sie geöffnet', J.geoeffnet, anteil(J.geoeffnet), 'mindestens'),
    balken('Haben einen Knopf getippt', J.getippt, anteil(J.getippt)),
    // Nur Links zum Antippen laufen über die eigene Weiterleitung; ein Link im Text lässt sich nicht zählen
    J.mit_link ? balken('Haben auf den Link getippt', J.link_geklickt, J.link_geklickt / J.mit_link, `von ${nf.format(J.mit_link)}, die einen Link bekommen haben`) : '',
    balken('Haben geantwortet', J.geantwortet, anteil(J.geantwortet)),
    J.mit_link ? '' : '<p class="ia-fuss">Link-Klicks fehlen hier, weil noch keine Nachricht einen Link zum Antippen hatte. Ein Link, der nur im Text steht, lässt sich nicht zählen.</p>',
  ].join('') : '<p class="ia-none">In diesem Zeitraum ging keine Automations-DM raus.</p>';
  const nachId = new Map(liste.map((a) => [a.id, a]));
  const top = (J.top || []).map((r) => {
    const a = nachId.get(r.id);
    const t = a ? ablaufVon(a).trigger || {} : {};
    const zustand = !a ? 'Gelöscht' : a.geloescht_am ? 'Im Papierkorb' : { live: 'Live', off: 'Aus', draft: 'Entwurf' }[statusVon(a)];
    const unter = [QUELLE_KURZ[t.source] || '', t.keyword && t.keyword !== '*' && t.source !== 'none' ? esc(t.keyword) : '', zustand].filter(Boolean).join(' · ');
    return `<tr><td>${a && !a.geloescht_am ? `<button type="button" data-oeffnen="${a.id}">${esc(nameVon(a))}</button>` : `<b>${esc(a ? nameVon(a) : 'Automation')}</b>`}<small>${unter}</small></td>
      <td class="r">${nf.format(r.personen)}</td><td class="r breit">${prozent(r.geoeffnet, r.personen)}</td><td class="r breit">${nf.format(r.getippt)}</td><td class="r">${prozent(r.getippt, r.personen)}</td></tr>`;
  }).join('');
  const tabelle = top ? `<table class="ia-tbl"><thead><tr><th>Automation</th><th class="r">Personen</th><th class="r breit">Geöffnet</th><th class="r breit">Geklickt</th><th class="r">Klickrate</th></tr></thead><tbody>${top}</tbody></table>`
    : '<p class="ia-none">In diesem Zeitraum lief nichts. Sobald eine Automation ihre erste DM schickt, steht sie hier, sortiert nach erreichten Personen.</p>';
  const START_NAME = { comment: 'Kommentar-Stichwort', dm: 'DM-Stichwort', story: 'Story-Antwort', mention: 'Story-Erwähnung', welcome: 'Willkommensnachricht', none: 'Von einer anderen Automation oder einem Knopf gestartet', knopf: 'Von einer anderen Automation oder einem Knopf gestartet' };
  const starts = Object.entries(J.ausloeser || {}).sort((a, b) => b[1] - a[1]);
  const summe = starts.reduce((s, [, n]) => s + n, 0);
  const startZeilen = starts.map(([q, n]) => balken(START_NAME[q] || q, n, summe ? n / summe : null, '', true)).join('');
  const k = J.kommentare || {};
  const kommentare = k.gelesen ? `<p class="ia-fuss">${nf.format(k.gelesen)} Kommentare gelesen · ${nf.format(k.gesendet || 0)} bekamen eine DM${k.wartet ? ` · ${nf.format(k.wartet)} warten aufs Senden` : ''}${k.fehler ? ` · ${nf.format(k.fehler)} fehlgeschlagen` : ''}</p>` : '';
  const einheit = kv.woche ? 'Woche' : 'Tag';
  return `${kopf}<p class="ia-meta"><span><b>${nf.format(J.kontakte)}</b> Kontakte</span><span><b>${nf.format(J.live)}</b> ${J.live === 1 ? 'Automation' : 'Automationen'} live</span><span><b>${nf.format(J.offen)}</b> Gespräche offen für Antworten</span>${start.tage !== 'alle' ? `<span class="cmp">Pfeile vergleichen mit den ${start.tage} Tagen davor</span>` : ''}</p>
    <div class="ia-stats">${kacheln}</div>
    <div class="ia-cols2"><div class="ia-card"><div class="ph"><div><h3>Nachrichten pro ${einheit}</h3></div>
      <div class="ia-lgd"><span><i style="background:var(--pri)"></i>Empfangen<b>${nf.format(J.empfangen)}</b></span><span><i style="background:var(--series2)"></i>Gesendet<b>${nf.format(kv.gesendet)}</b></span></div></div>${kv.html}</div>
    <div class="ia-card"><div class="ph"><div><h3>Was Leute mit deinen Automations-DMs gemacht haben</h3><p>Anteil an allen, die eine bekommen haben.</p></div></div>${trichter}</div></div>
    <div class="ia-cols2"><div class="ia-card"><div class="ph"><div><h3>Top-Automationen</h3></div><button type="button" data-reiter="liste">Alle Automationen</button></div>${tabelle}</div>
    <div class="ia-card"><div class="ph"><div><h3>Was sie gestartet hat</h3><p>Läufe nach Auslöser.</p></div></div>${startZeilen || '<p class="ia-none">In diesem Zeitraum keine Läufe.</p>'}${kommentare}</div></div>`;
}

// Liniendiagramm wie fewchat charts.ts: ein SVG, das sich auf die Breite dehnt (Linien bleiben 2 px), Achsen als HTML
let kurve = null;
function schritt(max, teile = 4) {
  const roh = Math.max(1, max / teile), p = 10 ** Math.floor(Math.log10(roh));
  return ([1, 2, 2.5, 5, 10].find((x) => x * p >= roh && Number.isInteger(x * p)) || 10) * p;
}
const kurz = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${nf1.format(Math.round(n / 100) / 10)}k` : String(n));
const tagName = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function kurveDaten(tage) {
  let p = tage.map((t) => ({ l: tagName(t.tag), rein: t.rein, raus: t.raus }));
  const woche = p.length > 120; // langer Zeitraum: ein Punkt je Woche
  if (woche) {
    const w = [];
    for (let i = 0; i < p.length; i += 7) { const g = p.slice(i, i + 7); w.push({ l: `Woche ab ${g[0].l}`, rein: g.reduce((s, x) => s + x.rein, 0), raus: g.reduce((s, x) => s + x.raus, 0) }); }
    p = w;
  }
  const n = p.length, spitze = Math.max(0, ...p.map((x) => Math.max(x.rein, x.raus))), st = schritt(spitze), oben = st * 4;
  const x = (i) => (n > 1 ? (i / (n - 1)) * 1000 : 500), y = (v) => 100 - (v / oben) * 100;
  const r2 = (v) => Math.round(v * 100) / 100;
  const linie = (k, farbe, fuellen) => {
    const pts = p.map((q, i) => `${r2(x(i))},${r2(y(q[k]))}`);
    if (n === 1) { pts.unshift(`0,${r2(y(p[0][k]))}`); pts.push(`1000,${r2(y(p[0][k]))}`); }
    const l = `<polyline points="${pts.join(' ')}" fill="none" stroke="${farbe}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    return fuellen ? `<polygon points="0,100 ${pts.join(' ')} 1000,100" fill="${farbe}" opacity=".1"/>${l}` : l;
  };
  const gitter = [0, 1, 2, 3, 4].map((i) => `<line class="gr" x1="0" x2="1000" y1="${i * 25}" y2="${i * 25}" vector-effect="non-scaling-stroke"/>`).join('');
  const yAchse = [0, 1, 2, 3, 4].map((i) => `<span>${kurz(oben - i * st)}</span>`).join('');
  const will = Math.min(n, 7);
  const xs = will > 1 ? Array.from({ length: will }, (_, k) => p[Math.round((k * (n - 1)) / (will - 1))].l) : p.map((q) => q.l);
  kurve = { p, n };
  const gesendet = p.reduce((s, q) => s + q.raus, 0);
  const html = `<div class="ia-chart"><div class="ia-lc-y" aria-hidden="true">${yAchse}</div>
    <div class="ia-lc-plot"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="Nachrichten pro ${woche ? 'Woche' : 'Tag'}: ${nf.format(p.reduce((s, q) => s + q.rein, 0))} empfangen, ${nf.format(gesendet)} gesendet">${gitter}${spitze > 0 ? linie('rein', 'var(--pri)', true) + linie('raus', 'var(--series2)', false) : ''}</svg>
    ${spitze > 0 ? '' : '<div class="ia-lc-none">In diesem Zeitraum noch keine Nachrichten. Sie erscheinen hier, sobald dir jemand schreibt.</div>'}<div class="ia-lc-guide" hidden></div><div class="ia-lc-tip" hidden></div></div>
    <div class="ia-lc-x" aria-hidden="true">${xs.map((l) => `<span>${esc(l)}</span>`).join('')}</div></div>`;
  return { html, woche, gesendet };
}
// Zeigen beim Darüberfahren oder Antippen: eine Linie und alle Werte für den Tag
function kurveVerbinden() {
  const plot = $('.ia-lc-plot', box);
  if (!plot || !kurve || !kurve.n || $('.ia-lc-none', plot)) return;
  const fuehrung = $('.ia-lc-guide', plot), tip = $('.ia-lc-tip', plot);
  const zeigen = (e) => {
    const r = plot.getBoundingClientRect(), n = kurve.n;
    const x = Math.min(Math.max(e.clientX - r.left, 0), r.width), i = n > 1 ? Math.round((x / r.width) * (n - 1)) : 0, px = n > 1 ? (i / (n - 1)) * r.width : r.width / 2;
    const q = kurve.p[i];
    fuehrung.hidden = tip.hidden = false;
    fuehrung.style.left = `${px}px`;
    tip.innerHTML = `<b>${esc(q.l)}</b><span><i style="background:var(--pri)"></i>Empfangen<em>${nf.format(q.rein)}</em></span><span><i style="background:var(--series2)"></i>Gesendet<em>${nf.format(q.raus)}</em></span>`;
    const halb = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(px, halb), r.width - halb)}px`;
  };
  plot.addEventListener('pointermove', zeigen);
  plot.addEventListener('pointerdown', zeigen);
  plot.addEventListener('pointerleave', () => { fuehrung.hidden = tip.hidden = true; });
}

/* ---------- Editor öffnen und schließen (Zurück-Taste schließt ihn) ---------- */
async function oeffnen(zeile) {
  if (!zeile || editor || oeffnet) return;
  oeffnet = true;
  if (history.state?.iaEditor !== zeile.id) history.pushState({ ...(history.state || {}), iaEditor: zeile.id }, '');
  try {
    editor = await oeffneEditor({ sb, rufe, zeile, alle: liste, konto, toast, beitraege: ladeBeitraege, schliessen: geschlossen, wiederOeffnen });
  } catch (e) {
    toast('Der Editor ließ sich nicht öffnen. Bitte noch einmal versuchen.');
    if (history.state?.iaEditor) history.back();
  } finally { oeffnet = false; }
}
function geschlossen() {
  editor = null;
  if (history.state?.iaEditor) history.back();
  loadAutomationen();
}
async function wiederOeffnen(id) {
  editor = null;
  const { data } = await sb.from('ig_automationen').select('*').eq('id', id).single();
  if (!data) { geschlossen(); return; }
  liste = liste.map((a) => (a.id === id ? data : a));
  oeffnen(data);
}

/* ---------- Klicks ---------- */
const jetzt = () => new Date().toISOString();
const finde = (id) => liste.find((a) => a.id === id);
async function klick(e) {
  const b = e.target.closest('button, [data-kopie]');
  // Ein Klick irgendwo auf eine Zeile öffnet den Editor (nicht auf Knöpfen, Schaltern oder dem Auswahlkästchen)
  if (!b) {
    const zeile = e.target.closest('.ia-row[data-id]');
    if (zeile && box.contains(zeile) && !e.target.closest('input, label, a, .cb') && !getSelection().toString()) oeffnen(finde(zeile.dataset.id));
    return;
  }
  if (!box.contains(b)) return;
  const d = b.dataset;
  if (d.kopie) { await navigator.clipboard.writeText($(`#${d.kopie}`).textContent).catch(() => {}); toast('Kopiert'); return; }
  if (d.reiter) {
    ui.reiter = d.reiter; ui.papierkorb = false;
    try { sessionStorage.setItem('biyon.ia.reiter', ui.reiter); } catch { /* egal */ }
    if (ui.reiter === 'start') { start = null; startLaden(); }
    if (ui.reiter === 'basis' && !profil) profilLaden();
    zeichne(); return;
  }
  if (d.oeffnen) { oeffnen(finde(d.oeffnen)); return; }
  if (d.ordner) { ui.ordner = d.ordner; zeichne(); return; }
  if (d.sort) { if (ui.sort === d.sort) ui.abwaerts = !ui.abwaerts; else { ui.sort = d.sort; ui.abwaerts = d.sort !== 'name'; } bereichNeu(); return; }
  if (d.bereich) { ui.bereich = d.bereich === 'alle' ? 'alle' : Number(d.bereich); start = null; zeichne(); startLaden(); return; }
  if (d.vorlage) { anlegen(d.vorlage); return; }
  if (d.profil) { profilDialog(d.profil); return; }
  if (d.menue) { zeilenMenue(b, finde(d.menue)); return; }
  if (d.ordnermenue) { ordnerMenue(b, d.ordnermenue); return; }
  if (d.korbmenue) { korbMenue(b, finde(d.korbmenue)); return; }
  const was = d.ia;
  if (!was) return;
  if (was === 'neu') neuDialog();
  else if (was === 'ordner-zu') { ui.ordner = null; zeichne(); }
  else if (was === 'korb') { ui.papierkorb = true; zeichne(); }
  else if (was === 'korb-zu') { ui.papierkorb = false; zeichne(); }
  else if (was === 'ordner-neu') { const n = (prompt('Name des Ordners') || '').trim(); if (n) { await ordnerAnlegen(n); zeichne(); } }
  else if (was === 'bulk-verschieben' || was === 'bulk-loeschen') sammelAktion(was);
  else if (was === 'konto-menue') kontoMenue(b);
  else if (was === 'einrichtung') einrichtungZeigen(b);
  else if (was === 'einrichtung-zu') { einrichtung = null; zeichne(); }
  else if (was === 'verbinden') { b.disabled = true; const r = await rufe('verbinden'); if (r.ok) location.href = r.url; else { b.disabled = false; toast(r.reason); } }
}
async function einrichtungZeigen(b) {
  if (b) b.disabled = true;
  const r = await rufe('einrichtung');
  if (b) b.disabled = false;
  if (!r.ok) { toast(r.reason); return; }
  einrichtung = r; zeichne();
}
function kontoMenue(anker) {
  const name = `@${konto?.name || 'instagram'}`;
  popover(anker, menueHtml([punkt('weiteres', 'Weiteres Konto verbinden'), punkt('einrichtung', 'Einrichtung in der Meta-App'), punkt('trennen', `${name} trennen`, true)]), async (v) => {
    if (!v) return;
    closePop();
    if (v === 'einrichtung') { einrichtungZeigen(); return; }
    if (v === 'weiteres') { const r = await rufe('verbinden'); if (r.ok) location.href = r.url; else toast(r.reason); return; }
    if (!confirm(`${name} trennen? Seine Automationen werden ausgeschaltet.`)) return;
    const r = await rufe('trennen');
    if (r.ok) { kontoWahl = null; try { localStorage.removeItem('biyon.ia.konto'); } catch { /* egal */ } }
    toast(r.ok ? `${name} getrennt. Seine Automationen sind aus.` : r.reason); loadAutomationen();
  });
}
function aenderung(e) {
  const t = e.target;
  if (t.id === 'ia-konto') {
    kontoWahl = t.value;
    try { localStorage.setItem('biyon.ia.konto', kontoWahl); } catch { /* egal */ }
    profil = null; start = null; beitraegeP = null; beitragName.clear(); ui.ordner = null;
    loadAutomationen();
    return;
  }
  if (t.id === 'ia-quelle') { ui.quelle = t.value; bereichNeu(); return; }
  if (t.id === 'ia-zustand') { ui.zustand = t.value; bereichNeu(); return; }
  if (t.dataset.aktiv) schalten(t);
}
async function schalten(c) {
  const a = finde(c.dataset.aktiv);
  if (!a) return;
  if (c.checked && !konto?.verbunden) { c.checked = false; toast('Erst Instagram verbinden, dann einschalten.'); return; }
  const alt = a.aktiv;
  a.aktiv = c.checked;
  bereichNeu();
  const { error } = await sb.from('ig_automationen').update({ aktiv: a.aktiv, geaendert_am: jetzt() }).eq('id', a.id);
  if (error) { a.aktiv = alt; bereichNeu(); toast('Speichern ging nicht. Bitte noch einmal versuchen.'); return; }
  toast(a.aktiv ? `„${nameVon(a)}“ ist live` : `„${nameVon(a)}“ ist aus`);
}

/* ---------- Menüs je Zeile, je Ordner, im Papierkorb ---------- */
const menueHtml = (punkte) => `<div role="menu">${punkte.join('')}</div>`;
const punkt = (v, l, dz = false) => `<button type="button" class="opt${dz ? ' danger' : ''}" role="menuitem" data-v="${esc(v)}">${l}</button>`;
function zeilenMenue(anker, a) {
  if (!a) return;
  const ziele = alleOrdner().filter((f) => f !== a.ordner).map((f) => punkt(`ordner:${f}`, esc(f)));
  popover(anker, menueHtml([
    punkt('bearbeiten', 'Bearbeiten'), punkt('umbenennen', 'Umbenennen'), punkt('duplizieren', 'Duplizieren'), '<hr><h4>In Ordner verschieben</h4>',
    a.ordner ? punkt('ordner:/', 'Oberste Ebene') : '', ...ziele, punkt('ordner:+', '+ Neuer Ordner …'), '<hr>', punkt('korb', 'In den Papierkorb', true),
  ]), async (v) => {
    if (!v) return;
    closePop();
    if (v === 'bearbeiten') { oeffnen(a); return; }
    if (v === 'umbenennen') {
      const n = (prompt('Automation umbenennen', nameVon(a)) || '').trim();
      if (!n || n === a.name) return;
      const { error } = await sb.from('ig_automationen').update({ name: n.slice(0, 80), geaendert_am: jetzt() }).eq('id', a.id);
      if (error) toast('Umbenennen ging nicht.'); else { a.name = n.slice(0, 80); bereichNeu(); }
    } else if (v === 'duplizieren') {
      const { error } = await sb.from('ig_automationen').insert({ name: `${nameVon(a)} (Kopie)`.slice(0, 80), entwurf: a.entwurf || a.ablauf, aktiv: false, ordner: a.ordner, konto: a.konto || kontoWahl, erstellt_von: zugang().email });
      if (error) toast('Duplizieren ging nicht.'); else { toast('Kopie angelegt, als Entwurf'); loadAutomationen(); }
    } else if (v.startsWith('ordner:')) {
      let ziel = v.slice(7);
      if (ziel === '+') { ziel = (prompt('Name des neuen Ordners') || '').trim(); if (!ziel) return; await ordnerAnlegen(ziel); }
      const neu = ziel === '/' ? null : ziel;
      const { error } = await sb.from('ig_automationen').update({ ordner: neu }).eq('id', a.id);
      if (error) toast('Verschieben ging nicht.'); else { a.ordner = neu; toast(neu ? `In „${neu}“ verschoben` : 'Auf die oberste Ebene verschoben'); zeichne(); }
    } else if (v === 'korb') {
      if (!confirm(`„${nameVon(a)}“ in den Papierkorb legen? Sie läuft dann nicht mehr.`)) return;
      inPapierkorb([a]);
    }
  });
}
async function inPapierkorb(l) {
  const ids = l.map((a) => a.id), vorher = new Map(l.map((a) => [a.id, a.aktiv]));
  const { error } = await sb.from('ig_automationen').update({ geloescht_am: jetzt(), aktiv: false }).in('id', ids);
  if (error) { toast('Das ging nicht. Bitte noch einmal versuchen.'); return; }
  const zurueck = async () => {
    for (const id of ids) await sb.from('ig_automationen').update({ geloescht_am: null, aktiv: vorher.get(id) }).eq('id', id);
    loadAutomationen();
  };
  toast(l.length === 1 ? `„${nameVon(l[0])}“ liegt im Papierkorb` : `${l.length} Automationen liegen im Papierkorb`, { label: 'Rückgängig', run: zurueck });
  loadAutomationen();
}
async function ordnerAnlegen(n) {
  const name = n.slice(0, 60);
  if (!ordnerListe.includes(name)) {
    const { error } = await sb.from('ig_ordner').insert({ name });
    if (!error) ordnerListe.push(name);
  }
  return name;
}
function ordnerMenue(anker, f) {
  popover(anker, menueHtml([punkt('umbenennen', 'Umbenennen'), punkt('loeschen', 'Ordner löschen', true)]), async (v) => {
    if (!v) return;
    closePop();
    if (v === 'umbenennen') {
      const n = (prompt('Ordner umbenennen', f) || '').trim().slice(0, 60);
      if (!n || n === f) return;
      if (ordnerListe.includes(f)) await sb.from('ig_ordner').update({ name: n }).eq('name', f);
      else await sb.from('ig_ordner').insert({ name: n });
      await sb.from('ig_automationen').update({ ordner: n }).eq('ordner', f);
      if (ui.ordner === f) ui.ordner = n;
    } else {
      if (!confirm(`Den Ordner „${f}“ löschen? Seine Automationen kommen auf die oberste Ebene.`)) return;
      await sb.from('ig_automationen').update({ ordner: null }).eq('ordner', f);
      await sb.from('ig_ordner').delete().eq('name', f);
      if (ui.ordner === f) ui.ordner = null;
    }
    loadAutomationen();
  });
}
function korbMenue(anker, a) {
  if (!a) return;
  popover(anker, menueHtml([punkt('zurueck', 'Wiederherstellen'), punkt('weg', 'Endgültig löschen', true)]), async (v) => {
    if (!v) return;
    closePop();
    if (v === 'zurueck') {
      const { error } = await sb.from('ig_automationen').update({ geloescht_am: null }).eq('id', a.id);
      toast(error ? 'Wiederherstellen ging nicht.' : `„${nameVon(a)}“ ist wieder da, ausgeschaltet`);
    } else {
      if (!confirm(`„${nameVon(a)}“ endgültig löschen? Das lässt sich nicht rückgängig machen, auch ihre Zahlen gehen verloren.`)) return;
      const { error } = await sb.from('ig_automationen').delete().eq('id', a.id);
      toast(error ? 'Löschen ging nicht.' : 'Endgültig gelöscht');
    }
    loadAutomationen();
  });
}
async function sammelAktion(was) {
  const l = $$('input[data-wahl]:checked', box).map((c) => finde(c.dataset.wahl)).filter(Boolean);
  if (!l.length) return;
  if (was === 'bulk-loeschen') {
    if (!confirm(`${l.length === 1 ? 'Die ausgewählte Automation' : `Die ${l.length} ausgewählten Automationen`} in den Papierkorb legen?`)) return;
    inPapierkorb(l); return;
  }
  const v = $('#ia-bulk-ordner', box).value;
  if (!v) { toast('Bitte zuerst einen Ordner wählen.'); return; }
  const neu = v === '/' ? null : v;
  const { error } = await sb.from('ig_automationen').update({ ordner: neu }).in('id', l.map((a) => a.id));
  if (error) { toast('Verschieben ging nicht.'); return; }
  toast(`${l.length === 1 ? 'Eine Automation' : `${l.length} Automationen`} verschoben`);
  loadAutomationen();
}

/* ---------- Dialoge: Neue Automation, Gesprächsstarter, Hauptmenü ---------- */
let dialogArt = null;
function neuDialog() {
  dialogArt = 'neu';
  const karten = Object.entries(VORLAGEN).filter(([k]) => k !== 'mention')
    .map(([k, v]) => `<button type="button" data-vorlage="${k}"><span class="em" aria-hidden="true">${v.em}</span>${k === 'blank' ? 'Von vorn anfangen' : esc(v.name)}<small>${esc(v.text)}</small></button>`).join('');
  dlg.innerHTML = `<div class="hd"><h2 id="ia-dlg-h">Neue Automation</h2><button type="button" class="btn ghost icon" data-x="zu" aria-label="Schließen">${icon('close')}</button></div><div class="ia-tpl">${karten}</div>`;
  dlg.showModal();
}
async function anlegen(k) {
  const v = VORLAGEN[k] || VORLAGEN.blank;
  const { data, error } = await sb.from('ig_automationen').insert({ name: v.name, entwurf: v.ablauf(), aktiv: false, ordner: ui.ordner, konto: kontoWahl, erstellt_von: zugang().email }).select().single();
  if (error || !data) { toast('Anlegen ging nicht. Bitte noch einmal versuchen.'); return; }
  liste.unshift(data);
  if (dlg.open) dlg.close();
  oeffnen(data);
}
const PROFIL = {
  eisbrecher: { titel: 'Gesprächsstarter', text: 'Bis zu 4 Fragen, eine pro Zeile. Sie stehen im leeren Chat, bevor jemand dir schreibt, nur in der Instagram-App. Mit „Frage > Name einer Automation“ startet das Antippen diese Automation. Leer speichern nimmt sie wieder weg.', platz: 'Wo finde ich dein neues Buch? > Buch\nWann bist du auf Tour? > Tour' },
  menue: { titel: 'Hauptmenü', text: 'Bis zu 5 Einträge, einer pro Zeile. „Titel | https://…“ öffnet einen Link, „Titel > Name einer Automation“ startet sie. Leer speichern nimmt das Menü wieder weg.', platz: 'Mein neues Buch | https://biyon.de\nTourdaten > Tour' },
};
function profilDialog(art) {
  if (!konto?.verbunden) { toast('Erst Instagram verbinden, dann einrichten.'); return; }
  dialogArt = art;
  const p = PROFIL[art];
  dlg.innerHTML = `<form novalidate><div class="hd"><h2 id="ia-dlg-h">${p.titel}</h2><button type="button" class="btn ghost icon" data-x="zu" aria-label="Schließen">${icon('close')}</button></div>
    <div class="bd"><p>${p.text}</p><label class="sr" for="ia-zeilen">${p.titel}</label><textarea class="input" id="ia-zeilen" rows="6" placeholder="${esc(p.platz)}">${esc(profil?.[art] || '')}</textarea><p class="fehler" id="ia-dlg-fehler" role="alert" hidden></p></div>
    <div class="ft"><button type="button" class="btn ghost" data-x="zu">Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div></form>`;
  dlg.showModal();
  $('#ia-zeilen', dlg).focus();
}
function dialogKlick(e) {
  if (e.target === dlg) { dlg.close(); return; }
  const b = e.target.closest('[data-x], [data-vorlage]');
  if (!b) return;
  if (b.dataset.x === 'zu') dlg.close();
  else if (b.dataset.vorlage) { b.disabled = true; anlegen(b.dataset.vorlage); }
}
async function dialogSenden(e) {
  e.preventDefault();
  const art = dialogArt;
  if (!PROFIL[art]) return;
  const knopf = $('button[type=submit]', dlg), fehler = $('#ia-dlg-fehler', dlg);
  const zeilen = $('#ia-zeilen', dlg).value.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  knopf.disabled = true; knopf.textContent = 'Wird gespeichert …';
  const r = await rufe(art, { zeilen });
  knopf.disabled = false; knopf.textContent = 'Speichern';
  if (!r.ok) { fehler.hidden = false; fehler.textContent = r.reason || 'Speichern ging nicht. Bitte noch einmal versuchen.'; return; }
  profil = { ...(profil || {}), [art]: zeilen };
  dlg.close();
  toast(zeilen ? `${PROFIL[art].titel} gespeichert` : `${PROFIL[art].titel} entfernt`);
  zeichne();
}
