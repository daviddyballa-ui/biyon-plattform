// Team: Personen einladen und je Person Bereiche freigeben. Nur für Admins sichtbar; die Datenbank prüft das zusätzlich.
import { esc, icon, $, dmy, berlinDay, toast } from './util.js';
import { BEREICHE } from './rechte.js';

const NAME = Object.fromEntries(BEREICHE.flatMap(([, l]) => l.map(([k, n]) => [k, n])));
const REIHE = Object.keys(NAME);

let sb;
let personen = [];
let offen = null;        // E-Mail der Person, deren Bereiche gerade aufgeklappt sind
let formOffen = false;
let zurueck = null;      // E-Mail der Person, deren Handy-Code gleich zurückgesetzt wird (Rückfrage offen)
let speichern = Promise.resolve();

export function initTeam(client) {
  sb = client;
  const v = $('#view-team');
  v.addEventListener('click', onClick);
  v.addEventListener('change', onChange);
  v.addEventListener('submit', anlegen);
}

export async function loadTeam() {
  if (!personen.length) $('#team-liste').innerHTML = '<div class="empty">Lade …</div>';
  const { data, error } = await sb.rpc('plattform_team_liste');
  if (error) { $('#team-liste').innerHTML = `<div class="note">${icon('info')}<span>Das Team konnte nicht geladen werden: ${esc(error.message)}</span></div>`; return; }
  personen = data || [];
  render();
}

/** Auswahl der Bereiche. Tour-Abrechnungen gehören zur Tour und gehen nur mit ihr zusammen. */
function wahl(gewaehlt, id) {
  return `<div class="team-wahl">${BEREICHE.map(([gruppe, liste]) => `<fieldset><legend>${gruppe}</legend>${liste.map(([k, n, info, sensibel]) => {
    const aus = k === 'tour_finanzen' && !gewaehlt.includes('tour');
    return `<label class="team-b"><input type="checkbox" class="cb" name="${id}" value="${k}" ${gewaehlt.includes(k) ? 'checked' : ''} ${aus ? 'disabled' : ''}>
      <span><b>${esc(n)}${sensibel ? '<em>sensibel</em>' : ''}</b><small>${esc(aus ? 'geht nur zusammen mit Tour' : info)}</small></span></label>`;
  }).join('')}</fieldset>`).join('')}</div>`;
}

function karte(p) {
  const admin = p.rolle === 'admin', auf = offen === p.email;
  const namen = REIHE.filter((k) => p.bereiche.includes(k)).map((k) => NAME[k]);
  return `<li class="panel team-p" data-email="${esc(p.email)}">
    <div class="team-kopf">
      <span class="team-av" aria-hidden="true">${esc((p.name || p.email).trim().slice(0, 1).toUpperCase())}</span>
      <div class="team-wer"><b>${esc(p.name || p.email)}</b><small>${esc(p.email)} · ${p.letzte_anmeldung ? `zuletzt angemeldet ${dmy(berlinDay(p.letzte_anmeldung))}` : 'noch nie angemeldet'} · ${p.handy_code ? 'Handy-Code aktiv' : 'Handy-Code noch nicht eingerichtet'}</small></div>
      ${admin ? `<span class="team-alles">Admin, sieht alles</span>${p.handy_code ? '<div class="team-akt"><button type="button" class="btn ghost" data-code>Handy-Code zurücksetzen</button></div>' : ''}` : `<div class="team-akt">
        <button type="button" class="btn ghost" data-mail>Anmelde-Mail schicken</button>
        <button type="button" class="btn" data-auf aria-expanded="${auf}">${auf ? 'Fertig' : 'Bereiche ändern'}</button></div>`}
    </div>
    ${zurueck === p.email ? `<div class="note team-frage" role="alertdialog" aria-label="Handy-Code zurücksetzen">${icon('info')}<div><p><b>Handy-Code von ${esc(p.name || p.email)} zurücksetzen?</b> Danach reicht zum Anmelden wieder die E-Mail, bis ein neuer Code eingerichtet ist. Alle Geräte werden abgemeldet. Mach das nur, wenn du sicher weißt, dass die Bitte echt ist.</p>
      <div class="team-akt"><button type="button" class="btn" data-code-nein>Abbrechen</button><button type="button" class="btn ghost-danger" data-code-ja>Zurücksetzen</button></div></div></div>` : ''}
    ${admin ? '' : auf ? `${wahl(p.bereiche, 'b-' + p.email)}<div class="team-fuss">${p.handy_code ? '<button type="button" class="btn ghost" data-code>Handy-Code zurücksetzen</button>' : ''}<button type="button" class="btn ghost-danger" data-weg>Aus dem Team entfernen</button></div>`
    : `<p class="team-b-kurz">${namen.length ? esc(namen.join(', ')) : 'Noch kein Bereich freigeschaltet'}</p>`}
  </li>`;
}

function render() {
  $('#team-neu').setAttribute('aria-expanded', String(formOffen));
  $('#team-form').hidden = !formOffen;
  $('#team-liste').innerHTML = `<ul class="team-l">${personen.map(karte).join('')}</ul>`;
}

function formZeigen(auf) {
  formOffen = auf;
  if (auf) {
    $('#team-form').innerHTML = `<div class="panel-b">
      <div class="team-felder"><label><span>Name</span><input class="input" name="name" autocomplete="off" maxlength="60" placeholder="Vor- und Nachname"></label>
        <label><span>E-Mail</span><input class="input" name="email" type="email" inputmode="email" autocomplete="off" maxlength="200" placeholder="name@beispiel.de"></label></div>
      <div id="team-form-wahl">${wahl([], 'neu')}</div>
      <div class="team-fuss"><span class="saved" id="team-msg" role="status"></span><button type="button" class="btn ghost" data-abbruch>Abbrechen</button><button type="submit" class="btn primary">Zugang anlegen</button></div></div>`;
  }
  render();
  if (auf) $('#team-form [name="name"]').focus(); else $('#team-neu').focus();
}

const auswahl = (root) => [...root.querySelectorAll('.cb:checked:not(:disabled)')].map((c) => c.value);

async function anlegen(e) {
  e.preventDefault();
  const f = e.target, msg = $('#team-msg'), btn = f.querySelector('[type="submit"]');
  const name = f.elements.name.value.trim(), email = f.elements.email.value.trim().toLowerCase(), bereiche = auswahl(f);
  const fehler = (t, feld) => { msg.textContent = t; msg.classList.add('err'); feld?.focus(); };
  msg.classList.remove('err'); msg.textContent = '';
  if (!name) return fehler('Bitte einen Namen eingeben.', f.elements.name);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fehler('Bitte eine gültige E-Mail-Adresse eingeben.', f.elements.email);
  if (!bereiche.length) return fehler('Bitte mindestens einen Bereich auswählen.', f.querySelector('.cb'));
  btn.disabled = true; btn.textContent = 'Wird angelegt …';
  const r = await rufe({ aktion: 'anlegen', email, name, bereiche });
  btn.disabled = false; btn.textContent = 'Zugang anlegen';
  if (!r.ok) return fehler(r.reason);
  formZeigen(false);
  await loadTeam();
  toast(`${name} hat jetzt Zugang`, { label: 'Anmelde-Mail schicken', run: () => mailen(email) });
}

async function rufe(body) {
  const { data, error } = await sb.functions.invoke('team-zugaenge', { body });
  if (error) return { ok: false, reason: 'Das hat nicht geklappt: ' + error.message };
  return data?.ok ? data : { ok: false, reason: data?.reason || 'Das hat nicht geklappt.' };
}

async function mailen(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  if (!error) return toast(`Anmelde-Mail an ${email} geschickt`);
  const m = error.message || '';
  if (/not authorized/i.test(m)) toast('Mail nicht verschickt: In Supabase ist noch kein eigener Mailversand eingerichtet.');
  else if (/rate|security purposes/i.test(m)) toast('Gerade wurden schon Mails verschickt. Bitte später noch einmal versuchen.');
  else toast('Mail nicht verschickt: ' + m);
}

async function onChange(e) {
  const cb = e.target.closest('.team-b .cb'); if (!cb) return;
  const li = cb.closest('[data-email]'), root = li || $('#team-form-wahl');
  if (cb.value === 'tour') { // Abrechnungen folgen der Tour
    const g = auswahl(root).filter((k) => cb.checked || k !== 'tour_finanzen');
    root.querySelector('.team-wahl').outerHTML = wahl(g, cb.name);
    root.querySelector('.cb[value="tour"]').focus();
  }
  if (!li) return;
  const p = personen.find((x) => x.email === li.dataset.email), alt = p.bereiche;
  p.bereiche = auswahl(li);
  const neu = p.bereiche;
  // nacheinander speichern, damit bei schnellen Klicks der letzte Stand gilt
  const lauf = speichern = speichern.then(() => sb.from('plattform_team').update({ bereiche: neu }).eq('email', p.email).select('email')).catch((error) => ({ error }));
  const { data, error } = await lauf;
  if (error || !data?.length) { p.bereiche = alt; render(); toast('Speichern fehlgeschlagen' + (error ? ': ' + error.message : '')); return; }
  toast('Gespeichert');
}

async function onClick(e) {
  if (e.target.closest('#team-neu')) return formZeigen(!formOffen);
  if (e.target.closest('[data-abbruch]')) return formZeigen(false);
  const li = e.target.closest('[data-email]'); if (!li) return;
  const p = personen.find((x) => x.email === li.dataset.email);
  if (e.target.closest('[data-mail]')) { const b = e.target.closest('[data-mail]'); b.disabled = true; await mailen(p.email); b.disabled = false; return; }
  if (e.target.closest('[data-auf]')) {
    offen = offen === p.email ? null : p.email; render();
    [...document.querySelectorAll('.team-p')].find((x) => x.dataset.email === p.email)?.querySelector('[data-auf]').focus();
    return;
  }
  const karteVon = () => [...document.querySelectorAll('.team-p')].find((x) => x.dataset.email === p.email);
  if (e.target.closest('[data-code]')) { zurueck = p.email; render(); karteVon().querySelector('[data-code-nein]').focus(); return; }
  if (e.target.closest('[data-code-nein]')) { zurueck = null; render(); karteVon().querySelector('[data-code]')?.focus(); return; }
  const ja = e.target.closest('[data-code-ja]');
  if (ja) {
    ja.disabled = true; ja.textContent = 'Wird zurückgesetzt …';
    const r = await rufe({ aktion: 'code_zurueck', email: p.email });
    zurueck = null;
    if (!r.ok) { render(); toast(r.reason); return; }
    await loadTeam();
    toast(`Der Handy-Code von ${p.name || p.email} ist zurückgesetzt`);
    return;
  }
  const w = e.target.closest('[data-weg]');
  if (w) {
    w.disabled = true;
    const r = await rufe({ aktion: 'entfernen', email: p.email });
    if (!r.ok) { w.disabled = false; toast(r.reason); return; }
    offen = null; await loadTeam();
    toast(`${p.name} hat keinen Zugang mehr`, { label: 'Rückgängig', run: async () => {
      const z = await rufe({ aktion: 'anlegen', email: p.email, name: p.name, bereiche: p.bereiche });
      if (!z.ok) toast(z.reason);
      loadTeam();
    } });
  }
}
