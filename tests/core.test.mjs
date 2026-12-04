// Tests automatiques : node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SOUFFLE, ASPIRE, noteInfo, midiToFreq, noteToMidi, bendMax, bendMaxTheorique, parseNoteToken,
} from '../js/theory.js';
import { parseTab, timeline, feelMap, secondsPerBeat } from '../js/tab.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// ---------- (a) durée totale lue = somme des durées × 60/tempo (swing inclus) ----------
test('(a) durée totale straight = somme des durées × 60/tempo', () => {
  const tab = parseTab('tempo=80 mesure=4/4 feel=straight\n| -2:1 -3:1 4:2 | [1 2 3]:2 r:1 -2:1 |');
  const somme = tab.events.reduce((s, e) => s + e.dur, 0);
  const { duration, items } = timeline(tab);
  close(duration, (somme * 60) / 80);
  close(items.at(-1).t1, duration);
});

test('(a) durée totale shuffle identique (le swing déplace les notes, pas la durée)', () => {
  const txt = 'tempo=96 mesure=4/4 feel=shuffle\n| -2:0.5 -2:0.5 -3:0.5 4:0.5 -4:1 r:1 | [-1 -2 -3]:0.5 [1 2 3]:0.5 -2:3 |';
  const tab = parseTab(txt);
  const somme = tab.events.reduce((s, e) => s + e.dur, 0);
  close(timeline(tab).duration, (somme * 60) / 96);
  // somme des durées réellement jouées = durée totale (aucun trou, aucun chevauchement)
  const { items } = timeline(tab);
  close(items.reduce((s, it) => s + (it.t1 - it.t0), 0), (somme * 60) / 96);
});

test('(a) shuffle : croches en rapport 2:1 (longue-brève)', () => {
  const tab = parseTab('tempo=60 feel=shuffle\n| 4:0.5 4:0.5 4:0.5 4:0.5 4:2 |');
  const { items } = timeline(tab);
  close(items[0].t1 - items[0].t0, 2 / 3);
  close(items[1].t1 - items[1].t0, 1 / 3);
  close((items[0].t1 - items[0].t0) / (items[1].t1 - items[1].t0), 2);
  close(items[2].t0, 1); // la paire suivante repart sur le temps
});

test('(a) vitesse 50 % : durée doublée', () => {
  const tab = parseTab('tempo=100\n| 4:4 |');
  close(timeline(tab, { speed: 0.5 }).duration, 4 * 60 / 50);
  close(secondsPerBeat(100, 0.5), 1.2);
});

test('(a) boucle sur une plage de mesures', () => {
  const tab = parseTab('tempo=120\n| 4:4 | -4:4 | 5:4 |');
  const tl = timeline(tab, { fromBar: 1, toBar: 2 });
  close(tl.duration, 8 * 0.5);
  close(tl.items[0].t0, 0);
  assert.equal(tl.items.length, 2);
});

test('feelMap : temps entiers inchangés', () => {
  for (let b = 0; b < 8; b++) close(feelMap(b, 'shuffle'), b);
  close(feelMap(0.5, 'shuffle'), 2 / 3);
});

// ---------- (b) fréquences de référence ----------
test('(b) 1 soufflé = C4 ≈ 261,63 Hz', () => {
  const n = noteInfo({ hole: 1, draw: false });
  assert.equal(n.name, 'C4');
  close(n.freq, 261.63, 0.005);
});

test('(b) 2 aspiré = G4 ≈ 392,00 Hz', () => {
  const n = noteInfo({ hole: 2, draw: true });
  assert.equal(n.name, 'G4');
  close(n.freq, 392.0, 0.005);
});

test('(b) A4 = 440 Hz et 6 aspiré = A5 = 880 Hz', () => {
  close(midiToFreq(69), 440);
  close(noteInfo({ hole: 6, draw: true }).freq, 880);
});

test('(b) accordage Richter en Do', () => {
  assert.deepEqual(SOUFFLE.map((n) => n[0]).join(''), 'CEGCEGCEGC');
  assert.deepEqual(ASPIRE.map((n) => n[0]).join(''), 'DGBDFABDFA');
  assert.equal(noteToMidi('C4'), 60);
  // 2 aspiré et 3 soufflé : même note (Sol)
  assert.equal(noteInfo({ hole: 2, draw: true }).midi, noteInfo({ hole: 3, draw: false }).midi);
});

// ---------- (c) grille de bends ----------
test('(c) table de bends sourcée = déduction physique (écart entre anches − 1 demi-ton)', () => {
  for (let h = 1; h <= 10; h++) {
    for (const draw of [true, false]) {
      assert.equal(bendMax(h, draw), bendMaxTheorique(h, draw), `trou ${h} ${draw ? 'aspiré' : 'soufflé'}`);
    }
  }
});

test('(c) bends aspirés uniquement sur 1-6, soufflés uniquement sur 7-10', () => {
  for (let h = 1; h <= 10; h++) {
    if (h >= 7) assert.equal(bendMax(h, true), 0);
    if (h <= 6) assert.equal(bendMax(h, false), 0);
  }
});

test('(c) notes de bend attendues', () => {
  const nom = (t) => noteInfo(parseNoteToken(t)).name;
  assert.equal(nom("-1'"), 'Db4');
  assert.equal(nom("-2''"), 'F4');
  assert.equal(nom("-3'''"), 'Ab4');
  assert.equal(nom("-4'"), 'Db5');
  assert.equal(nom("-6'"), 'Ab5');
  assert.equal(nom("8'"), 'Eb6');
  assert.equal(nom("9'"), 'Gb6');
  assert.equal(nom("10''"), 'Bb6');
});

test('(c) bends impossibles refusés', () => {
  for (const t of ["-5'", "-2'''", "-4''", "-7'", "4'", "7'", "10'''", "-11", "0"]) {
    assert.throws(() => noteInfo(parseNoteToken(t)), undefined, t);
  }
});

// ---------- parseur ----------
test('parseur : accords, silences, fractions, commentaires', () => {
  const tab = parseTab('tempo=90 mesure=3/4 # valse\n| [1 2 3]:1 r:1 -4:1/3 -4:1/3 -4:1/3 |');
  assert.equal(tab.beatsPerBar, 3);
  assert.equal(tab.events[0].type, 'chord');
  assert.equal(tab.events[0].notes.length, 3);
  assert.equal(tab.events[1].type, 'rest');
  assert.deepEqual(tab.warnings, []);
});

test('parseur : accord mixte souffle/aspire refusé', () => {
  assert.throws(() => parseTab('| [1 -2]:1 |'));
});

test('parseur : mesure incomplète signalée', () => {
  const tab = parseTab('tempo=80\n| 4:1 4:1 |');
  assert.equal(tab.warnings.length, 1);
});
