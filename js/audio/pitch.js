// Détection de hauteur — méthode MPM (McLeod Pitch Method, « NSDF »).
// Module pur : testé sous Node avec des signaux de synthèse.
//
// Pour chaque décalage τ : n(τ) = 2·Σ x[j]x[j+τ] / Σ (x[j]² + x[j+τ]²)  (entre -1 et 1).
// On garde le premier « pic clé » ≥ k × le plus haut pic : c'est la période. La valeur du pic
// (« clarté ») dit si le son est une note nette (≈1) ou un mélange / du bruit (bas).
// Un accord (plusieurs trous) donne une clarté basse ou une hauteur hors de la tessiture :
// la détection ne vaut que pour des notes isolées.

export const FREQ_MIN = 120; // sous la tessiture (C4 = 261 Hz) : sert à repérer les accords
export const FREQ_MAX = 2400; // au-dessus de C7 (2093 Hz)

export function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/**
 * @param {Float32Array} buf  échantillons (≈ 2048 à 48 kHz)
 * @param {number} sr         fréquence d'échantillonnage
 * @returns {{freq:number|null, clarity:number, rms:number}}
 */
export function detectPitch(buf, sr, { k = 0.9, minFreq = FREQ_MIN, maxFreq = FREQ_MAX } = {}) {
  const N = buf.length;
  const level = rms(buf);
  if (level < 1e-4) return { freq: null, clarity: 0, rms: level };
  const tauMin = Math.max(2, Math.floor(sr / maxFreq));
  const tauMax = Math.min(N - 2, Math.ceil(sr / minFreq));
  const nsdf = new Float32Array(tauMax + 2);

  // énergies cumulées pour m(τ) en O(1)
  const sq = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) sq[i + 1] = sq[i] + buf[i] * buf[i];
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let acf = 0;
    const lim = N - tau;
    for (let j = 0; j < lim; j++) acf += buf[j] * buf[j + tau];
    const m = sq[lim] + (sq[N] - sq[tau]);
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }

  // pics clés : maximum de chaque zone positive après le premier passage par zéro
  const peaks = [];
  let t = 1;
  while (t <= tauMax && nsdf[t] > 0) t++; // sortir du lobe central
  while (t <= tauMax) {
    while (t <= tauMax && nsdf[t] <= 0) t++;
    let best = -1;
    let bi = -1;
    while (t <= tauMax && nsdf[t] > 0) {
      if (nsdf[t] > best) { best = nsdf[t]; bi = t; }
      t++;
    }
    if (bi > 0 && bi >= tauMin) peaks.push(bi);
  }
  if (!peaks.length) return { freq: null, clarity: 0, rms: level };
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  const p = peaks.find((q) => nsdf[q] >= k * top);
  // interpolation parabolique autour du pic
  const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1];
  const den = a - 2 * b + c;
  const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
  const period = p + Math.max(-0.5, Math.min(0.5, shift));
  const clarity = b - 0.25 * (a - c) * shift;
  return { freq: sr / period, clarity: Math.min(1, clarity), rms: level };
}

export const freqToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);
