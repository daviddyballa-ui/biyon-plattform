// Retreats: Leads, Quellen, Kontakt durch Kahled, Buchungen, Kosten pro Lead, To-dos.
import { TAGE, berlinDay, berlinTime, today, addDays, weekday, dm, dmy, nf, nf2, esc, icon, $, $$, toast, popover, closePop } from './util.js';
import { mountBoard } from './projekte.js';

let sb;
let retreats = [], kampagnen = [], leads = [], projekte = [], raten = [], bankStand = null;
let aktiv = localStorage.getItem('biyon.retreat') || null;
let leadFilter = 'alle';
const STATUS = { planung: 'In Planung', verkauf: 'Im Verkauf', ausgebucht: 'Ausgebucht', vorbei: 'Vorbei' };
const QUELLE = { formular: 'Formular (Website)', meta: 'Meta-Formular', direktbuchung: 'Direktbuchung' };
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function initRetreats(client) {
  sb = client;
  $('#ret-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-ret]'); if (!b) return; aktiv = b.dataset.ret; localStorage.setItem('biyon.retreat', aktiv); render(); });
  const neu = document.createElement('button');
  neu.type = 'button'; neu.className = 'btn'; neu.id = 'ret-neu';
  neu.setAttribute('aria-haspopup', 'dialog'); neu.setAttribute('aria-expanded', 'false');
  neu.innerHTML = `${icon('plus')}Retreat hinzufügen`;
  $('#ret-tabs').after(neu);
  neu.addEventListener('click', () => neuesRetreat(neu));
  $('#ret-body').addEventListener('click', (e) => { const b = e.target.closest('#ret-del'); if (b) retreatLoeschen(b); if (e.target.closest('[data-op-retreat]')) localStorage.setItem('biyon.op', 'retreat'); });
  sb.channel('ret').on('postgres_changes', { event: '*', schema: 'public', table: 'retreats' }, () => { if (!$('#view-retreats').hidden && !$('#view-retreats').contains(document.activeElement)) loadRetreats(true); }).subscribe();
}

export async function loadRetreats(quiet) {
  if (!quiet) $('#ret-body').innerHTML = '<div class="kpis">' + Array.from({ length: 6 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c, d, e, f] = await Promise.all([
    sb.from('retreats').select('*').order('position'),
    sb.from('retreat_kampagnen').select('*'),
    sb.rpc('plattform_retreat_leads'),
    sb.from('projekte').select('id,retreat_id,name').not('retreat_id', 'is', null),
    sb.from('offene_posten').select('id,kunde,titel,rechnungsnr,betrag,faellig_am,status,bezahlt_am,notiz').eq('bereich', 'retreat').order('faellig_am'),
    sb.from('plattform_sync').select('letzter_lauf').eq('quelle', 'kontoflux').maybeSingle(),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#ret-body').innerHTML = `<div class="note">${icon('info')}<span>Retreats konnten nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  retreats = a.data; kampagnen = b.data; leads = c.data || []; projekte = d.data; raten = e.data || []; bankStand = f.data?.letzter_lauf || null;
  if (!retreats.some((r) => r.id === aktiv)) aktiv = retreats[0]?.id;
  render();
}

function neuesRetreat(btn) {
  const pop = popover(btn, `<h4>Neues Retreat</h4><div class="ret-form">
      <label><span>Name</span><input class="input" id="rn-name" placeholder="z. B. Retreat Mallorca Mai" autocomplete="off" maxlength="80"></label>
      <label><span>Ort</span><input class="input" id="rn-ort" placeholder="optional" autocomplete="off"></label>
      <div class="ret-form-2"><label><span>Beginn</span><input class="input" id="rn-von" type="date"></label><label><span>Ende</span><input class="input" id="rn-bis" type="date"></label></div>
      <p class="pop-hint" id="rn-msg" role="status"></p>
      <button class="btn primary" type="button" data-v="anlegen" style="justify-content:center">Anlegen</button></div>`,
  async (v, el, p) => {
    if (v !== 'anlegen') return;
    const name = p.querySelector('#rn-name').value.trim();
    if (!name) { p.querySelector('#rn-msg').textContent = 'Bitte einen Namen eingeben.'; p.querySelector('#rn-name').focus(); return; }
    const row = { name, ort: p.querySelector('#rn-ort').value.trim() || null, datum_von: p.querySelector('#rn-von').value || null, datum_bis: p.querySelector('#rn-bis').value || null,
      status: 'planung', position: Math.max(0, ...retreats.map((x) => x.position || 0)) + 1 };
    el.disabled = true;
    const { data, error } = await sb.from('retreats').insert(row).select().single();
    if (error) { el.disabled = false; p.querySelector('#rn-msg').textContent = 'Anlegen fehlgeschlagen: ' + error.message; return; }
    closePop(); retreats.push(data); aktiv = data.id; localStorage.setItem('biyon.retreat', aktiv); render(); toast(`„${name}“ angelegt`);
  });
  pop?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); pop.querySelector('[data-v="anlegen"]').click(); } });
}

function retreatLoeschen(btn) {
  const r = retreats.find((x) => x.id === aktiv); if (!r) return;
  popover(btn, `<h4>„${esc(r.name)}“ löschen?</h4>
    <p class="pop-hint">Das Retreat und seine To-do-Liste werden endgültig gelöscht. Zugeordnete Werbekampagnen bleiben erhalten, sind dann aber keinem Retreat mehr zugeordnet. Interessenten in der Lead-App bleiben unverändert.</p>
    <div class="row" style="gap:6px;padding:4px 6px 2px"><button class="btn" type="button" data-v="nein">Abbrechen</button><button class="btn danger" type="button" data-v="ja">Endgültig löschen</button></div>`,
  async (v) => {
    if (v === 'nein') { closePop(); return; }
    if (v !== 'ja') return;
    closePop();
    const { error } = await sb.from('retreats').delete().eq('id', r.id);
    if (error) { toast('Löschen fehlgeschlagen: ' + error.message); return; }
    retreats = retreats.filter((x) => x.id !== r.id); aktiv = retreats[0]?.id || null;
    if (aktiv) localStorage.setItem('biyon.retreat', aktiv); else localStorage.removeItem('biyon.retreat');
    render(); toast(`„${r.name}“ gelöscht`);
  });
}

function leadsOf(r) {
  if (r.lead_quelle !== 'kapitel_leads') return [];
  return leads.filter((l) => !r.leads_ab || berlinDay(l.created_at) >= r.leads_ab);
}
const gebucht = (l) => !!l.gebucht_at || l.status === 'abgeschlossen' || l.status === 'gebucht';
const kontaktiert = (l) => !!l.kontaktiert_at || (l.kontaktversuche || 0) > 0;

function render() {
  $('#ret-tabs').innerHTML = retreats.map((r) => `<button type="button" data-ret="${r.id}" aria-pressed="${r.id === aktiv}">${esc(r.name)}<span class="cnt">${STATUS[r.status]}</span></button>`).join('');
  const r = retreats.find((x) => x.id === aktiv);
  if (!r) { $('#ret-body').innerHTML = '<div class="empty">Noch kein Retreat angelegt.</div>'; return; }
  const ls = leadsOf(r);
  const ks = kampagnen.filter((k) => k.retreat_id === r.id);
  const spend = ks.reduce((s, k) => s + (Number(k.ausgaben) || 0), 0);
  const metaLeads = ks.reduce((s, k) => s + (k.leads || 0), 0);
  const buyers = ls.filter(gebucht);
  const umsatz = buyers.reduce((s, l) => s + (Number(l.betrag) || 0), 0);
  const kont = ls.filter(kontaktiert);
  const neu7 = ls.filter((l) => berlinDay(l.created_at) >= addDays(today(), -6)).length;
  const totalLeads = r.lead_quelle ? ls.length : metaLeads;
  const kStart = ks.map((k) => k.start).filter(Boolean).sort()[0] || null;
  const seitStart = r.lead_quelle ? ls.filter((l) => !kStart || berlinDay(l.created_at) >= kStart).length : metaLeads;
  const cpl = seitStart && spend ? spend / seitStart : null;
  const cplMeta = metaLeads && spend ? spend / metaLeads : null;
  const frei = r.plaetze != null ? Math.max(0, r.plaetze - buyers.length) : null;
  const quellen = {}; ls.forEach((l) => { quellen[l.quelle || 'unbekannt'] = (quellen[l.quelle || 'unbekannt'] || 0) + 1; });

  const kpi = (l, v, d, title) => `<div class="kpi" style="min-height:112px"${title ? ` title="${esc(title)}"` : ''}><div class="kpi-l"><span>${l}</span></div><div class="kpi-v">${v}</div><div class="kpi-d">${d || '&nbsp;'}</div></div>`;
  const ksAktiv = ks.filter((k) => k.status === 'ACTIVE');
  const kSync = ks.length ? ks.map((k) => k.aktualisiert).sort().at(-1) : null;

  $('#ret-body').innerHTML = `
    <div data-sub="Überblick">
    <section class="panel ret-head">
      <div class="panel-b ret-facts">
        ${fact('Ort', 'ort', r.ort, 'text')}${fact('Beginn', 'datum_von', r.datum_von, 'date')}${fact('Ende', 'datum_bis', r.datum_bis, 'date')}
        ${fact('Plätze', 'plaetze', r.plaetze, 'number')}${fact('Preis (€)', 'preis', r.preis, 'number')}
        <label class="fact"><span>Status</span><select class="select" data-rf="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="fact wide"><span>Name</span><input class="input" data-rf="name" value="${esc(r.name)}" maxlength="80"></label>
        <label class="fact wide"><span>Notiz</span><input class="input" data-rf="notiz" value="${esc(r.notiz || '')}" placeholder="Hinweise zum Retreat"></label>
        <div class="fact ret-del-wrap"><button class="btn ghost-danger" type="button" id="ret-del" aria-haspopup="dialog" aria-expanded="false">Retreat löschen</button></div>
      </div>
    </section>

    <div class="kpis">
      ${kpi('Interessenten', nf.format(totalLeads), r.lead_quelle ? `${neu7} neu in den letzten 7 Tagen` : 'laut Meta-Kampagne')}
      ${kpi('Von Kahled kontaktiert', r.lead_quelle ? `${nf.format(kont.length)} <small class="of">von ${nf.format(ls.length)}</small>` : '–', r.lead_quelle ? (ls.length - kont.length ? `<b class="down">${nf.format(ls.length - kont.length)} noch offen</b>` : '<b class="up">alle kontaktiert</b>') : 'keine Liste verbunden')}
      ${kpi('Fix dabei', nf.format(buyers.length), frei != null ? `${nf.format(frei)} von ${nf.format(r.plaetze)} Plätzen frei` : '')}
      ${kpi('Umsatz', umsatz ? eur.format(umsatz) : '–', ls.length ? `Abschlussquote ${nf2.format((buyers.length / ls.length) * 100)} %` : '')}
      ${kpi('Werbekosten', spend ? eur.format(spend) : '–', ksAktiv.length ? `${ksAktiv.length} Kampagne aktiv · ${eur.format(ksAktiv.reduce((s, k) => s + (Number(k.tagesbudget) || 0), 0))} pro Tag` : ks.length ? 'Kampagne pausiert' : 'keine Kampagne zugeordnet')}
      ${kpi('Kosten pro Interessent', cpl ? eur.format(cpl) : '–', cplMeta && r.lead_quelle ? `laut Meta: ${eur.format(cplMeta)} (${nf.format(metaLeads)} Interessenten)` : cpl ? `${nf.format(seitStart)} Interessenten seit Kampagnenstart${kStart ? ' am ' + dmy(kStart) : ''}` : spend ? 'noch keine Interessenten seit Kampagnenstart' : '', 'Meta-Werbekosten geteilt durch die Interessenten, die seit Start der Kampagne reingekommen sind')}
    </div>
    ${kSync ? `<div class="sync-line">Werbedaten Stand ${dm(berlinDay(kSync))}, ${berlinTime(kSync)} Uhr · ${ks.map((k) => esc(k.name)).join(' · ')}</div>` : ''}

    </div>
    <div data-sub="Interessenten">
    ${r.lead_quelle ? `<div class="grid2">
      <section class="panel"><div class="panel-h"><h2>Interessenten</h2><span class="sub">${nf.format(ls.length)} seit ${r.leads_ab ? dmy(r.leads_ab) : 'Start'}</span><span class="spacer"></span>
        <div class="seg" id="lead-filter" role="group" aria-label="Filter">${[['alle', 'Alle'], ['offen', 'Nicht kontaktiert'], ['kontaktiert', 'Kontaktiert'], ['gebucht', 'Gebucht']].map(([k, l]) => `<button type="button" data-lf="${k}" aria-pressed="${leadFilter === k}">${l}</button>`).join('')}</div></div>
        <div class="panel-b tbl-wrap" id="lead-table"></div></section>
      <div style="display:flex;flex-direction:column;gap:12px">
        <section class="panel"><div class="panel-h"><h2>Woher die Interessenten kommen</h2></div><div class="panel-b">${Object.entries(quellen).sort((a, b) => b[1] - a[1]).map(([q, n]) => `<div class="hbar"><div class="lab">${esc(QUELLE[q] || q)}</div><div class="track"><div class="fill" style="width:${(n / ls.length) * 100}%"></div></div><div class="v">${nf.format(n)}</div></div>`).join('') || '<div class="empty">Noch keine Interessenten.</div>'}</div></section>
        <section class="panel"><div class="panel-h"><h2>Fix dabei</h2><span class="sub">gekauft</span></div><div class="panel-b"><ul class="upnext">${buyers.map((l) => `<li><div class="d"><b>${TAGE[weekday(berlinDay(l.gebucht_at || l.abgeschlossen_at || l.created_at))]}</b>${dmy(berlinDay(l.gebucht_at || l.abgeschlossen_at || l.created_at))}</div><div class="x"><div>${esc(l.name || 'Ohne Namen')}</div><div style="color:var(--muted);font-size:12.5px">${l.betrag ? eur.format(l.betrag) : ''}${l.zahlart ? ' · ' + esc(l.zahlart) : ''}</div></div></li>`).join('') || '<li class="empty" style="display:block">Noch keine Buchung.</li>'}</ul></div></section>
      </div></div>` : `<div class="note" style="margin-bottom:12px">${icon('info')}<span>${ks.length ? 'Für dieses Retreat liefen die Anfragen nur über das Meta-Formular. Eine Liste mit Kontaktstatus gibt es dafür nicht in der Lead-App.' : `Noch keine Werbekampagne zugeordnet. Meta-Kampagnen mit „${esc(r.name)}“ im Namen werden beim nächsten Abgleich automatisch hier angezeigt.`}</span></div>`}

    </div>
    ${/n[äa]chste schritt/i.test(r.name) && raten.length ? `<div data-sub="Zahlungen">${zahlungenHtml()}</div>` : ''}

    <section class="panel" data-sub="To-dos"><div class="panel-h"><h2>To-dos für dieses Retreat</h2><span class="sub">Was noch gemacht werden muss</span></div><div class="panel-b" id="ret-board"></div></section>`;

  if (r.lead_quelle) { renderLeads(ls); $('#lead-filter').addEventListener('click', (e) => { const b = e.target.closest('[data-lf]'); if (!b) return; leadFilter = b.dataset.lf; $$('#lead-filter button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderLeads(ls); }); }
  const body = $('#ret-body');
  body.querySelectorAll('[data-rf]').forEach((el) => el.addEventListener('change', async () => {
    const f = el.dataset.rf; let v = el.value.trim() || null; if (v != null && (f === 'plaetze' || f === 'preis')) v = Number(v);
    if (f === 'name' && !v) { el.value = r.name; toast('Der Name darf nicht leer sein'); return; }
    r[f] = v; const { error } = await sb.from('retreats').update({ [f]: v }).eq('id', r.id);
    if (error) toast('Speichern fehlgeschlagen: ' + error.message); else { toast('Gespeichert'); render(); }
  }));
  const proj = projekte.find((p) => p.retreat_id === r.id);
  if (proj) mountBoard($('#ret-board'), proj.id);
  else ensureProject(r);
}

async function ensureProject(r) {
  const { data, error } = await sb.from('projekte').insert({ name: 'Retreat: ' + r.name, retreat_id: r.id, position: 100, farbe: '#CDB4F5' }).select('id,retreat_id,name').single();
  if (!error) { projekte.push(data); mountBoard($('#ret-board'), data.id); }
}

function fact(label, f, v, type) {
  return `<label class="fact"><span>${label}</span><input class="input ${type === 'number' ? 'num' : ''}" type="${type}" data-rf="${f}" value="${esc(v ?? '')}"></label>`;
}

function renderLeads(ls) {
  const list = ls.filter((l) => leadFilter === 'alle' || (leadFilter === 'offen' ? !kontaktiert(l) && !gebucht(l) : leadFilter === 'kontaktiert' ? kontaktiert(l) : gebucht(l)));
  if (!list.length) { $('#lead-table').innerHTML = '<div class="empty">Keine Interessenten in dieser Auswahl.</div>'; return; }
  $('#lead-table').innerHTML = `<table class="t"><thead><tr><th>Eingang</th><th>Name</th><th>Quelle</th><th>Kontakt</th><th>Status</th></tr></thead><tbody>
    ${list.slice(0, 200).map((l) => { const d = berlinDay(l.created_at); return `<tr>
      <td style="white-space:nowrap">${TAGE[weekday(d)]}, ${dm(d)}<br><span style="color:var(--muted)">${berlinTime(l.created_at)} Uhr</span></td>
      <td>${esc(l.name || 'Ohne Namen')}</td>
      <td>${esc(QUELLE[l.quelle] || l.quelle || '–')}</td>
      <td>${l.kontaktiert_at ? `<span class="up">✓ ${esc(l.bearbeiter_name || 'Kahled')}, ${dm(berlinDay(l.kontaktiert_at))}</span>` : (l.kontaktversuche || 0) > 0 ? `${l.kontaktversuche} ${l.kontaktversuche === 1 ? 'Versuch' : 'Versuche'}${l.letzter_versuch_at ? `, zuletzt ${dm(berlinDay(l.letzter_versuch_at))}` : ''}` : '<span class="down">noch nicht kontaktiert</span>'}</td>
      <td>${gebucht(l) ? '<span class="chip karussell">gebucht</span>' : `<span class="chip">${esc(l.status || 'neu')}</span>`}</td></tr>`; }).join('')}
  </tbody></table>`;
}

/* ---------- Raten und Zahlungen (Der nächste Schritt) ----------
   Die Raten stehen als offene Posten im Bereich „retreat“. Zahlungen von der Sparkasse
   werden über Kontoflux zugeordnet; hier steht pro Person, was bezahlt ist und was als Nächstes fällig wird. */
function zahlungenHtml() {
  const heute = today();
  const personen = new Map();
  for (const p of raten) {
    if (p.status === 'storniert') continue;
    if (!personen.has(p.kunde)) personen.set(p.kunde, []);
    personen.get(p.kunde).push(p);
  }
  const zeilen = [...personen].map(([name, ps]) => {
    const offen = ps.filter((p) => p.status !== 'bezahlt').sort((x, y) => (x.faellig_am || '9').localeCompare(y.faellig_am || '9'));
    const bezahlt = ps.filter((p) => p.status === 'bezahlt');
    const ueber = offen.filter((p) => p.faellig_am && p.faellig_am < heute);
    const naechste = ueber[0] || offen[0] || null;
    const summe = (l) => l.reduce((s, p) => s + Number(p.betrag || 0), 0);
    const nr = (ps[0].notiz || '').match(/DNS-\d{4}-\d{3}/)?.[0] || '';
    const hinweis = ps.map((p) => (p.notiz || '').replace(/^DNS-\d{4}-\d{3}\.?\s*/, '')).find((t) => t && !/^Mit der Überweisung/.test(t)) || '';
    return { name, nr, offen, bezahlt, ueber, naechste, gesamt: summe(ps), bez: summe(bezahlt), rest: summe(offen), hinweis, plan: ps.some((p) => /^Rate /.test(p.titel)) ? `${ps.length} Raten` : ps.length > 1 ? 'Einmalzahlung, in Teilen bezahlt' : 'Einmalzahlung' };
  }).sort((a, b) => (b.ueber.length ? 1 : 0) - (a.ueber.length ? 1 : 0) || (a.naechste?.faellig_am || '9').localeCompare(b.naechste?.faellig_am || '9'));
  const offenSumme = zeilen.reduce((s, z) => s + z.rest, 0), ueberSumme = zeilen.reduce((s, z) => s + z.ueber.reduce((t, p) => t + Number(p.betrag), 0), 0);
  const nUeber = zeilen.filter((z) => z.ueber.length).length;
  const tagText = (d) => { const n = diffTage(heute, d); return n === 0 ? 'heute' : n > 0 ? `in ${n} ${n === 1 ? 'Tag' : 'Tagen'}` : `seit ${-n} ${n === -1 ? 'Tag' : 'Tagen'}`; };
  const rows = zeilen.map((z) => {
    const n = z.naechste;
    const status = !n ? '<span class="zahl-st ok">Alles bezahlt</span>' : z.ueber.length ? `<span class="zahl-st ueber">${z.ueber.length > 1 ? `${z.ueber.length} Raten überfällig` : 'Überfällig'}</span>` : '<span class="zahl-st offen">Offen</span>';
    return `<tr class="${z.ueber.length ? 'ueber' : !n ? 'fertig' : ''}">
      <td><b>${esc(z.name)}</b><div class="t-sub">${esc(z.nr)} · ${z.plan}</div></td>
      <td>${n ? `<b>${esc(n.titel)}</b>: ${eur.format(n.betrag)}<div class="t-sub">fällig ${dmy(n.faellig_am)} · ${tagText(n.faellig_am)}</div>` : '<span class="t-sub">–</span>'}</td>
      <td>${status}${z.hinweis ? `<div class="t-sub zahl-hinweis">${esc(z.hinweis)}</div>` : ''}</td>
      <td class="num">${eur.format(z.bez)}<div class="t-sub">von ${eur.format(z.gesamt)}</div></td>
      <td class="num">${z.rest ? eur.format(z.rest) : '–'}</td>
    </tr>`;
  }).join('');
  return `<section class="panel" style="margin-top:12px" aria-labelledby="h-zahl">
    <div class="panel-h"><h2 id="h-zahl">Raten und Zahlungen</h2><span class="sub">${nUeber ? `<b class="down">${nUeber} ${nUeber === 1 ? 'Person' : 'Personen'} überfällig · ${eur.format(ueberSumme)}</b> · ` : ''}noch offen ${eur.format(offenSumme)}</span><span class="spacer"></span><a class="btn ghost" href="#posten" data-op-retreat>In Offenen Posten bearbeiten</a></div>
    <div class="tbl-wrap"><table class="t zahl-t"><thead><tr><th>Teilnehmer</th><th>Nächste Zahlung</th><th>Status</th><th class="num">Bezahlt</th><th class="num">Noch offen</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="tour-hinweis" style="padding:0 16px 12px">„Bezahlt“ heißt: Die Zahlung ist auf der Sparkasse eingegangen${bankStand ? ` (Bankabgleich zuletzt ${dmy(berlinDay(bankStand))}, ${berlinTime(bankStand)} Uhr)` : ''}. Neue Eingänge werden über Kontoflux automatisch der passenden Rate zugeordnet oder zum Bestätigen vorgeschlagen.</p>
  </section>`;
}
const diffTage = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
