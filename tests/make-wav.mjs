// Génère des fichiers WAV d'harmonica synthétique pour simuler le micro dans les tests E2E.
import { writeFileSync } from 'node:fs';
import { noteInfo, parseNoteToken } from '../js/theory.js';

const SR = 48000;
const H = [1, 0.82, 0.62, 0.5, 0.36, 0.3, 0.22, 0.17, 0.12, 0.1];

/** seq : [[tab | null (silence), secondes], ...] */
export function wav(path, seq, { detune = 0 } = {}) {
  const total = seq.reduce((s, [, d]) => s + d, 0);
  const out = new Float32Array(Math.ceil(total * SR));
  let pos = 0;
  for (const [tok, d] of seq) {
    const n = Math.floor(d * SR);
    if (tok) {
      const f = noteInfo(parseNoteToken(tok)).freq * Math.pow(2, detune / 1200);
      let phase = 0; // phase intégrée : vibrato de ±3,5 cents à 5 Hz
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        const env = Math.min(1, i / (0.03 * SR), (n - i) / (0.03 * SR));
        phase += (2 * Math.PI * f * (1 + 0.002 * Math.sin(2 * Math.PI * 5 * t))) / SR;
        let v = 0;
        H.forEach((a, k) => { if (f * (k + 1) < SR / 2) v += a * Math.sin((k + 1) * phase); });
        out[pos + i] = 0.12 * env * v + 0.004 * (Math.random() * 2 - 1);
      }
    } else for (let i = 0; i < n; i++) out[pos + i] = 0.002 * (Math.random() * 2 - 1);
    pos += n;
  }
  const b = Buffer.alloc(44 + out.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + out.length * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(out.length * 2, 40);
  out.forEach((v, i) => b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  writeFileSync(path, b);
}
