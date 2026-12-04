// Composant « lecteur de tab » : tab défilante + harmonica qui s'allume + commandes,
// et le coach micro (correction en direct en mode « À toi », mode « Pas à pas »).
import { parseTab } from '../tab.js';
import { Player } from '../audio/player.js';
import * as engine from '../audio/engine.js';
import * as mic from '../audio/mic.js';
import { createHarmonica } from './harmonica.js';
import { createLive, createMicGate } from './micui.js';
import { formatNote, noteInfo, nomFrancais } from '../theory.js';
import { evaluerNote, classerTrame, bilan, CONSEILS_GENERAUX } from '../correction.js';
import { keepAwake } from '../wakelock.js';
import * as store from '../store.js';

let currentStop = null; // un seul lecteur actif à la fois

const engineAdapter = {
  now: () => engine.getContext().currentTime,
  playNotes: (notes, when, dur) => engine.playNotes(notes, when, dur),
  click: (when, accent) => engine.click(when, accent),
  setVoicesMuted: (m) => engine.setVoicesMuted(m),
};

export function stopAll() {
  currentStop?.();
}

const h = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

function chipLabel(ev) {
  if (ev.type === 'rest') return '<span class="rest">𝄽</span>';
  if (ev.type === 'chord') {
    const draw = ev.notes[0].draw;
    const holes = ev.notes.map((n) => n.hole);
    const contigu = holes.every((x, i) => !i || x === holes[i - 1] + 1);
    return (draw ? '<span class="sign">−</span>' : '') + holes.join(contigu && holes.every((x) => x < 10) ? '' : '<i>·</i>');
  }
  const n = ev.notes[0];
  return (n.draw ? '<span class="sign">−</span>' : '') + n.hole + (n.bend ? `<span class="bend">${"'".repeat(n.bend)}</span>` : '');
}

const decrire = (n) => {
  const i = noteInfo(n);
  return `<b>${formatNote(n)}</b> · ${nomFrancais(i.name)} · trou ${n.hole}, ${n.draw ? 'aspire' : 'souffle'}${n.bend ? `, bend ${n.bend} demi-ton${n.bend > 1 ? 's' : ''}` : ''}`;
};

/**
 * options : { tab (texte), titre, verifie, rythmeVerifie, micro }
 */
export function createTabPlayer({ tab: text, titre = '', verifie = true, rythmeVerifie = true, compactHarp = true } = {}) {
  const root = h('div', 'tp');
  let tab;
  try {
    tab = parseTab(text);
  } catch (e) {
    root.appendChild(h('div', 'tp-error', `Tab invalide : ${e.message}`));
    return { el: root };
  }

  const reglages = store.get().reglages;
  const player = new Player(engineAdapter);
  player.load(tab);
  player.set({ metronome: reglages.metronome, countIn: reglages.decompte });
  let mode = 'ecoute';

  // --- En-tête
  const head = h('div', 'tp-head');
  const badges = [];
  badges.push(`<span class="badge badge-feel">${tab.feel === 'shuffle' ? 'Shuffle 2:1' : 'Droit'}</span>`);
  badges.push(`<span class="badge">${tab.mesure}</span>`);
  if (!verifie) badges.push('<span class="badge badge-warn">À vérifier</span>');
  else if (!rythmeVerifie) badges.push('<span class="badge badge-warn">Rythme à vérifier</span>');
  head.innerHTML = `${titre ? `<div class="tp-title">${titre}</div>` : ''}<div class="tp-badges">${badges.join('')}</div>`;
  root.appendChild(head);

  // --- Modes
  const modes = h('div', 'seg tp-mode');
  modes.setAttribute('role', 'group');
  modes.innerHTML = `
    <button class="on" data-mode="ecoute">🎧 J'écoute</button>
    <button data-mode="atoi">🎵 À toi</button>
    <button data-mode="pas">🎤 Pas à pas</button>`;
  root.appendChild(modes);

  // --- Harmonica
  const harp = createHarmonica({ compact: compactHarp });
  root.appendChild(harp.el);

  // --- Tab défilante
  const besoin = (e) => (e.type === 'chord' ? 12 + e.notes.length * 9 : e.type === 'note' ? 26 + e.notes[0].bend * 5 : 18) / e.dur;
  const beatW = Math.max(46, Math.min(110, Math.max(...tab.events.map(besoin))));
  const strip = h('div', 'tp-strip');
  const track = h('div', 'tp-track');
  strip.appendChild(track);
  const chips = [];
  const barEls = [];
  tab.bars.forEach((bar, bi) => {
    const b = h('div', 'tp-bar');
    b.style.width = `${bar.length * beatW}px`;
    b.dataset.bar = bi;
    const num = h('button', 'tp-barnum', String(bi + 1));
    num.title = 'Commencer / boucler ici';
    b.appendChild(num);
    for (let k = 1; k < Math.round(bar.length); k++) {
      const g = h('div', 'tp-beatline');
      g.style.left = `${k * beatW}px`;
      b.appendChild(g);
    }
    for (const ev of bar.events) {
      const c = h('div', 'tp-chip ' + (ev.type === 'rest' ? 'is-rest' : ev.notes[0].draw ? 'is-draw' : 'is-blow') + (ev.type === 'chord' ? ' is-chord' : ''), chipLabel(ev));
      c.style.left = `${(ev.start - bar.start) * beatW + 2}px`;
      c.style.width = `${ev.dur * beatW - 4}px`;
      c.title = ev.notes.map(formatNote).join(' ') || 'silence';
      b.appendChild(c);
      chips[ev.index] = c;
    }
    track.appendChild(b);
    barEls.push(b);
  });
  const cursor = h('div', 'tp-cursor');
  track.appendChild(cursor);
  const countEl = h('div', 'tp-count');
  strip.appendChild(countEl);
  root.appendChild(strip);

  const beatToX = (beat) => {
    let bi = tab.bars.findIndex((b) => beat < b.start + b.length);
    if (bi < 0) bi = tab.bars.length - 1;
    return barEls[bi].offsetLeft + (beat - tab.bars[bi].start) * beatW;
  };
  function placeCursor(beat) {
    cursor.style.transform = `translateX(${beatToX(beat)}px)`;
  }
  function scrollTo(x, smooth = 0.18) {
    const target = x - strip.clientWidth * 0.35;
    if (Math.abs(strip.scrollLeft - target) > 4) strip.scrollLeft += (target - strip.scrollLeft) * smooth;
  }
  const clearResults = () => chips.forEach((c) => c?.classList.remove('res-ok', 'res-ko', 'res-miss', 'res-accord', 'target', 'now'));

  // --- Coach micro
  const coach = h('div', 'tp-coach');
  coach.hidden = true;
  const live = createLive();
  const gate = createMicGate(() => refreshCoach());
  const feedback = h('div', 'tp-feedback');
  const stepBox = h('div', 'tp-step');
  stepBox.innerHTML = `
    <div class="step-target"></div>
    <div class="row-btns">
      <button class="btn step-listen">🔈 Écouter la note</button>
      <button class="btn step-skip">Passer ›</button>
      <button class="btn step-restart">↺ Recommencer</button>
    </div>`;
  const report = h('div', 'tp-report');
  report.hidden = true;
  coach.append(gate, stepBox, live.el, feedback, report);
  root.appendChild(coach);

  function refreshCoach() {
    const on = mode !== 'ecoute';
    coach.hidden = !on;
    gate.hidden = mic.actif();
    live.el.hidden = !mic.actif();
    stepBox.hidden = mode !== 'pas' || !mic.actif();
    if (!on || !mic.actif()) { stopListening(); onFrame = null; return; }
    if (mode !== 'pas') onFrame = null;
    stopAll();
    currentStop = () => { player.pause(); stopListening(); };
    startListening();
    if (mode === 'pas') step.start();
  }

  // --- Commandes
  const ctrls = h('div', 'tp-ctrls');
  ctrls.innerHTML = `
    <div class="tp-row tp-main">
      <button class="icon-btn tp-stop" aria-label="Revenir au début">⏮</button>
      <button class="play-btn tp-play" aria-label="Lecture">
        <svg viewBox="0 0 24 24" class="i-play"><path d="M8 5v14l11-7z"/></svg>
        <svg viewBox="0 0 24 24" class="i-pause"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>
      </button>
      <button class="icon-btn toggle tp-loop" aria-pressed="false" aria-label="Boucle">🔁</button>
      <button class="icon-btn toggle tp-metro" aria-pressed="${reglages.metronome}" aria-label="Métronome">🥁</button>
      <button class="icon-btn toggle tp-countin" aria-pressed="${reglages.decompte}" aria-label="Décompte d'une mesure">1-2-3</button>
    </div>
    <div class="tp-row tp-loopbox" hidden>
      <span>Boucle de la mesure</span>
      <select class="tp-from"></select><span>à</span><select class="tp-to"></select>
    </div>
    <div class="tp-row tp-tempo">
      <div class="stepper">
        <button class="tp-tminus" aria-label="Tempo moins">−</button>
        <span class="tp-tval"><b>${tab.tempo}</b><small>BPM</small></span>
        <button class="tp-tplus" aria-label="Tempo plus">+</button>
      </div>
      <label class="speed">
        <span>Vitesse <b class="tp-sval">100 %</b></span>
        <input type="range" class="tp-speed" min="50" max="100" step="5" value="100">
      </label>
    </div>
    <div class="tp-hint" hidden></div>`;
  root.appendChild(ctrls);
  const $ = (s) => ctrls.querySelector(s);

  const fill = (sel) => { sel.innerHTML = tab.bars.map((_, i) => `<option value="${i}">${i + 1}</option>`).join(''); };
  fill($('.tp-from'));
  fill($('.tp-to'));
  $('.tp-to').value = tab.bars.length - 1;

  const hint = $('.tp-hint');
  const showHint = (txt) => { hint.hidden = !txt; hint.innerHTML = txt || ''; };

  modes.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      stopAll();
      modes.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      mode = b.dataset.mode;
      player.set({ mode: mode === 'atoi' ? 'atoi' : 'ecoute' });
      root.dataset.mode = mode;
      clearResults();
      report.hidden = true;
      feedback.innerHTML = '';
      harp.setTarget(null);
      harp.setPlayed(null);
      showHint(
        mode === 'atoi'
          ? '🎧 <b>Casque conseillé.</b> L’appli ne joue que le clic, tu joues en suivant le curseur ; le micro corrige chaque note isolée.'
          : mode === 'pas'
            ? 'Pas de tempo : l’appli attend que tu joues la bonne note (tenue ½ seconde), puis passe à la suivante.'
            : ''
      );
      refreshCoach();
    })
  );

  const toggleBtn = (sel, cb) => {
    const b = $(sel);
    b.addEventListener('click', () => {
      const v = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', v);
      cb(v);
    });
  };
  toggleBtn('.tp-metro', (v) => { player.set({ metronome: v }); store.setReglage('metronome', v); });
  toggleBtn('.tp-countin', (v) => { player.set({ countIn: v }); store.setReglage('decompte', v); });
  toggleBtn('.tp-loop', (v) => {
    $('.tp-loopbox').hidden = !v;
    player.set({ loop: v, loopFrom: Number($('.tp-from').value), loopTo: Number($('.tp-to').value) });
    markLoop();
  });
  const onLoopSel = () => {
    const a = Number($('.tp-from').value);
    let b = Number($('.tp-to').value);
    if (b < a) { b = a; $('.tp-to').value = b; }
    player.set({ loopFrom: a, loopTo: b });
    player.pausedBar = a;
    markLoop();
  };
  $('.tp-from').addEventListener('change', onLoopSel);
  $('.tp-to').addEventListener('change', onLoopSel);
  function markLoop() {
    barEls.forEach((b, i) => b.classList.toggle('in-loop', player.opts.loop && i >= player.opts.loopFrom && i <= player.opts.loopTo));
  }
  function boucler(bi) {
    if (!player.opts.loop) $('.tp-loop').click();
    $('.tp-from').value = bi;
    $('.tp-to').value = bi;
    onLoopSel();
  }

  track.addEventListener('click', (e) => {
    const num = e.target.closest('.tp-barnum');
    if (!num) return;
    const bi = Number(num.parentElement.dataset.bar);
    if (mode === 'pas') { step.goto(tab.bars[bi].events[0].index); return; }
    if (player.opts.loop) boucler(bi);
    player.pausedBar = bi;
    if (player.playing) start(bi);
    else placeCursor(tab.bars[bi].start);
  });

  const tval = $('.tp-tval b');
  const setTempo = (t) => {
    t = Math.max(30, Math.min(240, t));
    tval.textContent = t;
    player.set({ tempo: t });
    updateSpeedLabel();
  };
  $('.tp-tminus').addEventListener('click', () => setTempo(player.tempo - 5));
  $('.tp-tplus').addEventListener('click', () => setTempo(player.tempo + 5));
  const speed = $('.tp-speed');
  const updateSpeedLabel = () => {
    const pct = Number(speed.value);
    $('.tp-sval').textContent = `${pct} %` + (pct < 100 ? ` · ${Math.round((player.tempo * pct) / 100)} BPM` : '');
  };
  speed.addEventListener('input', updateSpeedLabel);
  speed.addEventListener('change', () => player.set({ speed: Number(speed.value) / 100 }));

  // ================= Écoute du micro =================
  let unlisten = null;
  let onFrame = null; // traitement selon le mode
  const frames = []; // trames récentes (À toi)
  function startListening() {
    if (unlisten) return;
    unlisten = mic.ecouter((fr) => {
      if (fr.t < ignoreUntil) return;
      const r = live.update(fr, currentExpected());
      if (mode === 'atoi') frames.push(fr);
      if (frames.length > 600) frames.splice(0, frames.length - 400);
      if (r.classe === 'note' && r.p) {
        harp.setPlayed([r.p], r.c ? r.c.ok : null);
      } else harp.setPlayed(null);
      onFrame?.(fr, r);
    });
  }
  function stopListening() {
    unlisten?.();
    unlisten = null;
    harp.setPlayed(null);
  }
  let ignoreUntil = 0;
  let expectedNow = null;
  const currentExpected = () => expectedNow;

  // ================= Mode « À toi » : correction en rythme =================
  let pending = [];
  let resultats = [];
  player.on('scheduled', (it) => {
    if (mode !== 'atoi' || !mic.actif()) return;
    if (it.event.type === 'rest') return;
    pending.push(it);
  });
  player.on('click', (t) => { if (mic.actif()) mic.signalerClics([t]); });

  function evaluerEnAttente() {
    if (!mic.actif()) return;
    const now = engine.getContext().currentTime;
    const lat = mic.latence();
    const o = mic.options();
    while (pending.length && pending[0].t1 + lat + 0.08 < now) {
      const it = pending.shift();
      const ev = it.event;
      const chip = chips[ev.index];
      chip?.classList.remove('res-ok', 'res-ko', 'res-miss', 'res-accord');
      const dur = it.t1 - it.t0;
      const a = it.t0 + lat + Math.min(0.08, dur * 0.3);
      const b = it.t1 + lat - Math.min(0.03, dur * 0.1);
      const fen = frames.filter((f) => f.t >= a && f.t <= b && !f.click);
      if (ev.type === 'chord') {
        const voix = fen.filter((f) => classerTrame(f, o) !== 'silence').length / (fen.length || 1);
        chip?.classList.add(voix > 0.4 ? 'res-accord' : 'res-miss');
        resultats.push({ verdict: 'accord', bar: ev.bar });
        continue;
      }
      const attendu = ev.notes[0];
      const r = evaluerNote(fen, attendu, o);
      // décalage rythmique : première trame juste autour du début attendu
      const prev = tab.events[ev.index - 1];
      if (r.verdict === 'ok' && (!prev || prev.type !== 'note' || noteInfo(prev.notes[0]).midi !== noteInfo(attendu).midi)) {
        const m = noteInfo(attendu).midi;
        const debut = frames.find((f) => f.t >= it.t0 + lat - 0.3 && f.t <= it.t0 + lat + 0.35 && classerTrame(f, o) === 'note' && Math.abs(f.midi - m) * 100 <= o.tolerance);
        if (debut) r.decalage = debut.t - (it.t0 + lat);
      }
      r.bar = ev.bar;
      resultats.push(r);
      chip?.classList.add(r.verdict === 'ok' ? 'res-ok' : r.verdict === 'absent' ? 'res-miss' : 'res-ko');
      if (r.verdict !== 'ok') showFeedback(r.conseil, ev);
      else if (feedback.dataset.age && now - Number(feedback.dataset.age) > 2.5) showFeedback({ ok: true, titre: '✓ Juste', detail: r.conseil.detail }, ev);
    }
  }

  function showFeedback(c, ev) {
    feedback.className = 'tp-feedback ' + (c.ok ? 'fb-ok' : 'fb-ko');
    feedback.innerHTML = `<b>${c.titre}</b>${ev ? ` <small>mesure ${ev.bar + 1}</small>` : ''}${c.detail ? `<span>${c.detail}</span>` : ''}`;
    feedback.dataset.age = engine.getContext()?.currentTime ?? 0;
  }

  function showReport() {
    if (mode !== 'atoi' || !resultats.length) return;
    evaluerEnAttente();
    const b = bilan(resultats);
    if (!b.total) return;
    const conseilG = b.typeFrequent ? CONSEILS_GENERAUX[b.typeFrequent] : null;
    let rythme = '';
    if (b.decalageMoyen != null && Math.abs(b.decalageMoyen) > 90) {
      rythme = `<li>⏱ Tu joues en moyenne <b>${Math.abs(b.decalageMoyen)} ms ${b.decalageMoyen > 0 ? 'en retard' : 'en avance'}</b> sur le clic${b.decalageMoyen > 0 ? ' : anticipe un peu chaque note' : ' : attends le clic'}.</li>`;
    } else if (b.decalageMoyen != null) rythme = '<li>⏱ Bon placement rythmique.</li>';
    const etoiles = b.score >= 90 ? '🌟🌟🌟' : b.score >= 70 ? '🌟🌟' : b.score >= 40 ? '🌟' : '💪';
    report.hidden = false;
    report.innerHTML = `
      <div class="rep-head"><span class="rep-score">${b.score}%</span><div><b>${etoiles} ${b.ok}/${b.total} notes justes</b><small>Les accords ne sont pas vérifiés par le micro.</small></div></div>
      <ul>
        ${conseilG ? `<li>🎯 ${conseilG}</li>` : '<li>🎯 Aucune erreur récurrente. Bravo !</li>'}
        ${rythme}
        ${b.score >= 80 && Number(speed.value) === 100 ? '<li>🏁 Critère atteint à pleine vitesse : tu peux cocher « ✔ Acquis ».</li>' : b.score >= 80 ? '<li>⬆️ Très bien ! Monte la vitesse de 10 %.</li>' : '<li>🐢 Baisse la vitesse (70 %) et reprends.</li>'}
      </ul>
      ${b.mesureDifficile != null ? `<button class="btn rep-loop">🔁 Travailler la mesure ${b.mesureDifficile + 1} en boucle</button>` : ''}`;
    report.querySelector('.rep-loop')?.addEventListener('click', () => {
      boucler(b.mesureDifficile);
      report.hidden = true;
    });
  }

  // ================= Mode « Pas à pas » =================
  const step = (() => {
    const jouables = tab.events.filter((e) => e.type !== 'rest');
    let i = 0;
    let bon = 0; // trames justes consécutives
    let fauxDepuis = [];
    let attenteSilence = false;
    let relache = null; // hauteur de la note qu'on vient de réussir : ignorée tant qu'elle est tenue
    let erreurs = 0;
    let premierCoup = 0;
    let erreurNote = false;
    let fini = false;
    const HOLD = 14; // ≈ 350 ms de note juste tenue (trames toutes les 25 ms)

    function render() {
      clearResults();
      jouables.slice(0, i).forEach((e) => chips[e.index]?.classList.add(e.type === 'chord' ? 'res-accord' : e.erreur ? 'res-ko' : 'res-ok'));
      const ev = jouables[i];
      const tgt = stepBox.querySelector('.step-target');
      if (!ev) {
        expectedNow = null;
        harp.setTarget(null);
        fini = true;
        const notes = jouables.filter((e) => e.type === 'note').length;
        tgt.innerHTML = `<div class="step-done">🎉 Terminé ! <b>${premierCoup}/${notes}</b> notes justes du premier coup${erreurs ? `, ${erreurs} correction${erreurs > 1 ? 's' : ''}` : ''}.</div>`;
        feedback.innerHTML = '';
        return;
      }
      fini = false;
      chips[ev.index]?.classList.add('target');
      harp.setTarget(ev.notes);
      expectedNow = ev.type === 'note' ? ev.notes[0] : null;
      tgt.innerHTML = `<small>Note ${i + 1}/${jouables.length}</small><div class="step-note ${ev.notes[0].draw ? 'is-draw' : 'is-blow'}">${chipLabel(ev)}</div><div>${ev.type === 'chord' ? `Accord ${ev.notes.map(formatNote).join(' ')} (${ev.notes[0].draw ? 'aspire' : 'souffle'}) — non vérifié par le micro, joue-le 1 seconde` : decrire(ev.notes[0])}</div>`;
      scrollTo(chips[ev.index].offsetLeft + barEls[ev.bar].offsetLeft, 1);
      placeCursor(ev.start);
    }

    function suivant() {
      const ev = jouables[i];
      if (ev && ev.type === 'note' && !erreurNote) premierCoup++;
      i++;
      bon = 0;
      fauxDepuis = [];
      erreurNote = false;
      const next = jouables[i];
      // note répétée : il faut un petit silence entre les deux
      attenteSilence = !!(next && ev && next.type === 'note' && ev.type === 'note' && noteInfo(next.notes[0]).midi === noteInfo(ev.notes[0]).midi);
      relache = ev && ev.type === 'note' ? noteInfo(ev.notes[0]).midi : null;
      navigator.vibrate?.(25);
      render();
    }

    function frame(fr, r) {
      if (mode !== 'pas' || fini) return;
      const ev = jouables[i];
      if (!ev) return;
      if (attenteSilence) {
        if (r.classe === 'silence') attenteSilence = false;
        return;
      }
      // l'élève tient encore la note précédente : ce n'est pas une erreur
      if (relache != null) {
        if (r.classe === 'note' && Math.abs(fr.midi - relache) < 0.6) return;
        if (r.classe !== 'flou') relache = null;
      }
      if (ev.type === 'chord') {
        bon = r.classe !== 'silence' ? bon + 1 : 0;
        if (bon >= HOLD + 10) suivant();
        return;
      }
      if (r.classe === 'note' && r.c?.ok) {
        bon++;
        fauxDepuis = [];
        if (bon >= HOLD) {
          showFeedback({ ok: true, titre: '✓ Bravo !', detail: r.c.detail }, null);
          suivant();
        }
        return;
      }
      bon = 0;
      if (r.classe === 'silence') { fauxDepuis = []; return; }
      fauxDepuis.push(fr);
      if (fauxDepuis.length >= 12) {
        const res = evaluerNote(fauxDepuis, ev.notes[0], mic.options());
        if (res.verdict !== 'ok') {
          if (!erreurNote) erreurs++;
          erreurNote = true;
          ev.erreur = true;
          showFeedback(res.conseil, null);
          chips[ev.index]?.classList.add('res-ko');
        }
        fauxDepuis = [];
      }
    }

    return {
      start() {
        i = 0; bon = 0; erreurs = 0; premierCoup = 0; erreurNote = false; attenteSilence = false; relache = null;
        jouables.forEach((e) => delete e.erreur);
        feedback.innerHTML = '';
        onFrame = frame;
        render();
      },
      goto(idx) {
        const k = jouables.findIndex((e) => e.index >= idx);
        i = k < 0 ? 0 : k;
        bon = 0;
        render();
      },
      skip() { if (jouables[i]) { jouables[i].erreur = true; erreurNote = true; i++; bon = 0; render(); } },
      ecouter: async () => {
        const ev = jouables[i];
        if (!ev) return;
        await engine.ensureAudio();
        const t = engine.getContext().currentTime + 0.05;
        engine.playNotes(ev.notes, t, 0.9);
        ignoreUntil = t + 1.2; // le micro ignore la note jouée par le haut-parleur
      },
    };
  })();
  stepBox.querySelector('.step-skip').addEventListener('click', () => step.skip());
  stepBox.querySelector('.step-restart').addEventListener('click', () => step.start());
  stepBox.querySelector('.step-listen').addEventListener('click', () => step.ecouter());

  // ================= Lecture =================
  const playBtn = $('.tp-play');
  async function start(fromBar) {
    await engine.ensureAudio();
    stopAll();
    currentStop = () => { player.pause(); stopListening(); };
    player.set({ speed: Number(speed.value) / 100 });
    if (mode === 'atoi' && mic.actif()) {
      pending = [];
      resultats = [];
      feedback.dataset.age = '0';
      frames.length = 0;
      report.hidden = true;
      clearResults();
      onFrame = null;
      startListening();
    }
    player.play(fromBar);
    store.marquerPratique();
  }
  playBtn.addEventListener('click', async () => {
    if (player.playing) player.pause();
    else await start(player.pausedBar);
  });
  $('.tp-stop').addEventListener('click', () => {
    player.stop();
    placeCursor(tab.bars[player.pausedBar].start);
  });

  player.on('play', () => {
    root.classList.add('playing');
    keepAwake(true);
    loop();
  });
  const onStop = () => {
    root.classList.remove('playing');
    harp.clear();
    chips.forEach((c) => c?.classList.remove('now'));
    countEl.textContent = '';
    countEl.classList.remove('show');
    keepAwake(false);
    expectedNow = null;
    showReport();
  };
  player.on('pause', onStop);
  player.on('end', () => {
    // laisser le temps d'évaluer la dernière note (latence)
    setTimeout(() => { onStop(); placeCursor(0); }, 400);
  });
  placeCursor(0);

  let lastEv = null;
  let raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    const stepFn = () => {
      if (!player.playing) return;
      const pos = player.position();
      if (pos) {
        countEl.textContent = pos.countIn ? pos.countBeat : '';
        countEl.classList.toggle('show', pos.countIn);
        placeCursor(pos.beat);
        const ev = pos.event;
        if (ev !== lastEv) {
          if (lastEv) chips[lastEv.index]?.classList.remove('now');
          if (ev) {
            chips[ev.index]?.classList.add('now');
            if (ev.type !== 'rest') harp.highlight(ev.notes);
            else harp.clear();
          } else harp.clear();
          expectedNow = ev && ev.type === 'note' ? ev.notes[0] : null;
          lastEv = ev;
        }
        scrollTo(beatToX(pos.beat));
      }
      if (mode === 'atoi') evaluerEnAttente();
      raf = requestAnimationFrame(stepFn);
    };
    raf = requestAnimationFrame(stepFn);
  }

  return { el: root, player, tab };
}
