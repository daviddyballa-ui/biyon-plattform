// Start, Anmeldung per Magic Link, Navigation.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { $, $$, esc, berlinDay, berlinTime, dm, today, toast } from './util.js';
import { initDashboard, loadDashboard } from './dashboard.js';
import { initWochenplan, loadWochenplan } from './wochenplan.js';
import { initRedaktion, loadRedaktion } from './redaktion.js';
import { initProjekte, loadProjekte } from './projekte.js';
import { initRetreats, loadRetreats } from './retreats.js';
import { initTour, loadTour } from './tour.js';
import { initKurse, loadKurse } from './kurse.js';
import { initInspirationen, loadInspirationen } from './inspirationen.js';
import { initTrends, loadTrends } from './trends.js';
import { initPosten, loadPosten } from './posten.js';
import { initNotizen, loadNotizen } from './notizen.js';
import { initPlanen } from './planen.js';
import { initMail } from './mail.js';

const SUPABASE_URL = 'https://mlbkyecjrsmefubnkbxt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LId99Qusyutj-BOS3-cHfg_LWpthen0'; // öffentlicher Schlüssel; Zugriff regeln RLS-Policies
const NAMEN = { 'me@biyon.de': 'Biyon', 'david@biyon.de': 'David' };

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
  retreats: { load: loadRetreats },
  inspirationen: { load: loadInspirationen },
  trends: { load: loadTrends },
  posten: { load: loadPosten },
  notizen: { load: loadNotizen },
};
const TITEL = { dashboard: 'Dashboard', wochenplan: 'Wochenplan', redaktionsplan: 'Redaktionsplan', projekte: 'Projekte', tour: 'Tour', kurse: 'Online-Kurse', retreats: 'Retreats', inspirationen: 'Inspirationen', trends: 'Trends', posten: 'Offene Posten', notizen: 'Notizen' };
let entered = false;
let lastEmail = localStorage.getItem('biyon.email') || '';

/* ---------- Login ---------- */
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
  btn.disabled = false; btn.textContent = 'Login-Link erneut senden';
  if (error) {
    const m = error.message || '';
    if (/signup|not allowed|not found/i.test(m)) setMsg('Diese E-Mail hat keinen Zugang zur Plattform.', true);
    else if (/security purposes|rate/i.test(m)) setMsg('Bitte eine Minute warten und dann erneut senden.', true);
    else setMsg('Senden fehlgeschlagen: ' + m, true);
    return;
  }
  lastEmail = email; localStorage.setItem('biyon.email', email);
  setMsg(`Der Link ist unterwegs an ${email}. Öffne die Mail und tippe auf den Link.`);
  $('#code-form').hidden = false;
});

$('#code-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const token = $('#login-code').value.replace(/\s/g, '');
  if (!token) { $('#login-code').focus(); return; }
  const { error } = await sb.auth.verifyOtp({ email: lastEmail, token, type: 'email' });
  if (error) setMsg('Der Code stimmt nicht oder ist abgelaufen. Bitte einen neuen Link anfordern.', true);
});

$('#logout').addEventListener('click', async () => { await sb.auth.signOut(); showLogin('Du bist abgemeldet.'); });

/* ---------- App ---------- */
let entering = false;
async function enter(session) {
  if (entered || entering) return;
  entering = true;
  try { await doEnter(session); } finally { entering = false; }
}
async function doEnter(session) {
  const email = session.user?.email || '';
  const { data: ok, error } = await sb.rpc('is_plattform_team');
  if (error || !ok) { await sb.auth.signOut(); showLogin(`${email} hat keinen Zugang zur Plattform.`, true); return; }
  entered = true;
  if (/access_token|error_description/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#dashboard');
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = NAMEN[email] || email;
  initDashboard(sb); initWochenplan(sb); initRedaktion(sb); initProjekte(sb); initRetreats(sb); initTour(sb); initKurse(sb); initInspirationen(sb); initTrends(sb); initPosten(sb); initNotizen(sb); initPlanen(sb); initMail(sb);
  route();
  syncStatus();
}

const loaded = new Set();
function route() {
  if (!entered) return;
  let v = location.hash.replace('#', '');
  if (!VIEWS[v]) v = 'dashboard';
  $$('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== v; });
  $$('.tabs a').forEach((a) => (a.dataset.tab === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = TITEL[v] + ' · Biyon Plattform';
  VIEWS[v].load(loaded.has(v)); loaded.add(v);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { if (!/access_token|error/.test(location.hash)) route(); });

async function syncStatus() {
  const { data } = await sb.from('plattform_sync').select('*');
  if (!data?.length) return;
  const name = { instagram: 'Instagram', activecampaign: 'Newsletter', kalender: 'Kalender', insights: 'Insights', meta_ads: 'Werbekosten', trends: 'Trends', trends_tiktok: 'TikTok', leads: 'Leads', storrito: 'Storrito', scheduled: 'Scheduled' };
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
  if (ev === 'SIGNED_OUT' && entered) showLogin('Du bist abgemeldet.');
});
const { data: { session } } = await sb.auth.getSession();
if (session) enter(session);
else if (hashErr.get('error_code') === 'otp_expired' || hashErr.get('error')) {
  history.replaceState(null, '', location.pathname + location.search);
  showLogin('Der Login-Link ist abgelaufen oder wurde schon benutzt. Bitte einen neuen anfordern.', true);
} else showLogin();
