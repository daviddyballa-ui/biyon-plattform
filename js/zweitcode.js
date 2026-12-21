// Zweiter Anmeldeschritt: 6-stelliger Code aus einer Code-App auf dem Handy (TOTP über Supabase Auth).
// Einmal einrichten, danach fragt jedes neue Gerät nach der Anmelde-Mail noch den Code ab.
// Die eigentliche Sperre sitzt in der Datenbank (private.zweiter_schritt_ok): Mit eingerichtetem Code gibt es ohne ihn keine Daten.
import { $, esc, icon } from './util.js';

let laeuft = false;

/**
 * true, wenn die Sitzung mit dem Handy-Code bestätigt ist. Sonst erscheint die Einrichtung oder die Abfrage;
 * weiter() wird aufgerufen, sobald der Code gestimmt hat.
 */
export async function zweiterSchritt(sb, weiter) {
  if (laeuft) return false; // Supabase meldet die Anmeldung beim Zurückkommen aus der Code-App erneut
  const { data: stufe } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (stufe?.currentLevel === 'aal2') return true;
  laeuft = true;
  await zeige(sb, () => { laeuft = false; schliesse(); weiter(); });
  return false;
}

async function zeige(sb, fertig) {
  $('#login').hidden = false; $('#app').hidden = true;
  $('#login-mail').hidden = true;
  const box = $('#login-zwei'); box.hidden = false;
  box.innerHTML = '<p>Einen Moment …</p>';
  const { data: f, error } = await sb.auth.mfa.listFactors();
  if (error) return fehlschlag(sb, box, fertig, error);
  const da = f.totp?.[0];
  if (da) return abfrage(sb, box, da.id, fertig);
  // Reste einer abgebrochenen Einrichtung entfernen, sonst lehnt Supabase eine neue ab
  for (const x of f.all || []) if (x.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data: neu, error: e } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Biyon Plattform', friendlyName: 'Handy' });
  if (e || !neu?.totp) return fehlschlag(sb, box, fertig, e);
  einrichtung(sb, box, neu, fertig);
}

function schliesse() { $('#login-zwei').hidden = true; $('#login-zwei').innerHTML = ''; $('#login-mail').hidden = false; }

const FELD = '<input class="input zw-code" id="zw-code" inputmode="numeric" autocomplete="one-time-code" placeholder="123 456" maxlength="7" aria-describedby="zw-msg">';
const FUSS = '<div class="login-msg" id="zw-msg" role="status"></div>';
const ABMELDEN = '<button class="btn ghost" type="button" data-zw-ab>Abmelden</button>';

function abfrage(sb, box, id, fertig) {
  box.innerHTML = `<h1>Code vom Handy</h1>
    <p>Öffne deine Code-App und gib den 6-stelligen Code für „Biyon Plattform“ ein.</p>
    <form novalidate><label for="zw-code">Code</label>${FELD}<button class="btn primary" type="submit">Weiter</button>${FUSS}</form>
    ${ABMELDEN}
    <p class="zw-klein">Handy verloren oder neu? Ein Admin kann deinen Code auf der Team-Seite zurücksetzen. Danach richtest du ihn neu ein.</p>`;
  verdrahte(sb, box, id, fertig, 'Weiter');
  $('#zw-code').focus();
}

function einrichtung(sb, box, neu, fertig) {
  const { qr_code: bild, secret, uri } = neu.totp;
  const amHandy = matchMedia('(pointer: coarse) and (max-width: 700px)').matches; // das eigene Display lässt sich nicht scannen
  const qr = `<img class="zw-qr" src="${esc(bild)}" alt="QR-Code zum Einrichten" width="180" height="180">`;
  const hand = `<a class="btn" href="${esc(uri)}">In der Code-App öffnen</a>
          <span class="zw-oder">Oder diesen Schlüssel in der App eintippen:</span>
          <span class="zw-key"><code>${esc(secret.replace(/(.{4})(?=.)/g, '$1 '))}</code><button class="btn icon" type="button" data-zw-kopie aria-label="Schlüssel kopieren">${icon('copy')}</button></span>`;
  box.innerHTML = `<h1>Handy-Code einrichten</h1>
    <p>Ein zweiter Schritt schützt die Daten, falls jemand in dein Postfach kommt. Das machst du nur einmal, es dauert etwa eine Minute.</p>
    <ol class="zw-schritte">
      ${amHandy ? `<li><b>In der Code-App speichern</b><span>Auf dem iPhone ist das die App „Passwörter“. Sonst geht jede Code-App, zum Beispiel Google Authenticator.</span>
        ${hand}
        <details class="zw-hand"><summary>Lieber mit einem anderen Handy scannen</summary>${qr}</details></li>`
    : `<li><b>Bild scannen</b><span>Auf dem iPhone reicht die Kamera, der Code liegt dann in der App „Passwörter“. Sonst geht jede Code-App, zum Beispiel Google Authenticator.</span>
        ${qr}
        <details class="zw-hand"><summary>Du kannst nicht scannen?</summary>${hand}</details></li>`}
      <li><b>Code eingeben</b><span>Die App zeigt jetzt 6 Ziffern, die alle 30 Sekunden wechseln.</span>
        <form novalidate><label class="sr" for="zw-code">6-stelliger Code</label>${FELD}<button class="btn primary" type="submit">Einrichten</button>${FUSS}</form></li>
    </ol>${ABMELDEN}`;
  verdrahte(sb, box, neu.id, fertig, 'Einrichten');
  $('[data-zw-kopie]', box).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(secret); melde('Schlüssel kopiert'); } catch { melde('Kopieren geht hier nicht, bitte abtippen.', true); }
  });
}

async function fehlschlag(sb, box, fertig, error) {
  // Anmeldung wurde beendet, z. B. weil der Code auf einem anderen Gerät eingerichtet oder zurückgesetzt wurde
  if (error?.name === 'AuthSessionMissingError' || [401, 403].includes(error?.status)) {
    sessionStorage.setItem('biyon.abgemeldet', 'abgelaufen');
    return abmelden(sb);
  }
  box.innerHTML = `<h1>Das hat nicht geklappt</h1><p>Der Handy-Code konnte nicht geladen werden. Prüfe deine Internetverbindung und versuche es noch einmal.</p>
    <button class="btn primary" type="button" data-zw-neu>Noch einmal versuchen</button>${ABMELDEN}`;
  $('[data-zw-neu]', box).addEventListener('click', () => zeige(sb, fertig));
  $('[data-zw-ab]', box).addEventListener('click', () => abmelden(sb));
}

function melde(t, err) { const m = $('#zw-msg'); if (m) { m.textContent = t; m.classList.toggle('err', !!err); } }
async function abmelden(sb) { await sb.auth.signOut({ scope: 'local' }); location.replace(location.pathname + location.search); }

function verdrahte(sb, box, factorId, fertig, text) {
  const form = $('form', box), feld = $('#zw-code'), btn = $('[type="submit"]', form);
  let busy = false;
  const pruefe = async () => {
    const code = feld.value.replace(/\D/g, '');
    if (busy) return;
    if (code.length !== 6) { melde('Der Code hat 6 Ziffern.', true); feld.focus(); return; }
    busy = true; btn.disabled = true; btn.textContent = 'Wird geprüft …'; melde('');
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    if (!error) return fertig();
    busy = false; btn.disabled = false; btn.textContent = text;
    if (/not found/i.test(error.message)) melde('Der Handy-Code wurde inzwischen zurückgesetzt. Bitte die Seite neu laden.', true);
    else if (error.status === 429) melde('Zu viele Versuche. Bitte ein paar Minuten warten.', true);
    else if (/invalid|expired/i.test(error.message)) melde('Der Code stimmt nicht. Nimm den Code, der gerade angezeigt wird, und prüfe, ob die Uhrzeit auf dem Handy automatisch gestellt ist.', true);
    else melde('Prüfen fehlgeschlagen: ' + error.message, true);
    feld.focus(); feld.select();
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); pruefe(); });
  // nach der sechsten Ziffer von selbst weiter
  feld.addEventListener('input', () => { if (feld.value.replace(/\D/g, '').length === 6) pruefe(); });
  $('[data-zw-ab]', box).addEventListener('click', () => abmelden(sb));
}
