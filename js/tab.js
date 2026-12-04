// Parseur de « tab rythmée » et calcul du minutage (swing inclus). Module pur.
//
// Format :
//   tempo=80 mesure=4/4 feel=straight        (en-tête, une ligne, champs optionnels)
//   | -2:1 -3:1 4:2 | [1 2 3]:2 r:1 -2:1 |    (mesures séparées par « | »)
//
//   note:durée   durée en temps (1 = noire, 0.5 = croche, 1/3 = croche de triolet…)
//   -4           aspirer le trou 4 ; 4 = souffler ; -3' = bend d'un demi-ton ('' , ''' pour plus)
//   [1 2 3]:2    plusieurs trous en même temps (accord, même sens de souffle)
//   r:1          silence
//   # …          commentaire jusqu'à la fin de la ligne
//
// feel=shuffle : chaque temps est divisé en triolet ; la 2e croche d'une paire est jouée
// sur le 3e tiers du temps (rapport 2:1, longue-brève). La durée totale ne change pas.

import { parseNoteToken, noteInfo } from './theory.js';

function parseDuree(s, ctx) {
  if (s === undefined || s === '') throw new Error(`${ctx} : durée manquante (ex. « -4:1 »)`);
  let v;
  if (/^\d+\/\d+$/.test(s)) {
    const [a, b] = s.split('/').map(Number);
    v = a / b;
  } else if (/^\d*\.?\d+$/.test(s)) {
    v = Number(s);
  } else throw new Error(`${ctx} : durée invalide « ${s} »`);
  if (!(v > 0)) throw new Error(`${ctx} : la durée doit être positive`);
  return v;
}

/** Découpe le texte en jetons en gardant les accords « [ … ] » entiers. */
function tokenize(body) {
  const toks = [];
  let i = 0;
  while (i < body.length) {
    const c = body[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '|') { toks.push('|'); i++; continue; }
    if (c === '[') {
      const j = body.indexOf(']', i);
      if (j < 0) throw new Error('Accord non fermé : « ] » manquant');
      let k = j + 1;
      while (k < body.length && !/[\s|]/.test(body[k])) k++;
      toks.push(body.slice(i, k));
      i = k;
      continue;
    }
    let k = i;
    while (k < body.length && !/[\s|[]/.test(body[k])) k++;
    toks.push(body.slice(i, k));
    i = k;
  }
  return toks;
}

function parseEvent(tok) {
  const ctx = `« ${tok} »`;
  let notesPart, dur;
  if (tok.startsWith('[')) {
    const j = tok.indexOf(']');
    notesPart = tok.slice(1, j).trim();
    const rest = tok.slice(j + 1);
    if (!rest.startsWith(':')) throw new Error(`${ctx} : durée manquante après l'accord`);
    dur = parseDuree(rest.slice(1), ctx);
    const notes = notesPart.split(/\s+/).filter(Boolean).map(parseNoteToken);
    if (notes.length < 2) throw new Error(`${ctx} : un accord contient au moins 2 trous`);
    const sens = new Set(notes.map((n) => n.draw));
    if (sens.size > 1) throw new Error(`${ctx} : impossible de souffler et d'aspirer en même temps`);
    if (new Set(notes.map((n) => n.hole)).size !== notes.length) throw new Error(`${ctx} : trou répété dans l'accord`);
    notes.forEach((n) => noteInfo(n));
    notes.sort((a, b) => a.hole - b.hole);
    return { type: 'chord', notes, dur };
  }
  const idx = tok.lastIndexOf(':');
  const head = idx >= 0 ? tok.slice(0, idx) : tok;
  dur = parseDuree(idx >= 0 ? tok.slice(idx + 1) : '', ctx);
  if (head === 'r') return { type: 'rest', notes: [], dur };
  const n = parseNoteToken(head);
  noteInfo(n); // lève une erreur si la note n'existe pas
  return { type: 'note', notes: [n], dur };
}

export function parseHeader(line) {
  const h = { tempo: 80, beatsPerBar: 4, mesure: '4/4', feel: 'straight' };
  for (const part of line.trim().split(/\s+/).filter(Boolean)) {
    const [k, v] = part.split('=');
    if (k === 'tempo') {
      const t = Number(v);
      if (!(t >= 20 && t <= 300)) throw new Error(`Tempo invalide : ${v}`);
      h.tempo = t;
    } else if (k === 'mesure') {
      const m = /^(\d+)\/(4|8)$/.exec(v || '');
      if (!m) throw new Error(`Mesure invalide : ${v} (ex. 4/4, 3/4, 12/8)`);
      h.mesure = v;
      h.beatsPerBar = (Number(m[1]) * 4) / Number(m[2]);
    } else if (k === 'feel') {
      if (v !== 'straight' && v !== 'shuffle') throw new Error(`feel invalide : ${v} (straight ou shuffle)`);
      h.feel = v;
    } else throw new Error(`Champ d'en-tête inconnu : ${k}`);
  }
  return h;
}

/**
 * Analyse une tab rythmée.
 * Retour : { tempo, beatsPerBar, mesure, feel, bars:[{index,start,length,events}], events, totalBeats, warnings }
 * Chaque événement : { type, notes, dur, start (en temps), bar, index }.
 */
export function parseTab(text) {
  const lines = text.replace(/#.*$/gm, '').split('\n');
  let headerLine = '';
  const bodyLines = [];
  for (const l of lines) {
    if (!headerLine && !bodyLines.length && /^\s*(tempo|mesure|feel)=/.test(l)) headerLine = l;
    else bodyLines.push(l);
  }
  const header = parseHeader(headerLine);
  const toks = tokenize(bodyLines.join(' '));
  const bars = [];
  let cur = null;
  const warnings = [];
  for (const t of toks) {
    if (t === '|') {
      if (cur && cur.events.length) bars.push(cur);
      cur = { events: [] };
      continue;
    }
    if (!cur) cur = { events: [] };
    cur.events.push(parseEvent(t));
  }
  if (cur && cur.events.length) bars.push(cur);
  if (!bars.length) throw new Error('Tab vide');

  const events = [];
  let pos = 0;
  bars.forEach((b, bi) => {
    b.index = bi;
    b.start = pos;
    let len = 0;
    for (const e of b.events) {
      e.start = pos + len;
      e.bar = bi;
      e.index = events.length;
      events.push(e);
      len += e.dur;
    }
    b.length = len;
    if (Math.abs(len - header.beatsPerBar) > 1e-6) {
      warnings.push(`Mesure ${bi + 1} : ${+len.toFixed(3)} temps au lieu de ${header.beatsPerBar}`);
    }
    pos += len;
  });
  return { ...header, bars, events, totalBeats: pos, warnings };
}

/**
 * Position musicale (en temps) → position jouée (en temps), selon le feel.
 * shuffle : dans chaque temps, [0 ; 0,5] → [0 ; 2/3] et [0,5 ; 1] → [2/3 ; 1].
 * Les temps entiers ne bougent pas : la durée totale est inchangée.
 */
export function feelMap(beatPos, feel) {
  if (feel !== 'shuffle') return beatPos;
  const whole = Math.floor(beatPos + 1e-9);
  const f = beatPos - whole;
  const g = f <= 0.5 ? f * (4 / 3) : 2 / 3 + (f - 0.5) * (2 / 3);
  return whole + g;
}

/** Secondes par temps pour un tempo et une vitesse (0,5 à 1). */
export function secondsPerBeat(tempo, speed = 1) {
  return 60 / (tempo * speed);
}

/**
 * Minutage absolu (secondes, à partir de 0) de chaque événement d'une plage de mesures.
 * Retour : { items:[{event, t0, t1}], duration }.
 */
export function timeline(tab, { speed = 1, fromBar = 0, toBar = tab.bars.length - 1 } = {}) {
  const spb = secondsPerBeat(tab.tempo, speed);
  const startBeat = tab.bars[fromBar].start;
  const endBar = tab.bars[toBar];
  const endBeat = endBar.start + endBar.length;
  const items = [];
  for (const e of tab.events) {
    if (e.bar < fromBar || e.bar > toBar) continue;
    const t0 = (feelMap(e.start, tab.feel) - feelMap(startBeat, tab.feel)) * spb;
    const t1 = (feelMap(e.start + e.dur, tab.feel) - feelMap(startBeat, tab.feel)) * spb;
    items.push({ event: e, t0, t1 });
  }
  const duration = (feelMap(endBeat, tab.feel) - feelMap(startBeat, tab.feel)) * spb;
  return { items, duration };
}

/** Inverse de feelMap : position jouée (en temps) → position musicale (pour le curseur). */
export function feelUnmap(playedPos, feel) {
  if (feel !== 'shuffle') return playedPos;
  const whole = Math.floor(playedPos + 1e-9);
  const g = playedPos - whole;
  const f = g <= 2 / 3 ? g * (3 / 4) : 0.5 + (g - 2 / 3) * 1.5;
  return whole + f;
}

/** Copie de la tab avec un autre tempo de base. */
export function withTempo(tab, tempo) {
  return { ...tab, tempo };
}
