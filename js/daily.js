// Nachrichten aus der WhatsApp-Gruppe „+++DAILY+++“ im Wochenplan: lesen und abhaken.
// Kommen über den WhatsApp-Abgleich auf dem Mac (Tabelle wa_daily).
import { esc, icon, $, toast } from './util.js';

let sb, nachrichten = [], stand = null, ansicht = 'offen', ich = null;
const zeit = (iso) => new Date(iso).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function initDaily(client) {
  sb = client;
  const box = $('#wp-daily'); if (!box) return;
  box.addEventListener('click', (e) => {
    const a = e.target.closest('[data-dv]'); if (a) { ansicht = a.dataset.dv; render(); }
  });
  box.addEventListener('change', async (e) => {
    const cb = e.target.closest('input[data-wa]'); if (!cb) return;
    const n = nachrichten.find((x) => x.wa_id === cb.dataset.wa); if (!n) return;
    if (!ich) ich = (await sb.auth.getUser()).data?.user?.id || null;
    const erledigt = cb.checked;
    const werte = { erledigt, erledigt_at: erledigt ? new Date().toISOString() : null, erledigt_von: erledigt ? ich : null };
    const { error } = await sb.from('wa_daily').update(werte).eq('wa_id', n.wa_id);
    if (error) { cb.checked = !erledigt; toast('Speichern fehlgeschlagen: ' + error.message); return; }
    Object.assign(n, werte);
    // Eintrag, der aus der aktuellen Ansicht fällt, kurz ausblenden statt ihn hart verschwinden zu lassen
    if ((ansicht === 'offen' && erledigt) || (ansicht === 'erledigt' && !erledigt)) cb.closest('li')?.classList.add('geht');
    setTimeout(render, 350);
  });
}

export async function loadDaily() {
  if (!$('#wp-daily')) return;
  const seit = new Date(Date.now() - 21 * 864e5).toISOString();
  const [a, b] = await Promise.all([
    sb.from('wa_daily').select('wa_id,autor,text,gesendet_am,erledigt,erledigt_at').gte('gesendet_am', seit).order('gesendet_am', { ascending: false }).limit(300),
    sb.from('plattform_sync').select('letzter_lauf,info').eq('quelle', 'whatsapp-daily').maybeSingle(),
  ]);
  if (a.error) return;
  nachrichten = a.data; stand = b.data;
  render();
}

function render() {
  const box = $('#wp-daily');
  const offen = nachrichten.filter((n) => !n.erledigt);
  const liste = ansicht === 'offen' ? offen : ansicht === 'erledigt' ? nachrichten.filter((n) => n.erledigt) : nachrichten;
  box.innerHTML = `<div class="panel-h"><h2>WhatsApp „+++DAILY+++“</h2><span class="sub">${offen.length ? `${offen.length} offen` : 'alles erledigt'}${stand ? ` · Stand ${zeit(stand.letzter_lauf)}` : ''}</span><span class="spacer"></span>
      <div class="seg" role="group" aria-label="Anzeige">${[['offen', 'Offen'], ['erledigt', 'Erledigt'], ['alle', 'Alle']].map(([k, l]) => `<button type="button" data-dv="${k}" aria-pressed="${ansicht === k}">${l}</button>`).join('')}</div></div>
    ${/^WhatsApp getrennt/.test(stand?.info || '') ? `<div class="panel-b"><div class="note">${icon('info')}<span>${esc(stand.info)}.</span></div></div>` : ''}
    ${liste.length ? `<ul class="daily-liste">${liste.map((n) => `<li class="${n.erledigt ? 'fertig' : ''}">
        <label><input type="checkbox" data-wa="${esc(n.wa_id)}" ${n.erledigt ? 'checked' : ''} aria-label="Erledigt"></label>
        <div><div class="daily-kopf"><b>${esc(n.autor || '')}</b><span>${zeit(n.gesendet_am)}</span></div><div class="daily-text">${esc(n.text)}</div></div></li>`).join('')}</ul>`
      : `<div class="empty" style="padding:16px">${nachrichten.length ? 'Nichts in dieser Ansicht.' : 'Noch keine Nachrichten. Sie kommen, sobald der WhatsApp-Abgleich auf dem Mac läuft.'}</div>`}`;
}
