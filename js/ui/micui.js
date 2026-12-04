// Éléments d'interface du micro : affichage en direct, activation, calibrage.
import * as mic from '../audio/mic.js';
import { classerTrame, identifier, POSITIONS, conseil } from '../correction.js';
import { formatNote, nomFrancais, midiToName, noteInfo } from '../theory.js';
import * as store from '../store.js';

const h = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

/** Toutes les façons naturelles (sans bend) de jouer une hauteur, ex. Sol4 → -2 et 3. */
export function positionsNaturelles(midiRond) {
  return POSITIONS.filter((p) => p.midi === midiRond && !p.bend);
}

/**
 * Affichage en direct : niveau, note entendue, jauge de justesse.
 * update(trame, attendu?) → renvoie { classe, p, c } (p = position identifiée, c = conseil)
 */
export function createLive() {
  const el = h(`
    <div class="live">
      <div class="live-level"><i></i></div>
      <div class="live-main">
        <div class="live-note">—</div>
        <div class="live-sub">Joue une note…</div>
      </div>
      <div class="live-gauge" aria-hidden="true"><span class="g-mid"></span><i></i></div>
    </div>`);
  const lvl = el.querySelector('.live-level i');
  const note = el.querySelector('.live-note');
  const sub = el.querySelector('.live-sub');
  const needle = el.querySelector('.live-gauge i');
  let lastTxt = '';
  function update(fr, attendu) {
    const o = mic.options();
    lvl.style.width = `${Math.min(100, (fr.rms / (o.seuil * 6)) * 100)}%`;
    const cl = classerTrame(fr, o);
    el.dataset.state = cl;
    if (cl === 'silence') {
      if (lastTxt !== 's') { note.textContent = '—'; sub.textContent = 'J’écoute…'; lastTxt = 's'; }
      needle.style.opacity = 0;
      return { classe: cl };
    }
    if (cl === 'flou') {
      note.textContent = '≈';
      sub.textContent = 'Son pas net (plusieurs trous ?)';
      lastTxt = 'f';
      needle.style.opacity = 0;
      return { classe: cl };
    }
    const p = identifier(fr.midi, attendu);
    const alts = positionsNaturelles(p.midi);
    const tabs = (p.bend ? [p] : alts.length ? alts : [p]).map(formatNote).join(' ou ');
    let c = null;
    if (attendu) c = conseil(attendu, fr.midi, o);
    const cents = attendu && c?.ok ? Math.round((fr.midi - noteInfo(attendu).midi) * 100) : p.cents;
    note.innerHTML = `<b>${tabs}</b> <span>${nomFrancais(midiToName(p.midi))}</span>`;
    sub.textContent = `${cents > 0 ? '+' : ''}${cents} cents`;
    lastTxt = 'n';
    needle.style.opacity = 1;
    needle.style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
    el.classList.toggle('in-tune', attendu ? !!c?.ok : Math.abs(cents) <= 15);
    el.classList.toggle('wrong', !!attendu && c && !c.ok);
    return { classe: cl, p, c };
  }
  return { el, update };
}

/** Bouton d'activation du micro ; appelle onReady quand c'est bon. */
export function createMicGate(onReady) {
  const el = h(`
    <div class="mic-gate">
      <button class="btn btn-primary mic-on">🎤 Activer le micro</button>
      <p class="muted">Notes isolées uniquement : les accords ne sont pas vérifiés. Un casque évite que le clic ne gêne le micro.</p>
      <p class="mic-err" hidden></p>
    </div>`);
  const err = el.querySelector('.mic-err');
  el.querySelector('.mic-on').addEventListener('click', async () => {
    err.hidden = true;
    try {
      await mic.demarrer();
      onReady?.();
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
    }
  });
  return el;
}

/** Bloc de calibrage (réglages). */
export function createCalibration() {
  const r = store.get().reglages;
  const el = h(`
    <div class="calib">
      <p class="muted">À faire une fois, dans la pièce où tu joues. Le calibrage mesure le bruit ambiant et l’accord réel de ton harmonica (souvent un peu plus haut que La 440).</p>
      <div class="calib-state"></div>
      <div class="row-btns"><button class="btn btn-primary go">🎯 Calibrer le micro</button></div>
      <div class="calib-step" hidden></div>
      <label class="field"><span>Exigence de justesse</span>
        <select class="tol">
          <option value="50">Débutant (± 50 cents)</option>
          <option value="40">Normal (± 40 cents)</option>
          <option value="25">Exigeant (± 25 cents)</option>
        </select>
      </label>
    </div>`);
  const state = el.querySelector('.calib-state');
  const step = el.querySelector('.calib-step');
  const tol = el.querySelector('.tol');
  tol.value = String(r.micTolerance ?? 40);
  tol.addEventListener('change', () => store.setReglage('micTolerance', Number(tol.value)));
  const showState = () => {
    const g = store.get().reglages;
    state.innerHTML = g.micDecalage != null
      ? `✓ Calibré : ton harmonica est à <b>${g.micDecalage > 0 ? '+' : ''}${g.micDecalage} cents</b> de La 440 · seuil de bruit ${(g.micSeuil ?? 0).toFixed(3)}`
      : 'Pas encore calibré (réglages par défaut).';
  };
  showState();
  el.querySelector('.go').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    step.hidden = false;
    try {
      await mic.demarrer();
      step.innerHTML = '🤫 <b>Silence</b> pendant 2 secondes…';
      await mic.calibrerSilence(1800);
      step.innerHTML = '🌬️ Maintenant <b>souffle le trou 4</b>, doucement et franchement, pendant 3 secondes…';
      await new Promise((res) => setTimeout(res, 600));
      const c = await mic.calibrerNote(2600);
      step.innerHTML = `✓ Terminé ! Décalage mesuré : ${c > 0 ? '+' : ''}${c} cents.`;
    } catch (err) {
      step.innerHTML = `⚠️ ${err.message}`;
    } finally {
      btn.disabled = false;
      showState();
    }
  });
  return el;
}
