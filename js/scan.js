// Foto eines Belegs wie einen Scan aussehen lassen: Papier freistellen, Schatten ausgleichen, Hintergrund weiß, Schrift kräftig.
// Läuft komplett im Browser. Das Original wird nicht verändert, es entsteht eine zweite Datei.

const MAX = 2200; // längste Kante des Scans in Pixeln

async function bildLaden(datei) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(datei, { imageOrientation: 'from-image' }); } catch { /* weiter mit <img> */ }
  }
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { URL.revokeObjectURL(url); }
}

// Kastenunschärfe über ein Summenbild: schnell auch bei großem Radius
function unschaerfe(werte, b, h, r) {
  const s = new Float64Array((b + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let zeile = 0;
    for (let x = 0; x < b; x++) { zeile += werte[y * b + x]; s[(y + 1) * (b + 1) + x + 1] = s[y * (b + 1) + x + 1] + zeile; }
  }
  const aus = new Float32Array(b * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < b; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(b, x + r + 1);
      const sum = s[y1 * (b + 1) + x1] - s[y0 * (b + 1) + x1] - s[y1 * (b + 1) + x0] + s[y0 * (b + 1) + x0];
      aus[y * b + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return aus;
}

// Papier freistellen: das helle Rechteck finden, das sich vom (dunkleren) Untergrund abhebt
function papierRahmen(hell, b, h) {
  const zeilen = new Float32Array(h), spalten = new Float32Array(b);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) { const v = hell[y * b + x]; zeilen[y] += v / b; spalten[x] += v / h; }
  const schwelle = (arr) => { const s = [...arr].sort((p, q) => p - q); const lo = s[Math.floor(s.length * 0.05)], hi = s[Math.floor(s.length * 0.95)]; return hi - lo < 25 ? null : lo + (hi - lo) * 0.55; };
  const sz = schwelle(zeilen), ss = schwelle(spalten);
  const grenzen = (arr, t) => { let a = 0, e = arr.length - 1; if (t == null) return [a, e]; while (a < e && arr[a] < t) a++; while (e > a && arr[e] < t) e--; return [a, e]; };
  const [y0, y1] = grenzen(zeilen, sz), [x0, x1] = grenzen(spalten, ss);
  const flaeche = ((x1 - x0) * (y1 - y0)) / (b * h);
  // nur zuschneiden, wenn das Ergebnis plausibel ist (sonst lieber das ganze Bild)
  if (flaeche < 0.25 || flaeche > 0.97) return { x: 0, y: 0, b, h };
  const rand = Math.round(Math.min(b, h) * 0.01);
  return { x: Math.max(0, x0 + rand), y: Math.max(0, y0 + rand), b: Math.min(b, x1 - x0 - 2 * rand), h: Math.min(h, y1 - y0 - 2 * rand) };
}

/** Liefert { blob, breite, hoehe } als JPEG im Scan-Look. farbe=true lässt Farben (z. B. Stempel) sichtbar. */
export async function scanAufbereiten(datei, { farbe = false } = {}) {
  const bild = await bildLaden(datei);
  const f = Math.min(1, MAX / Math.max(bild.width, bild.height));
  const b0 = Math.round(bild.width * f), h0 = Math.round(bild.height * f);
  const c0 = document.createElement('canvas'); c0.width = b0; c0.height = h0;
  const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.drawImage(bild, 0, 0, b0, h0);
  bild.close?.();

  // 1. Helligkeit grob (verkleinert) für den Zuschnitt
  const k = 4, bk = Math.max(1, Math.floor(b0 / k)), hk = Math.max(1, Math.floor(h0 / k));
  const ck = document.createElement('canvas'); ck.width = bk; ck.height = hk; ck.getContext('2d').drawImage(c0, 0, 0, bk, hk);
  const dk = ck.getContext('2d').getImageData(0, 0, bk, hk).data;
  const hellK = new Float32Array(bk * hk); for (let i = 0; i < bk * hk; i++) hellK[i] = 0.299 * dk[i * 4] + 0.587 * dk[i * 4 + 1] + 0.114 * dk[i * 4 + 2];
  const r = papierRahmen(hellK, bk, hk);
  const zx = r.x * k, zy = r.y * k, zb = Math.min(b0 - zx, r.b * k), zh = Math.min(h0 - zy, r.h * k);

  // 2. Zuschnitt in volle Auflösung
  const c = document.createElement('canvas'); c.width = zb; c.height = zh;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(c0, zx, zy, zb, zh, 0, 0, zb, zh);
  const img = ctx.getImageData(0, 0, zb, zh), d = img.data, n = zb * zh;
  const hell = new Float32Array(n); for (let i = 0; i < n; i++) hell[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];

  // 3. Hintergrund schätzen (große Unschärfe) und herausrechnen: Schatten und Farbstich verschwinden
  const hinter = unschaerfe(hell, zb, zh, Math.max(8, Math.round(Math.min(zb, zh) / 24)));
  const norm = new Float32Array(n);
  for (let i = 0; i < n; i++) norm[i] = Math.min(1.25, hell[i] / Math.max(24, hinter[i]));

  // 4. Tonwerte: Papier rein weiß, Schrift kräftig dunkel
  const s = Float32Array.from(norm).sort();
  const schwarz = s[Math.floor(n * 0.01)], weiss = Math.min(1, s[Math.floor(n * 0.5)] * 0.97);
  const spanne = Math.max(0.15, weiss - schwarz);
  for (let i = 0; i < n; i++) {
    let v = (norm[i] - schwarz) / spanne; v = v < 0 ? 0 : v > 1 ? 1 : v;
    v = Math.pow(v, 1.6); // Mitteltöne dunkler, damit dünne Schrift lesbar bleibt
    const w = Math.round(v * 255);
    if (farbe) {
      const g = w / Math.max(1, hell[i]);
      d[i * 4] = Math.min(255, d[i * 4] * g); d[i * 4 + 1] = Math.min(255, d[i * 4 + 1] * g); d[i * 4 + 2] = Math.min(255, d[i * 4 + 2] * g);
    } else { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = w; }
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  return { blob, breite: zb, hoehe: zh, zugeschnitten: zb < b0 || zh < h0 };
}
