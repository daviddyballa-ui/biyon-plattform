// Tafelbild der Tour (Feed 4:5, 1080 × 1350, als PNG in doppelter Größe), Layout nach dem Poster-Skript des Teams.
// Ablauf: Das Poster wird unsichtbar als HTML gesetzt (gleiches CSS wie im Skript), dann werden die Positionen
// gemessen und alles auf eine Leinwand gezeichnet. So stimmt das Layout und das Bild lässt sich herunterladen.
// Termine: tafelBild(tour, [{ datum: 'JJJJ-MM-TT', stadt, status: ''|'wenig'|'aus'|'neu', land: null|'at'|'ch' }])

const W = 1080, H = 1350, SCALE = 2;
export const TAFEL = {
  'Eine Reise zum Glück': {
    split: [10, 12, 14], gap: 49,
    bg: '#5A3B28', ink: '#F4E7D4', accent: '#E7B24A',
    aus: '#C0392B', wenig_bg: '#E8B24A', wenig_fg: '#3A2314',
    photo: 'img/tafel-reise.png', photo_pos: { left: -30, width: 372 },
    title: ['Eine Reise', 'zum Glück'], t1col: '#FFFFFF', t2col: '#E7B24A',
    shadow: { color: 'rgba(0,0,0,.55)', blur: 22, y: 3 },
  },
  'Lass uns leben': {
    split: [9, 10, 12], gap: 62,
    bg: '#ECE6D6', ink: '#34382E', accent: '#3E9B50',
    aus: '#C0392B', wenig_bg: '#3E9B50', wenig_fg: '#FFFFFF',
    photo: 'img/tafel-leben.png', photo_pos: { left: -38, width: 392 },
    title: ['Lass uns', 'leben'], eyebrow: 'Die neue Tour', t1col: '#34382E', t2col: '#3E9B50',
    shadow: { color: 'rgba(255,255,255,.6)', blur: 14, y: 2 },
  },
};

let schriften = null;
function ladeSchriften() {
  if (!schriften) {
    const a = new FontFace('TafelAnton', 'url(fonts/Anton.ttf)');
    const b = new FontFace('TafelArchivo', 'url(fonts/ArchivoNarrow.ttf)', { weight: '400 700' });
    schriften = Promise.all([a.load(), b.load()]).then((f) => { f.forEach((x) => document.fonts.add(x)); });
  }
  return schriften;
}
const bilder = {};
function ladeBild(src) {
  if (!bilder[src]) bilder[src] = new Promise((ok, fehler) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fehler; i.src = src; });
  return bilder[src];
}

/** Aufteilung auf drei Spalten im Verhältnis des Original-Layouts (Spalte 1 bleibt kürzer wegen Foto und Titel). */
function aufteilen(n, [a, b, c]) {
  const s = a + b + c;
  const s1 = Math.round((n * a) / s), s2 = Math.round((n * b) / s);
  return [s1, s2, n - s1 - s2];
}
const datumKurz = (iso) => { const [j, m, t] = iso.split('-'); return `${t}.${m}.${j.slice(2)}`; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Text mit Grundlinien-Markierung; aus der Markierung liest das Zeichnen die genaue Grundlinie
const T = (cls, text) => `<span class="${cls} tx">${esc(text)}<i class="bl"></i></span>`;

function html(cfg, termine) {
  const [n1, n2] = aufteilen(termine.length, cfg.split);
  const spalten = [termine.slice(0, n1), termine.slice(n1, n1 + n2), termine.slice(n1 + n2)];
  const badge = (s) => s === 'aus' ? `<span class="bd aus">${T('ln', 'AUSVERKAUFT')}</span>`
    : s === 'wenig' ? `<span class="bd wenig">${T('ln', 'WENIG')}<br>${T('ln', 'KARTEN')}</span>`
      : s === 'neu' ? `<span class="bd neu">${T('ln', 'NEU')}</span>` : '';
  const flagge = (l) => l ? `<span class="flag ${l}" data-land="${l}"></span>` : '';
  const tickets = `<div class="tickets">${T('tk', 'TICKETS UNTER')}<br>${T('tk', 'BIYON.DE/TOUR')}<span class="u">${T('tu', '& BEI EVENTIM')}</span></div>`;
  const cols = spalten.map((c, i) => `<div class="col">${c.map((t) => `<div class="row">${T('dt', datumKurz(t.datum))}${T('ct', t.stadt.toUpperCase())}${flagge(t.land)}${badge(t.status)}</div>`).join('')}${i === 1 ? tickets : ''}</div>`).join('');
  return `<div class="grid">${cols}</div>
    <img class="photo" alt="" src="${cfg.photo}" style="left:${cfg.photo_pos.left}px;width:${cfg.photo_pos.width}px">
    <div class="tourtitle">${cfg.eyebrow ? `<div class="eyebrow">${T('eb', cfg.eyebrow.toUpperCase())}</div>` : ''}<div class="l1">${T('t1', cfg.title[0].toUpperCase())}</div><div class="l2">${T('t2', cfg.title[1].toUpperCase())}</div></div>`;
}

function css(cfg) {
  return `
.tp{position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;overflow:hidden;background:${cfg.bg};color:${cfg.ink};pointer-events:none}
.tp *{margin:0;padding:0;box-sizing:border-box}
.tp .bl{display:inline-block;width:0;height:0;vertical-align:baseline}
.tp .grid{position:absolute;top:48px;left:70px;right:70px;display:grid;grid-template-columns:1fr 1fr 1.13fr;column-gap:20px;align-items:start}
.tp .col{display:flex;flex-direction:column;gap:${cfg.gap}px}
.tp .row{display:flex;flex-wrap:nowrap;align-items:baseline;gap:8px}
.tp .dt{font-family:TafelAnton;font-size:30px;letter-spacing:-.5px;color:${cfg.accent};display:inline-block;width:101px;flex:0 0 auto}
.tp .ct{font-family:TafelAnton;font-size:30px;letter-spacing:.2px;line-height:.9;white-space:nowrap}
.tp .flag{height:23px;margin-left:9px;align-self:center;display:inline-block}
.tp .flag.at{width:34px}.tp .flag.ch{width:23px}
.tp .bd{font-family:TafelArchivo;font-weight:700;border-radius:5px;line-height:.9;white-space:nowrap;color:#fff;align-self:center;margin-left:-14px;position:relative;font-size:15px}
.tp .bd .ln{display:inline}
.tp .bd.aus{padding:4px 8px;background:${cfg.aus}}
.tp .bd.wenig{padding:3px 7px;text-align:center;background:${cfg.wenig_bg};color:${cfg.wenig_fg}}
.tp .bd.neu{padding:4px 9px;background:${cfg.accent};color:${cfg.bg}}
.tp .photo{position:absolute;bottom:0;height:auto}
.tp .tourtitle{position:absolute;left:42px;bottom:44px;font-family:TafelAnton;line-height:.80}
.tp .tourtitle .l1,.tp .tourtitle .l2{font-size:62px;letter-spacing:1px}
.tp .tourtitle .l1{color:${cfg.t1col}}.tp .tourtitle .l2{color:${cfg.t2col}}
.tp .eyebrow{display:inline-block;font-family:TafelArchivo;font-weight:700;font-size:22px;letter-spacing:2px;margin-bottom:14px;color:#fff;background:${cfg.accent};padding:7px 14px;border-radius:6px;line-height:normal}
.tp .tickets{margin-top:4px;font-family:TafelAnton;font-size:32px;line-height:.96}
.tp .tickets .u{font-size:18px;font-family:TafelArchivo;font-weight:700;display:block;margin-top:8px;letter-spacing:.3px;color:${cfg.accent};line-height:normal}`;
}

// Drehungen und Verschiebungen der Badges aus dem Skript (CSS-Transform, um die Mitte)
const DREHUNG = { aus: { y: -12, deg: -4 }, wenig: { y: -12, deg: -3 }, neu: { y: 0, deg: 0 } };

function textZeichnen(c, el, root) {
  const cs = getComputedStyle(el), bl = el.querySelector('.bl');
  const r = el.getBoundingClientRect(), b = bl.getBoundingClientRect();
  const text = el.firstChild.nodeValue;
  c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  c.fillStyle = cs.color;
  const ls = parseFloat(cs.letterSpacing) || 0;
  const x = r.left - root.left, y = b.top - root.top;
  if ('letterSpacing' in c) { c.letterSpacing = `${ls}px`; c.fillText(text, x, y); c.letterSpacing = '0px'; return; }
  let px = x; for (const ch of text) { c.fillText(ch, px, y); px += c.measureText(ch).width + ls; }
}

function flaggeZeichnen(c, land, x, y, w, h) {
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 2); c.clip();
  if (land === 'at') { c.fillStyle = '#ED2939'; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; c.fillRect(x, y + h / 3, w, h / 3); }
  else { c.fillStyle = '#D52B1E'; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; c.fillRect(x + w * 13 / 32, y + h * 6 / 32, w * 6 / 32, h * 20 / 32); c.fillRect(x + w * 6 / 32, y + h * 13 / 32, w * 20 / 32, h * 6 / 32); }
  c.restore();
  c.save(); c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1; c.beginPath(); c.roundRect(x - 0.5, y - 0.5, w + 1, h + 1, 2.5); c.stroke(); c.restore();
}

/** Baut das Tafelbild und gibt die Leinwand (2160 × 2700) zurück. */
export async function tafelBild(tour, termine) {
  const cfg = TAFEL[tour];
  if (!cfg) throw new Error('Für diese Tour gibt es noch kein Tafelbild-Layout');
  await ladeSchriften();
  const foto = await ladeBild(cfg.photo);
  const style = document.createElement('style'); style.textContent = css(cfg);
  const box = document.createElement('div'); box.className = 'tp'; box.innerHTML = html(cfg, termine);
  document.head.appendChild(style); document.body.appendChild(box);
  try {
    await box.querySelector('.photo').decode().catch(() => {});
    const root = box.getBoundingClientRect();
    const cv = document.createElement('canvas'); cv.width = W * SCALE; cv.height = H * SCALE;
    const c = cv.getContext('2d'); c.scale(SCALE, SCALE); c.textBaseline = 'alphabetic';
    c.fillStyle = cfg.bg; c.fillRect(0, 0, W, H);

    // 1) Termine, Flaggen und Tickets
    box.querySelectorAll('.grid .tx').forEach((el) => { if (!el.closest('.bd')) textZeichnen(c, el, root); });
    box.querySelectorAll('.flag').forEach((f) => { const r = f.getBoundingClientRect(); flaggeZeichnen(c, f.dataset.land, r.left - root.left, r.top - root.top, r.width, r.height); });
    // 2) Foto
    const p = box.querySelector('.photo').getBoundingClientRect();
    c.drawImage(foto, p.left - root.left, p.top - root.top, p.width, p.height);
    // 3) Badges (über Foto und Text), gedreht um ihre Mitte wie im CSS
    box.querySelectorAll('.bd').forEach((bd) => {
      const art = ['aus', 'wenig', 'neu'].find((k) => bd.classList.contains(k)), d = DREHUNG[art];
      const r = bd.getBoundingClientRect(), cs = getComputedStyle(bd);
      const cx = r.left - root.left + r.width / 2, cy = r.top - root.top + r.height / 2;
      c.save(); c.translate(cx, cy + d.y); c.rotate((d.deg * Math.PI) / 180); c.translate(-cx, -cy);
      c.fillStyle = cs.backgroundColor; c.beginPath(); c.roundRect(r.left - root.left, r.top - root.top, r.width, r.height, 5); c.fill();
      bd.querySelectorAll('.tx').forEach((el) => textZeichnen(c, el, root));
      c.restore();
    });
    // 4) Tour-Titel mit Schatten, darüber das Etikett „Die neue Tour“
    const eb = box.querySelector('.eyebrow');
    if (eb) {
      const r = eb.getBoundingClientRect(), cx = r.left - root.left + r.width / 2, cy = r.top - root.top + r.height / 2;
      c.save(); c.translate(cx, cy); c.rotate((-3 * Math.PI) / 180); c.translate(-cx, -cy);
      c.shadowColor = 'rgba(0,0,0,.18)'; c.shadowBlur = 10; c.shadowOffsetY = 2;
      c.fillStyle = cfg.accent; c.beginPath(); c.roundRect(r.left - root.left, r.top - root.top, r.width, r.height, 6); c.fill();
      c.shadowColor = 'transparent'; textZeichnen(c, eb.querySelector('.tx'), root);
      c.restore();
    }
    c.save(); c.shadowColor = cfg.shadow.color; c.shadowBlur = cfg.shadow.blur; c.shadowOffsetY = cfg.shadow.y;
    box.querySelectorAll('.tourtitle .l1 .tx, .tourtitle .l2 .tx').forEach((el) => textZeichnen(c, el, root));
    c.restore();
    return cv;
  } finally { box.remove(); style.remove(); }
}
