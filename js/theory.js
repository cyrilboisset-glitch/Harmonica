// Théorie de l'harmonica diatonique 10 trous en Do (C), accordage Richter.
// Module pur (aucune dépendance au navigateur) : utilisé par l'appli, les tests et le script de validation.

export const SOURCES_ACCORDAGE = [
  'https://en.wikipedia.org/wiki/Richter-tuned_harmonica',
  'https://www.learntheharmonica.com/post/harmonica-notes-easy-guide-layout',
  'https://musescore.com/articles/materials/harmonica/how-to-play-harmonica',
];

export const SOURCES_BENDS = [
  'https://en.wikipedia.org/wiki/Richter-tuned_harmonica',
  'https://www.learntheharmonica.com/post/which-notes-will-bend-on-harmonica',
  'https://www.learntheharmonica.com/post/how-to-play-blow-bends-on-harmonica',
  'https://forum.harmonica.com/t/which-holes-can-you-bend-on-harmonica/7849',
  'https://www.bluesharmonica.com/sites/bluesharmonica.com/files/private/Harmonica%20Chart%20[All%20Keys]_24.pdf',
];

export const SOURCES_POSITIONS = [
  'https://www.harmonica.com/harmonica-keys-positions/',
  'https://www.learntheharmonica.com/post/harmonica-positions-what-are-1st-2nd-3rd-pos',
];

// Notes en notation anglo-saxonne + octave scientifique (C4 = Do du milieu, trou 1 soufflé).
export const SOUFFLE = ['C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7'];
export const ASPIRE = ['D4', 'G4', 'B4', 'D5', 'F5', 'A5', 'B5', 'D6', 'F6', 'A6'];

// Profondeur maximale de bend (demi-tons) par trou, d'après les sources ci-dessus.
// Index 0 = trou 1. Bends aspirés sur les trous 1 à 6, bends soufflés sur 8 à 10.
// Trou 5 aspiré et 7 soufflé : écart d'un demi-ton entre les deux anches → pas de bend noté.
export const BEND_MAX_ASPIRE = [1, 2, 3, 1, 0, 1, 0, 0, 0, 0];
export const BEND_MAX_SOUFFLE = [0, 0, 0, 0, 0, 0, 0, 1, 1, 2];

export const POSITIONS = {
  1: { tonalite: 'C', nom: 'Do', depart: '1 soufflé (aussi 4, 7 et 10 soufflés)' },
  2: { tonalite: 'G', nom: 'Sol', depart: '2 aspiré (aussi 6 et 9 soufflés)', surnom: 'cross harp' },
  3: { tonalite: 'D', nom: 'Ré', depart: '1 aspiré (aussi 4 et 8 aspirés)' },
};

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOMS_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOMS_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FR = { C: 'Do', D: 'Ré', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

/** "C4" / "Eb6" / "F#5" → numéro MIDI (C4 = 60). */
export function noteToMidi(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Note invalide : ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + acc;
}

/** Numéro MIDI → nom anglo-saxon (bémols par défaut : plus naturels pour les bends). */
export function midiToName(midi, { flats = true } = {}) {
  const noms = flats ? NOMS_FLAT : NOMS_SHARP;
  return noms[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

/** Nom en solfège français : "Eb5" → "Mi♭". */
export function nomFrancais(name) {
  const m = /^([A-G])([#b]?)/.exec(name);
  if (!m) return name;
  return FR[m[1]] + (m[2] === '#' ? '♯' : m[2] === 'b' ? '♭' : '');
}

/** Fréquence en tempérament égal (approximation), A4 = 440 Hz. */
export function midiToFreq(midi, a4 = 440) {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

/** Profondeur maximale de bend (demi-tons) pour un trou et un sens. */
export function bendMax(hole, draw) {
  return (draw ? BEND_MAX_ASPIRE : BEND_MAX_SOUFFLE)[hole - 1];
}

/**
 * Profondeur théorique déduite de la physique de l'anche libre : la plus haute des deux
 * notes d'un trou peut descendre jusqu'à un demi-ton au-dessus de la plus basse.
 * Sert à contrôler la table sourcée (test c).
 */
export function bendMaxTheorique(hole, draw) {
  const s = noteToMidi(SOUFFLE[hole - 1]);
  const a = noteToMidi(ASPIRE[hole - 1]);
  if (draw) return a > s ? a - s - 1 : 0;
  return s > a ? s - a - 1 : 0;
}

/**
 * Note d'un trou : { hole (1-10), draw (bool), bend (demi-tons, ≥ 0) } → description complète.
 * Lève une erreur si la note n'existe pas sur un harmonica en Do.
 */
export function noteInfo({ hole, draw, bend = 0 }) {
  if (!Number.isInteger(hole) || hole < 1 || hole > 10) throw new Error(`Trou inexistant : ${hole}`);
  if (bend < 0 || !Number.isInteger(bend)) throw new Error(`Bend invalide : ${bend}`);
  const max = bendMax(hole, draw);
  if (bend > max) {
    const sens = draw ? 'aspiré' : 'soufflé';
    throw new Error(
      max === 0
        ? `Le trou ${hole} ${sens} ne se bend pas sur un harmonica en Do`
        : `Le trou ${hole} ${sens} se bend de ${max} demi-ton(s) au maximum (demandé : ${bend})`
    );
  }
  const base = noteToMidi((draw ? ASPIRE : SOUFFLE)[hole - 1]);
  const midi = base - bend;
  const name = midiToName(midi);
  return { hole, draw, bend, midi, name, fr: nomFrancais(name), freq: midiToFreq(midi), baseMidi: base };
}

/** Notation de tab : "-3''" → { hole: 3, draw: true, bend: 2 }. */
export function parseNoteToken(tok) {
  const m = /^(-?)(10|[1-9])('{0,3})$/.exec(tok);
  if (!m) throw new Error(`Note de tab invalide : « ${tok} »`);
  return { hole: Number(m[2]), draw: m[1] === '-', bend: m[3].length };
}

export function formatNote({ hole, draw, bend = 0 }) {
  return (draw ? '-' : '') + hole + "'".repeat(bend);
}

/** Tous les bends disponibles (pour le schéma interactif). */
export function tousLesBends() {
  const out = [];
  for (let h = 1; h <= 10; h++) {
    for (const draw of [true, false]) {
      for (let b = 1; b <= bendMax(h, draw); b++) out.push(noteInfo({ hole: h, draw, bend: b }));
    }
  }
  return out;
}
