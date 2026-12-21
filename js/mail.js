// Vorschau einer Rundmail aus ActiveCampaign: Betreff, Absender, Vorschautext und der Inhalt.
// Der Inhalt kommt über die Edge Function ac-sync (aktion "vorschau"), nur für Team-Mitglieder.
import { esc, icon, berlinDay, berlinTime, dmy, nf, nf1, TAGE, weekday } from './util.js';

let sb, dlg;
const cache = new Map();
const nlName = (s) => (s || '').replace(/^Rundmail Hauptliste:\s*/i, '');

export function initMail(client) {
  sb = client;
  if (dlg) return;
  dlg = document.createElement('dialog');
  dlg.className = 'mail-dlg';
  dlg.setAttribute('aria-labelledby', 'mail-title');
  document.body.appendChild(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-mail-close]')) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.innerHTML = ''; });
}

/** Öffnet die Vorschau. n: Zeile aus ac_newsletter. */
export async function zeigeMail(n) {
  if (!dlg || !n) return;
  const sent = !!n.gesendet_am;
  const ts = n.gesendet_am || n.geplant_fuer;
  const d = ts ? berlinDay(ts) : null;
  const vorbei = !sent && ts && Date.parse(ts) < Date.now();
  const rate = n.empfaenger ? (n.oeffnungen / n.empfaenger) * 100 : null;
  const klick = n.empfaenger && n.klicks ? (n.klicks / n.empfaenger) * 100 : null;
  dlg.innerHTML = `<div class="mail-h">
      <div><div class="mail-k">${sent ? 'Gesendet' : 'Geplant'}${d ? ` · ${TAGE[weekday(d)]}, ${dmy(d)}, ${berlinTime(ts)} Uhr` : ''}</div>
      <h2 id="mail-title">${esc(nlName(n.name))}</h2></div>
      <button class="btn icon" type="button" data-mail-close aria-label="Schließen">✕</button>
    </div>
    ${vorbei ? `<div class="note mail-warn">${icon('info')}<span>Der geplante Termin ist vorbei, die Rundmail wurde aber nicht verschickt. Bitte in ActiveCampaign prüfen.</span></div>` : ''}
    ${sent ? `<div class="mail-stats"><span><b>${nf.format(n.empfaenger || 0)}</b> Empfänger</span>${rate != null ? `<span><b>${nf1.format(rate)} %</b> geöffnet</span>` : ''}${klick != null ? `<span><b>${nf1.format(klick)} %</b> geklickt</span>` : ''}</div>` : ''}
    <div class="mail-b" aria-live="polite"><div class="mail-load"><span class="sk" style="height:16px;width:60%">.</span><span class="sk" style="height:16px;width:40%">.</span><span class="sk" style="height:320px">.</span></div></div>`;
  dlg.showModal();

  let res = cache.get(n.id);
  if (!res) {
    const { data, error } = await sb.functions.invoke('ac-sync', { body: { aktion: 'vorschau', id: n.id } });
    res = error ? { ok: false, reason: error.message } : data;
    if (res?.ok) cache.set(n.id, res);
  }
  if (!dlg.open) return;
  const box = dlg.querySelector('.mail-b');
  if (!res?.ok) { box.innerHTML = `<div class="note">${icon('info')}<span>Inhalt konnte nicht geladen werden${res?.reason ? `: ${esc(res.reason)}` : ''}.</span></div>`; return; }
  box.innerHTML = `<dl class="mail-meta">
      <dt>Betreff</dt><dd><b>${esc(res.betreff || '–')}</b></dd>
      ${res.preheader ? `<dt>Vorschautext</dt><dd>${esc(res.preheader)}</dd>` : ''}
      ${res.absender ? `<dt>Absender</dt><dd>${esc(res.absender)}</dd>` : ''}
    </dl>
    ${res.html ? '<iframe class="mail-frame" title="Inhalt der Rundmail" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe>'
      : res.screenshot ? `<img class="mail-shot" src="${esc(res.screenshot)}" alt="Vorschaubild der Rundmail">`
      : res.text ? `<pre class="mail-text">${esc(res.text)}</pre>` : '<div class="empty">Kein Inhalt hinterlegt.</div>'}`;
  const fr = box.querySelector('iframe');
  // Links in der Vorschau öffnen in einem neuen Tab; Skripte laufen im sandbox-Frame nicht.
  if (fr) fr.srcdoc = `<base target="_blank">${res.html}`;
}

/** Findet die Rundmail zur ID in einer Liste und öffnet sie. */
export function mailAusListe(list, id) { zeigeMail(list.find((x) => String(x.id) === String(id))); }
