// Startseite: das Wichtigste aus allen freigegebenen Bereichen auf einen Blick. Jede Kachel führt zu ihrer Seite.
// Jeder Teil lädt für sich: fällt eine Quelle aus, bleibt der Rest sichtbar. Umsätze und Verkäufe zählen wie auf den Seiten Shop, Kurse und Tour.
import { darf, vorname } from './rechte.js';
import { zeigeAbrechnungsErinnerung } from './erinnerung.js';
import { dayLong, TAGE, berlinDay, berlinTime, today, addDays, weekday, monday, dm, dmy, days, rangeLabel, nf, nf1, signed, esc, icon, previewHtml, format, $ } from './util.js';
import { mailAusListe } from './mail.js';
import { appIcon, FEHLER, medienVon } from './planen.js';
import { zustand } from './posten.js';
import { spark } from './instagram.js';

let sb, D = {}, lauf = 0;
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const kurz = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 });
const q = (p) => p.then((r) => { if (r.error) throw r.error; return r.data || []; });
async function alle(f) {
  const out = [];
  for (let i = 0; ; i += 1000) { const l = await q(f().range(i, i + 999)); out.push(...l); if (l.length < 1000) return out; }
}

export function initDashboard(client) {
  sb = client;
  $('#view-dashboard').addEventListener('click', (e) => { const b = e.target.closest('[data-nl]'); if (b) mailAusListe(D.nl || [], b.dataset.nl); });
}

/** Begrüßung nach Uhrzeit des Geräts. */
function gruss(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Guten Abend' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
}

export async function loadDashboard(quiet) {
  const n = ++lauf, t = today();
  $('#gruss').textContent = `${gruss()}, ${vorname()}`;
  $('#gruss-tag').textContent = `${TAGE[weekday(t)]}, ${dayLong(t)}`;
  zeigeAbrechnungsErinnerung(sb, $('#dash-erinnerung')).catch(() => {});
  const teile = [
    ['#dash-geschaeft', 'geschaeft', GESCHAEFT.filter((x) => darf(x.b)).length, geschaeft],
    ['#dash-kanaele', 'kanaele', KANAL.filter((x) => darf(x.b || 'redaktionsplan')).length, kanaele],
    ['#dash-heute', 'heute', darf('wochenplan') ? 1 : 0, heute],
    ['#dash-online', 'online', darf('redaktionsplan') ? 1 : 0, online],
  ];
  achtung(n);
  await Promise.all(teile.map(async ([sel, , anzahl, f]) => {
    const box = $(sel); if (!box) return;
    if (!anzahl) { (box.closest('.panel') || box).hidden = true; return; }
    if (!quiet || !box.innerHTML) box.innerHTML = platz(sel, anzahl);
    try { await f(box, () => n === lauf); } catch (e) { console.error(e); if (n === lauf) box.innerHTML = `<div class="note">${icon('info')}<span>Konnte gerade nicht geladen werden. Bitte die Seite neu laden.</span></div>`; }
  }));
}
const platz = (sel, n) => (sel === '#dash-geschaeft' || sel === '#dash-kanaele'
  ? `<div class="kpi kn-lade" aria-hidden="true"><i class="sk kurz"></i><i class="sk gross"></i><i class="sk"></i></div>`.repeat(n)
  : `<div class="kn-lade d-lade" aria-hidden="true">${'<i class="sk"></i><i class="sk kurz"></i>'.repeat(3)}</div>`);

/* ---------- Geschäft: vier Kacheln ---------- */
const summe = (l, f) => l.reduce((s, r) => s + Number(r[f] || 0), 0);
const delta = (a, b) => (!b ? '&nbsp;' : `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))} %</span> ggü. 30 Tagen davor`);
const kachel = (href, l, v, d, x = '', s = '') => `<a class="kpi d-kachel" href="${href}"><span class="kpi-l"><span>${l}</span>${icon('right')}</span><span class="kpi-v">${v}</span><span class="kpi-d">${d}</span>${x ? `<span class="d-x">${x}</span>` : ''}${s}</a>`;
const GESCHAEFT = [
  { b: 'shop', f: async (t) => {
    const von = addDays(t, -29), l = await alle(() => sb.from('shop_tage').select('datum,bestellungen,gesamt').gte('datum', addDays(t, -59)).order('datum').order('shop'));
    const jetzt = l.filter((r) => r.datum >= von), vor = l.filter((r) => r.datum < von), m = new Map();
    jetzt.forEach((r) => m.set(r.datum, (m.get(r.datum) || 0) + Number(r.gesamt)));
    return kachel('#shop', 'Shops, 30 Tage', eur.format(summe(jetzt, 'gesamt')), delta(summe(jetzt, 'gesamt'), summe(vor, 'gesamt')), `${nf.format(summe(jetzt, 'bestellungen'))} Bestellungen, heute ${eur.format(m.get(t) || 0)}`, spark(days(von, addDays(t, -1)).map((d) => m.get(d) || 0)));
  } },
  { b: 'kurse', f: async (t) => {
    const von = addDays(t, -29), l = (await alle(() => sb.from('kurs_verkaeufe').select('id,gekauft_am,gesamt,storniert').gte('gekauft_am', `${addDays(t, -59)}T00:00:00+01:00`).order('gekauft_am').order('id'))).filter((r) => !r.storniert);
    l.forEach((r) => { r.d = berlinDay(r.gekauft_am); });
    const jetzt = l.filter((r) => r.d >= von), vor = l.filter((r) => r.d < von), m = new Map();
    jetzt.forEach((r) => m.set(r.d, (m.get(r.d) || 0) + Number(r.gesamt)));
    const h = jetzt.filter((r) => r.d === t).length;
    return kachel('#kurse', 'Online-Kurse, 30 Tage', eur.format(summe(jetzt, 'gesamt')), delta(summe(jetzt, 'gesamt'), summe(vor, 'gesamt')), `${nf.format(jetzt.length)} verkauft, heute ${nf.format(h)}`, spark(days(von, addDays(t, -1)).map((d) => m.get(d) || 0)));
  } },
  { b: 'tour', f: async (t) => {
    const [termine, vvk, imp] = await Promise.all([q(sb.from('tour_termine').select('id,stadt,datum,kapazitaet,verfuegbar').order('datum')), alle(() => sb.from('tour_vvk').select('termin_id,stand,verkauft').order('stand').order('termin_id')), q(sb.from('tour_import').select('stand').order('stand', { ascending: false }).limit(1))]);
    const stand = imp[0]?.stand || vvk.at(-1)?.stand, je = new Map();
    vvk.forEach((r) => (je.get(r.termin_id) || je.set(r.termin_id, []).get(r.termin_id)).push(r));
    let gesamt = 0, woche = 0;
    for (const x of termine) { const l = je.get(x.id) || [], z = l.at(-1); if (z?.stand !== stand) continue; gesamt += z.verkauft; if (l.length > 1) woche += z.verkauft - l.at(-2).verkauft; }
    const show = termine.find((x) => x.datum >= t && (x.verfuegbar || x.kapazitaet) > 0), karten = show && je.get(show.id)?.at(-1)?.verkauft, voll = karten && show.verfuegbar ? Math.round((karten / show.verfuegbar) * 100) : null;
    return kachel('#tour', 'Tour, Karten letzte Woche', signed(woche), `${nf.format(gesamt)} insgesamt${stand ? `, Stand ${dm(stand)}` : ''}`, show ? `Nächste Show: <b>${esc(show.stadt)}</b>, ${dmy(show.datum)}${voll != null ? `<br>${nf.format(karten)} Karten, ${voll} % verkauft` : ''}` : 'Keine kommende Show eingetragen');
  } },
  { b: 'posten', f: async () => {
    const l = await q(sb.from('offene_posten').select('*').eq('status', 'offen'));
    const ueber = l.filter((p) => zustand(p) === 'ueber');
    return kachel('#posten', 'Offene Rechnungen', eur.format(summe(l, 'betrag')), `${nf.format(l.length)} Posten offen`, ueber.length ? `<b class="down">${eur.format(summe(ueber, 'betrag'))}</b> über Frist, ${nf.format(ueber.length)} Posten` : 'Nichts über Frist');
  } },
];
async function geschaeft(box, gilt) {
  const t = today();
  const html = await Promise.all(GESCHAEFT.filter((x) => darf(x.b)).map((x) => x.f(t).catch((e) => { console.error(e); return ''; })));
  if (gilt()) { box.innerHTML = html.join(''); box.hidden = !html.join(''); }
}

/* ---------- Social Media: Follower und letzte 7 Tage je Kanal ---------- */
const zuwachs = (n, wort = 'in 7 Tagen') => (n == null ? 'Zuwachs ab morgen' : `<b class="${n >= 0 ? 'up' : 'down'}">${signed(n)}</b> ${wort}`);
/** Zuwachs aus gespeicherten Tagesständen; gibt es noch keine 7 Tage, ab dem ältesten Stand. */
function ausStaenden(l) {
  const e = l.at(-1); if (!e) return null;
  const a = l.filter((r) => r.datum <= addDays(e.datum, -7)).at(-1) || l[0];
  return a === e ? { stand: e.follower } : { stand: e.follower, n: e.follower - a.follower, wort: a.datum <= addDays(e.datum, -7) ? undefined : `seit ${dm(a.datum)}` };
}
const KANAL = [
  { k: 'instagram', name: 'Instagram', b: 'instagram', f: async (t) => {
    const [fo, ta, po] = await Promise.all([q(sb.from('ig_follower').select('datum,follower').order('datum', { ascending: false }).limit(40)), q(sb.from('ig_tage').select('datum,folgen,entfolgen').gte('datum', addDays(t, -7)).order('datum')), q(sb.from('ig_posts').select('zeit,views').gte('zeit', `${addDays(t, -6)}T00:00:00+01:00`))]);
    // wie „Netto-Follower“ auf der Instagram-Seite: Tage, die Instagram noch nicht gemeldet hat, zählen nicht
    const l = ta.filter((r) => r.datum < t && r.folgen != null && !(r.datum >= addDays(t, -2) && !r.folgen && !r.entfolgen));
    return { stand: fo[0]?.follower, n: l.length >= 5 ? summe(l, 'folgen') - summe(l, 'entfolgen') : null, x: `${summe(po, 'views') ? `${kurz.format(summe(po, 'views'))} Aufrufe, ` : ''}${po.length} ${po.length === 1 ? 'Beitrag' : 'Beiträge'}` };
  } },
  { k: 'facebook', name: 'Facebook', f: async (t) => {
    const [l, p] = await Promise.all([staende('facebook', t), q(sb.from('kanal_beitraege').select('impressionen').eq('kanal', 'facebook').gte('veroeffentlicht_am', `${addDays(t, -6)}T00:00:00+01:00`))]);
    return { ...ausStaenden(l), x: `${kurz.format(summe(p, 'impressionen'))} Impressionen, ${p.length} Beiträge` };
  } },
  { k: 'youtube', name: 'YouTube', f: async (t) => {
    const [k, l] = await Promise.all([q(sb.from('youtube_kanal').select('abos').limit(1)), q(sb.from('youtube_tage').select('datum,aufrufe,abos_neu,abos_weg').gte('datum', addDays(t, -14)).order('datum'))]);
    if (!k.length) return null;
    const z = l.slice(-7);
    return { stand: k[0].abos, wer: 'Abonnenten', n: z.length ? summe(z, 'abos_neu') - summe(z, 'abos_weg') : null, x: `${kurz.format(summe(z, 'aufrufe'))} Aufrufe` };
  } },
  { k: 'threads', name: 'Threads', f: async (t) => {
    const l = await staende('threads', t), z = ausStaenden(l); if (!z) return null;
    const a = l.filter((r) => r.datum <= addDays(l.at(-1).datum, -7)).at(-1) || l[0], b = l.at(-1).beitraege - a.beitraege;
    return { ...z, x: `${nf.format(b)} ${b === 1 ? 'neuer Beitrag' : 'neue Beiträge'}` };
  } },
  { k: 'tiktok', name: 'TikTok', f: async (t) => ausStaenden(await staende('tiktok', t)) },
];
const staende = (k, t) => q(sb.from('kanal_tage').select('datum,follower,beitraege').eq('kanal', k).gte('datum', addDays(t, -14)).order('datum'));
async function kanaele(box, gilt) {
  const t = today(), l = KANAL.filter((x) => darf(x.b || 'redaktionsplan'));
  const erg = await Promise.all(l.map((x) => x.f(t).catch((e) => { console.error(e); return null; })));
  if (!gilt()) return;
  const html = l.map((x, i) => { const r = erg[i]; return r?.stand == null ? '' : `<a class="d-kanal" href="#${x.k}">${appIcon(x.k)}<span class="d-k-name">${x.name}</span><span class="d-k-stand"><b>${nf.format(r.stand)}</b> <small>${r.wer || 'Follower'}</small></span><span class="d-k-plus">${zuwachs(r.n, r.wort)}</span><span class="d-k-x">${r.x || '&nbsp;'}</span></a>`; }).join('');
  box.innerHTML = html; box.closest('.panel').hidden = !html;
}

/* ---------- Heute und diese Woche ---------- */
async function heute(box, gilt) {
  const t = today(), wk = monday(t);
  const [wp, legende, alleTermine, aus] = await Promise.all([
    q(sb.from('wp_items').select('*').eq('woche', wk).in('bereich', ['top', 'kopf']).order('position')), q(sb.from('wp_legende').select('*').order('position')),
    q(sb.from('termine').select('*').eq('kalender', 'Biyon David').gte('beginn', addDays(wk, -1)).lte('beginn', addDays(wk, 8)).order('beginn')),
    q(sb.from('termine_ausgeblendet').select('titel')).catch(() => []),
  ]);
  if (!gilt()) return;
  // Termine, die im Wochenplan ausgeblendet sind (z. B. „Wochenplan checken“), auch hier weglassen
  const weg = new Set(aus.map((x) => x.titel)), termine = alleTermine.filter((x) => !weg.has(x.titel));
  Object.assign(D, { wp, legende, termine, wk });
  const lg = new Map(legende.map((l) => [l.id, l])), am = (d) => termine.filter((x) => berlinDay(x.beginn) === d);
  const aufgaben = wp.filter((x) => x.tag === weekday(t) && x.bereich === 'top').sort((a, b) => Number(!!a.erledigt) - Number(!!b.erledigt) || (a.prio ?? 9) - (b.prio ?? 9) || a.position - b.position);
  const terminLi = (x) => `<li><span class="d-zeit num">${x.ganztag ? 'ganztägig' : berlinTime(x.beginn)}</span><span>${esc(x.titel)}</span></li>`;
  const mo = am(addDays(t, 1));
  box.innerHTML = `${am(t).length ? `<ul class="d-liste">${am(t).map(terminLi).join('')}</ul>` : ''}
    ${aufgaben.length ? `<ul class="d-liste d-auf">${aufgaben.slice(0, 7).map((x) => `<li class="${x.erledigt ? 'done' : ''}"><span class="sw" style="background:${x.farbe || lg.get(x.legende_id)?.farbe || 'var(--line-2)'}"></span><span>${x.prio ? `<span class="prio p${x.prio}">P${x.prio}</span> ` : ''}${esc(x.text)}</span></li>`).join('')}${aufgaben.length > 7 ? `<li class="d-mehr"><a href="#wochenplan">${aufgaben.length - 7} weitere im Wochenplan</a></li>` : ''}</ul>` : ''}
    ${!am(t).length && !aufgaben.length ? '<div class="empty">Für heute ist nichts eingetragen.</div>' : ''}
    ${mo.length ? `<h3 class="d-zwischen">Morgen</h3><ul class="d-liste">${mo.slice(0, 4).map(terminLi).join('')}</ul>` : ''}`;
  renderWeek();
}
function renderWeek() {
  const t = today();
  const lg = new Map(D.legende.map((l) => [l.id, l]));
  const alle = D.wp.filter((x) => x.bereich === 'top'), fertig = alle.filter((x) => x.erledigt).length;
  $('#week-sub').textContent = `${rangeLabel(D.wk, addDays(D.wk, 6))}${alle.length ? ` · ${fertig} von ${alle.length} erledigt` : ''}`;
  $('#week-mini').innerHTML = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = addDays(D.wk, i);
    const tm = D.termine.filter((x) => berlinDay(x.beginn) === d);
    // Unteraufgaben bleiben unter ihrer Aufgabe, deshalb Reihenfolge wie im Wochenplan
    const its = D.wp.filter((x) => x.tag === i && x.bereich === 'top').sort((a, b) => a.position - b.position);
    const show = its.slice(0, 6);
    const erledigt = its.filter((x) => x.erledigt).length;
    const status = d < t ? 'vorbei' : d === t ? 'today' : '';
    return `<a class="wm-tag ${status}" href="#wochenplan" aria-label="${TAGE[i]}, ${dm(d)}: ${its.length ? `${erledigt} von ${its.length} erledigt` : 'keine Aufgaben'}">
      <span class="wm-kopf"><span class="wm-wt">${TAGE[i].slice(0, 2)}</span><span class="wm-dt num">${+d.slice(8)}</span>${its.length ? `<span class="wm-zahl num">${erledigt}/${its.length}</span>` : ''}</span>
      ${tm.length ? `<ul class="wm-termine">${tm.map((x) => `<li>${x.ganztag ? '' : `<b class="num">${berlinTime(x.beginn)}</b>`}<span>${esc(x.titel)}</span></li>`).join('')}</ul>` : ''}
      ${its.length ? `<ul class="wm-auf">${show.map((x) => { const c = x.farbe || lg.get(x.legende_id)?.farbe; return `<li class="${x.erledigt ? 'done' : ''}${x.ebene ? ' sub' : ''}"${c ? ` style="--c:${esc(c)}"` : ''}><span class="wm-cb" aria-hidden="true"></span><span class="tx">${esc(x.text)}</span></li>`; }).join('')}</ul>
        ${its.length > show.length ? `<span class="wm-mehr">+ ${its.length - show.length} weitere</span>` : ''}` : ''}
      ${!tm.length && !its.length ? '<span class="wm-nix">Frei</span>' : ''}
    </a>`;
  }).join('');
}


/* ---------- Was als Nächstes online geht, Redaktionsplan, Newsletter ---------- */
async function online(box, gilt) {
  const t = today(), jetzt = new Date().toISOString();
  const [gp, st, nl, rp, ig] = await Promise.all([
    q(sb.from('geplante_posts').select('id,art,caption,geplant_fuer,status,vorschau_url,storrito_id,plattformen:daten->connections,assets:daten->post->assets').eq('status', 'scheduled').gte('geplant_fuer', jetzt).order('geplant_fuer').limit(30)),
    q(sb.from('storrito_stories').select('id,geplant_fuer,vorschau_url').eq('status', 'scheduled').gte('geplant_fuer', jetzt).limit(20)),
    q(sb.from('ac_newsletter').select('*').order('id', { ascending: false }).limit(60)),
    q(sb.from('rp_eintraege').select('*').gte('datum', t).lte('datum', addDays(t, 20)).order('datum')),
    q(sb.from('ig_posts').select('id,permalink,zeit,media_type,product_type,caption,media_url,thumbnail_url,views').order('zeit', { ascending: false }).limit(4)).catch(() => []),
  ]);
  if (!gilt()) return;
  Object.assign(D, { nl, rp, gp, ig });
  const eigene = new Set(gp.map((r) => r.storrito_id).filter(Boolean));
  const l = [
    ...gp.map((r) => ({ z: r.geplant_fuer, bild: r.storrito_id ? r.vorschau_url : medienVon(r).find((a) => a.type !== 'video')?.url || null, art: r.art === 'text' ? 'Text' : r.art === 'story' ? 'Story' : r.art === 'reel' ? 'Reel' : r.art === 'karussell' ? 'Karussell' : 'Beitrag', text: (r.caption || '').split('\n')[0], pf: r.art === 'story' ? ['instagram'] : [...new Set((r.plattformen || []).map((c) => c?.plattform).filter(Boolean))], attr: `data-gp="${esc(r.id)}"` })),
    ...st.filter((r) => !eigene.has(r.id)).map((r) => ({ z: r.geplant_fuer, bild: r.vorschau_url, art: 'Story', text: 'Direkt in Storrito geplant', pf: ['instagram'], href: '#stories' })),
    ...nl.filter((n) => !n.gesendet_am && n.geplant_fuer > jetzt).map((n) => ({ z: n.geplant_fuer, art: 'Newsletter', text: nlName(n.name), pf: [], attr: `data-nl="${esc(n.id)}"` })),
  ].sort((a, b) => Date.parse(a.z) - Date.parse(b.z));
  const tag = (d) => (d === t ? 'Heute' : d === addDays(t, 1) ? 'Morgen' : `${TAGE[weekday(d)].slice(0, 2)}, ${dm(d)}`);
  box.innerHTML = l.length ? `<ul class="d-online">${l.slice(0, 6).map((x) => {
    const innen = `<span class="d-bild">${x.bild ? previewHtml({ media_url: x.bild, media_type: 'IMAGE' }) : icon(x.art === 'Newsletter' ? 'mail' : x.art === 'Story' ? 'story' : 'plan')}</span>
      <span class="d-o-text"><b>${tag(berlinDay(x.z))}, ${berlinTime(x.z)} Uhr</b><span>${esc(x.text || x.art)}</span></span><span class="d-o-pf">${x.pf.map((k) => appIcon(k)).join('')}<span class="t-sub">${x.art}</span></span>`;
    return `<li>${x.href ? `<a href="${x.href}">${innen}</a>` : `<button type="button" ${x.attr}>${innen}</button>`}</li>`;
  }).join('')}${l.length > 6 ? `<li class="d-mehr"><a href="#redaktionsplan">${l.length - 6} weitere im Redaktionsplan</a></li>` : ''}</ul>`
    : `<div class="empty">Gerade ist nichts geplant.<br><button type="button" class="btn primary" data-gp-neu="">${icon('plus')}Beitrag planen</button></div>`;
  renderVideos(); renderNewsletter();
}
// Zuletzt veröffentlicht mit Vorschaubild, darunter die nächsten Einträge aus dem Redaktionsplan.
// Ist für den Tag schon ein Beitrag geplant, erscheint sein Bild, sonst der Titel auf der Farbe aus dem Plan.
function renderVideos() {
  const t = today(), tag = (d) => (d === t ? 'Heute' : d === addDays(t, 1) ? 'Morgen' : d === addDays(t, -1) ? 'Gestern' : `${TAGE[weekday(d)].slice(0, 2)}, ${dm(d)}`);
  const kachel = (x) => `<li><a href="${esc(x.href)}"${x.extern ? ' target="_blank" rel="noopener"' : ''}>
    <span class="v-bild"${x.farbe ? ` style="background:${esc(x.farbe)}"` : ''}>${x.innen}${x.art ? `<span class="v-art">${x.art}</span>` : ''}</span>
    <span class="v-info"><b>${tag(x.tag)}</b>${x.info ? `<span>${x.info}</span>` : ''}</span></a></li>`;
  const fertig = D.ig.map((p) => ({ href: p.permalink, extern: true, tag: berlinDay(p.zeit), art: format(p), innen: previewHtml(p, (p.caption || '').split('\n')[0].slice(0, 120)), info: p.views ? `${kurz.format(p.views)} Aufrufe` : '' }));
  const plan = D.rp.flatMap((r) => [['videos', ''], ['podcast', 'Podcast'], ['story', 'Story']].filter(([k]) => r[k]).map(([k, art]) => {
    const g = D.gp.find((x) => x.vorschau_url && berlinDay(x.geplant_fuer) === r.datum && (x.art === 'story') === (k === 'story'));
    const text = `<span class="v-titel">${esc(r[k])}</span>`;
    return { href: '#redaktionsplan', tag: r.datum, art, farbe: g ? '' : (k === 'videos' ? r.videos_farbe : r.farben?.[k]) || '', innen: g ? previewHtml({ media_url: g.vorschau_url, media_type: 'IMAGE' }, r[k]) : text, info: g ? esc(r[k]) : '' };
  })).slice(0, 4);
  const reihe = (titel, l, leer, klasse = '') => `<h3>${titel}</h3>${l.length ? `<ul class="v-reihe${klasse}">${l.map(kachel).join('')}</ul>` : `<p class="wm-nix">${leer}</p>`}`;
  $('#dash-videos').innerHTML = reihe('Zuletzt auf Instagram', fertig, 'Noch keine Beiträge geladen.') + reihe('Als Nächstes im Redaktionsplan', plan, 'In den nächsten drei Wochen ist noch nichts eingetragen.', ' v-plan');
}

const nlName = (s) => (s || '').replace(/^Rundmail Hauptliste:\s*/i, '');
function renderNewsletter() {
  const l = D.nl.filter((n) => n.gesendet_am).sort((a, b) => Date.parse(b.gesendet_am) - Date.parse(a.gesendet_am)).slice(0, 5);
  $('#nl-list').innerHTML = l.map((n) => {
    const d = berlinDay(n.gesendet_am), rate = n.empfaenger ? (n.oeffnungen / n.empfaenger) * 100 : null;
    return `<li><div class="d"><b>${TAGE[weekday(d)]}</b>${dmy(d)}</div><div class="x"><button type="button" class="nl-open" data-nl="${esc(n.id)}" title="E-Mail ansehen">${esc(nlName(n.name))}</button><div class="t-sub">${nf.format(n.empfaenger || 0)} Empfänger${rate != null ? `, ${nf1.format(rate)} % geöffnet` : ''}</div></div></li>`;
  }).join('') || '<li class="empty" style="display:block">Noch kein Newsletter verschickt.</li>';
}

/* ---------- Was Aufmerksamkeit braucht ---------- */
async function achtung(n) {
  const box = $('#dash-achtung'), zeilen = [];
  if (darf('redaktionsplan')) try {
    const l = (await q(sb.from('geplante_posts').select('id,art,status,geplant_fuer').gte('geplant_fuer', addDays(today(), -14)))).filter((r) => FEHLER.has(r.status));
    if (l.length) zeilen.push([l.every((r) => r.art === 'story') ? '#stories' : '#redaktionsplan', l.length === 1 ? 'Ein Beitrag wurde nicht veröffentlicht' : `${l.length} Beiträge wurden nicht veröffentlicht`, 'Ansehen und noch einmal planen']);
  } catch { /* ohne Hinweis weiter */ }
  if (darf('posten')) try {
    const [b, o] = await Promise.all([q(sb.from('bank_eingaenge').select('posten_id,betrag').eq('zuordnung', 'vorschlag')), q(sb.from('offene_posten').select('id').eq('status', 'offen'))]);
    const ids = new Set(o.map((x) => x.id)), l = b.filter((x) => ids.has(x.posten_id));
    if (l.length) zeilen.push(['#posten', l.length === 1 ? 'Ein Zahlungseingang wartet auf Bestätigung' : `${l.length} Zahlungseingänge warten auf Bestätigung`, `${eur.format(summe(l, 'betrag'))}, passend zu offenen Rechnungen`]);
  } catch { /* ohne Hinweis weiter */ }
  if (n === lauf) box.innerHTML = zeilen.map(([h, a, b]) => `<a class="d-achtung" href="${h}">${icon('info')}<span><b>${a}</b>${b}</span>${icon('right')}</a>`).join('');
}
