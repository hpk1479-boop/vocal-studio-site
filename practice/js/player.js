import { stepMidis, stepHold } from './sequence.js';

const TICK = 100; // ms

export function planBatch({ cursor, total, nextTime, now, lookahead, interval }) {
  if (cursor >= total) return { items: [], cursor, nextTime, done: true };
  // If the clock ran far ahead (frozen tab), restart timing from now instead of bursting.
  let t = nextTime < now ? now + 0.05 : nextTime;
  const items = [];
  while (cursor < total && t < now + lookahead) {
    items.push({ index: cursor, time: t });
    cursor += 1;
    t += interval;
  }
  return { items, cursor, nextTime: t, done: cursor >= total };
}

// Short look-ahead while visible keeps speed changes responsive; long look-ahead while hidden
// survives background timer throttling (~1 tick per second).
export function lookaheadFor(visibilityState) {
  return visibilityState === 'hidden' ? 2.5 : 0.4;
}

// Plays steps on the piano a little ahead of time, so that a busy page does not make the notes late.
export class Player {
  // piano: { now, noteOn(midi, when, duration), stopAll() }. onNote(step, when, length in seconds). onEnd()
  constructor({ piano, onNote = () => {}, onEnd = () => {}, doc = document }) {
    Object.assign(this, { piano, onNote, onEnd, doc });
    this.running = false;
    this.timer = null;
    this.onVisibility = () => this.tick(); // top up the schedule right away when the page gets hidden
    doc.addEventListener('visibilitychange', this.onVisibility);
  }

  // notesPerSecond(): the speed right now. more(): called when the steps run out; returns more steps to carry
  // straight on, or null to finish.
  start(steps, { notesPerSecond, more = () => null }) {
    this.stop();
    Object.assign(this, { steps, notesPerSecond, more });
    this.cursor = 0;
    this.nextTime = this.piano.now + 0.05;
    this.endTime = null;
    this.running = true;
    this.timer = setInterval(() => this.tick(), TICK);
    this.tick();
  }

  stop() {
    if (!this.running) return;
    this.#finish();
    this.piano.stopAll();
  }

  // stop for good
  close() {
    this.stop();
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
  }

  tick() {
    if (!this.running) return;
    const { now } = this.piano;
    this.#playUntil(now + lookaheadFor(this.doc.visibilityState), now);
    if (this.endTime !== null && now >= this.endTime) {
      this.#finish();
      this.onEnd();
    }
  }

  // Fills the window completely, over as many rounds as it takes: when the timer is slow, what is missing is a hole.
  #playUntil(until, now) {
    while (this.endTime === null && this.nextTime < until) {
      const interval = 1 / this.notesPerSecond();
      const plan = planBatch({
        cursor: this.cursor,
        total: this.steps.length,
        nextTime: this.nextTime,
        now,
        lookahead: until - now,
        interval,
      });
      for (const { index, time } of plan.items) this.#playStep(this.steps[index], time, interval);
      this.cursor = plan.cursor;
      this.nextTime = plan.nextTime;
      if (!plan.done || this.nextTime >= until) continue;
      const next = this.more();
      if (next) {
        this.steps = next; // timing carries on from nextTime, so there is no gap at the seam
        this.cursor = 0;
      } else {
        this.endTime = this.nextTime;
      }
    }
  }

  #playStep(step, when, interval) {
    const midis = stepMidis(step);
    if (midis.length === 0) return; // a rest: its slot passes in silence
    const length = interval * stepHold(step);
    for (const midi of midis) this.piano.noteOn(midi, when, length);
    this.onNote(step, when, length);
  }

  #finish() {
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
  }
}
