// Start, Anmeldung per Magic Link, Navigation.
import { createClient } from './vendor/supabase-2.120.1.js';
import { $, $$, esc, berlinDay, berlinTime, dm, today, toast, closePop } from './util.js';
import { subnav, subWaehlen } from './subnav.js';
import { setzeZugang, zugang, darf } from './rechte.js';
import { zweiterSchritt } from './zweitcode.js';
import { initBotschaft } from './botschaft.js';
import { initTeam, loadTeam } from './team.js';
import { initKosten, loadKosten } from './kosten.js';
import { initDashboard, loadDashboard } from './dashboard.js';
import { initInstagram, loadInstagram } from './instagram.js';
import { initAutomationen, loadAutomationen } from './automationen.js';
import { initWochenplan, loadWochenplan } from './wochenplan.js';
import { initRedaktion, loadRedaktion } from './redaktion.js';
import { initProjekte, loadProjekte } from './projekte.js';
import { initRetreats, loadRetreats } from './retreats.js';
import { initTour, loadTour } from './tour.js';
import { initKurse, loadKurse } from './kurse.js';
import { initPodcast, loadPodcast } from './podcast.js';
import { initShop, loadShop } from './shop.js';
import { initInspirationen, loadInspirationen } from './inspirationen.js';
import { initTrends, loadTrends } from './trends.js';
import { initPosten, loadPosten } from './posten.js';
import { initBuchhaltung, loadBuchhaltung } from './buchhaltung.js';
import { initNotizen, loadNotizen } from './notizen.js';
import { initPlanen } from './planen.js';
import { initStories } from './stories.js';
import { initKanaele, loadKanal, KANAELE } from './kanaele.js';
import { initShell } from './shell.js';
import { initMail } from './mail.js';
import { initSprache } from './sprache.js';

const SUPABASE_URL = 'https://mlbkyecjrsmefubnkbxt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LId99Qusyutj-BOS3-cHfg_LWpthen0'; // öffentlicher Schlüssel; Zugriff regeln RLS-Policies

const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
const demo = isLocal && new URLSearchParams(location.search).has('demo');
const sb = demo
  ? (await import('./demo.js')).createDemoClient()
  : createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true } });

const VIEWS = {
  dashboard: { load: loadDashboard },
  wochenplan: { load: loadWochenplan },
  redaktionsplan: { load: loadRedaktion },
  projekte: { load: loadProjekte },
  tour: { load: loadTour },
  kurse: { load: loadKurse },
  podcast: { load: loadPodcast },
  shop: { load: loadShop },
  retreats: { load: loadRetreats },
  inspirationen: { load: loadInspirationen },
  trends: { load: loadTrends },
  posten: { load: loadPosten },
  buchhaltung: { load: loadBuchhaltung },
  notizen: { load: loadNotizen },
  team: { load: loadTeam },
  kosten: { load: loadKosten },
  ...Object.fromEntries(Object.keys(KANAELE).map((k) => [k, { load: (quiet) => { loadKanal(k, quiet); if (k === 'instagram') { loadInstagram(); loadAutomationen(); } } }])),
};
const TITEL = { buchhaltung: 'Buchhaltung', kosten: 'Kosten', dashboard: 'Übersicht', wochenplan: 'Wochenplan', redaktionsplan: 'Redaktionsplan', projekte: 'Projekte', tour: 'Tour', kurse: 'Online-Kurse', podcast: 'Podcast', shop: 'Shop', retreats: 'Retreats', inspirationen: 'Inspirationen', trends: 'Trends', posten: 'Offene Posten', notizen: 'Notizen', team: 'Team', ...Object.fromEntries(Object.entries(KANAELE).map(([k, v]) => [k, v.name])) };
let entered = false;
let lastEmail = localStorage.getItem('biyon.email') || '';

/* ---------- Login ---------- */
initBotschaft();
function showLogin(msg, isErr) {
  entered = false;
  $('#app').hidden = true; $('#login').hidden = false;
  $('#login-email').value = lastEmail;
  setMsg(msg || '', isErr);
  setTimeout(() => (lastEmail ? $('#login-send') : $('#login-email')).focus(), 0);
}
function setMsg(t, err) { const m = $('#login-msg'); m.textContent = t; m.classList.toggle('err', !!err); }

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#login-email').value.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg('Bitte eine gültige E-Mail-Adresse eingeben.', true); $('#login-email').focus(); return; }
  const btn = $('#login-send'); btn.disabled = true; btn.textContent = 'Wird gesendet …'; setMsg('');
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirect } });
  btn.disabled = false; btn.textContent = 'Anmelde-Mail erneut senden';
  if (error) {
    const m = error.message || '';
    if (/signup|not allowed|not found/i.test(m)) setMsg('Diese E-Mail hat keinen Zugang zur Plattform.', true);
    else if (/security purposes|rate/i.test(m)) setMsg('Bitte eine Minute warten und dann erneut senden.', true);
    else setMsg('Senden fehlgeschlagen: ' + m, true);
    return;
  }
  lastEmail = email; localStorage.setItem('biyon.email', email);
  setMsg(`Die Mail ist unterwegs an ${email}. Tippe auf den Link oder gib den Code hier ein.`);
  $('#code-form').hidden = false; $('#login-code').value = ''; $('#login-code').focus();
});

$('#code-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const token = $('#login-code').value.replace(/\s/g, '');
  if (!token) { $('#login-code').focus(); return; }
  const btn = $('#code-form button'); btn.disabled = true; setMsg('');
  const { error } = await sb.auth.verifyOtp({ email: lastEmail, token, type: 'email' });
  btn.disabled = false;
  if (error) { setMsg('Der Code stimmt nicht oder ist abgelaufen. Prüfe die Ziffern oder fordere eine neue Mail an.', true); $('#login-code').select(); }
});

// Nach dem Abmelden neu laden, damit keine Daten der letzten Person im Speicher bleiben
$('#logout').addEventListener('click', () => sb.auth.signOut());

/* ---------- App ---------- */
let entering = false;
async function enter(session) {
  if (entered || entering) return;
  entering = true;
  try { await doEnter(session); } finally { entering = false; }
}
async function doEnter(session) {
  const email = session.user?.email || '';
  const { data, error } = await sb.rpc('mein_zugang');
  if (error) { showLogin('Der Zugang konnte nicht geprüft werden. Bitte die Seite neu laden.', true); return; }
  if (!data?.length) { await sb.auth.signOut(); showLogin(`${email} hat keinen Zugang zur Plattform.`, true); return; }
  if (!(await zweiterSchritt(sb, () => enter(session)))) return;
  setzeZugang(data[0]);
  entered = true;
  if (/access_token|error_description/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#dashboard');
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = zugang().name;
  initShell();
  initDashboard(sb); initInstagram(sb); initAutomationen(sb); initWochenplan(sb); initRedaktion(sb); initProjekte(sb); initRetreats(sb); initTour(sb); initKurse(sb); initPodcast(sb); initShop(sb); initInspirationen(sb); initTrends(sb); initPosten(sb); initBuchhaltung(sb); initNotizen(sb); initPlanen(sb); initStories(sb); initKanaele(sb); initMail(sb); if (zugang().admin) { initTeam(sb); initKosten(sb); }
  initSprache(sb, { laden: () => VIEWS[aktuelleSeite]?.load(true), aktuell: () => aktuelleSeite });
  bereicheFiltern();
  // erst nach dem Start entfernen, die Seiten hängen dort ihre Klicks an
  $$('[data-braucht]').forEach((el) => { if (!darf(el.dataset.braucht)) el.remove(); });
  route();
  syncStatus();
}

// Menü und Seiten auf die freigegebenen Bereiche kürzen. Die Daten selbst sperrt die Datenbank.
function bereicheFiltern() {
  $$('.tabs a').forEach((a) => {
    const erlaubt = (a.dataset.gruppe || a.dataset.tab).split(' ').filter(darf);
    if (!erlaubt.length) { a.remove(); return; }
    if (erlaubt[0] !== a.dataset.tab) a.lastChild.textContent = TITEL[erlaubt[0]];
    a.dataset.tab = erlaubt[0]; a.hash = erlaubt[0];
    if (erlaubt.length > 1) a.dataset.gruppe = erlaubt.join(' '); else delete a.dataset.gruppe;
  });
  if (!$('#side-social-u a')) { $('#side-social')?.remove(); $('#side-social-u')?.remove(); }
  $$('.tabs .side-h').forEach((h) => { if (!h.nextElementSibling?.matches('a, .side-ober')) h.remove(); });
}

// Obermenü Social Media: auf- und zuklappen, Stand merken. Ist eine der Seiten offen, bleibt das Menü auf.
const SOZIAL = 'biyon.social.zu';
function sozialMenue(v) {
  const knopf = $('#side-social'), liste = $('#side-social-u'); if (!knopf) return;
  const auf = !!liste.querySelector(`[data-tab="${v}"]`) || localStorage.getItem(SOZIAL) !== '1';
  knopf.setAttribute('aria-expanded', String(auf)); liste.hidden = !auf;
}
$('#side-social').addEventListener('click', (e) => {
  const auf = e.currentTarget.getAttribute('aria-expanded') !== 'true';
  e.currentTarget.setAttribute('aria-expanded', String(auf)); $('#side-social-u').hidden = !auf;
  localStorage.setItem(SOZIAL, auf ? '0' : '1');
});

// Hauptreiter mit mehreren Seiten (z. B. Social Media: Redaktionsplan und Trends) bekommen oben eine Umschaltleiste.
function gruppenNav(v) {
  const tab = $$('.tabs a[data-gruppe]').find((a) => a.dataset.gruppe.split(' ').includes(v));
  const view = document.querySelector(`[data-view="${v}"]`);
  if (!tab || !view) return;
  let bar = view.querySelector(':scope > .gruppennav');
  if (!bar) { bar = document.createElement('nav'); bar.className = 'gruppennav'; bar.setAttribute('aria-label', tab.textContent.trim()); view.prepend(bar); }
  bar.innerHTML = tab.dataset.gruppe.split(' ').map((x) => `<a href="#${x}"${x === v ? ' aria-current="page"' : ''}>${esc(TITEL[x] || x)}</a>`).join('');
}

const loaded = new Set();
let aktuelleSeite = null;
function route() {
  if (!entered) return;
  let [v, sub] = location.hash.replace('#', '').split('/');
  if (!VIEWS[v]) v = 'dashboard';
  // Kein Zugriff auf diese Seite: zum ersten freigegebenen Bereich
  if (!darf(v)) { v = $('.tabs a')?.dataset.tab; sub = ''; }
  $('#kein-bereich').hidden = !!v;
  if (!v) return;
  // Nur der Unterpunkt hat sich geändert: Seite nicht neu laden
  if (v === aktuelleSeite && loaded.has(v)) {
    if (sub) subWaehlen(v, sub);
    // Stehen die Reiter weiter unten (z. B. Shop unter dem Überblick), bleibt die Seite an dieser Stelle
    const ort = document.querySelector(`[data-view="${v}"] [data-subnav-ort]`);
    if (!ort) window.scrollTo(0, 0);
    else if (ort.getBoundingClientRect().top < 0) ort.scrollIntoView({ block: 'start' });
    return;
  }
  aktuelleSeite = v;
  if (sub) localStorage.setItem('biyon.sub.' + v, sub);
  $$('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== v; });
  $$('.tabs a').forEach((a) => {
    const gruppe = (a.dataset.gruppe || a.dataset.tab).split(' ');
    if (gruppe.includes(v)) { a.setAttribute('aria-current', 'page'); if (a.dataset.gruppe) a.href = '#' + v; } else a.removeAttribute('aria-current');
  });
  sozialMenue(v);
  gruppenNav(v);
  document.title = TITEL[v] + ' · Biyon Plattform';
  VIEWS[v].load(loaded.has(v)); loaded.add(v);
  subnav(document.querySelector(`[data-view="${v}"]`));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { closePop(); if (!/access_token|error/.test(location.hash)) route(); });

async function syncStatus() {
  const { data } = await sb.from('plattform_sync').select('*');
  if (!data?.length) return;
  const name = { buchhaltung: 'Buchhaltung', kosten: 'Kosten', instagram: 'Instagram', activecampaign: 'Newsletter', kalender: 'Kalender', insights: 'Statistiken', meta_ads: 'Werbekosten', trends: 'Trends', trends_tiktok: 'TikTok', trends_x: 'X-Trends', trends_threads: 'Threads-Trends', threads_ideen: 'Threads-Ideen', 'kalender-mac': 'Kalender vom Mac', tour_fluege: 'Flugsuche', trends_woche: 'Ideen der Woche', leads: 'Interessenten', storrito: 'Storrito', scheduled: 'Scheduled', youtube: 'YouTube', 'kanal-zahlen': 'Facebook- und Threads-Zahlen', 'kalender-biyon': 'Biyons Kalender', 'ig-automation': 'Instagram-Automationen' };
  const ig = data.find((r) => r.quelle === 'instagram') || data[0];
  const old = Date.now() - Date.parse(ig.letzter_lauf) > 36 * 3600e3;
  const el = $('#sync-status');
  el.innerHTML = `<span class="dot ${old ? 'old' : ''}" aria-hidden="true"></span>Stand ${dm(berlinDay(ig.letzter_lauf))}, ${berlinTime(ig.letzter_lauf)}`;
  el.title = data.map((r) => `${name[r.quelle] || r.quelle}: ${dm(berlinDay(r.letzter_lauf))} ${berlinTime(r.letzter_lauf)}${r.info ? ' · ' + r.info : ''}`).join('\n');
}

/* ---------- Start ---------- */
const hashErr = new URLSearchParams(location.hash.slice(1));
sb.auth.onAuthStateChange((ev, session) => {
  if (session && (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION')) setTimeout(() => enter(session), 0);
  if (ev === 'SIGNED_OUT' && entered) { entered = false; sessionStorage.setItem('biyon.abgemeldet', '1'); location.replace(location.pathname + location.search); }
});
const { data: { session } } = await sb.auth.getSession();
if (session) enter(session);
else if (hashErr.get('error_code') === 'otp_expired' || hashErr.get('error')) {
  history.replaceState(null, '', location.pathname + location.search);
  showLogin('Der Anmelde-Link ist abgelaufen oder wurde schon benutzt. Bitte einen neuen anfordern.', true);
} else { showLogin({ 1: 'Du bist abgemeldet.', abgelaufen: 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.' }[sessionStorage.getItem('biyon.abgemeldet')] || ''); sessionStorage.removeItem('biyon.abgemeldet'); }
