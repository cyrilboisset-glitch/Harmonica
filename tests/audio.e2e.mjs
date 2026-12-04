// Contrôle du son synthétisé (Chromium, rendu hors-ligne) : bonne hauteur, pas de saturation.
// Usage : serveur lancé (npm start), puis node tests/audio.e2e.mjs [url]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL_APP = process.argv[2] || 'http://localhost:8080/';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(URL_APP + 'tests/blank.html');
const res = await page.evaluate(async () => {
  const engine = await import('../js/audio/engine.js');
  const { noteInfo } = await import('../js/theory.js');
  const sr = 44100;
  const notes = [{ hole: 1, draw: false }, { hole: 2, draw: true }, { hole: 4, draw: false }, { hole: 6, draw: true }, { hole: 10, draw: false }, { hole: 3, draw: true, bend: 2 }];
  const ctx = new OfflineAudioContext(1, sr * notes.length, sr);
  await engine.ensureAudio(ctx);
  notes.forEach((n, i) => engine.playNotes([n], i + 0.05, 0.8));
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  // Hauteur par autocorrélation normalisée sur 4096 échantillons au milieu de chaque note
  const out = notes.map((n, i) => {
    const start = Math.floor((i + 0.4) * sr);
    const N = 4096;
    const x = d.subarray(start, start + N);
    const expected = noteInfo(n).freq;
    let best = 0, bestLag = 0;
    const minLag = Math.floor(sr / 2500), maxLag = Math.floor(sr / 200);
    const r = [];
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0, e1 = 0, e2 = 0;
      for (let k = 0; k < N - lag; k++) { s += x[k] * x[k + lag]; e1 += x[k] * x[k]; e2 += x[k + lag] * x[k + lag]; }
      r[lag] = s / Math.sqrt(e1 * e2 + 1e-12);
    }
    // premier pic au-dessus de 0,9 × maximum (évite les erreurs d'octave)
    const mx = Math.max(...r.filter(Boolean));
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (r[lag] >= 0.9 * mx && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) { bestLag = lag; best = r[lag]; break; }
    }
    // interpolation parabolique
    const a = r[bestLag - 1], b = r[bestLag], c = r[bestLag + 1];
    const shift = (a - c) / (2 * (a - 2 * b + c));
    const f = sr / (bestLag + shift);
    const cents = 1200 * Math.log2(f / expected);
    return { note: `${n.draw ? '-' : ''}${n.hole}${"'".repeat(n.bend || 0)}`, expected: +expected.toFixed(2), mesure: +f.toFixed(2), cents: +cents.toFixed(1), corr: +best.toFixed(3) };
  });
  return { peak, out };
});
console.table(res.out);
console.log('crête :', res.peak.toFixed(3));
let fail = res.peak >= 1;
for (const o of res.out) if (Math.abs(o.cents) > 15) fail = true;
await browser.close();
if (fail) { console.error('✗ Son : hauteur fausse ou saturation'); process.exit(1); }
console.log('✓ Son : hauteurs justes (±15 cents, vibrato discret inclus) et pas de saturation');
