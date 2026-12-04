// Progression et réglages, enregistrés localement (localStorage) : aucun serveur.
const KEY = 'harmonica-blues-v1';
const DEFAUT = {
  lecons: {}, // id → 'acquis' | 'revoir'
  toutDebloque: false,
  joursPratique: [], // 'AAAA-MM-JJ'
  morceaux: {}, // id → true (appris)
  routine: { jour: null, faits: [] }, // étapes de la routine du jour
  reglages: { volume: 0.8, nommage: 'fr', metronome: true, decompte: true },
};

let state = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    return raw ? { ...structuredClone(DEFAUT), ...raw, reglages: { ...DEFAUT.reglages, ...(raw.reglages || {}) } } : structuredClone(DEFAUT);
  } catch {
    return structuredClone(DEFAUT);
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* stockage plein ou privé */ }
  listeners.forEach((f) => f(state));
}
const listeners = new Set();
export const onChange = (f) => listeners.add(f);
export const get = () => state;

export function setLecon(id, statut) {
  if (statut) state.lecons[id] = statut;
  else delete state.lecons[id];
  marquerPratique();
  save();
}
export function setReglage(k, v) {
  state.reglages[k] = v;
  save();
}
export function setToutDebloque(v) {
  state.toutDebloque = v;
  save();
}
export function aujourdhui(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function marquerPratique() {
  const j = aujourdhui();
  if (!state.joursPratique.includes(j)) {
    state.joursPratique.push(j);
    save();
  }
}
/** Série de jours consécutifs jusqu'à aujourd'hui (ou hier). */
export function serie() {
  const set = new Set(state.joursPratique);
  const d = new Date();
  if (!set.has(aujourdhui(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(aujourdhui(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function setMorceau(id, appris) {
  if (appris) state.morceaux[id] = true;
  else delete state.morceaux[id];
  marquerPratique();
  save();
}
/** Étapes faites aujourd'hui dans la routine (remis à zéro chaque jour). */
export function routineDuJour() {
  if (state.routine?.jour !== aujourdhui()) state.routine = { jour: aujourdhui(), faits: [] };
  return state.routine.faits;
}
export function setEtapeRoutine(i, fait) {
  const f = routineDuJour();
  const k = f.indexOf(i);
  if (fait && k < 0) f.push(i);
  if (!fait && k >= 0) f.splice(k, 1);
  if (fait) marquerPratique();
  save();
}
export function reinitialiser() {
  state = structuredClone(DEFAUT);
  save();
}
