// Le « prof » : compare ce que l'élève joue (hauteurs détectées au micro) à la note attendue
// et formule une correction concrète. Module pur, testé sous Node.
import { SOUFFLE, ASPIRE, noteToMidi, bendMax, noteInfo, nomFrancais, midiToName, formatNote } from './theory.js';

/** Toutes les façons de produire chaque note sur l'harmonica en Do (notes naturelles + bends). */
export const POSITIONS = (() => {
  const list = [];
  for (let h = 1; h <= 10; h++) {
    for (const draw of [false, true]) {
      const base = noteToMidi((draw ? ASPIRE : SOUFFLE)[h - 1]);
      for (let b = 0; b <= bendMax(h, draw); b++) list.push({ hole: h, draw, bend: b, midi: base - b });
    }
  }
  return list;
})();
const MIDIS = [...new Set(POSITIONS.map((p) => p.midi))].sort((a, b) => a - b);

export const DEFAUTS = {
  tolerance: 40, // cents : écart accepté autour de la note attendue
  clarteMin: 0.8, // en dessous : son « pas net » (plusieurs trous, souffle)
  seuil: 0.006, // RMS minimal pour considérer qu'on joue
};

const lib = (p) => `${formatNote(p)} (${nomFrancais(midiToName(p.midi))})`;
const sens = (draw) => (draw ? 'en aspirant' : 'en soufflant');

/** Classe une trame d'analyse. midi = hauteur corrigée du calibrage (float) ou null. */
export function classerTrame(fr, o = DEFAUTS) {
  if (!fr || fr.rms < o.seuil) return 'silence';
  if (fr.midi == null || fr.clarity < o.clarteMin || fr.midi < 59.3 || fr.midi > 97.5) return 'flou';
  return 'note';
}

/** Position la plus proche de la note attendue parmi celles qui donnent cette hauteur. */
export function identifier(midiFloat, attendu) {
  const m = MIDIS.reduce((best, x) => (Math.abs(x - midiFloat) < Math.abs(best - midiFloat) ? x : best), MIDIS[0]);
  const cands = POSITIONS.filter((p) => p.midi === m);
  const score = (p) => (p.bend ? 5 : 0) + Math.abs(p.hole - (attendu?.hole ?? p.hole)) + (attendu && p.draw !== attendu.draw ? 0.5 : 0);
  cands.sort((a, b) => score(a) - score(b));
  return { ...cands[0], cents: Math.round((midiFloat - m) * 100) };
}

/**
 * Conseil pour une hauteur jouée (midi float) quand on attendait `attendu` ({hole, draw, bend}).
 * Retour : { ok, type, titre, detail, joue }
 */
export function conseil(attendu, midiFloat, o = DEFAUTS) {
  const exp = noteInfo(attendu);
  const ecart = (midiFloat - exp.midi) * 100; // cents
  const nomExp = lib({ ...attendu, midi: exp.midi });
  if (Math.abs(ecart) <= o.tolerance) {
    let detail = '';
    if (ecart < -20) detail = 'Un poil bas : relâche la gorge, souffle plus doucement.';
    else if (ecart > 20) detail = 'Un poil haut.';
    return { ok: true, type: 'juste', titre: `Juste : ${nomExp}`, detail, joue: { ...attendu, midi: exp.midi, cents: Math.round(ecart) } };
  }

  // Bend attendu
  if (attendu.bend > 0) {
    const base = exp.baseMidi;
    if (Math.abs(midiFloat - base) * 100 <= o.tolerance) {
      return { ok: false, type: 'bend-absent', titre: 'Pas encore bendé', detail: `Tu joues le ${formatNote({ ...attendu, bend: 0 })} sans bend. Garde le même trou et abaisse la note : la langue recule, comme en disant « i-ou ».`, joue: { ...attendu, bend: 0, midi: base } };
    }
    if (midiFloat < base && midiFloat > exp.midi) {
      return { ok: false, type: 'bend-court', titre: 'Bend pas assez profond', detail: `La note descend, mais il manque ${Math.round(-ecart)} cents : descends encore (« ou » plus profond).`, joue: null };
    }
    if (midiFloat < exp.midi && midiFloat > exp.midi - 1.5) {
      return { ok: false, type: 'bend-trop', titre: 'Trop bendé', detail: `Tu descends ${Math.round(-ecart)} cents trop bas : relâche un peu.`, joue: null };
    }
  }

  const p = identifier(midiFloat, attendu);
  // Note naturelle attendue, mais la note sonne entre deux (bend involontaire)
  if (!attendu.bend && ecart < 0 && ecart > -90 && p.midi === exp.midi) {
    return { ok: false, type: 'bas', titre: 'Note trop basse', detail: `Tu es ${Math.round(-ecart)} cents trop bas : tu bends sans le vouloir. Relâche la mâchoire et la gorge, souffle plus doucement.`, joue: null };
  }
  if (p.bend && !attendu.bend && p.hole === attendu.hole && p.draw === attendu.draw) {
    return { ok: false, type: 'bend-involontaire', titre: 'Bend involontaire', detail: `Ça sonne comme ${lib(p)} : bon trou, mais la note descend. Relâche, gorge ouverte, souffle plus doux.`, joue: p };
  }

  const joue = lib(p);
  if (p.hole === attendu.hole && p.draw !== attendu.draw) {
    return { ok: false, type: 'sens', titre: attendu.draw ? 'Aspire !' : 'Souffle !', detail: `Bon trou (${attendu.hole}), mais tu ${p.draw ? 'aspires' : 'souffles'}. Il faut jouer ${nomExp} ${sens(attendu.draw)}.`, joue: p };
  }
  const d = attendu.hole - p.hole;
  const dir = d > 0 ? 'droite' : 'gauche';
  const glisse = d > 0 ? 'gauche' : 'droite';
  const n = Math.abs(d);
  const deplacement = `Vise ${n} trou${n > 1 ? 's' : ''} plus à ${dir} (l'harmonica glisse vers la ${glisse}).`;
  if (p.draw === attendu.draw) {
    return { ok: false, type: 'trou', titre: `Trou ${p.hole} au lieu de ${attendu.hole}`, detail: `Tu joues ${joue}. ${deplacement}`, joue: p };
  }
  return { ok: false, type: 'trou-sens', titre: `${joue} au lieu de ${nomExp}`, detail: `${deplacement} Et joue ${sens(attendu.draw)}.`, joue: p };
}

/**
 * Évalue une note à partir des trames captées pendant sa durée.
 * Retour : { verdict: 'ok'|'faux'|'flou'|'absent', conseil, voix (0-1), cents }
 */
export function evaluerNote(trames, attendu, o = DEFAUTS) {
  const n = trames.length || 1;
  const cl = trames.map((t) => classerTrame(t, o));
  const notes = trames.filter((_, i) => cl[i] === 'note');
  const flous = cl.filter((c) => c === 'flou').length;
  const voix = (notes.length + flous) / n;
  if (voix < 0.35) {
    return { verdict: 'absent', voix, conseil: { ok: false, type: 'absent', titre: 'Je ne t’entends pas', detail: 'Joue un peu plus fort, rapproche le téléphone, ou vérifie que le micro est autorisé.' } };
  }
  if (flous > notes.length) {
    return { verdict: 'flou', voix, conseil: { ok: false, type: 'flou', titre: 'Son pas net', detail: 'Plusieurs trous sonnent (ou trop de souffle). Resserre les lèvres en « ou » pour n’en garder qu’un.' } };
  }
  const exp = noteInfo(attendu).midi;
  const bons = notes.filter((t) => Math.abs(t.midi - exp) * 100 <= o.tolerance);
  if (bons.length >= notes.length * 0.5) {
    const med = mediane(bons.map((t) => t.midi));
    return { verdict: 'ok', voix, cents: Math.round((med - exp) * 100), conseil: conseil(attendu, med, o) };
  }
  // hauteur dominante parmi les trames fausses
  const faux = notes.filter((t) => Math.abs(t.midi - exp) * 100 > o.tolerance);
  const counts = new Map();
  faux.forEach((t) => counts.set(Math.round(t.midi), (counts.get(Math.round(t.midi)) || 0) + 1));
  const dom = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const med = mediane(faux.filter((t) => Math.round(t.midi) === dom).map((t) => t.midi));
  return { verdict: 'faux', voix, cents: Math.round((med - exp) * 100), conseil: conseil(attendu, med, o) };
}

export function mediane(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Bilan d'une série d'évaluations : score, erreur la plus fréquente, mesure la plus difficile. */
export function bilan(resultats) {
  const notes = resultats.filter((r) => r.verdict !== 'accord');
  const ok = notes.filter((r) => r.verdict === 'ok').length;
  const types = new Map();
  const parMesure = new Map();
  for (const r of notes) {
    if (r.verdict === 'ok') continue;
    const t = r.conseil?.type || r.verdict;
    types.set(t, (types.get(t) || 0) + 1);
    parMesure.set(r.bar, (parMesure.get(r.bar) || 0) + 1);
  }
  const typeFrequent = [...types.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const mesureDifficile = [...parMesure.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const retards = resultats.map((r) => r.decalage).filter((x) => typeof x === 'number');
  const decalageMoyen = retards.length >= 3 ? Math.round(mediane(retards) * 1000) : null;
  return { total: notes.length, ok, score: notes.length ? Math.round((ok / notes.length) * 100) : 0, typeFrequent, mesureDifficile, decalageMoyen };
}

export const CONSEILS_GENERAUX = {
  trou: 'Tu te trompes souvent de trou : avant de jouer, repère le numéro sur le capot, et déplace l’harmonica plutôt que la tête.',
  'trou-sens': 'Trou et sens à surveiller : va plus lentement (vitesse 60 %) et dis-toi « souffle » / « aspire » avant chaque note.',
  sens: 'Attention au sens : relis la tab, « - » veut dire aspirer.',
  flou: 'Plusieurs trous sonnent : reprends la leçon B2 (embouchure en « ou »).',
  bas: 'Tes notes descendent : tu bends sans le vouloir. Souffle plus doucement, gorge ouverte.',
  'bend-involontaire': 'Tes notes descendent : tu bends sans le vouloir. Souffle plus doucement, gorge ouverte.',
  absent: 'Je t’entends mal : rapproche le téléphone ou joue un peu plus fort (sans forcer).',
  'bend-absent': 'Le bend ne vient pas encore : c’est normal, travaille-le lentement en mode « Pas à pas ».',
  'bend-court': 'Tes bends sont trop courts : descends davantage.',
  'bend-trop': 'Tes bends descendent trop : relâche un peu.',
};
