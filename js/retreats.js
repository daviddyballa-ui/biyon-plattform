// Retreats: Leads, Quellen, Kontakt durch Kahled, Buchungen, Kosten pro Lead, To-dos.
import { TAGE, berlinDay, berlinTime, today, addDays, weekday, dm, dmy, nf, nf2, esc, icon, $, $$, toast } from './util.js';
import { mountBoard } from './projekte.js';

let sb;
let retreats = [], kampagnen = [], leads = [], projekte = [];
let aktiv = localStorage.getItem('biyon.retreat') || null;
let leadFilter = 'alle';
const STATUS = { planung: 'In Planung', verkauf: 'Im Verkauf', ausgebucht: 'Ausgebucht', vorbei: 'Vorbei' };
const QUELLE = { formular: 'Formular (Website)', meta: 'Meta-Formular', direktbuchung: 'Direktbuchung' };
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function initRetreats(client) {
  sb = client;
  $('#ret-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-ret]'); if (!b) return; aktiv = b.dataset.ret; localStorage.setItem('biyon.retreat', aktiv); render(); });
  sb.channel('ret').on('postgres_changes', { event: '*', schema: 'public', table: 'retreats' }, () => { if (!$('#view-retreats').hidden && !$('#view-retreats').contains(document.activeElement)) loadRetreats(true); }).subscribe();
}

export async function loadRetreats(quiet) {
  if (!quiet) $('#ret-body').innerHTML = '<div class="kpis">' + Array.from({ length: 6 }, () => '<div class="kpi"><div class="kpi-v"><span class="sk">000</span></div></div>').join('') + '</div>';
  const [a, b, c, d] = await Promise.all([
    sb.from('retreats').select('*').order('position'),
    sb.from('retreat_kampagnen').select('*'),
    sb.rpc('plattform_retreat_leads'),
    sb.from('projekte').select('id,retreat_id,name').not('retreat_id', 'is', null),
  ]);
  const err = a.error || b.error || c.error || d.error;
  if (err) { $('#ret-body').innerHTML = `<div class="note">${icon('info')}<span>Retreats konnten nicht geladen werden: ${esc(err.message)}</span></div>`; return; }
  retreats = a.data; kampagnen = b.data; leads = c.data || []; projekte = d.data;
  if (!retreats.some((r) => r.id === aktiv)) aktiv = retreats[0]?.id;
  render();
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
    <section class="panel ret-head">
      <div class="panel-b ret-facts">
        ${fact('Ort', 'ort', r.ort, 'text')}${fact('Beginn', 'datum_von', r.datum_von, 'date')}${fact('Ende', 'datum_bis', r.datum_bis, 'date')}
        ${fact('Plätze', 'plaetze', r.plaetze, 'number')}${fact('Preis (€)', 'preis', r.preis, 'number')}
        <label class="fact"><span>Status</span><select class="select" data-rf="status">${Object.entries(STATUS).map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="fact wide"><span>Notiz</span><input class="input" data-rf="notiz" value="${esc(r.notiz || '')}" placeholder="Hinweise zum Retreat"></label>
      </div>
    </section>

    <div class="kpis">
      ${kpi('Leads', nf.format(totalLeads), r.lead_quelle ? `${neu7} neu in den letzten 7 Tagen` : 'laut Meta-Kampagne')}
      ${kpi('Von Kahled kontaktiert', r.lead_quelle ? `${nf.format(kont.length)} <small class="of">von ${nf.format(ls.length)}</small>` : '–', r.lead_quelle ? (ls.length - kont.length ? `<b class="down">${nf.format(ls.length - kont.length)} noch offen</b>` : '<b class="up">alle kontaktiert</b>') : 'keine Lead-Liste verbunden')}
      ${kpi('Fix dabei', nf.format(buyers.length), frei != null ? `${nf.format(frei)} von ${nf.format(r.plaetze)} Plätzen frei` : '')}
      ${kpi('Umsatz', umsatz ? eur.format(umsatz) : '–', ls.length ? `Abschlussquote ${nf2.format((buyers.length / ls.length) * 100)} %` : '')}
      ${kpi('Werbekosten', spend ? eur.format(spend) : '–', ksAktiv.length ? `${ksAktiv.length} Kampagne aktiv · ${eur.format(ksAktiv.reduce((s, k) => s + (Number(k.tagesbudget) || 0), 0))} pro Tag` : ks.length ? 'Kampagne pausiert' : 'keine Kampagne zugeordnet')}
      ${kpi('Kosten pro Lead', cpl ? eur.format(cpl) : '–', cplMeta && r.lead_quelle ? `laut Meta: ${eur.format(cplMeta)} (${nf.format(metaLeads)} Leads)` : cpl ? `${nf.format(seitStart)} Leads seit Kampagnenstart${kStart ? ' am ' + dmy(kStart) : ''}` : spend ? 'noch keine Leads seit Kampagnenstart' : '', 'Meta-Werbekosten geteilt durch die Leads, die seit Start der Kampagne reingekommen sind')}
    </div>
    ${kSync ? `<div class="sync-line">Werbedaten Stand ${dm(berlinDay(kSync))}, ${berlinTime(kSync)} Uhr · ${ks.map((k) => esc(k.name)).join(' · ')}</div>` : ''}

    ${r.lead_quelle ? `<div class="grid2">
      <section class="panel"><div class="panel-h"><h2>Leads</h2><span class="sub">${nf.format(ls.length)} seit ${r.leads_ab ? dmy(r.leads_ab) : 'Start'}</span><span class="spacer"></span>
        <div class="seg" id="lead-filter" role="group" aria-label="Filter">${[['alle', 'Alle'], ['offen', 'Nicht kontaktiert'], ['kontaktiert', 'Kontaktiert'], ['gebucht', 'Gebucht']].map(([k, l]) => `<button type="button" data-lf="${k}" aria-pressed="${leadFilter === k}">${l}</button>`).join('')}</div></div>
        <div class="panel-b tbl-wrap" id="lead-table"></div></section>
      <div style="display:flex;flex-direction:column;gap:12px">
        <section class="panel"><div class="panel-h"><h2>Woher die Leads kommen</h2></div><div class="panel-b">${Object.entries(quellen).sort((a, b) => b[1] - a[1]).map(([q, n]) => `<div class="hbar"><div class="lab">${esc(QUELLE[q] || q)}</div><div class="track"><div class="fill" style="width:${(n / ls.length) * 100}%"></div></div><div class="v">${nf.format(n)}</div></div>`).join('') || '<div class="empty">Noch keine Leads.</div>'}</div></section>
        <section class="panel"><div class="panel-h"><h2>Fix dabei</h2><span class="sub">gekauft</span></div><div class="panel-b"><ul class="upnext">${buyers.map((l) => `<li><div class="d"><b>${TAGE[weekday(berlinDay(l.gebucht_at || l.abgeschlossen_at || l.created_at))]}</b>${dmy(berlinDay(l.gebucht_at || l.abgeschlossen_at || l.created_at))}</div><div class="x"><div>${esc(l.name || 'Ohne Namen')}</div><div style="color:var(--muted);font-size:12.5px">${l.betrag ? eur.format(l.betrag) : ''}${l.zahlart ? ' · ' + esc(l.zahlart) : ''}</div></div></li>`).join('') || '<li class="empty" style="display:block">Noch keine Buchung.</li>'}</ul></div></section>
      </div></div>` : `<div class="note" style="margin-bottom:12px">${icon('info')}<span>Für dieses Retreat liefen die Leads nur über das Meta-Formular. Eine Lead-Liste mit Kontaktstatus gibt es dafür nicht in der Lead-App.</span></div>`}

    <section class="panel" style="margin-top:12px"><div class="panel-h"><h2>To-dos für dieses Retreat</h2><span class="sub">Was noch gemacht werden muss</span></div><div class="panel-b" id="ret-board"></div></section>`;

  if (r.lead_quelle) { renderLeads(ls); $('#lead-filter').addEventListener('click', (e) => { const b = e.target.closest('[data-lf]'); if (!b) return; leadFilter = b.dataset.lf; $$('#lead-filter button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); renderLeads(ls); }); }
  const body = $('#ret-body');
  body.querySelectorAll('[data-rf]').forEach((el) => el.addEventListener('change', async () => {
    const f = el.dataset.rf; let v = el.value.trim() || null; if (v != null && (f === 'plaetze' || f === 'preis')) v = Number(v);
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
  if (!list.length) { $('#lead-table').innerHTML = '<div class="empty">Keine Leads in dieser Auswahl.</div>'; return; }
  $('#lead-table').innerHTML = `<table class="t"><thead><tr><th>Eingang</th><th>Name</th><th>Quelle</th><th>Kontakt</th><th>Status</th></tr></thead><tbody>
    ${list.slice(0, 200).map((l) => { const d = berlinDay(l.created_at); return `<tr>
      <td style="white-space:nowrap">${TAGE[weekday(d)]}, ${dm(d)}<br><span style="color:var(--muted)">${berlinTime(l.created_at)} Uhr</span></td>
      <td>${esc(l.name || 'Ohne Namen')}</td>
      <td>${esc(QUELLE[l.quelle] || l.quelle || '–')}</td>
      <td>${l.kontaktiert_at ? `<span class="up">✓ ${esc(l.bearbeiter_name || 'Kahled')}, ${dm(berlinDay(l.kontaktiert_at))}</span>` : (l.kontaktversuche || 0) > 0 ? `${l.kontaktversuche} ${l.kontaktversuche === 1 ? 'Versuch' : 'Versuche'}${l.letzter_versuch_at ? `, zuletzt ${dm(berlinDay(l.letzter_versuch_at))}` : ''}` : '<span class="down">noch nicht kontaktiert</span>'}</td>
      <td>${gebucht(l) ? '<span class="chip karussell">gebucht</span>' : `<span class="chip">${esc(l.status || 'neu')}</span>`}</td></tr>`; }).join('')}
  </tbody></table>`;
}
