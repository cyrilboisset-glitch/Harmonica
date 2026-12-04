// Test du planificateur avec une horloge simulée (pas de navigateur).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../js/audio/player.js';
import { parseTab } from '../js/tab.js';

function fakeEngine() {
  const e = { t: 0, notes: [], clicks: [] };
  e.now = () => e.t;
  e.playNotes = (notes, when, dur) => { e.notes.push({ notes, when, dur }); return []; };
  e.click = (when, accent) => { e.clicks.push({ when, accent }); return { kill() {} }; };
  e.setVoicesMuted = () => {};
  return e;
}

function run(player, eng, seconds) {
  // simule le minuteur : un tick toutes les 25 ms (avec gigue aléatoire jusqu'à 20 ms)
  while (eng.t < seconds && player.playing) {
    eng.t += 0.025 + Math.random() * 0.02;
    player.tick();
  }
}

const mkPlayer = (eng) => new Player(eng, { setTimer: () => 1, clearTimer: () => {} });

test('(a) durée totale lue par le planificateur = somme des durées × 60/tempo (shuffle)', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  const tab = parseTab('tempo=90 feel=shuffle\n| -2:0.5 -3:0.5 4:1 -4:1 r:1 | [1 2 3]:0.5 [1 2 3]:0.5 -2:3 |');
  p.load(tab);
  p.set({ countIn: false, metronome: false });
  p.play(0);
  run(p, eng, 20);
  assert.equal(p.playing, false, 'la lecture doit se terminer');
  const somme = tab.events.reduce((s, e) => s + e.dur, 0);
  const first = eng.notes[0].when;
  const last = eng.notes.at(-1);
  const total = last.when + last.dur - first;
  assert.ok(Math.abs(total - (somme * 60) / 90) < 1e-9, `${total}`);
  // rapport 2:1 dans la première paire de croches
  assert.ok(Math.abs(eng.notes[0].dur / eng.notes[1].dur - 2) < 1e-9);
  // les instants planifiés ne dépendent pas de la gigue du minuteur : grille exacte
  assert.ok(Math.abs(eng.notes[2].when - first - 60 / 90) < 1e-9);
});

test('décompte : une mesure de clics avant la 1re note, accent sur le 1er', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  p.load(parseTab('tempo=120\n| 4:4 |'));
  p.set({ countIn: true, metronome: false });
  p.play(0);
  run(p, eng, 5);
  assert.equal(eng.clicks.length, 4);
  assert.equal(eng.clicks[0].accent, true);
  assert.ok(Math.abs(eng.notes[0].when - eng.clicks[0].when - 4 * 0.5) < 1e-9);
});

test('métronome : un clic par temps, régulier', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  p.load(parseTab('tempo=100 feel=shuffle\n| 4:0.5 4:0.5 4:3 | -4:4 |'));
  p.set({ countIn: false, metronome: true });
  p.play(0);
  run(p, eng, 10);
  assert.equal(eng.clicks.length, 8);
  for (let i = 1; i < 8; i++) assert.ok(Math.abs(eng.clicks[i].when - eng.clicks[i - 1].when - 0.6) < 1e-9);
  assert.deepEqual(eng.clicks.map((c) => c.accent), [true, false, false, false, true, false, false, false]);
});

test('boucle d\'une mesure : la mesure se répète sans décalage', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  p.load(parseTab('tempo=120\n| 4:4 | -4:2 5:2 | 6:4 |'));
  p.set({ countIn: false, metronome: false, loop: true, loopFrom: 1, loopTo: 1 });
  p.play();
  run(p, eng, 6.05);
  p.pause();
  const starts = eng.notes.filter((n) => n.notes[0].hole === 4).map((n) => n.when);
  assert.ok(starts.length >= 3);
  for (let i = 1; i < starts.length; i++) assert.ok(Math.abs(starts[i] - starts[i - 1] - 2) < 1e-9);
  assert.ok(eng.notes.every((n) => n.notes[0].hole !== 6 && n.notes[0].hole !== 4 || n.notes[0].draw));
});

test('vitesse 50 % : tout est deux fois plus lent', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  p.load(parseTab('tempo=120\n| 4:1 4:1 4:1 4:1 |'));
  p.set({ countIn: false, metronome: false, speed: 0.5 });
  p.play(0);
  run(p, eng, 10);
  assert.ok(Math.abs(eng.notes[1].when - eng.notes[0].when - 1) < 1e-9);
});

test('position() : curseur sur la bonne mesure et le bon événement', () => {
  const eng = fakeEngine();
  const p = mkPlayer(eng);
  p.load(parseTab('tempo=60\n| 4:2 -4:2 | 5:4 |'));
  p.set({ countIn: false, metronome: false });
  p.play(0);
  const t0 = p.t0;
  eng.t = t0 + 2.5; p.tick();
  let pos = p.position();
  assert.equal(pos.bar, 0);
  assert.equal(pos.event.notes[0].draw, true);
  eng.t = t0 + 4.2; p.tick();
  pos = p.position();
  assert.equal(pos.bar, 1);
  assert.ok(Math.abs(pos.beat - 4.2) < 1e-9);
});
