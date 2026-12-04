// Accompagnement de blues en 12 mesures (basse, batterie, accords), synthétisé.
// Même principe que le lecteur : une horloge JS qui planifie un peu à l'avance sur l'horloge audio.
import { getContext, getBackingBus, getNoiseBuffer } from './engine.js';
import { noteToMidi, midiToFreq } from '../theory.js';

/** Degrés de la grille (I, IV, V) pour chaque mesure. */
export function grille({ quickChange = false } = {}) {
  return ['I', quickChange ? 'IV' : 'I', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'IV', 'I', 'V'];
}

// Tonalité de Sol : I = Sol, IV = Do, V = Ré (fondamentales de la basse, octave 2)
export const ACCORDS = {
  I: { nom: 'Sol', en: 'G', racine: noteToMidi('G2') },
  IV: { nom: 'Do', en: 'C', racine: noteToMidi('C3') },
  V: { nom: 'Ré', en: 'D', racine: noteToMidi('D3') },
};
// Ce que l'harmonica en Do peut jouer sur chaque accord (2e position)
export const CONSEIL_HARMONICA = {
  I: { accord: [{ hole: 2, draw: true }, { hole: 3, draw: true }, { hole: 4, draw: true }], notes: '-2 · -3\' · 6' },
  IV: { accord: [{ hole: 4, draw: false }, { hole: 5, draw: false }, { hole: 6, draw: false }], notes: '4 · -5 · 6' },
  V: { accord: [{ hole: 4, draw: true }, { hole: 5, draw: true }, { hole: 6, draw: true }], notes: '-4 · -5 · -6' },
};

// Ligne de basse « boogie » en croches : fondamentale, tierce, quinte, sixte, septième mineure, sixte, quinte, tierce
const BOOGIE = [0, 4, 7, 9, 10, 9, 7, 4];
// Accord de septième (voicing médium) : tierce, quinte, septième, octave
const VOICING = [4, 7, 10, 12];

/** Position (en temps) d'une croche dans la mesure, swing compris. */
export function crocheEnTemps(i, feel) {
  const beat = Math.floor(i / 2);
  return beat + (i % 2 ? (feel === 'shuffle' ? 2 / 3 : 0.5) : 0);
}

export class Backing {
  constructor() {
    this.o = { tempo: 84, feel: 'shuffle', quickChange: false, basse: 0.9, batterie: 0.8, accords: 0.6, tours: 0 };
    this.running = false;
    this.timer = 0;
    this.listeners = new Set();
    this.marques = []; // { t, bar, chorus }
    this.raf = 0;
  }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit(ev, data) { this.listeners.forEach((f) => f(ev, data)); }
  set(o) { Object.assign(this.o, o); }

  start() {
    const ctx = getContext();
    if (this.running) return;
    this.running = true;
    this.grid = grille(this.o);
    this.step = 0; // croche absolue depuis le début
    this.t0 = ctx.currentTime + 0.12;
    this.nextT = this.t0;
    this.lastBar = -1;
    this.tick();
    this.timer = setInterval(() => this.tick(), 25);
    const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
    this.emit('start');
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.voix?.forEach((n) => { try { n.stop(); } catch { /* déjà fini */ } });
    this.voix = [];
    this.marques = [];
    this.emit('stop');
  }

  /** Durée d'une mesure (s). */
  mesure() { return (60 / this.o.tempo) * 4; }

  tick() {
    const ctx = getContext();
    const horizon = ctx.currentTime + 0.15;
    this.voix = (this.voix || []).filter((v) => v.fin > ctx.currentTime);
    while (this.nextT < horizon) {
      const s = this.step;
      const barAbs = Math.floor(s / 8);
      const i = s % 8;
      const chorus = Math.floor(barAbs / 12);
      if (this.o.tours && chorus >= this.o.tours) { this.fin(); return; }
      const bar = barAbs % 12;
      const deg = this.grid[bar];
      const debutMesure = this.t0 + barAbs * this.mesure();
      const t = debutMesure + crocheEnTemps(i, this.o.feel) * (60 / this.o.tempo);
      if (i === 0) this.marques.push({ t, bar, chorus, deg });
      this.planifier(t, i, deg, bar);
      this.step++;
      this.nextT = this.t0 + Math.floor(this.step / 8) * this.mesure() + crocheEnTemps(this.step % 8, this.o.feel) * (60 / this.o.tempo);
    }
  }

  fin() {
    // accord final sur le I, puis arrêt
    const t = this.nextT;
    this.basse(t, ACCORDS.I.racine, 1.6);
    this.accord(t, 'I', 1.6);
    this.kick(t);
    clearInterval(this.timer);
    setTimeout(() => this.stop(), (t - getContext().currentTime + 1.8) * 1000);
  }

  frame() {
    const now = getContext().currentTime;
    while (this.marques.length && this.marques[0].t <= now) {
      const m = this.marques.shift();
      this.emit('bar', m);
    }
  }

  planifier(t, i, deg, bar) {
    const spb = 60 / this.o.tempo;
    const croche = this.o.feel === 'shuffle' ? (i % 2 ? spb / 3 : (spb * 2) / 3) : spb / 2;
    const r = ACCORDS[deg].racine;
    // turnaround : mesure 12, on simplifie la basse (fondamentale répétée)
    const note = bar === 11 && i >= 4 ? r : r + BOOGIE[i];
    this.basse(t, note, croche * 0.92);
    if (i === 0 || i === 4) this.kick(t);
    if (i === 2 || i === 6) { this.snare(t); this.accord(t, deg, spb * 0.45); }
    this.hat(t, i % 2 === 0);
  }

  // --------- instruments ---------
  sortie(gain) {
    const g = getContext().createGain();
    g.gain.value = gain;
    g.connect(getBackingBus());
    return g;
  }

  basse(t, midi, dur) {
    if (!this.o.basse) return;
    const ctx = getContext();
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midiToFreq(midi);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = midiToFreq(midi); // renfort de fondamentale
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.55 * this.o.basse, t + 0.008);
    env.gain.setTargetAtTime(0.32 * this.o.basse, t + 0.01, 0.08);
    env.gain.setTargetAtTime(0, t + dur, 0.03);
    o.connect(lp); o2.connect(lp); lp.connect(env); env.connect(this.sortie(1));
    o.start(t); o2.start(t);
    o.stop(t + dur + 0.2); o2.stop(t + dur + 0.2);
    this.voix.push({ stop: () => { o.stop(); o2.stop(); }, fin: t + dur + 0.2 });
  }

  accord(t, deg, dur) {
    if (!this.o.accords) return;
    const ctx = getContext();
    const base = ACCORDS[deg].racine + 12;
    const out = this.sortie(0.07 * this.o.accords);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    lp.Q.value = 0.7;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.01);
    env.gain.setTargetAtTime(0.5, t + 0.02, 0.1);
    env.gain.setTargetAtTime(0, t + dur, 0.04);
    lp.connect(env); env.connect(out);
    const oscs = VOICING.map((iv) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiToFreq(base + iv);
      o.detune.value = (Math.random() - 0.5) * 8;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.3);
      return o;
    });
    this.voix.push({ stop: () => oscs.forEach((o) => o.stop()), fin: t + dur + 0.3 });
  }

  kick(t) {
    if (!this.o.batterie) return;
    const ctx = getContext();
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * this.o.batterie, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g); g.connect(this.sortie(1));
    o.start(t); o.stop(t + 0.3);
    this.voix.push({ stop: () => o.stop(), fin: t + 0.3 });
  }

  bruit(t, { type, freq, q = 1, gain, decay }) {
    const ctx = getContext();
    const n = ctx.createBufferSource();
    n.buffer = getNoiseBuffer();
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    n.connect(f); f.connect(g); g.connect(this.sortie(1));
    n.start(t, Math.random()); n.stop(t + decay + 0.02);
    this.voix.push({ stop: () => n.stop(), fin: t + decay + 0.02 });
  }

  snare(t) {
    if (!this.o.batterie) return;
    this.bruit(t, { type: 'bandpass', freq: 1800, q: 0.7, gain: 0.5 * this.o.batterie, decay: 0.16 });
    // « brosse » : petite queue grave
    this.bruit(t, { type: 'lowpass', freq: 500, gain: 0.25 * this.o.batterie, decay: 0.08 });
  }

  hat(t, fort) {
    if (!this.o.batterie) return;
    this.bruit(t, { type: 'highpass', freq: 7000, gain: (fort ? 0.18 : 0.1) * this.o.batterie, decay: 0.05 });
  }
}
