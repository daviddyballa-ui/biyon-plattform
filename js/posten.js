// Offene Posten: Rechnungen an Konzertbüro Augsburg, Kooperationen, Anderes, B2B-Vorträge und Buchbestellungen.
// Status: grün bezahlt, gelb offen, rot über der Zahlungsfrist.
// Zahlungseingänge kommen über Kontoflux (Edge Function kontoflux-sync) und werden zugeordnet oder vorgeschlagen.
import { today, addDays, diffDays, dmy, esc, icon, $, $$, toast, popover, closePop, debounce, merkeRueckgaengig } from './util.js';

export const BEREICHE = [
  ['kba', 'Konzertbüro Augsburg'],
  ['kooperationen', 'Kooperationen'],
  ['anderes', 'Anderes'],
  ['b2b', 'B2B Vorträge'],
  ['buecher', 'Buchbestellungen'],
  ['retreat', 'Retreat Der nächste Schritt'],
];
const NAME = Object.fromEntries(BEREICHE);
/** Zahlungsziel in Tagen, wenn keine Frist eingetragen ist. */
const ZIEL = { buecher: 60 };
const ziel = (b) => ZIEL[b] ?? 30;
const LABEL = { offen: 'Offen', ueber: 'Über Frist', bezahlt: 'Bezahlt', storniert: 'Storniert' };
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

let sb;
let posten = [];
let eingaenge = []; // Vorschläge und automatische Zuordnungen aus Kontoflux
let bankStand = null;
let aktiv = localStorage.getItem('biyon.op') || 'kba';
let filter = localStorage.getItem('biyon.op.filter') || 'offen';
let formOffen = false;
if (!NAME[aktiv]) aktiv = 'kba';

export const frist = (p) => p.faellig_am || (p.gestellt_am ? addDays(p.gestellt_am, ziel(p.bereich)) : null);
export function zustand(p) {
  if (p.status === 'bezahlt' || p.status === 'storniert') return p.status;
  const f = frist(p);
  return f && f < today() ? 'ueber' : 'offen';
}
const RANG = { ueber: 0, offen: 1, bezahlt: 2, storniert: 3 };

export function initPosten(client) {
  sb = client;
  $('#op-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-op]'); if (!b) return;
    aktiv = b.dataset.op; localStorage.setItem('biyon.op', aktiv); formOffen = false; closePop(); render();
  });
  const main = $('#op-main');
  main.addEventListener('click', onClick);
  main.addEventListener('submit', onAdd);
  main.addEventListener('input', (e) => { if (e.target.id === 'op-gestellt') syncFrist(); });
  const neu = debounce(() => {
    if (!$('#view-posten').hidden && !document.querySelector('.pop.op-edit') && !$('#op-main').contains(document.activeElement)) loadPosten(true);
  }, 400);
  sb.channel('op').on('postgres_changes', { event: '*', schema: 'public', table: 'offene_posten' }, neu)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bank_eingaenge' }, neu).subscribe();
  $('#op-total').addEventListener('click', (e) => { if (e.target.closest('#op-sync')) abgleichen(); });
}

export async function loadPosten(quiet) {
  const gewaehlt = localStorage.getItem('biyon.op'); if (gewaehlt && NAME[gewaehlt]) aktiv = gewaehlt;
  if (!quiet) $('#op-main').innerHTML = '<div class="empty">Lade …</div>';
  const [res, b, st] = await Promise.all([
    sb.from('offene_posten').select('*').order('gestellt_am', { ascending: false, nullsFirst: false }).order('position'),
    sb.from('bank_eingaenge').select('id,gebucht_am,betrag,gegenpartei,verwendungszweck,posten_id,zuordnung,grund').in('zuordnung', ['vorschlag', 'auto']).order('gebucht_am', { ascending: false }).limit(300),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'kontoflux').maybeSingle(),
  ]);
  const { data, error } = res;
  eingaenge = b.error ? [] : b.data;
  bankStand = st.data || null;
  if (error) { $('#op-main').innerHTML = `<div class="note">${icon('info')}<span>Offene Posten konnten nicht geladen werden: ${esc(error.message)}</span></div>`; return; }
  posten = data;
  render();
}

const vorschlaege = (bereich) => eingaenge.filter((e) => e.zuordnung === 'vorschlag' && posten.some((p) => p.id === e.posten_id && p.bereich === bereich && p.status === 'offen'));
const dmyHm = (ts) => new Date(ts).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ',') + ' Uhr';

function vorschlagPanel() {
  const vs = vorschlaege(aktiv);
  if (!vs.length) return '';
  return `<div class="panel op-vs">
    <div class="panel-h"><h2>Zahlungseingänge zum Bestätigen</h2><span class="sub">aus dem Bankkonto, passend zu offenen Posten</span></div>
    <ul class="op-vs-l">${vs.map((e) => {
      const p = posten.find((x) => x.id === e.posten_id);
      return `<li>
        <div class="op-vs-z"><b class="num">${eur.format(e.betrag)}</b> am ${dmy(e.gebucht_am)}${e.gegenpartei ? ` von ${esc(e.gegenpartei)}` : ''}
          ${e.verwendungszweck ? `<small title="${esc(e.verwendungszweck)}">${esc(e.verwendungszweck.slice(0, 140))}</small>` : ''}</div>
        <div class="op-vs-p">passt zu <b>${esc([p.kunde, p.titel].filter(Boolean).join(' · '))}</b>${p.rechnungsnr ? ` (${esc(p.rechnungsnr)})` : ''}, ${p.betrag == null ? '' : eur.format(p.betrag)}<small>${esc(e.grund || '')}</small></div>
        <div class="op-vs-b"><button type="button" class="btn" data-vs-nein="${esc(e.id)}">Passt nicht</button><button type="button" class="btn primary" data-vs-ja="${esc(e.id)}">Als bezahlt markieren</button></div>
      </li>`;
    }).join('')}</ul></div>`;
}

async function vorschlagJa(id) {
  const e = eingaenge.find((x) => x.id === id); const p = e && posten.find((x) => x.id === e.posten_id);
  if (!p) return;
  if (!(await save(p, { status: 'bezahlt', bezahlt_am: e.gebucht_am, zahlung_id: e.id }))) return;
  e.zuordnung = 'bestaetigt'; render();
  await sb.from('bank_eingaenge').update({ zuordnung: 'bestaetigt' }).eq('id', id);
  toast(`„${p.titel}“ ist bezahlt`, { label: 'Rückgängig', run: async () => {
    await save(p, { status: 'offen', bezahlt_am: null, zahlung_id: null });
    e.zuordnung = 'vorschlag'; render();
    await sb.from('bank_eingaenge').update({ zuordnung: 'vorschlag' }).eq('id', id);
  } });
}
async function vorschlagNein(id) {
  const e = eingaenge.find((x) => x.id === id); if (!e) return;
  const alt = e.posten_id;
  e.zuordnung = 'ignoriert'; render();
  const { error } = await sb.from('bank_eingaenge').update({ zuordnung: 'ignoriert' }).eq('id', id);
  if (error) { e.zuordnung = 'vorschlag'; render(); toast('Speichern fehlgeschlagen: ' + error.message); return; }
  toast('Vorschlag verworfen', { label: 'Rückgängig', run: async () => { e.zuordnung = 'vorschlag'; e.posten_id = alt; render(); await sb.from('bank_eingaenge').update({ zuordnung: 'vorschlag' }).eq('id', id); } });
}
async function abgleichen() {
  const b = $('#op-sync'); if (b) { b.disabled = true; b.textContent = 'Gleiche ab …'; }
  const { data, error } = await sb.functions.invoke('kontoflux-sync', { body: {} });
  if (error || !data?.ok) toast('Abgleich fehlgeschlagen: ' + (data?.reason || error?.message || 'unbekannt'));
  else toast(data.auto || data.vorschlaege ? `${data.auto} automatisch bezahlt, ${data.vorschlaege} zum Bestätigen` : data.neu ? `${data.neu} neue Zahlungen, keine passt zu einem offenen Posten` : 'Keine neuen Zahlungseingänge');
  loadPosten(true);
}

function summe(list) { return list.reduce((s, p) => s + (Number(p.betrag) || 0), 0); }

function renderList() {
  $('#op-list').innerHTML = BEREICHE.map(([k, l]) => {
    const ps = posten.filter((p) => p.bereich === k);
    const ueber = ps.filter((p) => zustand(p) === 'ueber').length, offen = ps.filter((p) => zustand(p) === 'offen').length;
    const dot = ueber ? 'ueber' : offen ? 'offen' : 'bezahlt';
    const n = ueber + offen;
    const v = vorschlaege(k).length;
    return `<button type="button" class="proj-item" data-op="${k}" aria-current="${k === aktiv}"><i class="op-dot ${dot}" aria-hidden="true"></i><span>${l}</span>${v ? `<span class="op-vbadge" title="${v} ${v === 1 ? 'Zahlung' : 'Zahlungen'} zum Bestätigen">${v} neu</span>` : ''}<span class="cnt" title="${n} offen">${n || ''}</span></button>`;
  }).join('');
  const alle = posten.filter((p) => ['offen', 'ueber'].includes(zustand(p)));
  const verbunden = bankStand && !/nicht verbunden|fehlt/i.test(bankStand.info || '');
  $('#op-total').innerHTML = `<div class="op-total-r"><span>Offen gesamt</span><b>${eur.format(summe(alle))}</b></div>
    <div class="op-bank">${verbunden
      ? `<span>Bankabgleich ${bankStand.letzter_lauf ? dmyHm(bankStand.letzter_lauf) : ''}</span><button type="button" class="btn ghost" id="op-sync">Jetzt abgleichen</button>`
      : '<span>Bankabgleich mit Kontoflux ist noch nicht verbunden.</span>'}</div>`;
}

function render() {
  renderList();
  const ps = posten.filter((p) => p.bereich === aktiv);
  const offen = ps.filter((p) => zustand(p) === 'offen'), ueber = ps.filter((p) => zustand(p) === 'ueber'), bezahlt = ps.filter((p) => p.status === 'bezahlt');
  let rows = ps.filter((p) => filter === 'alle' || (filter === 'bezahlt' ? ['bezahlt', 'storniert'].includes(p.status) : ['offen', 'ueber'].includes(zustand(p))));
  rows.sort((a, b) => {
    const za = zustand(a), zb = zustand(b);
    if (RANG[za] !== RANG[zb]) return RANG[za] - RANG[zb];
    if (za === 'offen' || za === 'ueber') return (frist(a) || '9999').localeCompare(frist(b) || '9999');
    return (b.gestellt_am || '').localeCompare(a.gestellt_am || '');
  });
  const mitKunde = aktiv !== 'kba';
  const leer = filter === 'offen' ? 'Hier ist gerade nichts offen.' : 'Noch keine Posten.';
  $('#op-main').innerHTML = `
    <div class="page-head"><h1>${esc(NAME[aktiv])}</h1>
      <div class="legend-inline" aria-label="Legende"><span><i style="background:var(--op-bezahlt)"></i>Bezahlt</span><span><i style="background:var(--op-offen)"></i>Offen</span><span><i style="background:var(--op-ueber)"></i>Über Frist</span></div>
      <span class="spacer"></span>
      <button class="btn primary" type="button" id="op-neu" aria-expanded="${formOffen}">${icon('plus')}Neuer Posten</button>
      <div class="seg" role="group" aria-label="Anzeigen">${[['offen', 'Offen'], ['bezahlt', 'Bezahlt'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>
    </div>
    <div class="op-kpis">
      <div class="kpi"><div class="kpi-l">Offen</div><div class="kpi-v">${eur.format(summe(offen) + summe(ueber))}</div><div class="kpi-d">${offen.length + ueber.length} ${offen.length + ueber.length === 1 ? 'Posten' : 'Posten'}</div></div>
      <div class="kpi ${ueber.length ? 'op-warn' : ''}"><div class="kpi-l">Über Frist</div><div class="kpi-v">${eur.format(summe(ueber))}</div><div class="kpi-d">${ueber.length ? `${ueber.length} Posten, ältester seit ${Math.max(...ueber.map((p) => diffDays(frist(p), today())))} Tagen` : 'Nichts überfällig'}</div></div>
      <div class="kpi"><div class="kpi-l">Bezahlt</div><div class="kpi-v">${eur.format(summe(bezahlt))}</div><div class="kpi-d">${bezahlt.length} Posten</div></div>
    </div>
    ${vorschlagPanel()}
    ${formOffen ? `<form class="panel op-new" id="op-new" autocomplete="off">
      <div class="panel-h"><h2>Neuer Posten</h2><span class="sub">Frist: ${ziel(aktiv)} Tage nach Rechnungsdatum, wenn ihr nichts anderes eintragt</span></div>
      <div class="panel-b op-fields">
        ${mitKunde ? `<label><span>${aktiv === 'buecher' ? 'Buchhandlung' : 'Kunde'}</span><input class="input" name="kunde" list="op-kunden"></label>` : ''}
        <label class="w2"><span>Posten</span><input class="input" name="titel" required placeholder="${aktiv === 'kba' ? 'z. B. Werbekosten Dezember 2026' : aktiv === 'buecher' ? 'Buchbestellung' : 'z. B. Vortrag'}" ${aktiv === 'buecher' ? 'value="Buchbestellung"' : ''}></label>
        <label><span>Rechnungsnr.</span><input class="input" name="rechnungsnr" placeholder="RE-…"></label>
        <label><span>Betrag in €</span><input class="input" name="betrag" inputmode="decimal" placeholder="0,00"></label>
        <label><span>Gestellt am</span><input class="input" type="date" name="gestellt_am" id="op-gestellt" value="${today()}"></label>
        <label><span>Frist bis</span><input class="input" type="date" name="faellig_am" id="op-frist" value="${addDays(today(), ziel(aktiv))}"></label>
        <label class="w2"><span>Notiz</span><input class="input" name="notiz" placeholder="optional"></label>
        <div class="op-submit"><button class="btn ghost" type="button" id="op-zu">Schließen</button><button class="btn primary" type="submit">Hinzufügen</button></div>
      </div>
      <datalist id="op-kunden">${[...new Set(posten.filter((p) => p.bereich === aktiv && p.kunde).map((p) => p.kunde))].sort().map((k) => `<option value="${esc(k)}">`).join('')}</datalist>
    </form>` : ''}
    <div class="panel"><div class="tbl-wrap">
      ${rows.length ? `<table class="t op-t"><thead><tr><th>Status</th><th>Posten</th><th>Rechnungsnr.</th><th class="n">Betrag</th><th>Gestellt</th><th>Frist</th><th>Notiz</th><th><span class="sr">Bearbeiten</span></th></tr></thead>
      <tbody>${rows.map((p) => row(p, mitKunde)).join('')}</tbody></table>` : `<div class="empty" style="padding:22px 16px">${leer}</div>`}
    </div></div>`;
}

function row(p, mitKunde) {
  const z = zustand(p), f = frist(p);
  let fr = f ? dmy(f) : '–';
  if (z === 'ueber') fr += `<small>seit ${diffDays(f, today())} ${diffDays(f, today()) === 1 ? 'Tag' : 'Tagen'}</small>`;
  else if (z === 'offen' && f) { const d = diffDays(today(), f); fr += `<small>${d === 0 ? 'heute' : d === 1 ? 'morgen' : `in ${d} Tagen`}${p.faellig_am ? '' : ' · Standard'}</small>`; }
  else if (z === 'bezahlt' && p.bezahlt_am) fr = `<small class="paid">bezahlt ${dmy(p.bezahlt_am)}${p.zahlung_id ? ' · laut Bank' : ''}</small>`;
  else if (z !== 'offen') fr = '–';
  return `<tr class="op-r ${z}" data-id="${p.id}">
    <td><button type="button" class="op-st ${z}" data-st="${p.id}" aria-haspopup="dialog" aria-label="Status: ${LABEL[z]}, ändern">${LABEL[z]}</button></td>
    <td class="op-titel">${mitKunde && p.kunde ? `<b>${esc(p.kunde)}</b>` : ''}<span>${esc(p.titel)}</span></td>
    <td class="op-nr">${esc(p.rechnungsnr || '')}</td>
    <td class="n">${p.betrag == null ? '–' : eur.format(p.betrag)}</td>
    <td class="op-d">${p.gestellt_am ? dmy(p.gestellt_am) : '–'}</td>
    <td class="op-d">${fr}</td>
    <td class="op-notiz">${esc(p.notiz || '')}</td>
    <td><button type="button" class="btn ghost icon" data-edit="${p.id}" aria-label="Posten bearbeiten" aria-haspopup="dialog">${icon('dots')}</button></td>
  </tr>`;
}

function syncFrist() {
  const g = $('#op-gestellt'), f = $('#op-frist');
  if (g?.value && f) f.value = addDays(g.value, ziel(aktiv));
}

const zahl = (s) => {
  const t = String(s ?? '').trim().replace(/[€\s]/g, '');
  if (!t) return null;
  const n = Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

async function onAdd(e) {
  if (e.target.id !== 'op-new') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  const betrag = zahl(fd.get('betrag'));
  if (Number.isNaN(betrag)) { toast('Bitte den Betrag als Zahl eingeben, z. B. 1.234,56.'); e.target.betrag.focus(); return; }
  const row = {
    bereich: aktiv, titel: String(fd.get('titel')).trim(), kunde: String(fd.get('kunde') || '').trim() || null,
    rechnungsnr: String(fd.get('rechnungsnr')).trim() || null, betrag,
    gestellt_am: fd.get('gestellt_am') || null, faellig_am: fd.get('faellig_am') || null,
    notiz: String(fd.get('notiz')).trim() || null, status: 'offen',
  };
  if (!row.titel) return;
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
  const { data, error } = await sb.from('offene_posten').insert(row).select().single();
  btn.disabled = false;
  if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
  posten.unshift(data);
  if (filter === 'bezahlt') { filter = 'offen'; localStorage.setItem('biyon.op.filter', filter); }
  render();
  toast(`„${data.titel}“ hinzugefügt`);
  $('#op-new [name=' + (aktiv === 'kba' ? 'titel' : 'kunde') + ']')?.focus();
}

async function save(p, values, merken = true) {
  const alt = { ...p };
  Object.assign(p, values);
  render();
  const { error } = await sb.from('offene_posten').update(values).eq('id', p.id);
  if (error) { Object.assign(p, alt); render(); toast('Speichern fehlgeschlagen: ' + error.message); return false; }
  if (merken) {
    const vorher = Object.fromEntries(Object.keys(values).map((k) => [k, alt[k] ?? null]));
    merkeRueckgaengig('Änderung bei Offene Posten', () => save(p, vorher, false), `op:${p.id}:${Object.keys(values).join(',')}`);
  }
  return true;
}

function onClick(e) {
  if (e.target.closest('#op-neu')) { formOffen = !formOffen; render(); if (formOffen) $('#op-new [name=' + (aktiv === 'kba' ? 'titel' : 'kunde') + ']')?.focus(); return; }
  if (e.target.closest('#op-zu')) { formOffen = false; render(); $('#op-neu')?.focus(); return; }
  const ja = e.target.closest('[data-vs-ja]'); if (ja) { vorschlagJa(ja.dataset.vsJa); return; }
  const nein = e.target.closest('[data-vs-nein]'); if (nein) { vorschlagNein(nein.dataset.vsNein); return; }
  const f = e.target.closest('[data-filter]');
  if (f) { filter = f.dataset.filter; localStorage.setItem('biyon.op.filter', filter); render(); return; }
  const st = e.target.closest('[data-st]');
  if (st) { statusPop(st, posten.find((p) => p.id === st.dataset.st)); return; }
  const ed = e.target.closest('[data-edit]');
  if (ed) { editPop(ed, posten.find((p) => p.id === ed.dataset.edit)); }
}

function statusPop(anchor, p) {
  if (!p) return;
  const opts = [['offen', 'Offen'], ['bezahlt', 'Bezahlt'], ['storniert', 'Storniert']];
  popover(anchor, `<h4>Status</h4>${opts.map(([k, l]) => `<button type="button" class="opt" data-v="${k}" aria-pressed="${p.status === k}"><i class="op-dot ${k === 'offen' ? 'offen' : k}"></i>${l}</button>`).join('')}`, async (v) => {
    if (!v || v === p.status) { closePop(); return; }
    const alt = p.status;
    closePop();
    const zid = p.zahlung_id;
    if (await save(p, { status: v, bezahlt_am: v === 'bezahlt' ? today() : null, ...(zid && v !== 'bezahlt' ? { zahlung_id: null } : {}) })) {
      if (zid && v !== 'bezahlt') await sb.from('bank_eingaenge').update({ zuordnung: 'ignoriert' }).eq('id', zid);
      toast(`„${p.titel}“: ${LABEL[v]}`, { label: 'Rückgängig', run: () => save(p, { status: alt, bezahlt_am: null }) });
    }
  });
}

function editPop(anchor, p) {
  if (!p) return;
  const html = `<h4>Posten bearbeiten</h4>
    <form class="op-edit-f">
      ${p.bereich !== 'kba' ? `<label><span>${p.bereich === 'buecher' ? 'Buchhandlung' : 'Kunde'}</span><input class="input" name="kunde" value="${esc(p.kunde || '')}"></label>` : ''}
      <label><span>Posten</span><input class="input" name="titel" value="${esc(p.titel)}" required></label>
      <div class="two"><label><span>Rechnungsnr.</span><input class="input" name="rechnungsnr" value="${esc(p.rechnungsnr || '')}"></label>
      <label><span>Betrag in €</span><input class="input" name="betrag" inputmode="decimal" value="${p.betrag == null ? '' : Number(p.betrag).toFixed(2).replace('.', ',')}"></label></div>
      <div class="two"><label><span>Gestellt am</span><input class="input" type="date" name="gestellt_am" value="${p.gestellt_am || ''}"></label>
      <label><span>Frist bis</span><input class="input" type="date" name="faellig_am" value="${p.faellig_am || ''}" placeholder="${frist(p) || ''}"></label></div>
      <label><span>Bereich</span><select class="select" name="bereich">${BEREICHE.map(([k, l]) => `<option value="${k}" ${k === p.bereich ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label><span>Notiz</span><textarea class="input" name="notiz" rows="3">${esc(p.notiz || '')}</textarea></label>
      <div class="row"><button type="button" class="btn ghost op-del" data-v="del">Löschen</button><span class="spacer"></span><button type="button" class="btn" data-v="cancel">Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div>
    </form>`;
  const pop = popover(anchor, html, async (v) => {
    if (v === 'cancel') { closePop(); return; }
    if (v === 'del') {
      closePop();
      const idx = posten.indexOf(p);
      posten = posten.filter((x) => x !== p); render();
      const { error } = await sb.from('offene_posten').delete().eq('id', p.id);
      if (error) { posten.splice(idx, 0, p); render(); toast('Löschen fehlgeschlagen: ' + error.message); return; }
      let einmal = false; // Toast und ⌘Z dürfen den Posten nur einmal zurückholen
      const zurueck = async () => {
        if (einmal) return; einmal = true;
        const { data, error: e2 } = await sb.from('offene_posten').insert({ ...p }).select().single();
        if (e2) { toast('Wiederherstellen fehlgeschlagen: ' + e2.message); return; }
        posten.push(data); render();
      };
      merkeRueckgaengig('Posten gelöscht', zurueck);
      toast(`„${p.titel}“ gelöscht`, { label: 'Rückgängig', run: zurueck });
    }
  });
  if (!pop) return;
  pop.classList.add('op-edit');
  pop.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const betrag = zahl(fd.get('betrag'));
    if (Number.isNaN(betrag)) { toast('Bitte den Betrag als Zahl eingeben, z. B. 1.234,56.'); return; }
    const values = {
      titel: String(fd.get('titel')).trim() || p.titel, rechnungsnr: String(fd.get('rechnungsnr')).trim() || null, betrag,
      gestellt_am: fd.get('gestellt_am') || null, faellig_am: fd.get('faellig_am') || null,
      bereich: fd.get('bereich'), notiz: String(fd.get('notiz')).trim() || null,
    };
    if (fd.has('kunde')) values.kunde = String(fd.get('kunde')).trim() || null;
    closePop();
    if (await save(p, values) && values.bereich !== aktiv) toast(`Verschoben nach „${NAME[values.bereich]}“`);
  });
}
