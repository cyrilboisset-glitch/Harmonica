// Application : routeur (hash), vues, progression.
import * as store from './store.js';
import * as engine from './audio/engine.js';
import * as mic from './audio/mic.js';
import { createLive, createMicGate, createCalibration, positionsNaturelles } from './ui/micui.js';
import { createHarmonica } from './ui/harmonica.js';
import { createTabPlayer, stopAll } from './ui/tabplayer.js';
import { Backing, grille, ACCORDS, CONSEIL_HARMONICA } from './audio/backing.js';
import { keepAwake } from './wakelock.js';
import { nomFrancais, BEND_MAX_ASPIRE, BEND_MAX_SOUFFLE, SOURCES_BENDS, SOURCES_ACCORDAGE, SOURCES_POSITIONS, noteInfo } from './theory.js';

const view = document.getElementById('view');
let DATA = null;
let SONGS = { morceaux: [], exclus: [] };
const NIVEAU_APRES = { 1: 'D', 2: 'E', 3: 'F' };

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

function moduleAcquis(mid) {
  const m = DATA.modules.find((x) => x.id === mid);
  const st = store.get();
  return !!m && m.lecons.length > 0 && m.lecons.every((l) => st.lecons[l.id] === 'acquis');
}
function niveauDebloque(n) {
  return store.get().toutDebloque || moduleAcquis(NIVEAU_APRES[n]);
}
const rechercheYT = (m) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${m.artiste} ${m.titre} harmonica`).replace(/%20/g, '+')}`;
const rechercheDeezer = (m) => `https://www.deezer.com/search/${encodeURIComponent(`${m.artiste} ${m.titre}`)}`;
const listeSources = (urls) => `<ul>${urls.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(domaine(u))}</a> <small>${esc(u)}</small></li>`).join('')}</ul>`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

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
      : `<div class="cta-txt"><b>Parcours terminé, bravo !</b><span>Place aux morceaux et à la jam.</span></div><a class="btn btn-primary" href="#/morceaux">Les morceaux →</a>`}
    </div>
    <a class="routine-card" href="#/routine">
      <span class="rc-ico">⏱</span>
      <span class="rc-txt"><b>Ta séance du jour · 10–15 min</b><small>${store.routineDuJour().length}/5 étapes faites aujourd’hui</small></span>
      <span class="l-go">›</span>
    </a>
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
  const nm = SONGS.morceaux.length;
  const na = SONGS.morceaux.filter((m) => store.get().morceaux[m.id]).length;
  strip.appendChild(h(`
    <a class="module-mini" href="#/morceaux">
      <span class="mm-icon">🎼</span><span class="mm-letter">♪</span><b>Les morceaux</b>
      <span class="bar"><i style="width:${nm ? (na / nm) * 100 : 0}%"></i></span><small>${na}/${nm} appris</small>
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
  const niv = [1, 2, 3].map((n) => {
    const ok = niveauDebloque(n);
    const liste = SONGS.morceaux.filter((m) => m.niveau === n);
    const appris = liste.filter((m) => st.morceaux[m.id]).length;
    return `<li class="lesson ${ok ? '' : 'locked'}"><a href="${ok ? `#/morceaux#niv-${n}` : '#/parcours#morceaux'}">
      <span class="l-state">${ok ? '♪' : '🔒'}</span>
      <span class="l-txt"><b>Niveau ${n} · ${liste.length} morceaux</b><small>${ok ? `${appris} appris` : `Après le module ${NIVEAU_APRES[n]}`}</small></span>
      <span class="l-go">›</span></a></li>`;
  }).join('');
  box.appendChild(h(`
    <article class="module" id="morceaux">
      <div class="module-head"><span class="module-badge">♪</span><div><h2>Les morceaux</h2><p>${SONGS.morceaux.length} classiques du blues jouables sur harmonica en Do</p></div><span class="module-icon">🎼</span></div>
      <ol class="lessons">${niv}</ol>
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
    ${l.lien ? `<a class="btn btn-primary lien-lecon" href="${esc(l.lien.href)}">${esc(l.lien.texte)}</a>` : ''}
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
      ${next ? `<a class="btn btn-primary next ${st === 'acquis' ? '' : 'hidden'}" href="#/lecon/${next.id}">Leçon suivante : ${esc(next.titre)} →</a>` : `<a class="btn btn-primary next ${st === 'acquis' ? '' : 'hidden'}" href="#/morceaux">Parcours terminé : place aux morceaux →</a>`}
    </div>
    <details class="sources"><summary>Sources (${l.sources.length})</summary><ul>${l.sources.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(domaine(u))}</a> <small>${esc(u)}</small></li>`).join('')}</ul></details>
  </section>`);
  const exos = el.querySelector('.exos');
  (l.exercices || []).forEach((ex, i) => {
    const card = h(`<div class="card exo"><div class="exo-head"><span class="exo-num">${i + 1}</span><div><h3>${esc(ex.titre)}</h3><p>${md(ex.consigne)}</p></div></div></div>`);
    const tp = createTabPlayer({ tab: ex.tab, verifie: l.verifie && ex.verifie !== false, rythmeVerifie: ex.rythmeVerifie !== false });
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

function todoContenu() {
  const items = [];
  for (const l of toutesLecons()) {
    if (!l.verifie) items.push(`Leçon ${l.id} « ${l.titre} » : notes non confirmées par une source.`);
    (l.exercices || []).forEach((ex) => {
      if (l.verifie && ex.verifie === false) items.push(`Leçon ${l.id}, « ${ex.titre} » : notes à vérifier.`);
      else if (ex.rythmeVerifie === false) items.push(`Leçon ${l.id}, « ${ex.titre} » : rythme à vérifier.`);
    });
  }
  for (const m of SONGS.morceaux) {
    if (!m.verifie || m.aVerifier) items.push(`Morceau « ${m.titre} » : ${m.aVerifier || 'tonalité / position à vérifier.'}`);
  }
  items.push('Morceaux : les arrangements simplifiés sont originaux ; leur ressemblance avec les enregistrements est à juger à l’oreille (rythme à vérifier).');
  return items.map((t) => `<li>${esc(t)}</li>`).join('');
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
      <p class="muted">Tout ce qui n’a pas pu être confirmé par une source est listé ici (et marqué d’un badge dans l’appli).</p>
      <ul class="todo-list">
        <li>Timbre et rythme du lecteur et de la jam : synthèse, à valider à l’oreille.</li>
        <li>Shuffle appliqué en rapport 2:1 strict ; les vrais enregistrements sont souvent plus souples.</li>
        <li>Fréquences : tempérament égal, La4 = 440 Hz (approximation).</li>
        <li>Détection micro : tolérance (± 40 cents) et latence (estimée + 40 ms) à confirmer sur un vrai harmonica et ton téléphone.</li>
        <li>Profondeur de bend du trou 2 aspiré : une source ne mentionne que le demi-ton ; table retenue : 2 demi-tons.</li>
        <li>Tempos des morceaux : aucun n’est sourcé ; le lecteur utilise des tempos d’étude.</li>
        ${todoContenu()}
      </ul>
    </div>
    <div class="card about">
      <h3>À propos</h3>
      <p>Appli 100 % hors-ligne : aucun compte, aucun serveur, aucun fichier audio. Tout le son est synthétisé sur ton téléphone. Ta progression reste sur l’appareil.</p>
      <p class="muted">Version 1.0 — 25 leçons (modules A à F), 17 morceaux, jam en Sol, séance du jour, correction par le micro.</p>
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

// ---------- morceaux ----------
function vueMorceaux() {
  const st = store.get();
  const el = h(`
  <section class="morceaux">
    <header class="page-head">
      <h1>Les morceaux</h1>
      <p>${SONGS.morceaux.length} classiques du blues jouables sur un harmonica en Do. Pour chacun : un <b>arrangement simplifié</b> (quelques mesures, écrites pour l’appli), des liens d’écoute et une version complète gratuite.</p>
    </header>
    <div class="levels"></div>
    <details class="card exclus"><summary>Morceaux écartés (pas sur un harmonica en Do)</summary>
      <ul>${(SONGS.exclus || []).map((x) => `<li><b>${esc(x.titre)}</b> — ${esc(x.artiste)} : ${esc(x.raison)} <small>(${x.sources.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(domaine(u))}</a>`).join(', ')})</small></li>`).join('')}</ul>
    </details>
  </section>`);
  const box = el.querySelector('.levels');
  const noms = { 1: 'Niveau 1 · Sans bend', 2: 'Niveau 2 · Avec bends', 3: 'Niveau 3 · Pour aller loin' };
  for (const n of [1, 2, 3]) {
    const ok = niveauDebloque(n);
    const liste = SONGS.morceaux.filter((m) => m.niveau === n);
    const sec = h(`<article class="module ${ok ? '' : 'locked-mod'}" id="niv-${n}">
      <div class="module-head"><span class="module-badge">${n}</span><div><h2>${noms[n]}</h2><p>${ok ? `${liste.filter((m) => st.morceaux[m.id]).length}/${liste.length} appris` : `🔒 Se débloque quand le module ${NIVEAU_APRES[n]} est acquis`}</p></div><span class="module-icon">${['🎵', '🔥', '🎤'][n - 1]}</span></div>
      <ol class="lessons"></ol></article>`);
    const ol = sec.querySelector('.lessons');
    for (const m of liste) {
      ol.appendChild(h(`<li class="lesson ${ok ? '' : 'locked'} ${st.morceaux[m.id] ? 'acquis' : ''}"><a href="${ok ? `#/morceau/${m.id}` : `#/morceaux#niv-${n}`}">
        <span class="l-state">${st.morceaux[m.id] ? '✔' : ok ? '♪' : '🔒'}</span>
        <span class="l-txt"><b>${esc(m.titre)}</b><small>${esc(m.artiste)} · ${esc(m.position)}${m.verifie ? '' : ' · <em class="warn">À vérifier</em>'}</small></span>
        <span class="l-go">›</span></a></li>`));
    }
    box.appendChild(sec);
  }
  return el;
}

function vueMorceau(id) {
  const m = SONGS.morceaux.find((x) => x.id === id);
  if (!m) return h('<section><p>Morceau introuvable.</p></section>');
  if (!niveauDebloque(m.niveau)) {
    return h(`<section class="locked-page"><div class="lock-big">🔒</div><h1>${esc(m.titre)}</h1>
      <p>Les morceaux de niveau ${m.niveau} se débloquent quand le module ${NIVEAU_APRES[m.niveau]} est acquis (ou avec « Tout débloquer »).</p>
      <a class="btn" href="#/parcours">Voir le parcours</a></section>`);
  }
  const appris = !!store.get().morceaux[m.id];
  const el = h(`
  <section class="morceau">
    <a class="back" href="#/morceaux">‹ Morceaux</a>
    <header class="lecon-head">
      <span class="module-badge">${m.niveau}</span>
      <div>
        <small>${esc(m.artiste)}</small>
        <h1>${esc(m.titre)}</h1>
        <div class="tp-badges">
          <span class="badge">Niveau ${m.niveau}</span>
          ${m.verifie ? '<span class="badge badge-ok">✓ Tonalité sourcée</span>' : '<span class="badge badge-warn">À vérifier</span>'}
          <span class="badge badge-arr">Arrangement simplifié</span>
        </div>
      </div>
    </header>
    <div class="card fiche">
      <dl>
        <div><dt>Tonalité (enregistrement)</dt><dd>${esc(m.tonalite)}</dd></div>
        <div><dt>Position</dt><dd>${esc(m.position)}</dd></div>
        <div><dt>Harmonica</dt><dd>${esc(m.harmonica)}</dd></div>
        <div><dt>Tempo</dt><dd>${m.tempo ? esc(m.tempo) : '<span class="muted">non sourcé (le lecteur utilise un tempo d’étude)</span>'}</dd></div>
        ${m.forme ? `<div><dt>Forme</dt><dd>${esc(m.forme)}</dd></div>` : ''}
      </dl>
      <div class="chips">${m.techniques.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      ${m.aVerifier ? `<p class="warn-box">⚠️ ${esc(m.aVerifier)}</p>` : ''}
    </div>
    <div class="prof">
      <div class="prof-head"><span class="prof-avatar">🎩</span><b>Le mot du prof</b></div>
      ${m.explication.split('\n\n').map((p) => `<p>${md(p)}</p>`).join('')}
    </div>
    <div class="card ecoute">
      <h3>🎧 Écouter l’original</h3>
      <p class="muted">Liens de <b>recherche</b> (aucune vidéo n’est intégrée ni choisie à ta place).</p>
      <div class="row-btns">
        <a class="btn" href="${esc(rechercheYT(m))}" target="_blank" rel="noopener">▶ YouTube</a>
        <a class="btn" href="${esc(rechercheDeezer(m))}" target="_blank" rel="noopener">♫ Deezer</a>
        <a class="btn btn-primary" href="${esc(m.versionComplete)}" target="_blank" rel="noopener">📄 Version complète gratuite</a>
      </div>
    </div>
    <p class="arr-note">Les tabs ci-dessous sont un <b>arrangement simplifié</b> écrit pour l’appli : quelques mesures pour entrer dans le style, <b>pas une transcription</b> de l’enregistrement. Aucune parole n’est reproduite.</p>
    <div class="exos"></div>
    <div class="card self-eval">
      <label class="switch big"><input type="checkbox" class="appris" ${appris ? 'checked' : ''}><span></span>Je l’ai appris !</label>
    </div>
    <details class="sources"><summary>Sources (${m.sources.length})</summary>${listeSources(m.sources)}</details>
  </section>`);
  const exos = el.querySelector('.exos');
  m.sections.forEach((sec, i) => {
    const card = h(`<div class="card exo"><div class="exo-head"><span class="exo-num">${i + 1}</span><div><h3>${esc(sec.nom)}</h3><p class="muted">Arrangement simplifié · tempo d’étude</p></div></div></div>`);
    card.appendChild(createTabPlayer({ tab: sec.tab, verifie: true, rythmeVerifie: false }).el);
    exos.appendChild(card);
  });
  el.querySelector('.appris').addEventListener('change', (e) => {
    store.setMorceau(m.id, e.target.checked);
    if (e.target.checked) celebrate(e.target.closest('.switch'));
  });
  return el;
}

// ---------- jam ----------
let backing = null;
function vueJam() {
  backing ||= new Backing();
  const o = backing.o;
  const el = h(`
  <section class="jam">
    <header class="page-head">
      <h1>Jam : blues en Sol</h1>
      <p>Basse, batterie et accords en shuffle, sur une grille de 12 mesures. Prends ton harmonica en <b>Do</b> : tu joues en 2e position.</p>
    </header>
    <div class="card jam-stage">
      <div class="jam-now">
        <div class="jam-bar"><small>Mesure</small><b class="jb-num">–</b><small class="jb-tour"></small></div>
        <div class="jam-chord"><small>Accord</small><b class="jc-name">Sol</b><small class="jc-deg">I</small></div>
        <div class="jam-tip"><small>Sur l’harmonica</small><b class="jt-notes">-2 · -3' · 6</b><small>accord : <span class="jt-ch">aspiré 2-3-4</span></small></div>
      </div>
      <div class="jam-grid"></div>
      <div class="jam-harp"></div>
      <div class="row-btns center"><button class="btn btn-primary jam-play">▶ Lancer la jam</button></div>
    </div>
    <div class="card">
      <label class="field"><span>Tempo <b class="tv">${o.tempo}</b> bpm</span><input type="range" class="tempo" min="60" max="140" step="2" value="${o.tempo}"></label>
      <div class="seg feel"><button data-f="shuffle" class="${o.feel === 'shuffle' ? 'on' : ''}">Shuffle</button><button data-f="straight" class="${o.feel === 'straight' ? 'on' : ''}">Droit</button></div>
      <label class="switch"><input type="checkbox" class="quick" ${o.quickChange ? 'checked' : ''}><span></span>Quick change (mesure 2 sur le IV)</label>
      <label class="field"><span>Nombre de tours</span>
        <select class="tours"><option value="0">En boucle</option><option value="1">1 tour</option><option value="2">2 tours</option><option value="4">4 tours</option></select></label>
      <label class="field"><span>Basse</span><input type="range" class="mix" data-k="basse" min="0" max="100" value="${o.basse * 100}"></label>
      <label class="field"><span>Batterie</span><input type="range" class="mix" data-k="batterie" min="0" max="100" value="${o.batterie * 100}"></label>
      <label class="field"><span>Accords</span><input type="range" class="mix" data-k="accords" min="0" max="100" value="${o.accords * 100}"></label>
    </div>
    <div class="card">
      <h3>Plan de jam (leçon F3)</h3>
      <ol class="plan">
        <li><b>Tour 1</b> : accords en chugging (aspiré 2-3-4 / soufflé 4-5-6 / aspiré 4-5-6).</li>
        <li><b>Tour 2</b> : questions/réponses avec -2 4 -4 -5 6.</li>
        <li><b>Tour 3</b> : tes riffs du module F (note bleue -3').</li>
        <li><b>Tour 4</b> : finis sur le -2 tenu.</li>
      </ol>
      <p class="muted">L’accord de Ré (V) joué sur l’harmonica en Do (aspiré 4-5-6) est en fait un Ré mineur : une approximation qui fonctionne. Un casque évite que l’accompagnement ne couvre ton harmonica.</p>
    </div>
    <details class="sources"><summary>Sources</summary>${listeSources(['https://en.wikipedia.org/wiki/Twelve-bar_blues', 'https://www.bluesharmonica.com/chords_12_bar_blues', 'https://www.learntheharmonica.com/post/first-12-bar-blues-on-harmonica', 'https://en.wikipedia.org/wiki/Boogie-woogie'])}</details>
  </section>`);
  const harp = createHarmonica({ compact: true });
  el.querySelector('.jam-harp').appendChild(harp.el);
  const gridEl = el.querySelector('.jam-grid');
  const drawGrid = () => {
    gridEl.innerHTML = grille(backing.o).map((d, i) => `<div class="jg-cell deg-${d}" data-i="${i}"><small>${i + 1}</small><b>${ACCORDS[d].nom}</b><i>${d}</i></div>`).join('');
  };
  drawGrid();
  const montrer = (deg) => {
    el.querySelector('.jc-name').textContent = ACCORDS[deg].nom;
    el.querySelector('.jc-deg').textContent = deg;
    el.querySelector('.jt-notes').textContent = CONSEIL_HARMONICA[deg].notes;
    el.querySelector('.jt-ch').textContent = { I: 'aspiré 2-3-4', IV: 'soufflé 4-5-6', V: 'aspiré 4-5-6' }[deg];
    harp.setTarget(CONSEIL_HARMONICA[deg].accord);
  };
  montrer('I');
  const btn = el.querySelector('.jam-play');
  const majBtn = () => { btn.textContent = backing.running ? '■ Arrêter' : '▶ Lancer la jam'; btn.classList.toggle('on', backing.running); };
  const off = backing.on((ev, m) => {
    if (ev === 'bar') {
      el.querySelector('.jb-num').textContent = m.bar + 1;
      el.querySelector('.jb-tour').textContent = `tour ${m.chorus + 1}`;
      gridEl.querySelectorAll('.jg-cell').forEach((c) => c.classList.toggle('on', Number(c.dataset.i) === m.bar));
      montrer(m.deg);
    }
    if (ev === 'stop') { majBtn(); keepAwake(false); gridEl.querySelectorAll('.jg-cell').forEach((c) => c.classList.remove('on')); }
    if (ev === 'start') majBtn();
  });
  cleanup.push(() => { off(); backing.stop(); keepAwake(false); });
  btn.addEventListener('click', async () => {
    if (backing.running) { backing.stop(); return; }
    await engine.ensureAudio();
    stopAll();
    keepAwake(true);
    backing.start();
  });
  majBtn();
  const relancer = () => { if (backing.running) { backing.stop(); backing.start(); } };
  el.querySelector('.tempo').addEventListener('input', (e) => { backing.set({ tempo: Number(e.target.value) }); el.querySelector('.tv').textContent = e.target.value; });
  el.querySelector('.tempo').addEventListener('change', relancer);
  el.querySelectorAll('.feel button').forEach((b) => b.addEventListener('click', () => {
    backing.set({ feel: b.dataset.f });
    el.querySelectorAll('.feel button').forEach((x) => x.classList.toggle('on', x === b));
    relancer();
  }));
  el.querySelector('.quick').addEventListener('change', (e) => { backing.set({ quickChange: e.target.checked }); drawGrid(); relancer(); });
  const tours = el.querySelector('.tours');
  tours.value = String(o.tours);
  tours.addEventListener('change', () => { backing.set({ tours: Number(tours.value) }); relancer(); });
  el.querySelectorAll('.mix').forEach((r) => r.addEventListener('input', () => backing.set({ [r.dataset.k]: Number(r.value) / 100 })));
  return el;
}

// ---------- routine du jour ----------
function vueRoutine() {
  const all = toutesLecons();
  const st = store.get();
  const next = prochaineLecon();
  const aRevoir = all.filter((l) => st.lecons[l.id] === 'revoir');
  const acquises = all.filter((l) => st.lecons[l.id] === 'acquis' && (l.exercices || []).length);
  const jour = new Date().getDate();
  const revision = aRevoir[0] || acquises[jour % Math.max(1, acquises.length)] || null;
  const songs = SONGS.morceaux.filter((m) => niveauDebloque(m.niveau) && !st.morceaux[m.id]);
  const song = songs[jour % Math.max(1, songs.length)] || null;
  const gamme = st.lecons.C1 === 'acquis';
  const etapes = [
    { titre: 'Échauffement : le souffle', min: 2, txt: 'Accords longs, ventre détendu, souffle doux (leçon B1).', tab: 'tempo=60 mesure=4/4 feel=straight\n| [1 2 3]:4 | [-1 -2 -3]:4 | [1 2 3]:4 | [-1 -2 -3]:4 |' },
    gamme
      ? { titre: 'Notes propres : la gamme', min: 2, txt: 'Gamme de Do aller-retour, chaque note bien isolée (leçon C1).', tab: 'tempo=72 mesure=4/4 feel=straight\n| 4:1 -4:1 5:1 -5:1 | 6:1 -6:1 -7:1 7:1 | 7:1 -7:1 -6:1 6:1 | -5:1 5:1 -4:1 4:1 |' }
      : { titre: 'Notes propres : souffle-aspire', min: 2, txt: 'Une note à la fois, sans attraper le trou voisin (leçon B3).', tab: 'tempo=72 mesure=4/4 feel=straight\n| 1:1 -1:1 2:1 -2:1 | 3:1 -3:1 4:1 -4:1 | 5:1 -5:1 6:1 -6:1 | 6:4 |' },
    { titre: 'Leçon du jour', min: 5, txt: next ? `${next.id} · ${next.titre}` : 'Parcours terminé : reprends une leçon de bends (E1-E4) ou un riff du F2.', href: next ? `#/lecon/${next.id}` : '#/lecon/F2' },
    { titre: 'Révision', min: 2, txt: revision ? `${revision.id} · ${revision.titre}${st.lecons[revision.id] === 'revoir' ? ' (marquée « à revoir »)' : ''}` : 'Rien à réviser encore : rejoue le premier exercice de ta leçon du jour.', href: revision ? `#/lecon/${revision.id}` : null },
    song
      ? { titre: 'Pour le plaisir : un morceau', min: 3, txt: `${song.titre} — ${song.artiste}`, href: `#/morceau/${song.id}` }
      : { titre: 'Pour le plaisir : la jam', min: 3, txt: 'Improvise un tour ou deux sur l’accompagnement en Sol (ou rejoue les chugging du module B).', href: '#/jam' },
  ];
  const faits = store.routineDuJour();
  const total = etapes.reduce((a, e) => a + e.min, 0);
  const el = h(`
  <section class="routine">
    <a class="back" href="#/">‹ Accueil</a>
    <header class="page-head">
      <h1>Ta séance du jour</h1>
      <p>${total} minutes, 5 étapes. La régularité compte plus que la durée : un peu chaque jour fait progresser plus vite qu’une longue séance par semaine.</p>
    </header>
    <div class="card cal-card">
      <div class="cal-head"><b>🔥 ${store.serie()} jour${store.serie() > 1 ? 's' : ''} d’affilée</b><small>${st.joursPratique.length} jour${st.joursPratique.length > 1 ? 's' : ''} pratiqué${st.joursPratique.length > 1 ? 's' : ''} au total</small></div>
      <div class="cal"></div>
    </div>
    <ol class="etapes"></ol>
  </section>`);
  // calendrier des 4 dernières semaines
  const cal = el.querySelector('.cal');
  const set = new Set(st.joursPratique);
  const d = new Date();
  d.setDate(d.getDate() - 27);
  for (let i = 0; i < 28; i++) {
    const k = store.aujourdhui(d);
    cal.appendChild(h(`<span class="cal-day ${set.has(k) ? 'on' : ''} ${i === 27 ? 'today' : ''}" title="${k}">${d.getDate()}</span>`));
    d.setDate(d.getDate() + 1);
  }
  const ol = el.querySelector('.etapes');
  etapes.forEach((e, i) => {
    const li = h(`<li class="card etape ${faits.includes(i) ? 'fait' : ''}">
      <div class="et-head"><span class="exo-num">${i + 1}</span><div><h3>${esc(e.titre)}</h3><small>${e.min} min</small></div>
        <button class="btn et-timer">⏱ ${mmss(e.min * 60)}</button></div>
      <p>${esc(e.txt)}</p>
      <div class="et-body"></div>
      <div class="row-btns">${e.href ? `<a class="btn" href="${e.href}">Ouvrir →</a>` : ''}<label class="switch"><input type="checkbox" class="et-fait" ${faits.includes(i) ? 'checked' : ''}><span></span>Fait</label></div>
    </li>`);
    if (e.tab) li.querySelector('.et-body').appendChild(createTabPlayer({ tab: e.tab, compactHarp: true }).el);
    li.querySelector('.et-fait').addEventListener('change', (ev) => {
      store.setEtapeRoutine(i, ev.target.checked);
      li.classList.toggle('fait', ev.target.checked);
      if (store.routineDuJour().length === etapes.length) celebrate(ev.target.closest('.switch'));
    });
    const tb = li.querySelector('.et-timer');
    let iv = 0;
    tb.addEventListener('click', () => {
      if (iv) { clearInterval(iv); iv = 0; tb.textContent = `⏱ ${mmss(e.min * 60)}`; tb.classList.remove('on'); return; }
      const fin = Date.now() + e.min * 60000;
      tb.classList.add('on');
      keepAwake(true);
      iv = setInterval(() => {
        const r = Math.max(0, (fin - Date.now()) / 1000);
        tb.textContent = `⏸ ${mmss(r)}`;
        if (r <= 0) {
          clearInterval(iv); iv = 0;
          tb.classList.remove('on');
          tb.textContent = '✓ Terminé';
          keepAwake(false);
          const cb = li.querySelector('.et-fait');
          if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change')); }
          navigator.vibrate?.(200);
        }
      }, 250);
      cleanup.push(() => clearInterval(iv));
    });
    ol.appendChild(li);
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
    case 'morceaux': v = vueMorceaux(); break;
    case 'morceau': v = vueMorceau(param); break;
    case 'jam': v = vueJam(); break;
    case 'routine': v = vueRoutine(); break;
    default: v = vueAccueil();
  }
  view.replaceChildren(v);
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const r = a.getAttribute('href').split('/')[1] || '';
    const actif = { lecon: 'parcours', morceau: 'morceaux', routine: '' }[route] ?? (route || '');
    a.classList.toggle('on', r === actif);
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
  [DATA, SONGS] = await Promise.all([
    fetch('data/lecons.json').then((r) => r.json()),
    fetch('data/morceaux.json').then((r) => r.json()).catch(() => ({ morceaux: [], exclus: [] })),
  ]);
  window.addEventListener('hashchange', render);
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
init();
