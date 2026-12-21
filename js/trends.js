// Trends: Top-Beiträge zu Nischen-Hashtags (TikTok, X und Threads über Apify) und auffällig starke Beiträge
// englischer Vorbild-Profile auf Instagram (Edge Function trends-instagram, Vergleich mit dem Üblichen je Profil).
import { darf } from './rechte.js';
import { TAGE, berlinDay, weekday, dm, nf, esc, icon, $, $$, toast, format, FORMAT_CLASS, previewHtml } from './util.js';

let sb;
let vorbilder = [], selV = 'alle';
let tags = [], posts = [], signale = [], sel = localStorage.getItem('biyon.trend.tag') || 'alle';
let platt = localStorage.getItem('biyon.trend.platt') || 'alle';
const PLATT = { tiktok: 'TikTok', x: 'X', threads: 'Threads' };
const LAND = { US: 'USA', DE: 'Deutschland', GB: 'Großbritannien' };
const kompakt = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 1 });
const gross = (n) => (n >= 1e6 ? kompakt : nf).format(n);
const textPost = (p) => (p.plattform === 'x' || p.plattform === 'threads') && !p.media_url;

export function initTrends(client) {
  sb = client;
  $('#trend-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (platt === 'instagram') { vorbildNeu(); return; }
    const tag = $('#trend-tag').value.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '');
    if (/[äöüß]/.test(tag)) { toast('Bitte englische Hashtags verwenden, zum Beispiel #happiness statt #glück.'); return; }
    if (!/^[a-z0-9_]{1,100}$/.test(tag)) { toast('Bitte einen englischen Hashtag ohne Leer- und Sonderzeichen eingeben.'); return; }
    if (tags.some((t) => t.tag === tag)) { toast(`#${tag} ist schon in der Liste`); return; }
    if (tags.length >= 25) { toast('Mehr als 25 Hashtags gehen nicht. Bitte erst einen entfernen.'); return; }
    const { data, error } = await sb.from('trend_hashtags').insert({ tag, position: (tags.at(-1)?.position ?? 0) + 1 }).select().single();
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    tags.push(data); $('#trend-tag').value = ''; render(); toast(`#${tag} hinzugefügt. Beiträge erscheinen nach dem nächsten Abgleich.`);
  });
  $('#trend-tags').addEventListener('click', async (e) => {
    const vb = e.target.closest('[data-vb]'), vw = e.target.closest('[data-delvb]');
    if (vb) { selV = vb.dataset.vb; render(); return; }
    if (vw) {
      const name = vw.dataset.delvb, { error } = await sb.from('trend_vorbilder').delete().eq('name', name);
      if (error) { toast(error.message); return; }
      vorbilder = vorbilder.filter((v) => v.name !== name); if (selV === name) selV = 'alle'; render(); toast(`@${name} entfernt`);
      return;
    }
    const del = e.target.closest('[data-deltag]');
    if (del) {
      const tag = del.dataset.deltag;
      const { error } = await sb.from('trend_hashtags').delete().eq('tag', tag);
      if (error) { toast(error.message); return; }
      tags = tags.filter((t) => t.tag !== tag); posts = posts.filter((p) => p.hashtag !== tag); if (sel === tag) sel = 'alle'; render();
      return;
    }
    const b = e.target.closest('[data-tag]'); if (!b) return;
    sel = b.dataset.tag; localStorage.setItem('biyon.trend.tag', sel); render();
  });
  $('#trend-woche')?.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-wi-copy]');
    if (c) { const x = $('#trend-woche')._ideen?.[+c.dataset.wiCopy]; if (x) { await navigator.clipboard.writeText(`${x.hook}\n\n${x.text}`); toast('Text kopiert'); } return; }
    const b = e.target.closest('#trend-woche-neu'); if (!b) return;
    b.disabled = true; b.textContent = 'Wird erstellt …';
    const { data, error } = await sb.functions.invoke('trends-wochenbericht', { body: {} });
    b.disabled = false; b.textContent = 'Neu erstellen';
    if (error || !data?.ok) { toast('Nicht erstellt: ' + (data?.reason || error?.message || 'Fehler')); return; }
    toast(`${data.anzahl} neue Ideen`); ladeWoche();
  });
  $('#trend-platt').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; platt = b.dataset.p; localStorage.setItem('biyon.trend.platt', platt); render(); });
  $('#trend-posts').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    e.preventDefault();
    const p = posts.find((x) => x.id === b.dataset.save);
    // Text-Posts (X, Threads) bringen ihren Originaltext mit und werden gleich ins Deutsche und in Biyons Worte übertragen
    const text = (p.plattform === 'x' || p.plattform === 'threads') && p.caption ? { transkript: p.caption, transkript_status: 'fertig', autor: p.autor } : {};
    const { data, error } = await sb.from('inspirationen').insert({ url: p.permalink, notiz: p.hashtag ? `Trend aus #${p.hashtag}` : 'Trend', ...text }).select('id').single();
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    b.disabled = true; b.textContent = 'Gemerkt';
    if (text.transkript) { toast('Gemerkt, wird jetzt ins Deutsche übertragen'); sb.functions.invoke('reel-transkript', { body: { id: data.id, aktion: 'uebersetzen' } }); }
    else toast('Zu Inspirationen hinzugefügt');
  });
}

/** Instagram-Profil als Vorbild aufnehmen und seine Beiträge gleich laden. */
async function vorbildNeu() {
  const feld = $('#trend-tag'), name = feld.value.trim().toLowerCase().replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/[/?].*$/, '').replace(/^@/, '');
  if (!/^[a-z0-9._]{1,30}$/.test(name)) { toast('Bitte einen Instagram-Namen eingeben, zum Beispiel jayshetty.'); return; }
  if (vorbilder.some((v) => v.name === name)) { toast(`@${name} ist schon in der Liste`); return; }
  if (vorbilder.length >= 40) { toast('Mehr als 40 Profile gehen nicht. Bitte erst eines entfernen.'); return; }
  const { error } = await sb.from('trend_vorbilder').insert({ name, position: (vorbilder.at(-1)?.position ?? 0) + 1 });
  if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
  feld.value = ''; toast(`@${name} wird geladen …`);
  const { data } = await sb.functions.invoke('trends-instagram', { body: { name } });
  if (data?.ok) toast(`@${name}: ${data.anzahl} Beiträge geladen`); else toast(`@${name} kann nicht gelesen werden. Das geht nur bei Business- und Creator-Konten.`);
  loadTrends();
}

// Wochen-Zusammenfassung (Funktion trends-wochenbericht, montags per Cron): 5 deutsche Post-Ideen aus den stärksten US-Beiträgen
const PLATT_NAME = { x: 'X', threads: 'Threads', tiktok: 'TikTok', instagram: 'Instagram' };
async function ladeWoche() {
  const box = $('#trend-woche'); if (!box) return;
  const { data, error } = await sb.from('trend_wochenbericht').select('*').order('woche', { ascending: false }).limit(1).maybeSingle();
  if (error) { box.hidden = true; return; }
  box.hidden = false;
  if (!data) { $('#trend-woche-sub').textContent = ''; $('#trend-woche-body').innerHTML = `<p class="merch-ok">Jeden Montag früh entstehen hier 5 Post-Ideen auf Deutsch aus den stärksten US-Beiträgen der Woche.</p>`; return; }
  $('#trend-woche-sub').textContent = `Woche ab ${dm(data.woche)} · erstellt ${dm(berlinDay(data.erstellt_at))}`;
  $('#trend-woche-body').innerHTML = `<ol class="wi-liste">${(data.ideen || []).map((x, i) => `<li class="wi">
    <div class="wi-kopf"><span class="wi-format">${esc(x.format || '')}</span><b>${esc(x.titel || '')}</b></div>
    <p class="wi-hook">${esc(x.hook || '')}</p>
    <p class="wi-text">${esc(x.text || '').replace(/\n/g, '<br>')}</p>
    <div class="wi-fuss"><span>${esc(x.warum || '')}</span>
      ${x.quelle?.permalink ? `<a href="${esc(x.quelle.permalink)}" target="_blank" rel="noopener">Original auf ${esc(PLATT_NAME[x.quelle.plattform] || x.quelle.plattform)}${x.quelle.likes ? ` · ${nf.format(x.quelle.likes)} Likes` : ''}</a>` : ''}
      <button type="button" class="btn ghost" data-wi-copy="${i}">Text kopieren</button></div>
  </li>`).join('')}</ol>`;
  box._ideen = data.ideen || [];
}

// TikToks Bildlinks laufen nach sechs Stunden ab, deshalb liegen die Vorschaubilder im eigenen geschützten Speicher
async function eigeneBilder() {
  const mit = posts.filter((p) => p.bild_pfad); if (!mit.length) return;
  const { data } = await sb.storage.from('trend-bilder').createSignedUrls(mit.map((p) => p.bild_pfad), 86400);
  const url = new Map((data || []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  mit.forEach((p) => { p.media_url = url.get(p.bild_pfad) || p.media_url; });
}

export async function loadTrends() {
  ladeWoche();
  const [a, b, c, d, v] = await Promise.all([
    sb.from('trend_hashtags').select('*').order('position'),
    sb.from('trend_posts').select('*').order('likes', { ascending: false }).limit(600),
    sb.from('plattform_sync').select('*').eq('quelle', 'trends').maybeSingle(),
    sb.from('trend_signale').select('*').order('rang'),
    sb.from('trend_vorbilder').select('*').order('position'),
  ]);
  signale = d.data || []; vorbilder = v.data || [];
  if (a.error || b.error) { $('#trend-posts').innerHTML = `<div class="note">${icon('info')}<span>Trends konnten nicht geladen werden.</span></div>`; return; }
  tags = a.data; posts = b.data; posts.forEach((p) => { p._fmt = format(p); });
  await eigeneBilder();
  $('#trend-sync').textContent = c.data ? `Zuletzt abgeglichen: ${dm(berlinDay(c.data.letzter_lauf))}` : '';
  render();
}

function render() {
  if (sel !== 'alle' && !tags.some((t) => t.tag === sel)) sel = 'alle';
  const ig = platt === 'instagram';
  $('#trend-tag').placeholder = ig ? 'Instagram-Profil, z. B. jayshetty' : 'Englischer Hashtag, z. B. selfcare';
  document.querySelector('label[for="trend-tag"]').textContent = ig ? 'Instagram-Profil hinzufügen' : 'Hashtag hinzufügen';
  if (!vorbilder.some((x) => x.name === selV)) selV = 'alle';
  $('#trend-tags').innerHTML = ig ? `<button type="button" class="tagchip" data-vb="alle" aria-pressed="${selV === 'alle'}">Alle Vorbilder</button>` + vorbilder.map((x) => `
    <span class="tagchip-wrap${x.fehler ? ' tag-fehler' : ''}"${x.fehler ? ` title="${esc(x.fehler)}"` : ''}><button type="button" class="tagchip" data-vb="${esc(x.name)}" aria-pressed="${selV === x.name}">@${esc(x.name)}</button><button type="button" class="tagdel" data-delvb="${esc(x.name)}" aria-label="@${esc(x.name)} entfernen" title="Entfernen">×</button></span>`).join('')
    : `<button type="button" class="tagchip" data-tag="alle" aria-pressed="${sel === 'alle'}">Alle</button>` + tags.map((t) => `
    <span class="tagchip-wrap"><button type="button" class="tagchip" data-tag="${esc(t.tag)}" aria-pressed="${sel === t.tag}">#${esc(t.tag)}<span class="cnt">${posts.filter((p) => p.hashtag === t.tag).length || ''}</span></button><button type="button" class="tagdel" data-deltag="${esc(t.tag)}" aria-label="#${esc(t.tag)} entfernen" title="Entfernen">×</button></span>`).join('');
  $$('#trend-platt button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === platt)));
  renderSignale();
  $('#trend-hinweis').textContent = ig ? 'Letzte 30 Tage, verglichen mit dem Üblichen je Profil' : '';
  const shown = ig ? posts.filter((p) => p.plattform === 'instagram' && (selV === 'alle' || p.autor === selV)).sort((a, b) => (b.faktor || 0) - (a.faktor || 0)).slice(0, 40)
    : posts.filter((p) => (sel === 'alle' || p.hashtag === sel) && (platt === 'alle' || p.plattform === platt)).slice(0, 40);
  if (!posts.length) {
    $('#trend-posts').innerHTML = `<div class="note" style="grid-column:1/-1">${icon('info')}<span>Hier erscheinen jeden Morgen die erfolgreichsten aktuellen Beiträge zu euren Hashtags, von Instagram, TikTok, X und Threads. Das startet, sobald der Instagram-Zugang (Meta-App) oder der Apify-Zugang hinterlegt ist. Die Hashtags oben könnt ihr schon jetzt anpassen.</span></div>`;
    return;
  }
  if (!shown.length) { $('#trend-posts').innerHTML = '<div class="empty" style="grid-column:1/-1">Dazu gibt es gerade keine Beiträge.</div>'; return; }
  $('#trend-posts').innerHTML = shown.map((p) => {
    const d = p.zeit ? berlinDay(p.zeit) : null;
    return `<a class="post" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener">
      <div class="post-img">${textPost(p) ? `<div class="pv-text">${esc((p.caption || '').slice(0, 280))}</div>` : previewHtml(/\.mp4(\?|$)/i.test(p.media_url || '') ? p : { thumbnail_url: p.media_url }, (p.caption || '').slice(0, 80))}${p.faktor >= 1.5 ? `<span class="tr-faktor" title="Likes im Vergleich zum üblichen Beitrag dieses Profils">${p.faktor >= 10 ? nf.format(Math.round(p.faktor)) : nf.format(p.faktor)}× so stark</span>` : ''}</div>
      <div class="post-b">
        ${textPost(p) ? '' : `<div class="post-t">${esc((p.caption || '').split('\n').find((s) => s.trim()) || 'Ohne Text')}</div>`}
        <div class="post-m"><span class="chip ${PLATT[p.plattform] ? '' : FORMAT_CLASS[p._fmt]}">${PLATT[p.plattform] || p._fmt}</span>${p.hashtag ? `<span>#${esc(p.hashtag)}</span>` : ''}${p.autor ? `<span>@${esc(p.autor)}</span>` : ''}</div>
        <div class="post-s tr-s">
          <div><b>${p.likes == null ? '–' : gross(p.likes)}</b><span>Likes</span></div>
          <div><b>${p.views != null ? gross(p.views) : p.reposts != null ? nf.format(p.reposts) : p.kommentare == null ? '–' : nf.format(p.kommentare)}</b><span>${p.views != null ? 'Aufrufe' : p.reposts != null ? 'Geteilt' : 'Kommentare'}</span></div>
          ${darf('inspirationen') ? `<button class="btn" type="button" data-save="${esc(p.id)}" title="Zu Inspirationen hinzufügen">Merken</button>` : ''}
        </div>
        ${d ? `<div class="post-m">${TAGE[weekday(d)]}, ${dm(d)}</div>` : ''}
      </div></a>`;
  }).join('');
}

function renderSignale() {
  const box = $('#trend-signale');
  const grp = (typ, titel) => {
    const l = signale.filter((x) => x.typ === typ).slice(0, 10);
    if (!l.length) return '';
    return `<section class="panel"><div class="panel-h"><h2>${titel}</h2><span class="sub">TikTok · ${esc(LAND[l[0].land] || l[0].land || 'USA')}</span></div><div class="panel-b"><ol class="sig">${l.map((x) => `<li><span class="r num">${x.rang ?? ''}</span><span class="t">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.titel)}</a>` : esc(x.titel)}</span><span class="k num">${x.kennzahl != null ? nf.format(x.kennzahl) + (x.kennzahl_label ? ' ' + esc(x.kennzahl_label) : '') : ''}</span></li>`).join('')}</ol></div></section>`;
  };
  const html = grp('hashtag', 'Trend-Hashtags') + grp('sound', 'Trend-Sounds');
  box.innerHTML = html;
  box.hidden = !html;
}
