// Trends: Top-Beiträge zu Nischen-Hashtags (Instagram, täglich über die Meta-Schnittstelle) und TikTok Creative Center.
import { TAGE, berlinDay, weekday, dm, nf, esc, icon, $, $$, toast, format, FORMAT_CLASS, previewHtml } from './util.js';

let sb;
let tags = [], posts = [], signale = [], sel = localStorage.getItem('biyon.trend.tag') || 'alle';
let platt = localStorage.getItem('biyon.trend.platt') || 'alle';

export function initTrends(client) {
  sb = client;
  $('#trend-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const tag = $('#trend-tag').value.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '');
    if (!/^[a-z0-9_äöüß]{1,100}$/.test(tag)) { toast('Bitte einen Hashtag ohne Leer- und Sonderzeichen eingeben.'); return; }
    if (tags.some((t) => t.tag === tag)) { toast(`#${tag} ist schon in der Liste`); return; }
    if (tags.length >= 25) { toast('Instagram erlaubt höchstens 30 verschiedene Hashtags pro Woche. Bitte erst einen entfernen.'); return; }
    const { data, error } = await sb.from('trend_hashtags').insert({ tag, position: (tags.at(-1)?.position ?? 0) + 1 }).select().single();
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    tags.push(data); $('#trend-tag').value = ''; render(); toast(`#${tag} hinzugefügt. Beiträge erscheinen nach dem nächsten Abgleich.`);
  });
  $('#trend-tags').addEventListener('click', async (e) => {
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
  $('#trend-platt').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; platt = b.dataset.p; localStorage.setItem('biyon.trend.platt', platt); render(); });
  $('#trend-posts').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    e.preventDefault();
    const p = posts.find((x) => x.id === b.dataset.save);
    const { error } = await sb.from('inspirationen').insert({ url: p.permalink, notiz: `Trend aus #${p.hashtag}` });
    if (error) { toast('Speichern fehlgeschlagen: ' + error.message); return; }
    b.disabled = true; b.textContent = 'Gemerkt'; toast('Zu Inspirationen hinzugefügt');
  });
}

export async function loadTrends() {
  const [a, b, c, d] = await Promise.all([
    sb.from('trend_hashtags').select('*').order('position'),
    sb.from('trend_posts').select('*').order('likes', { ascending: false }).limit(600),
    sb.from('plattform_sync').select('*').eq('quelle', 'trends').maybeSingle(),
    sb.from('trend_signale').select('*').order('rang'),
  ]);
  signale = d.data || [];
  if (a.error || b.error) { $('#trend-posts').innerHTML = `<div class="note">${icon('info')}<span>Trends konnten nicht geladen werden.</span></div>`; return; }
  tags = a.data; posts = b.data; posts.forEach((p) => { p._fmt = format(p); });
  $('#trend-sync').textContent = c.data ? `Zuletzt abgeglichen: ${dm(berlinDay(c.data.letzter_lauf))}` : '';
  render();
}

function render() {
  if (sel !== 'alle' && !tags.some((t) => t.tag === sel)) sel = 'alle';
  $('#trend-tags').innerHTML = `<button type="button" class="tagchip" data-tag="alle" aria-pressed="${sel === 'alle'}">Alle</button>` + tags.map((t) => `
    <span class="tagchip-wrap"><button type="button" class="tagchip" data-tag="${esc(t.tag)}" aria-pressed="${sel === t.tag}">#${esc(t.tag)}<span class="cnt">${posts.filter((p) => p.hashtag === t.tag).length || ''}</span></button><button type="button" class="tagdel" data-deltag="${esc(t.tag)}" aria-label="#${esc(t.tag)} entfernen" title="Entfernen">×</button></span>`).join('');
  $$('#trend-platt button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === platt)));
  renderSignale();
  const shown = posts.filter((p) => (sel === 'alle' || p.hashtag === sel) && (platt === 'alle' || p.plattform === platt)).slice(0, 40);
  if (!posts.length) {
    $('#trend-posts').innerHTML = `<div class="note" style="grid-column:1/-1">${icon('info')}<span>Hier erscheinen jeden Morgen die erfolgreichsten aktuellen Beiträge zu euren Hashtags, von Instagram und TikTok. Das startet, sobald der Instagram-Zugang (Meta-App) oder der Apify-Zugang hinterlegt ist. Die Hashtags oben könnt ihr schon jetzt anpassen.</span></div>`;
    return;
  }
  $('#trend-posts').innerHTML = shown.map((p) => {
    const d = p.zeit ? berlinDay(p.zeit) : null;
    return `<a class="post" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener">
      <div class="post-img">${previewHtml(p, (p.caption || '').slice(0, 80))}</div>
      <div class="post-b">
        <div class="post-t">${esc((p.caption || '').split('\n').find((s) => s.trim()) || 'Ohne Text')}</div>
        <div class="post-m"><span class="chip ${p.plattform === 'tiktok' ? '' : FORMAT_CLASS[p._fmt]}">${p.plattform === 'tiktok' ? 'TikTok' : p._fmt}</span>${p.hashtag ? `<span>#${esc(p.hashtag)}</span>` : ''}${p.autor ? `<span>@${esc(p.autor)}</span>` : ''}</div>
        <div class="post-s" style="grid-template-columns:1fr 1fr auto;align-items:end">
          <div><b>${p.likes == null ? '–' : nf.format(p.likes)}</b><span>Likes</span></div>
          <div><b>${p.views != null ? nf.format(p.views) : p.kommentare == null ? '–' : nf.format(p.kommentare)}</b><span>${p.views != null ? 'Views' : 'Kommentare'}</span></div>
          <button class="btn" type="button" data-save="${esc(p.id)}" title="Zu Inspirationen hinzufügen">Merken</button>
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
    return `<section class="panel"><div class="panel-h"><h2>${titel}</h2><span class="sub">TikTok · Deutschland</span></div><div class="panel-b"><ol class="sig">${l.map((x) => `<li><span class="r num">${x.rang ?? ''}</span><span class="t">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.titel)}</a>` : esc(x.titel)}</span><span class="k num">${x.kennzahl != null ? nf.format(x.kennzahl) + (x.kennzahl_label ? ' ' + esc(x.kennzahl_label) : '') : ''}</span></li>`).join('')}</ol></div></section>`;
  };
  const html = grp('hashtag', 'Trend-Hashtags') + grp('sound', 'Trend-Sounds');
  box.innerHTML = html;
  box.hidden = !html;
}
