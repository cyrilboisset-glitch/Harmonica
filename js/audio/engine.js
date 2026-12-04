// Moteur audio : synthèse d'un son d'harmonica avec la Web Audio API (aucun fichier audio).
// Principe : une anche libre produit un son très riche en harmoniques. On part d'une onde
// périodique à spectre riche, on la colore par un filtre « corps » (capots + mains),
// on ajoute un léger souffle filtré et une enveloppe courte (attaque/relâchement).

import { noteInfo } from '../theory.js';

// Amplitudes relatives des harmoniques 1..16 (réglées à l'oreille : son « nasal » et chaud).
const HARMONIQUES = [1, 0.82, 0.62, 0.5, 0.36, 0.3, 0.22, 0.17, 0.12, 0.1, 0.07, 0.055, 0.04, 0.03, 0.022, 0.016];

let ctx = null;
let master, comp, wave, noiseBuf, voiceBus, clickBus, backingBus;
let volume = 0.8;

export function getContext() {
  return ctx;
}

/** À appeler dans un geste utilisateur (contrainte des navigateurs mobiles). */
export async function ensureAudio(customCtx) {
  if (customCtx) ctx = customCtx; // tests : rendu dans un OfflineAudioContext
  if (!master) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx ||= new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.15;
    master = ctx.createGain();
    master.gain.value = volume;
    voiceBus = ctx.createGain();
    clickBus = ctx.createGain();
    voiceBus.connect(comp);
    clickBus.connect(master);
    backingBus = ctx.createGain();
    backingBus.gain.value = 0.7;
    backingBus.connect(master);
    comp.connect(master);
    master.connect(ctx.destination);

    const real = new Float32Array(HARMONIQUES.length + 1);
    const imag = new Float32Array(HARMONIQUES.length + 1);
    HARMONIQUES.forEach((a, i) => {
      // phases alternées : forme d'onde moins « pointue », plus proche d'une anche
      imag[i + 1] = i % 2 ? -a : a;
    });
    wave = ctx.createPeriodicWave(real, imag);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (!customCtx && ctx.state !== 'running') await ctx.resume();
  return ctx;
}

/** Bus de l'accompagnement (jam) : branché sur la sortie, hors compresseur des voix. */
export function getBackingBus() {
  return backingBus;
}
export function getNoiseBuffer() {
  return noiseBuf;
}

export function setVolume(v) {
  volume = v;
  if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
}
export function getVolume() {
  return volume;
}
export function setVoicesMuted(muted) {
  if (voiceBus) voiceBus.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.01);
}

/**
 * Démarre une voix (une note). Retourne un objet { stop(time) }.
 * note : { hole, draw, bend } ; opts.gain (0-1) ; opts.when (temps AudioContext)
 */
export function startVoice(note, { when = ctx.currentTime, gain = 1 } = {}) {
  const info = noteInfo(note);
  const f = info.freq;
  const t = Math.max(when, ctx.currentTime);

  // Niveau : les aigus sonnent plus fort à l'oreille → on les atténue un peu.
  const level = 0.32 * gain * Math.pow(261.63 / f, 0.35);

  const osc = ctx.createOscillator();
  osc.setPeriodicWave(wave);
  const osc2 = ctx.createOscillator(); // léger doublage désaccordé : chaleur
  osc2.setPeriodicWave(wave);

  if (info.bend > 0) {
    // On attaque légèrement au-dessus puis on « tire » la note vers le bas, comme un vrai bend.
    const fBase = info.freq * Math.pow(2, Math.min(info.bend, 1) / 12);
    osc.frequency.setValueAtTime(fBase, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.09);
    osc2.frequency.setValueAtTime(fBase, t);
    osc2.frequency.exponentialRampToValueAtTime(f, t + 0.09);
  } else {
    // Petite « prise » de hauteur à l'attaque (la note s'installe en quelques ms).
    osc.frequency.setValueAtTime(f * 0.992, t);
    osc.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    osc2.frequency.setValueAtTime(f * 0.992, t);
    osc2.frequency.exponentialRampToValueAtTime(f, t + 0.04);
  }
  osc2.detune.value = 5;

  // Vibrato naturel très discret (instabilité du souffle)
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 4.6 + Math.random() * 0.8;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 3; // cents
  lfo.connect(lfoGain);
  lfoGain.connect(osc.detune);

  const mix2 = ctx.createGain();
  mix2.gain.value = 0.28;

  // Filtre « corps » : bosse de résonance vers 1,1 kHz + coupe-haut qui suit la note.
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 1150;
  body.Q.value = 0.9;
  body.gain.value = 5;
  const nasal = ctx.createBiquadFilter();
  nasal.type = 'peaking';
  nasal.frequency.value = 2600;
  nasal.Q.value = 1.4;
  nasal.gain.value = 3;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(9000, f * 10 + 1200);
  lp.Q.value = 0.5;
  // Les notes aspirées sonnent un peu plus sombres
  if (note.draw) lp.frequency.value *= 0.85;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(level * 1.08, t + 0.028);
  env.gain.setTargetAtTime(level, t + 0.028, 0.08);

  osc.connect(body);
  osc2.connect(mix2);
  mix2.connect(body);
  body.connect(nasal);
  nasal.connect(lp);
  lp.connect(env);
  env.connect(voiceBus);

  // Souffle : bruit filtré, plus présent à l'attaque
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;
  const nf = ctx.createBiquadFilter();
  nf.type = 'bandpass';
  nf.frequency.value = Math.min(6000, f * 4);
  nf.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0, t);
  ng.gain.linearRampToValueAtTime(level * 0.16, t + 0.015);
  ng.gain.setTargetAtTime(level * 0.045, t + 0.03, 0.05);
  noise.connect(nf);
  nf.connect(ng);
  ng.connect(voiceBus);

  osc.start(t);
  osc2.start(t);
  lfo.start(t);
  noise.start(t, Math.random() * 1.5);

  let stopped = false;
  return {
    info,
    stop(at = ctx.currentTime) {
      if (stopped) return;
      stopped = true;
      const s = Math.max(at, Math.min(t + 0.03, at + 0.03), ctx.currentTime);
      env.gain.cancelScheduledValues(s);
      ng.gain.cancelScheduledValues(s);
      env.gain.setTargetAtTime(0, s, 0.025);
      ng.gain.setTargetAtTime(0, s, 0.02);
      const end = s + 0.25;
      [osc, osc2, lfo, noise].forEach((n) => { try { n.stop(end); } catch { /* déjà arrêté */ } });
    },
    kill() {
      // arrêt immédiat (pause) ; une note encore à venir ne sonnera pas
      const now = ctx.currentTime;
      if (t > now) {
        stopped = true;
        [osc, osc2, lfo, noise].forEach((n) => { try { n.stop(now); } catch { /* déjà arrêté */ } });
        return;
      }
      stopped = false;
      this.stop(now);
    },
  };
}

/** Joue un groupe de notes (accord) entre deux instants. */
export function playNotes(notes, when, duration, gain = 1) {
  const g = gain / Math.sqrt(notes.length);
  const voices = notes.map((n) => startVoice(n, { when, gain: g }));
  // légère séparation entre notes répétées : on relâche un peu avant la fin
  const rel = Math.max(0.04, Math.min(0.06, duration * 0.12));
  voices.forEach((v) => v.stop(when + duration - rel));
  return voices;
}

/** Clic de métronome (accent = premier temps). Son de bois bruité, peu « musical » :
 *  il ne ressemble à aucune note de l'harmonica (pour ne pas tromper le micro). */
export function click(when, accent = false) {
  const t = Math.max(when, ctx.currentTime);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = accent ? 3200 : 2400;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(accent ? 1.1 : 0.7, t + 0.001);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
  n.connect(bp);
  bp.connect(g);
  g.connect(clickBus);
  n.start(t, Math.random());
  n.stop(t + 0.06);
  return {
    when: t,
    kill() {
      try { n.stop(ctx.currentTime); } catch { /* déjà arrêté */ }
    },
  };
}
