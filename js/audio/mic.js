// Écoute du micro : capture, analyse de hauteur en continu, calibrage.
import { ensureAudio, getContext } from './engine.js';
import { detectPitch, freqToMidi } from './pitch.js';
import { DEFAUTS } from '../correction.js';
import * as store from '../store.js';

const FENETRE = 2048;
let stream = null;
let source = null;
let analyser = null;
let timer = 0;
let buf = null;
const abonnes = new Set();
let derniere = null;
let clicks = []; // instants des clics de métronome (trames ignorées autour)

export const disponible = () => !!navigator.mediaDevices?.getUserMedia;
export const actif = () => !!stream;

/** Réglages de détection, avec le calibrage de l'utilisateur. */
export function options() {
  const r = store.get().reglages;
  return {
    tolerance: r.micTolerance ?? DEFAUTS.tolerance,
    clarteMin: DEFAUTS.clarteMin,
    seuil: r.micSeuil ?? DEFAUTS.seuil,
    decalage: r.micDecalage ?? 0, // cents : accord réel de l'harmonica par rapport à La 440
  };
}

/** Démarre le micro (dans un geste utilisateur). Lève une erreur lisible si refusé. */
export async function demarrer() {
  if (stream) return;
  if (!disponible()) throw new Error('Micro non disponible dans ce navigateur (il faut une page en https).');
  const ctx = await ensureAudio();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    stream = null;
    throw new Error(e.name === 'NotAllowedError' ? 'Micro refusé : autorise-le dans les réglages du navigateur (icône 🔒 à côté de l’adresse).' : `Micro indisponible (${e.name}).`);
  }
  source = ctx.createMediaStreamSource(stream);
  analyser = ctx.createAnalyser();
  analyser.fftSize = FENETRE;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser); // pas relié aux haut-parleurs : pas d'écho
  buf = new Float32Array(FENETRE);
  timer = setInterval(analyser_, 25);
}

export function arreter() {
  clearInterval(timer);
  timer = 0;
  stream?.getTracks().forEach((t) => t.stop());
  source?.disconnect();
  stream = source = analyser = null;
  derniere = null;
}

/** Latence estimée entre un son planifié et son retour au micro (secondes). */
export function latence() {
  const ctx = getContext();
  return (ctx?.outputLatency || 0) + (ctx?.baseLatency || 0) + 0.04;
}

export function signalerClics(times) {
  clicks = clicks.concat(times).filter((t) => t > getContext().currentTime - 1);
}

function analyser_() {
  if (!analyser) return;
  const ctx = getContext();
  analyser.getFloatTimeDomainData(buf);
  const o = options();
  const r = detectPitch(buf, ctx.sampleRate);
  // instant représentatif de la trame (milieu de la fenêtre), sur l'horloge audio
  const t = ctx.currentTime - FENETRE / 2 / ctx.sampleRate;
  const lat = latence();
  const pollue = clicks.some((c) => Math.abs(t - (c + lat)) < 0.06);
  const midi = r.freq ? freqToMidi(r.freq) - o.decalage / 100 : null;
  derniere = { t, freq: r.freq, midi, clarity: r.clarity, rms: r.rms, click: pollue };
  abonnes.forEach((f) => f(derniere));
}

export function ecouter(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}
export const derniereTrame = () => derniere;

/** Mesure du bruit ambiant (ms) → seuil de détection. */
export async function calibrerSilence(ms = 1500) {
  const vals = [];
  const stop = ecouter((f) => vals.push(f.rms));
  await new Promise((r) => setTimeout(r, ms));
  stop();
  vals.sort((a, b) => a - b);
  const p90 = vals[Math.floor(vals.length * 0.9)] || 0;
  const seuil = Math.min(0.05, Math.max(0.004, p90 * 2.5));
  store.setReglage('micSeuil', seuil);
  return seuil;
}

/**
 * L'utilisateur souffle le trou 4 (Do5) : on mesure l'accord réel de son harmonica.
 * Retour : décalage en cents, ou lève une erreur si la note n'est pas un Do5.
 */
export async function calibrerNote(ms = 2500) {
  const vals = [];
  const stop = ecouter((f) => {
    if (f.freq && f.clarity > 0.85 && f.rms > options().seuil) vals.push(freqToMidi(f.freq));
  });
  await new Promise((r) => setTimeout(r, ms));
  stop();
  if (vals.length < 15) throw new Error('Je n’ai pas assez entendu de note nette. Souffle le trou 4 doucement mais franchement, 2 secondes.');
  vals.sort((a, b) => a - b);
  const med = vals[vals.length >> 1];
  const cents = Math.round((med - 72) * 100);
  if (Math.abs(cents) > 60) throw new Error(`Ce n’est pas un Do5 (écart ${cents} cents). Vérifie : trou 4, en soufflant, harmonica en Do.`);
  store.setReglage('micDecalage', cents);
  return cents;
}
