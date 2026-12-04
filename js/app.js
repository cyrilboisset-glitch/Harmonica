// Application : routeur (hash), vues, progression.
import * as store from './store.js';
import * as engine from './audio/engine.js';
import * as mic from './audio/mic.js';
import { createLive, createMicGate, createCalibration, positionsNaturelles } from './ui/micui.js';
import { createHarmonica } from './ui/harmonica.js';
import { createTabPlayer, stopAll } from './ui/tabplayer.js';
import { nomFrancais, BEND_MAX_ASPIRE, BEND_MAX_SOUFFLE, SOURCES_BENDS, SOURCES_ACCORDAGE, SOURCES_POSITIONS, noteInfo } from './theory.js';

const view = document.getElementById('view');
let DATA = null;

// ---------- utilitaires ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const h = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};
const domaine = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function toutesLecons() {
  return DATA.modules.flatMap((m) => m.lecons.map((l) => ({ ...l, module: m })));
}
function estDebloquee(id) {
  const st = store.get();
  if (st.toutDebloque) return true;
  const all = toutesLecons();
  const i = all.findIndex((l) => l.id === id);
  if (i <= 0) return true;
  return all.slice(0, i).every((l) => st.lecons[l.id] === 'acquis');
}
function prochaineLecon() {
  const st = store.get();
  return toutesLecons().find((l) => st.lecons[l.id] !== 'acquis') || null;
}
function statsProgression() {
  const all = toutesLecons();
  const st = store.get();
  const acquis = all.filter((l) => st.lecons[l.id] === 'acquis').length;
  return { acquis, total: all.length };
}

// ---------- son direct (schéma interactif) ----------
const live = new Map();
async function pressNote(note) {
  await engine.ensureAudio();
  stopAll();
  const key = `${note.hole}${note.draw}${note.bend || 0}`;
  live.get(key)?.stop();
  live.set(key, engine.startVoice(note, { gain: 1 }));
}
function releaseNote(note) {
  const key = `${note.hole}${note.draw}${note.bend || 0}`;
  live.get(key)?.stop();
  live.delete(key);
}

// ---------- vues ----------
function vueAccueil() {
  const { acquis, total } = statsProgression();
  const next = prochaineLecon();
  const serie = store.serie();
  const pct = total ? Math.round((acquis / total) * 100) : 0;
  const el = h(`
  <section class="home">
    <div class="hero">
      <div class="hero-glow"></div>
      <p class="kicker">Harmonica diatonique en Do · Blues</p>
      <h1>Du premier souffle<br><span>aux grands classiques</span></h1>
      <div class="hero-harp"></div>
      <p class="hero-tip">Touche un trou : en haut on <b class="c-blow">souffle</b>, en bas on <b class="c-draw">aspire</b>.</p>
    </div>
    <div class="cta-card">
      ${next ? `
        <div class="cta-txt"><small>${acquis ? 'Reprendre' : 'Commencer'} · Module ${next.module.id}</small><b>${esc(next.titre)}</b><span>${esc(next.duree)} · ${esc(next.objectif)}</span></div>
        <a class="btn btn-primary" href="#/lecon/${next.id}">${acquis ? 'Continuer' : 'C’est parti'} →</a>`
      : `<div class="cta-txt"><b>Phase 1 terminée !</b><span>Les modules C à F arrivent bientôt.</span></div>`}
    </div>
    <div class="stats">
      <div class="stat"><div class="ring" style="--p:${pct}"><span>${pct}%</span></div><small>${acquis}/${total} leçons</small></div>
      <div class="stat"><b>${serie}</b><small>jour${serie > 1 ? 's' : ''} d’affilée</small></div>
      <div class="stat"><b>${store.get().joursPratique.length}</b><small>jours pratiqués</small></div>
    </div>
    <h2 class="sec-title">Ton parcours</h2>
    <div class="module-strip"></div>
  </section>`);
  const harp = createHarmonica({ interactive: true, onPress: pressNote, onRelease: releaseNote });
  el.querySelector('.hero-harp').appendChild(harp.el);
  const strip = el.querySelector('.module-strip');
  for (const m of DATA.modules) {
    const n = m.lecons.length;
    const a = m.lecons.filter((l) => store.get().lecons[l.id] === 'acquis').length;
    strip.appendChild(h(`
      <a class="module-mini ${m.aVenir ? 'soon' : ''}" href="#/parcours#mod-${m.id}">
        <span class="mm-icon">${m.icone}</span>
        <span class="mm-letter">${m.id}</span>
        <b>${esc(m.titre)}</b>
        ${m.aVenir ? `<small>${esc(m.aVenir)}</small>` : `<span class="bar"><i style="width:${n ? (a / n) * 100 : 0}%"></i></span><small>${a}/${n}</small>`}
      </a>`));
  }
  strip.appendChild(h(`
    <a class="module-mini soon" href="#/parcours#morceaux">
      <span class="mm-icon">🎼</span><span class="mm-letter">♪</span><b>Les morceaux</b><small>Phase 3</small>
    </a>`));
  return el;
}

function vueParcours() {
  const st = store.get();
  const el = h(`
  <section class="parcours">
    <header class="page-head">
      <h1>Le parcours</h1>
      <p>Des petites étapes validées une par une. Une leçon se débloque quand la précédente est « acquise ».</p>
      <label class="switch"><input type="checkbox" class="unlock" ${st.toutDebloque ? 'checked' : ''}><span></span>Tout débloquer</label>
    </header>
    <div class="modules"></div>
  </section>`);
  el.querySelector('.unlock').addEventListener('change', (e) => {
    store.setToutDebloque(e.target.checked);
    render();
  });
  const box = el.querySelector('.modules');
  for (const m of DATA.modules) {
    const mod = h(`
      <article class="module ${m.aVenir ? 'soon' : ''}" id="mod-${m.id}">
        <div class="module-head">
          <span class="module-badge">${m.id}</span>
          <div><h2>${esc(m.titre)}</h2><p>${esc(m.sousTitre || '')}</p></div>
          <span class="module-icon">${m.icone}</span>
        </div>
        <ol class="lessons"></ol>
      </article>`);
    const ol = mod.querySelector('.lessons');
    if (m.aVenir) ol.appendChild(h(`<li class="lesson soon"><span>🔒 Arrive en ${esc(m.aVenir)}</span></li>`));
    for (const l of m.lecons) {
      const s = st.lecons[l.id];
      const open = estDebloquee(l.id);
      const li = h(`
        <li class="lesson ${open ? '' : 'locked'} ${s || ''}">
          <a href="${open ? `#/lecon/${l.id}` : '#/parcours'}">
            <span class="l-state">${s === 'acquis' ? '✔' : s === 'revoir' ? '↻' : open ? '●' : '🔒'}</span>
            <span class="l-txt"><b>${l.id} · ${esc(l.titre)}</b><small>${esc(l.duree)}${l.verifie ? '' : ' · <em class="warn">À vérifier</em>'}</small></span>
            <span class="l-go">›</span>
          </a>
        </li>`);
      ol.appendChild(li);
    }
    box.appendChild(mod);
  }
  box.appendChild(h(`
    <article class="module soon" id="morceaux">
      <div class="module-head"><span class="module-badge">♪</span><div><h2>Les morceaux</h2><p>15 à 20 classiques du blues, en 3 niveaux</p></div><span class="module-icon">🎼</span></div>
      <ol class="lessons">
        <li class="lesson soon"><span>🔒 Niveau 1 (sans bend) : après le module D</span></li>
        <li class="lesson soon"><span>🔒 Niveau 2 : après le module E</span></li>
        <li class="lesson soon"><span>🔒 Niveau 3 : après le module F</span></li>
      </ol>
    </article>`));
  return el;
}

function vueLecon(id) {
  const all = toutesLecons();
  const idx = all.findIndex((l) => l.id === id);
  const l = all[idx];
  if (!l) return h('<section><p>Leçon introuvable.</p></section>');
  if (!estDebloquee(id)) {
    return h(`<section class="locked-page"><div class="lock-big">🔒</div><h1>${esc(l.titre)}</h1>
      <p>Valide d’abord les leçons précédentes (ou active « Tout débloquer » dans le parcours).</p>
      <a class="btn" href="#/parcours">Voir le parcours</a></section>`);
  }
  const st = store.get().lecons[id];
  const next = all[idx + 1];
  const el = h(`
  <section class="lecon">
    <a class="back" href="#/parcours">‹ Parcours</a>
    <header class="lecon-head">
      <span class="module-badge">${l.module.id}</span>
      <div>
        <small>Module ${l.module.id} · ${esc(l.module.titre)}</small>
        <h1>${esc(l.titre)}</h1>
        <div class="tp-badges">
          <span class="badge">⏱ ${esc(l.duree)}</span>
          ${l.verifie ? '<span class="badge badge-ok">✓ Sourcé</span>' : '<span class="badge badge-warn">À vérifier</span>'}
          ${l.micro ? '<span class="badge badge-mic">🎤 Correction par le micro</span>' : ''}
        </div>
      </div>
    </header>
    <div class="card objectif"><span class="card-ico">🎯</span><div><small>Objectif</small><p>${md(l.objectif)}</p></div></div>
    <div class="prof">
      <div class="prof-head"><span class="prof-avatar">🎩</span><b>Le mot du prof</b></div>
      ${l.explication.map((p) => `<p>${md(p)}</p>`).join('')}
    </div>
    <div class="exos"></div>
    ${l.checklist ? `<div class="card"><h3>✅ Le rituel</h3><ul class="checklist">${l.checklist.map((c, i) => `<li><label><input type="checkbox" data-i="${i}"><span>${md(c)}</span></label></li>`).join('')}</ul></div>` : ''}
    <div class="two">
      <div class="card errors"><h3>⚠️ Erreurs fréquentes</h3><ul>${l.erreurs.map((e) => `<li>${md(e)}</li>`).join('')}</ul></div>
      <div class="card criteria"><h3>🏁 Critères de réussite</h3><ul>${l.criteres.map((e) => `<li>${md(e)}</li>`).join('')}</ul></div>
    </div>
    <div class="card self-eval">
      <h3>Auto-évaluation</h3>
      <p>Sois honnête : c’est la régularité qui fait progresser vite.</p>
      <div class="eval-btns">
        <button class="btn eval ${st === 'acquis' ? 'on' : ''}" data-s="acquis">✔ Acquis</button>
        <button class="btn eval revoir ${st === 'revoir' ? 'on' : ''}" data-s="revoir">↻ À revoir</button>
      </div>
      ${next ? `<a class="btn btn-primary next ${st === 'acquis' ? '' : 'hidden'}" href="#/lecon/${next.id}">Leçon suivante : ${esc(next.titre)} →</a>` : ''}
    </div>
    <details class="sources"><summary>Sources (${l.sources.length})</summary><ul>${l.sources.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(domaine(u))}</a> <small>${esc(u)}</small></li>`).join('')}</ul></details>
  </section>`);
  const exos = el.querySelector('.exos');
  (l.exercices || []).forEach((ex, i) => {
    const card = h(`<div class="card exo"><div class="exo-head"><span class="exo-num">${i + 1}</span><div><h3>${esc(ex.titre)}</h3><p>${md(ex.consigne)}</p></div></div></div>`);
    const tp = createTabPlayer({ tab: ex.tab, verifie: l.verifie, rythmeVerifie: ex.rythmeVerifie !== false });
    card.appendChild(tp.el);
    exos.appendChild(card);
  });
  el.querySelectorAll('.eval').forEach((b) =>
    b.addEventListener('click', () => {
      const s = b.dataset.s;
      store.setLecon(id, store.get().lecons[id] === s ? null : s);
      el.querySelectorAll('.eval').forEach((x) => x.classList.toggle('on', store.get().lecons[id] === x.dataset.s));
      el.querySelector('.next')?.classList.toggle('hidden', store.get().lecons[id] !== 'acquis');
      if (s === 'acquis' && store.get().lecons[id] === 'acquis') celebrate(b);
    })
  );
  return el;
}

function celebrate(anchor) {
  const r = anchor.getBoundingClientRect();
  for (let i = 0; i < 18; i++) {
    const s = document.createElement('span');
    s.className = 'spark';
    s.textContent = ['♪', '♫', '★'][i % 3];
    s.style.left = `${r.left + r.width / 2}px`;
    s.style.top = `${r.top + window.scrollY}px`;
    s.style.setProperty('--dx', `${(Math.random() - 0.5) * 220}px`);
    s.style.setProperty('--dy', `${-60 - Math.random() * 140}px`);
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1100);
  }
}

function vueHarmonica() {
  const naming = store.get().reglages.nommage;
  const el = h(`
  <section class="harp-page">
    <header class="page-head">
      <h1>Ton harmonica en Do</h1>
      <p>Touche (ou maintiens) une note pour l’entendre. Glisse le doigt pour enchaîner.</p>
      <div class="seg naming"><button data-n="fr" class="${naming === 'fr' ? 'on' : ''}">Do Ré Mi</button><button data-n="en" class="${naming === 'en' ? 'on' : ''}">C D E</button></div>
    </header>
    <div class="harp-big"></div>
    <div class="card tuner">
      <h3>🎤 Quelle note je joue ?</h3>
      <p class="muted">Joue une note : le trou s’entoure sur le schéma et la jauge montre ta justesse. Notes isolées uniquement.</p>
      <div class="tuner-box"></div>
    </div>
    <div class="card">
      <h3>Les bends disponibles</h3>
      <p class="muted">Un bend abaisse une note en changeant la forme de la bouche (module E). Profondeur maximale par trou, d’après les sources.</p>
      <div class="bend-grid"></div>
    </div>
    <div class="card">
      <h3>Les positions</h3>
      <ul class="pos-list">
        <li><b>1re position — Do</b> : départ 1 soufflé (aussi 4, 7, 10 soufflés).</li>
        <li><b>2e position — Sol</b> (« cross harp ») : départ 2 aspiré (aussi 6 et 9 soufflés). <em>La</em> position du blues.</li>
        <li><b>3e position — Ré</b> : départ 1 aspiré (aussi 4 et 8 aspirés). Couleur mineure.</li>
      </ul>
    </div>
    <p class="note-approx">Fréquences calculées en tempérament égal, La4 = 440 Hz : c’est une <b>approximation</b> du son d’un vrai harmonica.</p>
    <details class="sources"><summary>Sources</summary><ul>${[...new Set([...SOURCES_ACCORDAGE, ...SOURCES_BENDS, ...SOURCES_POSITIONS])].map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(domaine(u))}</a> <small>${esc(u)}</small></li>`).join('')}</ul></details>
  </section>`);
  const harp = createHarmonica({ interactive: true, showNotes: true, naming, onPress: pressNote, onRelease: releaseNote });
  el.querySelector('.harp-big').appendChild(harp.el);
  const tunerBox = el.querySelector('.tuner-box');
  const live = createLive();
  const branche = () => {
    tunerBox.replaceChildren(live.el);
    const stop = mic.ecouter((fr) => {
      const r = live.update(fr, null);
      harp.setPlayed(r.classe === 'note' && r.p ? (r.p.bend ? [r.p] : positionsNaturelles(r.p.midi)) : null, r.classe === 'note' ? true : null);
    });
    cleanup.push(stop);
  };
  if (mic.actif()) branche();
  else tunerBox.appendChild(createMicGate(branche));
  el.querySelectorAll('.naming button').forEach((b) => b.addEventListener('click', () => { store.setReglage('nommage', b.dataset.n); render(); }));

  const grid = el.querySelector('.bend-grid');
  const label = (info) => (naming === 'fr' ? nomFrancais(info.name) : info.name.replace(/\d/, ''));
  for (let hole = 1; hole <= 10; hole++) {
    const draw = BEND_MAX_ASPIRE[hole - 1] > 0;
    const max = draw ? BEND_MAX_ASPIRE[hole - 1] : BEND_MAX_SOUFFLE[hole - 1];
    const col = h(`<div class="bend-col"><div class="bend-hole">${hole}</div></div>`);
    if (!max) col.appendChild(h('<div class="bend-none">—</div>'));
    for (let b = 1; b <= max; b++) {
      const info = noteInfo({ hole, draw, bend: b });
      const btn = h(`<button class="note-chip ${draw ? 'chip-draw' : 'chip-blow'} bend-chip"><span class="nc-name">${label(info)}</span><span class="nc-oct">${draw ? '-' : ''}${hole}${"'".repeat(b)}</span></button>`);
      const note = { hole, draw, bend: b };
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); pressNote(note); btn.classList.add('on'); harp.setActive(hole, draw, true); });
      const up = () => { releaseNote(note); btn.classList.remove('on'); harp.setActive(hole, draw, false); };
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, up));
      col.appendChild(btn);
    }
    grid.appendChild(col);
  }
  return el;
}

const EXEMPLE = `tempo=92 mesure=4/4 feel=shuffle
# Exemple : locomotive puis petite phrase (exercice original)
| [-1 -2 -3]:0.5 [-1 -2 -3]:0.5 [1 2 3]:0.5 [1 2 3]:0.5 [-1 -2 -3]:0.5 [-1 -2 -3]:0.5 [1 2 3]:0.5 [1 2 3]:0.5 |
| -2:1 -3:0.5 4:0.5 -4:1 4:1 | -3:1 -2:1 r:2 |`;

function vueLecteur() {
  const saved = sessionStorage.getItem('tab-libre') || EXEMPLE;
  const el = h(`
  <section class="lecteur">
    <header class="page-head">
      <h1>Lecteur de tabs</h1>
      <p>Écris ou colle une tab rythmée, puis joue-la.</p>
    </header>
    <div class="card">
      <textarea class="tab-input" spellcheck="false" rows="7">${esc(saved)}</textarea>
      <div class="row-btns"><button class="btn btn-primary load">Charger la tab</button><button class="btn reset">Exemple</button></div>
      <div class="player-box"></div>
    </div>
    <details class="card help" open>
      <summary>Le format en 30 secondes</summary>
      <ul>
        <li><code>tempo=80 mesure=4/4 feel=straight</code> — en-tête (feel : <code>straight</code> ou <code>shuffle</code>)</li>
        <li><code>4:1</code> souffler le trou 4 pendant 1 temps · <code>-4:0.5</code> aspirer, une croche</li>
        <li><code>-3':1</code> bend d’un demi-ton (<code>''</code>, <code>'''</code> pour plus)</li>
        <li><code>[1 2 3]:2</code> accord (plusieurs trous) · <code>r:1</code> silence · <code>|</code> barre de mesure</li>
        <li><code>1/3</code> accepté comme durée (triolets) · <code># …</code> commentaire</li>
      </ul>
      <p class="muted">Shuffle : chaque paire de croches est jouée « longue-brève » (rapport 2:1, feeling ternaire).</p>
    </details>
  </section>`);
  const box = el.querySelector('.player-box');
  const ta = el.querySelector('.tab-input');
  const load = () => {
    stopAll();
    sessionStorage.setItem('tab-libre', ta.value);
    box.innerHTML = '';
    box.appendChild(createTabPlayer({ tab: ta.value, compactHarp: true }).el);
  };
  el.querySelector('.load').addEventListener('click', load);
  el.querySelector('.reset').addEventListener('click', () => { ta.value = EXEMPLE; load(); });
  load();
  return el;
}

function vueReglages() {
  const st = store.get();
  const el = h(`
  <section class="reglages">
    <header class="page-head"><h1>Réglages</h1></header>
    <div class="card">
      <label class="field"><span>Volume</span><input type="range" class="vol" min="0" max="100" value="${Math.round(st.reglages.volume * 100)}"></label>
      <button class="btn test-son">🔊 Tester le son</button>
      <p class="muted">Sur téléphone, monte aussi le volume « multimédia ». Pour le mode « À toi », un casque évite que le haut-parleur ne gêne le micro.</p>
    </div>
    <div class="card">
      <label class="switch"><input type="checkbox" class="unlock" ${st.toutDebloque ? 'checked' : ''}><span></span>Tout débloquer</label>
      <button class="btn danger reset">Réinitialiser ma progression</button>
    </div>
    <div class="card">
      <h3>🎤 Micro</h3>
      <div class="calib-box"></div>
    </div>
    <div class="card">
      <h3>À vérifier</h3>
      <ul class="todo-list">
        <li>Timbre et rythme du lecteur : à valider à l’oreille sur ton téléphone.</li>
        <li>Shuffle appliqué en rapport 2:1 strict ; les vrais enregistrements de blues sont souvent un peu plus souples.</li>
        <li>Fréquences : tempérament égal, La4 = 440 Hz (approximation).</li>
        <li>Détection micro : tolérance (± 40 cents) et latence (estimée par le navigateur + 40 ms) à confirmer sur un vrai harmonica et sur ton Xiaomi. Le calibrage ajuste le seuil de bruit et l’accord de ton harmonica.</li>
        <li>Profondeur de bend des trous 2 aspiré : une source (Musescore) ne mentionne que le demi-ton ; les autres donnent le ton entier (Sol → Fa). Table retenue : 2 demi-tons.</li>
      </ul>
    </div>
    <div class="card about">
      <h3>À propos</h3>
      <p>Appli 100 % hors-ligne : aucun compte, aucun serveur, aucun fichier audio. Tout le son est synthétisé sur ton téléphone. Ta progression reste sur l’appareil.</p>
      <p class="muted">Version 0.2 — lecteur, schéma, modules A et B, correction par le micro.</p>
    </div>
  </section>`);
  el.querySelector('.calib-box').appendChild(createCalibration());
  el.querySelector('.vol').addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    engine.setVolume(v);
    store.setReglage('volume', v);
  });
  el.querySelector('.test-son').addEventListener('click', async () => {
    await engine.ensureAudio();
    const t = engine.getContext().currentTime + 0.05;
    [[1, false], [2, false], [3, false], [4, false]].forEach(([hole, draw], i) => engine.playNotes([{ hole, draw }], t + i * 0.3, 0.3));
    engine.playNotes([{ hole: 1, draw: false }, { hole: 2, draw: false }, { hole: 3, draw: false }], t + 1.25, 1.2);
  });
  el.querySelector('.unlock').addEventListener('change', (e) => store.setToutDebloque(e.target.checked));
  el.querySelector('.reset').addEventListener('click', () => {
    if (confirm('Effacer toute ta progression ?')) { store.reinitialiser(); render(); }
  });
  return el;
}

// ---------- routeur ----------
const cleanup = [];
function render() {
  cleanup.splice(0).forEach((f) => f());
  stopAll();
  live.forEach((v) => v.stop());
  live.clear();
  const hash = location.hash || '#/';
  const [, route, param] = hash.split('#')[1].split('/');
  let v;
  switch (route) {
    case 'parcours': v = vueParcours(); break;
    case 'lecon': v = vueLecon(param); break;
    case 'harmonica': v = vueHarmonica(); break;
    case 'lecteur': v = vueLecteur(); break;
    case 'reglages': v = vueReglages(); break;
    default: v = vueAccueil();
  }
  view.replaceChildren(v);
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const r = a.getAttribute('href').split('/')[1] || '';
    a.classList.toggle('on', r === (route === 'lecon' ? 'parcours' : route || ''));
  });
  const anchor = hash.split('#')[2];
  if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
  else window.scrollTo(0, 0);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && mic.actif()) {
    stopAll();
    mic.arreter();
    render();
  }
});

async function init() {
  engine.setVolume(store.get().reglages.volume);
  DATA = await fetch('data/lecons.json').then((r) => r.json());
  window.addEventListener('hashchange', render);
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
init();
