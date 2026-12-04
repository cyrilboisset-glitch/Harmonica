#!/usr/bin/env node
// Valide tout le contenu : chaque note de chaque tab doit exister sur un harmonica en Do
// (trous 1-10, bends dans les limites de la table sourcée), chaque mesure doit être complète,
// et chaque leçon/morceau doit déclarer `verifie` et `sources`.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseTab } from '../js/tab.js';
import { BEND_MAX_ASPIRE, BEND_MAX_SOUFFLE, bendMaxTheorique } from '../js/theory.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
let nTabs = 0;
let nNotes = 0;

// 1. Grille de bends cohérente avec la physique de l'instrument
for (let h = 1; h <= 10; h++) {
  if (BEND_MAX_ASPIRE[h - 1] !== bendMaxTheorique(h, true)) errors.push(`Table de bends : trou ${h} aspiré incohérent`);
  if (BEND_MAX_SOUFFLE[h - 1] !== bendMaxTheorique(h, false)) errors.push(`Table de bends : trou ${h} soufflé incohérent`);
  if (h >= 7 && BEND_MAX_ASPIRE[h - 1]) errors.push(`Bend aspiré déclaré sur le trou ${h} (attendu : trous 1-6 seulement)`);
  if (h <= 6 && BEND_MAX_SOUFFLE[h - 1]) errors.push(`Bend soufflé déclaré sur le trou ${h} (attendu : trous 7-10 seulement)`);
}

function checkTab(where, text) {
  nTabs++;
  try {
    const tab = parseTab(text);
    nNotes += tab.events.reduce((s, e) => s + e.notes.length, 0);
    tab.warnings.forEach((w) => errors.push(`${where} : ${w}`));
  } catch (e) {
    errors.push(`${where} : ${e.message}`);
  }
}

function checkMeta(where, item) {
  if (typeof item.verifie !== 'boolean') errors.push(`${where} : champ « verifie » manquant`);
  if (!Array.isArray(item.sources) || !item.sources.length) errors.push(`${where} : aucune source`);
  for (const u of item.sources || []) if (!/^https:\/\//.test(u)) errors.push(`${where} : source invalide ${u}`);
}

// 2. Parcours
const lecons = JSON.parse(readFileSync(join(root, 'data/lecons.json'), 'utf8'));
const ids = new Set();
for (const m of lecons.modules) {
  for (const l of m.lecons) {
    const where = `Leçon ${l.id}`;
    if (ids.has(l.id)) errors.push(`${where} : identifiant en double`);
    ids.add(l.id);
    checkMeta(where, l);
    for (const k of ['titre', 'objectif', 'explication', 'erreurs', 'criteres', 'duree']) {
      if (!l[k] || (Array.isArray(l[k]) && !l[k].length)) errors.push(`${where} : champ « ${k} » manquant`);
    }
    (l.exercices || []).forEach((ex, i) => checkTab(`${where} exercice ${i + 1} (${ex.titre})`, ex.tab));
  }
}

// 3. Morceaux (phase 3)
const morceauxPath = join(root, 'data/morceaux.json');
if (existsSync(morceauxPath)) {
  const { morceaux = [] } = JSON.parse(readFileSync(morceauxPath, 'utf8'));
  for (const s of morceaux) {
    const where = `Morceau « ${s.titre} »`;
    checkMeta(where, s);
    (s.sections || []).forEach((sec) => checkTab(`${where} / ${sec.nom}`, sec.tab));
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} erreur(s) :`);
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
console.log(`✓ Validation OK : ${ids.size} leçons, ${nTabs} tabs, ${nNotes} notes — toutes jouables sur un harmonica en Do.`);
