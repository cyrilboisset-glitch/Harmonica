// Lecteur de tabs : planificateur (« scheduler ») avec anticipation.
//
// Principe (« deux horloges ») : un minuteur léger se réveille toutes les ~25 ms uniquement
// pour PLANIFIER à l'avance (fenêtre de 150 ms) les notes et les clics, chacun à un instant
// exact de l'horloge audio (AudioContext.currentTime). Le rythme ne dépend donc jamais de la
// précision de setTimeout/setInterval, seulement de l'horloge audio, qui est stable.
//
// Le moteur est injecté : { now(), playNotes(notes, when, dur), click(when, accent), setVoicesMuted(b) }
// ce qui permet de tester le planificateur sans navigateur.

import { timeline, feelUnmap, secondsPerBeat } from '../tab.js';

const LOOKAHEAD = 0.15; // s
const TICK_MS = 25;

export class Player {
  constructor(engine, { setTimer = (f, ms) => setInterval(f, ms), clearTimer = (id) => clearInterval(id) } = {}) {
    this.engine = engine;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.tab = null;
    this.opts = { tempo: null, speed: 1, metronome: true, countIn: true, loop: false, loopFrom: 0, loopTo: null, mode: 'ecoute' };
    this.playing = false;
    this.handles = [];
    this.listeners = {};
    this.pausedBar = 0;
  }

  on(evt, fn) {
    (this.listeners[evt] ||= []).push(fn);
  }
  emit(evt, data) {
    (this.listeners[evt] || []).forEach((f) => f(data));
  }

  load(tab) {
    this.stop();
    this.tab = tab;
    this.opts.loopFrom = 0;
    this.opts.loopTo = tab.bars.length - 1;
    this.pausedBar = 0;
  }

  get tempo() {
    return this.opts.tempo ?? this.tab.tempo;
  }

  /** Change les options ; si la lecture est en cours, on reprend au début de la mesure courante. */
  set(opts) {
    const wasPlaying = this.playing;
    const pos = wasPlaying ? this.position() : null;
    Object.assign(this.opts, opts);
    if (opts.mode !== undefined) this.engine.setVoicesMuted?.(this.opts.mode === 'atoi');
    if (wasPlaying && ('tempo' in opts || 'speed' in opts || 'loop' in opts || 'loopFrom' in opts || 'loopTo' in opts)) {
      this.pause();
      this.play(pos && pos.bar >= 0 ? pos.bar : 0, { countIn: false });
    }
    this.emit('options', this.opts);
  }

  /** Plage jouée : toute la tab, ou les mesures de la boucle. */
  range(fromBarHint) {
    const last = this.tab.bars.length - 1;
    if (this.opts.loop) {
      const a = Math.max(0, Math.min(this.opts.loopFrom, last));
      const b = Math.max(a, Math.min(this.opts.loopTo ?? last, last));
      return { from: a, to: b, startBar: Math.min(Math.max(fromBarHint ?? a, a), b) };
    }
    return { from: 0, to: last, startBar: Math.min(fromBarHint ?? 0, last) };
  }

  play(fromBar = this.pausedBar, { countIn = this.opts.countIn } = {}) {
    if (!this.tab) return;
    if (this.playing) this.pause();
    const tabT = { ...this.tab, tempo: this.tempo };
    const r = this.range(fromBar);
    this.region = r;
    // 1er passage : depuis startBar ; passages suivants (boucle) : depuis r.from
    this.firstTl = timeline(tabT, { speed: this.opts.speed, fromBar: r.startBar, toBar: r.to });
    this.loopTl = timeline(tabT, { speed: this.opts.speed, fromBar: r.from, toBar: r.to });
    this.spb = secondsPerBeat(this.tempo, this.opts.speed);
    this.tabT = tabT;

    const now = this.engine.now();
    const ci = countIn ? this.tab.beatsPerBar : 0;
    this.countInBeats = ci;
    this.t0 = now + 0.1 + ci * this.spb; // instant où commence la 1re note
    this.queue = [];
    this.iteration = 0;
    this.segStart = this.t0;
    this.segTl = this.firstTl;
    this.segFromBar = r.startBar;
    this.segments = [{ start: this.t0, tl: this.firstTl, fromBar: r.startBar }];
    this.nextItem = 0;
    this.nextClickBeat = 0;
    this.scheduled = [];

    // clics de décompte
    for (let i = 0; i < ci; i++) {
      this.handles.push(this.engine.click(now + 0.1 + i * this.spb, i === 0));
      this.emit('click', now + 0.1 + i * this.spb);
    }
    this.playing = true;
    this.engine.setVoicesMuted?.(this.opts.mode === 'atoi');
    this.tick();
    this.timer = this.setTimer(() => this.tick(), TICK_MS);
    this.emit('play', { fromBar: r.startBar });
  }

  /** Planifie tout ce qui tombe dans la fenêtre d'anticipation. */
  tick() {
    if (!this.playing) return;
    const now = this.engine.now();
    const horizon = now + LOOKAHEAD;
    // sécurité : nombre borné d'itérations par tick
    for (let guard = 0; guard < 2000; guard++) {
      const tl = this.segTl;
      const segEnd = this.segStart + tl.duration;
      const item = tl.items[this.nextItem];
      // prochain clic de métronome (temps entiers du segment)
      const nBeats = Math.round(tl.duration / this.spb);
      const clickT = this.nextClickBeat < nBeats ? this.segStart + this.nextClickBeat * this.spb : Infinity;
      const noteT = item ? this.segStart + item.t0 : Infinity;
      const nextT = Math.min(clickT, noteT);

      if (nextT === Infinity) {
        // fin du segment
        if (segEnd > horizon) break;
        if (this.opts.loop) {
          this.iteration++;
          this.segStart = segEnd;
          this.segTl = this.loopTl;
          this.segFromBar = this.region.from;
          this.segments.push({ start: this.segStart, tl: this.loopTl, fromBar: this.region.from });
          if (this.segments.length > 4) this.segments.shift();
          this.nextItem = 0;
          this.nextClickBeat = 0;
          continue;
        }
        this.endTime = segEnd;
        if (now >= segEnd) {
          this.finish();
        }
        break;
      }
      if (nextT > horizon) break;

      if (clickT <= noteT) {
        if (this.opts.metronome || this.opts.mode === 'atoi') {
          const absBeat = this.segBeatStart() + this.nextClickBeat;
          const accent = Math.abs(((absBeat % this.tab.beatsPerBar) + this.tab.beatsPerBar) % this.tab.beatsPerBar) < 1e-6;
          this.handles.push(this.engine.click(clickT, accent));
          this.emit('click', clickT);
        }
        this.nextClickBeat++;
      } else {
        const e = item.event;
        const dur = item.t1 - item.t0;
        if (e.type !== 'rest') {
          const v = this.engine.playNotes(e.notes, noteT, dur);
          if (v) this.handles.push(...v);
        }
        const it = { t0: noteT, t1: noteT + dur, event: e, iteration: this.iteration };
        this.scheduled.push(it);
        this.emit('scheduled', it);
        this.nextItem++;
      }
    }
    // ménage
    if (this.handles.length > 400) this.handles.splice(0, this.handles.length - 200);
    if (this.scheduled.length > 400) this.scheduled.splice(0, this.scheduled.length - 200);
  }

  segBeatStart() {
    return this.tab.bars[this.segFromBar].start;
  }

  finish() {
    this.clearTimer(this.timer);
    this.playing = false;
    this.pausedBar = 0;
    this.emit('end', {});
  }

  /** Position courante pour l'affichage : mesure, temps musical, événement joué. */
  position(now = this.engine.now()) {
    if (!this.playing || !this.tab) return null;
    if (now < this.t0) {
      const beat = Math.floor((now - (this.t0 - this.countInBeats * this.spb)) / this.spb);
      return { countIn: true, countBeat: Math.max(0, beat) + 1, bar: this.region.startBar, beat: this.tab.bars[this.region.startBar].start, event: null };
    }
    // segment en cours
    let seg = this.segments[0];
    for (const s of this.segments) if (s.start <= now) seg = s;
    const elapsed = Math.min(now - seg.start, seg.tl.duration - 1e-9);
    const startBeat = this.tab.bars[seg.fromBar].start;
    // temps « joué » → temps musical (inverse du swing). Les mesures commencent sur des temps
    // entiers, que le swing ne déplace pas : position jouée du début = position musicale.
    const beat = feelUnmap(startBeat + elapsed / this.spb, this.tab.feel);
    let ev = null;
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      const s = this.scheduled[i];
      if (s.t0 <= now) {
        if (now < s.t1) ev = s.event;
        break;
      }
    }
    const bar = this.tab.bars.findIndex((b) => beat >= b.start - 1e-9 && beat < b.start + b.length - 1e-9);
    return { countIn: false, beat, bar: bar < 0 ? this.tab.bars.length - 1 : bar, event: ev };
  }

  pause() {
    if (!this.playing) return;
    const pos = this.position();
    this.pausedBar = pos && pos.bar >= 0 ? pos.bar : 0;
    this.clearTimer(this.timer);
    this.playing = false;
    this.handles.forEach((h) => h?.kill?.());
    this.handles = [];
    this.emit('pause', { bar: this.pausedBar });
  }

  stop() {
    if (this.playing) this.pause();
    this.pausedBar = this.opts.loop ? this.opts.loopFrom : 0;
    this.emit('stop', {});
  }
}

