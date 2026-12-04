// Détection de hauteur et corrections, sur des signaux de synthèse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPitch, freqToMidi } from '../js/audio/pitch.js';
import { conseil, evaluerNote, identifier, POSITIONS, bilan, DEFAUTS } from '../js/correction.js';
import { noteInfo, parseNoteToken } from '../js/theory.js';

const SR = 48000;
const N = 2048;
const HARM = [1, 0.82, 0.62, 0.5, 0.36, 0.3, 0.22, 0.17, 0.12, 0.1];

// pseudo-aléatoire reproductible
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

function harmonica(freqs, { amp = 0.3, noise = 0.02, offset = 0 } = {}) {
  const buf = new Float32Array(N);
  for (const f of freqs) {
    HARM.forEach((a, k) => {
      const fk = f * (k + 1);
      if (fk > SR / 2) return;
      const ph = rnd() * Math.PI;
      for (let i = 0; i < N; i++) buf[i] += ((amp * a) / freqs.length) * Math.sin((2 * Math.PI * fk * (i + offset)) / SR + ph);
    });
  }
  for (let i = 0; i < N; i++) buf[i] += noise * rnd();
  return buf;
}

test('MPM : toutes les notes de l’harmonica en Do (naturelles et bends) à ±5 cents', () => {
  for (const p of POSITIONS) {
    const f = noteInfo(p).freq;
    const r = detectPitch(harmonica([f]), SR);
    const cents = (freqToMidi(r.freq) - p.midi) * 100;
    assert.ok(Math.abs(cents) < 5, `${p.draw ? '-' : ''}${p.hole}${"'".repeat(p.bend)} : ${cents.toFixed(1)} cents`);
    assert.ok(r.clarity > 0.9, `clarté ${r.clarity}`);
  }
});

test('MPM : silence → rien ; bruit → clarté basse', () => {
  assert.equal(detectPitch(new Float32Array(N), SR).freq, null);
  const noise = new Float32Array(N).map(() => 0.3 * rnd());
  const r = detectPitch(noise, SR);
  assert.ok(r.freq === null || r.clarity < DEFAUTS.clarteMin, `bruit : clarté ${r.clarity}`);
});

test('MPM : accord 1-2-3 soufflé → reconnu comme « pas une note isolée »', () => {
  const chord = [1, 2, 3].map((h) => noteInfo({ hole: h, draw: false }).freq);
  const r = detectPitch(harmonica(chord), SR);
  const midi = r.freq ? freqToMidi(r.freq) : null;
  const isolee = midi !== null && r.clarity >= DEFAUTS.clarteMin && midi > 59.3;
  // si c'est détecté comme une note, ce doit être la plus grave (Do4) — jamais une autre note
  assert.ok(!isolee || Math.abs(midi - 60) < 0.5, `accord pris pour ${midi} (clarté ${r.clarity})`);
});

const trames = (midi, n = 20, extra = {}) => Array.from({ length: n }, () => ({ midi: midi + (rnd() * 0.08), clarity: 0.95, rms: 0.05, ...extra }));
const T = (s) => parseNoteToken(s);

test('Correction : note juste', () => {
  const r = evaluerNote(trames(74), T('-4'));
  assert.equal(r.verdict, 'ok');
});

test('Correction : mauvais trou, même sens → direction donnée', () => {
  const c = conseil(T('4'), 76); // 5 soufflé (Mi5) au lieu de 4 soufflé (Do5)
  assert.equal(c.type, 'trou');
  assert.match(c.detail, /1 trou plus à gauche/);
});

test('Correction : soufflé au lieu d’aspiré', () => {
  const c = conseil(T('-4'), 72); // 4 soufflé au lieu de 4 aspiré
  assert.equal(c.type, 'sens');
  assert.match(c.titre, /Aspire/);
});

test('Correction : Sol4 accepté pour -2 comme pour 3 (même note)', () => {
  assert.equal(conseil(T('-2'), 67).ok, true);
  assert.equal(conseil(T('3'), 67).ok, true);
});

test('Correction : bend involontaire (note naturelle qui descend)', () => {
  const c = conseil(T('-3'), 70.4); // Si4 attendu, joué 60 cents trop bas
  assert.equal(c.ok, false);
  assert.ok(['bas', 'bend-involontaire'].includes(c.type), c.type);
});

test('Correction : bend attendu mais pas fait / pas assez / trop', () => {
  assert.equal(conseil(T("-3''"), 71).type, 'bend-absent');
  assert.equal(conseil(T("-3''"), 70.2).type, 'bend-court');
  assert.equal(conseil(T("-3''"), 68.5).type, 'bend-trop');
  assert.equal(conseil(T("-3''"), 69.1).ok, true);
});

test('Correction : son pas net, silence', () => {
  assert.equal(evaluerNote(trames(74, 20, { clarity: 0.4 }), T('-4')).verdict, 'flou');
  assert.equal(evaluerNote(trames(74, 20, { rms: 0.001 }), T('-4')).verdict, 'absent');
});

test('Identification : préfère la position la plus proche de la note attendue', () => {
  assert.equal(identifier(67, T('-2')).hole, 2);
  assert.equal(identifier(67, T('3')).hole, 3);
  assert.equal(identifier(79, T('-6')).hole, 6); // Sol5 = 6 soufflé
});

test('Bilan : score, erreur fréquente, mesure difficile', () => {
  const b = bilan([
    { verdict: 'ok', bar: 0 },
    { verdict: 'faux', bar: 1, conseil: { type: 'trou' } },
    { verdict: 'faux', bar: 1, conseil: { type: 'trou' } },
    { verdict: 'ok', bar: 2 },
  ]);
  assert.equal(b.score, 50);
  assert.equal(b.typeFrequent, 'trou');
  assert.equal(b.mesureDifficile, 1);
});
