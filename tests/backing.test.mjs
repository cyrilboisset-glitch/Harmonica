// Accompagnement : grille de 12 mesures et placement du shuffle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grille, crocheEnTemps, ACCORDS } from '../js/audio/backing.js';
import { midiToName } from '../js/theory.js';

test('Grille de 12 mesures : I I I I / IV IV I I / V IV I I(V)', () => {
  assert.deepEqual(grille(), ['I', 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V']);
  assert.equal(grille({ quickChange: true })[1], 'IV');
});

test('Accords de la jam en Sol : I = Sol, IV = Do, V = Ré', () => {
  assert.equal(midiToName(ACCORDS.I.racine).replace(/\d/, ''), 'G');
  assert.equal(midiToName(ACCORDS.IV.racine).replace(/\d/, ''), 'C');
  assert.equal(midiToName(ACCORDS.V.racine).replace(/\d/, ''), 'D');
});

test('Croches : droites à 0,5 ; shuffle à 2/3 ; les temps ne bougent pas', () => {
  assert.equal(crocheEnTemps(1, 'straight'), 0.5);
  assert.ok(Math.abs(crocheEnTemps(1, 'shuffle') - 2 / 3) < 1e-9);
  for (let i = 0; i < 8; i += 2) assert.equal(crocheEnTemps(i, 'shuffle'), i / 2);
});
