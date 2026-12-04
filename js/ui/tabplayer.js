// Composant « lecteur de tab » : tab défilante + harmonica qui s'allume + commandes.
import { parseTab } from '../tab.js';
import { Player } from '../audio/player.js';
import * as engine from '../audio/engine.js';
import { createHarmonica } from './harmonica.js';
import { formatNote } from '../theory.js';
import { keepAwake } from '../wakelock.js';
import * as store from '../store.js';

let currentPlayer = null; // un seul lecteur actif à la fois

const engineAdapter = {
  now: () => engine.getContext().currentTime,
  playNotes: (notes, when, dur) => engine.playNotes(notes, when, dur),
  click: (when, accent) => engine.click(when, accent),
  setVoicesMuted: (m) => engine.setVoicesMuted(m),
};

export function stopAll() {
  currentPlayer?.pause();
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
    // trous contigus : « 123 » ; sinon séparés par un point
    const holes = ev.notes.map((n) => n.hole);
    const contigu = holes.every((x, i) => !i || x === holes[i - 1] + 1);
    return (draw ? '<span class="sign">−</span>' : '') + holes.join(contigu && holes.every((x) => x < 10) ? '' : '<i>·</i>');
  }
  const n = ev.notes[0];
  return (n.draw ? '<span class="sign">−</span>' : '') + n.hole + (n.bend ? `<span class="bend">${"'".repeat(n.bend)}</span>` : '');
}

/**
 * options : { tab (texte), titre, verifie, rythmeVerifie, micro }
 */
export function createTabPlayer({ tab: text, titre = '', verifie = true, rythmeVerifie = true, micro = false, compactHarp = true } = {}) {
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

  // --- En-tête
  const head = h('div', 'tp-head');
  const badges = [];
  badges.push(`<span class="badge badge-feel">${tab.feel === 'shuffle' ? 'Shuffle 2:1' : 'Droit'}</span>`);
  badges.push(`<span class="badge">${tab.mesure}</span>`);
  if (!verifie) badges.push('<span class="badge badge-warn">À vérifier</span>');
  else if (!rythmeVerifie) badges.push('<span class="badge badge-warn">Rythme à vérifier</span>');
  head.innerHTML = `${titre ? `<div class="tp-title">${titre}</div>` : ''}<div class="tp-badges">${badges.join('')}</div>`;
  root.appendChild(head);

  // --- Harmonica
  const harp = createHarmonica({ compact: compactHarp });
  root.appendChild(harp.el);

  // --- Tab défilante
  // largeur d'un temps : assez pour que la plus petite étiquette tienne dans sa durée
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
    // grille des temps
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
    const bar = tab.bars[bi];
    return barEls[bi].offsetLeft + (beat - bar.start) * beatW;
  };

  // --- Commandes
  const ctrls = h('div', 'tp-ctrls');
  ctrls.innerHTML = `
    <div class="seg tp-mode" role="group" aria-label="Mode">
      <button class="on" data-mode="ecoute">🎧 J'écoute</button>
      <button data-mode="atoi">🎵 À toi</button>
    </div>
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

  const fill = (sel) => {
    sel.innerHTML = tab.bars.map((_, i) => `<option value="${i}">${i + 1}</option>`).join('');
  };
  fill($('.tp-from'));
  fill($('.tp-to'));
  $('.tp-to').value = tab.bars.length - 1;

  const hint = $('.tp-hint');
  const showHint = (txt) => {
    hint.hidden = !txt;
    hint.innerHTML = txt || '';
  };

  // Mode
  ctrls.querySelectorAll('.tp-mode button').forEach((b) =>
    b.addEventListener('click', () => {
      ctrls.querySelectorAll('.tp-mode button').forEach((x) => x.classList.toggle('on', x === b));
      const mode = b.dataset.mode;
      player.set({ mode });
      root.classList.toggle('mode-atoi', mode === 'atoi');
      showHint(
        mode === 'atoi'
          ? `🎧 <b>Casque conseillé.</b> L'appli ne joue que le clic : à toi de jouer en suivant le curseur.${micro ? ' La vérification par le micro arrive en phase 2.' : ''}`
          : ''
      );
    })
  );

  const toggleBtn = (sel, key, cb) => {
    const b = $(sel);
    b.addEventListener('click', () => {
      const v = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', v);
      cb(v);
    });
  };
  toggleBtn('.tp-metro', 'metronome', (v) => { player.set({ metronome: v }); store.setReglage('metronome', v); });
  toggleBtn('.tp-countin', 'countIn', (v) => { player.set({ countIn: v }); store.setReglage('decompte', v); });
  toggleBtn('.tp-loop', 'loop', (v) => {
    $('.tp-loopbox').hidden = !v;
    player.set({ loop: v, loopFrom: Number($('.tp-from').value), loopTo: Number($('.tp-to').value) });
    markLoop();
  });
  const onLoopSel = () => {
    let a = Number($('.tp-from').value);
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

  // Tap sur un numéro de mesure : y démarrer ; en mode boucle, boucler cette mesure
  track.addEventListener('click', (e) => {
    const num = e.target.closest('.tp-barnum');
    if (!num) return;
    const bi = Number(num.parentElement.dataset.bar);
    if (player.opts.loop) {
      $('.tp-from').value = bi;
      $('.tp-to').value = bi;
      onLoopSel();
    }
    player.pausedBar = bi;
    if (player.playing) start(bi);
    else placeCursor(tab.bars[bi].start);
  });

  // Tempo / vitesse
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

  // Lecture
  const playBtn = $('.tp-play');
  async function start(fromBar) {
    await engine.ensureAudio();
    if (currentPlayer && currentPlayer !== player) currentPlayer.pause();
    currentPlayer = player;
    player.set({ speed: Number(speed.value) / 100 });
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
  };
  player.on('pause', onStop);
  player.on('end', () => {
    onStop();
    placeCursor(0);
  });

  function placeCursor(beat) {
    cursor.style.transform = `translateX(${beatToX(beat)}px)`;
  }
  placeCursor(0);

  let lastEv = null;
  let raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!player.playing) return;
      const pos = player.position();
      if (pos) {
        if (pos.countIn) {
          countEl.textContent = pos.countBeat;
          countEl.classList.add('show');
        } else {
          countEl.classList.remove('show');
        }
        placeCursor(pos.beat);
        const ev = pos.event;
        if (ev !== lastEv) {
          if (lastEv) chips[lastEv.index]?.classList.remove('now');
          if (ev) {
            chips[ev.index]?.classList.add('now');
            if (ev.type !== 'rest') harp.highlight(ev.notes);
            else harp.clear();
          } else harp.clear();
          lastEv = ev;
        }
        // défilement : garder le curseur visible
        const x = beatToX(pos.beat);
        const target = x - strip.clientWidth * 0.35;
        if (Math.abs(strip.scrollLeft - target) > 4) strip.scrollLeft += (target - strip.scrollLeft) * 0.18;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  return { el: root, player, tab };
}
