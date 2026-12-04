// Schéma réaliste et interactif d'un harmonica diatonique 10 trous en Do (SVG pur).
import { noteInfo, nomFrancais } from '../theory.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const X0 = 34; // début du peigne
const CELL = 93.2; // largeur d'un trou
export const holeCenterPct = (h) => ((X0 + CELL * (h - 0.5)) / 1000) * 100;

let defsInjected = false;
function injectDefs() {
  if (defsInjected) return;
  defsInjected = true;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  holder.setAttribute('aria-hidden', 'true');
  holder.innerHTML = `
<svg xmlns="${SVGNS}" width="0" height="0">
  <defs>
    <!-- Chrome brossé : capot supérieur vu du dessus -->
    <linearGradient id="hg-top" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f4f6f8"/>
      <stop offset=".18" stop-color="#c9cfd6"/>
      <stop offset=".45" stop-color="#8d959e"/>
      <stop offset=".62" stop-color="#e9edf1"/>
      <stop offset=".8" stop-color="#a7afb8"/>
      <stop offset="1" stop-color="#6b737c"/>
    </linearGradient>
    <linearGradient id="hg-top-h" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".35"/>
      <stop offset=".08" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".35" stop-color="#fff" stop-opacity=".22"/>
      <stop offset=".5" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".78" stop-color="#fff" stop-opacity=".15"/>
      <stop offset=".92" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".35"/>
    </linearGradient>
    <!-- Rebord avant arrondi (reflet très vif) -->
    <linearGradient id="hg-lip" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5d646c"/>
      <stop offset=".22" stop-color="#ffffff"/>
      <stop offset=".4" stop-color="#d5dbe1"/>
      <stop offset=".7" stop-color="#7a828b"/>
      <stop offset="1" stop-color="#3b4148"/>
    </linearGradient>
    <linearGradient id="hg-lip-b" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b4148"/>
      <stop offset=".3" stop-color="#9aa2ab"/>
      <stop offset=".55" stop-color="#f2f5f8"/>
      <stop offset=".8" stop-color="#8a929b"/>
      <stop offset="1" stop-color="#40464d"/>
    </linearGradient>
    <!-- Peigne en bois -->
    <linearGradient id="hg-comb" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a2416"/>
      <stop offset=".15" stop-color="#8a5a34"/>
      <stop offset=".5" stop-color="#b47a45"/>
      <stop offset=".85" stop-color="#7a4b2a"/>
      <stop offset="1" stop-color="#2d1b10"/>
    </linearGradient>
    <pattern id="hg-grain" width="60" height="40" patternUnits="userSpaceOnUse">
      <path d="M0 8 Q15 6 30 9 T60 8 M0 19 Q20 17 35 20 T60 19 M0 31 Q12 29 28 32 T60 30" stroke="#3a2210" stroke-opacity=".28" stroke-width="1.2" fill="none"/>
    </pattern>
    <!-- Intérieur d'un trou -->
    <linearGradient id="hg-hole" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#050505"/>
      <stop offset=".55" stop-color="#18130f"/>
      <stop offset="1" stop-color="#2a1f17"/>
    </linearGradient>
    <linearGradient id="hg-reed" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#b8863b" stop-opacity="0"/>
      <stop offset=".5" stop-color="#e0b064" stop-opacity=".55"/>
      <stop offset="1" stop-color="#b8863b" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="hg-screw" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset=".4" stop-color="#b9c0c7"/>
      <stop offset="1" stop-color="#4a5057"/>
    </radialGradient>
    <radialGradient id="hg-glow-blow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffd27a" stop-opacity="1"/>
      <stop offset=".45" stop-color="#ffab1f" stop-opacity=".85"/>
      <stop offset="1" stop-color="#ff8a00" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="hg-glow-draw" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#bff0ff" stop-opacity="1"/>
      <stop offset=".45" stop-color="#38bdf8" stop-opacity=".85"/>
      <stop offset="1" stop-color="#0ea5e9" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hg-shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".55"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="hg-soft" x="-60%" y="-100%" width="220%" height="300%">
      <feGaussianBlur stdDeviation="7"/>
    </filter>
    <filter id="hg-shadow" x="-10%" y="-50%" width="120%" height="200%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
    <filter id="hg-emboss">
      <feOffset dx="0" dy="1"/>
      <feGaussianBlur stdDeviation=".4" result="o"/>
      <feFlood flood-color="#fff" flood-opacity=".7"/>
      <feComposite in2="o" operator="in" result="hl"/>
      <feMerge><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="hg-top-clip">
      <path d="M78 22 H922 Q948 22 960 40 L986 92 H14 L40 40 Q52 22 78 22 Z"/>
    </clipPath>
  </defs>
</svg>`;
  document.body.prepend(holder);
}

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

function buildSvg({ label = 'C' } = {}) {
  const svg = el('svg', { viewBox: '0 0 1000 238', class: 'harp-svg', role: 'img', 'aria-label': 'Harmonica diatonique 10 trous en Do' });

  // Ombre portée
  el('ellipse', { cx: 500, cy: 222, rx: 470, ry: 10, fill: '#000', opacity: '.55', filter: 'url(#hg-shadow)' }, svg);

  // Capot supérieur (vu du dessus)
  el('path', { d: 'M78 22 H922 Q948 22 960 40 L986 92 H14 L40 40 Q52 22 78 22 Z', fill: 'url(#hg-top)' }, svg);
  el('path', { d: 'M78 22 H922 Q948 22 960 40 L986 92 H14 L40 40 Q52 22 78 22 Z', fill: 'url(#hg-top-h)' }, svg);
  // Brossé : fines lignes
  const brushed = el('g', { 'clip-path': 'url(#hg-top-clip)', opacity: '.18' }, svg);
  for (let y = 26; y < 92; y += 3.2) el('line', { x1: 0, x2: 1000, y1: y, y2: y + 0.6, stroke: y % 2 ? '#fff' : '#000', 'stroke-width': 0.6 }, brushed);
  // Nervure embossée
  el('path', { d: 'M96 34 H904 Q926 34 934 46 L948 70 H52 L66 46 Q74 34 96 34 Z', fill: 'none', stroke: '#ffffff', 'stroke-opacity': '.55', 'stroke-width': 1.2 }, svg);
  el('path', { d: 'M96 35.5 H904 Q925 35.5 933 47 L947 71.5 H53 L67 47 Q75 35.5 96 35.5 Z', fill: 'none', stroke: '#2b3137', 'stroke-opacity': '.35', 'stroke-width': 1 }, svg);

  // Gravure
  const engr = el('g', { filter: 'url(#hg-emboss)' }, svg);
  const t1 = el('text', { x: 500, y: 58, 'text-anchor': 'middle', class: 'harp-engrave' }, engr);
  t1.textContent = 'DIATONIQUE · BLUES';
  const t2 = el('text', { x: 500, y: 70, 'text-anchor': 'middle', class: 'harp-engrave-small' }, engr);
  t2.textContent = '10 TROUS · ACCORDAGE RICHTER';
  const key = el('text', { x: 862, y: 66, 'text-anchor': 'middle', class: 'harp-key' }, engr);
  key.textContent = label;

  // Vis
  for (const x of [112, 760]) {
    el('circle', { cx: x, cy: 56, r: 7.5, fill: 'url(#hg-screw)', stroke: '#30363c', 'stroke-width': 0.8 }, svg);
    el('line', { x1: x - 5, y1: 58, x2: x + 5, y2: 54, stroke: '#30363c', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, svg);
  }

  // Numéros des trous, estampés sur le capot
  for (let h = 1; h <= 10; h++) {
    const cx = X0 + CELL * (h - 0.5);
    const n = el('text', { x: cx, y: 89, 'text-anchor': 'middle', class: 'harp-num' }, svg);
    n.textContent = h;
  }

  // Rebord avant du capot supérieur
  el('rect', { x: 14, y: 90, width: 972, height: 24, rx: 12, fill: 'url(#hg-lip)' }, svg);
  el('rect', { x: 30, y: 95, width: 940, height: 2, rx: 1, fill: '#fff', opacity: '.8' }, svg);

  // Peigne + trous
  el('rect', { x: X0 - 6, y: 112, width: 1000 - 2 * X0 + 12, height: 46, fill: 'url(#hg-comb)' }, svg);
  el('rect', { x: X0 - 6, y: 112, width: 1000 - 2 * X0 + 12, height: 46, fill: 'url(#hg-grain)' }, svg);
  // plaques d'anches (laiton) visibles au-dessus / au-dessous du peigne
  el('rect', { x: X0 - 6, y: 111, width: 1000 - 2 * X0 + 12, height: 3, fill: '#d8b16a', opacity: '.9' }, svg);
  el('rect', { x: X0 - 6, y: 156, width: 1000 - 2 * X0 + 12, height: 3, fill: '#d8b16a', opacity: '.9' }, svg);

  const holes = [];
  for (let h = 1; h <= 10; h++) {
    const g = el('g', { class: 'harp-hole', 'data-hole': h }, svg);
    const x = X0 + CELL * (h - 1) + 12;
    const w = CELL - 24;
    el('rect', { x, y: 118, width: w, height: 34, rx: 5, fill: 'url(#hg-hole)' }, g);
    el('rect', { x: x + 6, y: 121, width: w - 12, height: 2.5, rx: 1, fill: 'url(#hg-reed)' }, g);
    el('rect', { x: x + 6, y: 146, width: w - 12, height: 2.5, rx: 1, fill: 'url(#hg-reed)' }, g);
    el('rect', { x, y: 118, width: w, height: 34, rx: 5, fill: 'none', stroke: '#000', 'stroke-opacity': '.6', 'stroke-width': 2 }, g);
    // halos (soufflé / aspiré)
    const glowB = el('ellipse', { cx: x + w / 2, cy: 124, rx: w * 1.05, ry: 46, fill: 'url(#hg-glow-blow)', class: 'glow glow-blow', filter: 'url(#hg-soft)' }, g);
    const glowD = el('ellipse', { cx: x + w / 2, cy: 146, rx: w * 1.05, ry: 46, fill: 'url(#hg-glow-draw)', class: 'glow glow-draw', filter: 'url(#hg-soft)' }, g);
    const core = el('rect', { x: x + 3, y: 121, width: w - 6, height: 28, rx: 4, class: 'hole-core' }, g);
    // anneaux : note attendue (cible) et note entendue au micro
    el('rect', { x: x - 5, y: 113, width: w + 10, height: 44, rx: 9, class: 'ring ring-target' }, g);
    el('rect', { x: x - 2, y: 116, width: w + 4, height: 38, rx: 7, class: 'ring ring-played' }, g);
    // zones tactiles : moitié haute = souffler, moitié basse = aspirer
    const hitB = el('rect', { x: X0 + CELL * (h - 1), y: 20, width: CELL, height: 115, fill: 'transparent', class: 'hit hit-blow', 'data-hole': h, 'data-draw': '0' }, g);
    const hitD = el('rect', { x: X0 + CELL * (h - 1), y: 135, width: CELL, height: 85, fill: 'transparent', class: 'hit hit-draw', 'data-hole': h, 'data-draw': '1' }, g);
    holes.push({ g, glowB, glowD, core, hitB, hitD });
  }

  // Rebord avant du capot inférieur
  el('rect', { x: 14, y: 156, width: 972, height: 26, rx: 13, fill: 'url(#hg-lip-b)' }, svg);
  el('rect', { x: 30, y: 172, width: 940, height: 1.6, rx: 1, fill: '#fff', opacity: '.65' }, svg);
  // capot inférieur, face cachée
  el('path', { d: 'M24 180 H976 L962 200 Q956 206 944 206 H56 Q44 206 38 200 Z', fill: '#4a5158' }, svg);
  el('path', { d: 'M24 180 H976 L970 186 H30 Z', fill: '#9aa3ac', opacity: '.6' }, svg);

  // Embouts arrondis (le capot entoure le peigne)
  for (const x of [14, 986]) {
    const dir = x < 500 ? 1 : -1;
    el('path', { d: `M${x} 92 Q${x - dir * 6} 135 ${x} 180 L${x + dir * 18} 180 L${x + dir * 18} 92 Z`, fill: 'url(#hg-lip)', opacity: '.95' }, svg);
  }

  // Reflet qui balaie le capot (animation CSS)
  const shine = el('g', { 'clip-path': 'url(#hg-top-clip)', class: 'harp-shine' }, svg);
  el('rect', { x: -220, y: 0, width: 160, height: 120, fill: 'url(#hg-shine)', transform: 'skewX(-20)' }, shine);

  return { svg, holes };
}

/**
 * Crée un harmonica.
 * options : interactive (jouer en touchant), showNotes (étiquettes), onPress(note) / onRelease(note)
 * Retourne { el, highlight(notes), clear() }
 */
export function createHarmonica({ interactive = false, showNotes = false, naming = 'fr', onPress, onRelease, compact = false } = {}) {
  injectDefs();
  const wrap = document.createElement('div');
  wrap.className = 'harp' + (compact ? ' harp-compact' : '') + (interactive ? ' harp-interactive' : '');
  const { svg, holes } = buildSvg();

  const mkRow = (draw) => {
    const row = document.createElement('div');
    row.className = 'harp-notes ' + (draw ? 'harp-notes-draw' : 'harp-notes-blow');
    for (let h = 1; h <= 10; h++) {
      const info = noteInfo({ hole: h, draw });
      const b = document.createElement(interactive ? 'button' : 'span');
      b.className = 'note-chip ' + (draw ? 'chip-draw' : 'chip-blow');
      b.dataset.hole = h;
      b.dataset.draw = draw ? '1' : '0';
      b.innerHTML = `<span class="nc-name">${naming === 'fr' ? nomFrancais(info.name) : info.name.replace(/\d/, '')}</span><span class="nc-oct">${info.name.replace(/\D/g, '')}</span>`;
      if (interactive) b.setAttribute('aria-label', `${draw ? 'Aspirer' : 'Souffler'} trou ${h} : ${nomFrancais(info.name)}`);
      row.appendChild(b);
    }
    return row;
  };

  let rowB, rowD;
  if (showNotes) {
    rowB = mkRow(false);
    const lb = document.createElement('div');
    lb.className = 'harp-row-label blow';
    lb.textContent = 'Souffler ↓';
    wrap.append(lb, rowB);
  }
  const svgBox = document.createElement('div');
  svgBox.className = 'harp-svgbox';
  svgBox.appendChild(svg);
  wrap.appendChild(svgBox);
  if (showNotes) {
    rowD = mkRow(true);
    const ld = document.createElement('div');
    ld.className = 'harp-row-label draw';
    ld.textContent = 'Aspirer ↑';
    wrap.append(rowD, ld);
  }

  function setActive(hole, draw, on) {
    const h = holes[hole - 1];
    if (!h) return;
    h.g.classList.toggle(draw ? 'on-draw' : 'on-blow', on);
    const chip = wrap.querySelector(`.note-chip[data-hole="${hole}"][data-draw="${draw ? 1 : 0}"]`);
    if (chip) chip.classList.toggle('on', on);
  }

  let current = [];
  function highlight(notes) {
    clear();
    current = notes.map((n) => ({ hole: n.hole, draw: n.draw }));
    current.forEach((n) => setActive(n.hole, n.draw, true));
  }
  function clear() {
    current.forEach((n) => setActive(n.hole, n.draw, false));
    current = [];
  }

  if (interactive) {
    const active = new Map(); // pointerId → note
    const press = (e, target) => {
      const hole = Number(target.dataset.hole);
      const draw = target.dataset.draw === '1';
      e.preventDefault();
      const note = { hole, draw, bend: 0 };
      active.set(e.pointerId, note);
      setActive(hole, draw, true);
      onPress?.(note);
    };
    const release = (e) => {
      const note = active.get(e.pointerId);
      if (!note) return;
      active.delete(e.pointerId);
      setActive(note.hole, note.draw, false);
      onRelease?.(note);
    };
    wrap.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('[data-hole][data-draw]');
      if (!t) return;
      try { e.target.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      press(e, t);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => wrap.addEventListener(ev, release));
    // glisser le doigt d'un trou à l'autre (glissando)
    wrap.addEventListener('pointermove', (e) => {
      const cur = active.get(e.pointerId);
      if (!cur) return;
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-hole][data-draw]');
      if (!t || !wrap.contains(t)) return;
      const hole = Number(t.dataset.hole);
      const draw = t.dataset.draw === '1';
      if (hole === cur.hole && draw === cur.draw) return;
      release(e);
      press(e, t);
    });
    wrap.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Anneau pointillé sur la (les) note(s) attendue(s) — null pour effacer. */
  function setTarget(notes) {
    holes.forEach((x) => x.g.classList.remove('target', 'target-draw'));
    (notes || []).forEach((n) => {
      const x = holes[n.hole - 1];
      x?.g.classList.add('target');
      if (n.draw) x?.g.classList.add('target-draw');
    });
  }
  /** Note(s) entendue(s) au micro : ok = juste (vert) / faux (rouge) / null = neutre. */
  function setPlayed(notes, ok = null) {
    holes.forEach((x) => x.g.classList.remove('played', 'played-ok', 'played-ko'));
    (notes || []).forEach((n) => {
      const x = holes[n.hole - 1];
      x?.g.classList.add('played');
      if (ok === true) x?.g.classList.add('played-ok');
      if (ok === false) x?.g.classList.add('played-ko');
    });
  }

  return { el: wrap, highlight, clear, setActive, setTarget, setPlayed };
}
