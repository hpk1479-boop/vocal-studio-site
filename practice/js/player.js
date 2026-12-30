import { stepMidis, stepHold } from './sequence.js';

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

export class Player {
  constructor({ engine, ctx, lookahead = 2.5, onNote, onEnd }) {
    this.engine = engine;
    this.ctx = ctx;
    this.lookahead = lookahead;
    this.onNote = onNote;
    this.onEnd = onEnd;
    this.running = false;
    this.timer = null;
  }

  // getMore (optional): called when the steps run out; return more steps to carry straight on, or null to finish.
  start(steps, getNotesPerSecond, getMore = null) {
    this.stop();
    this.steps = steps;
    this.getMore = getMore;
    this.getNotesPerSecond = getNotesPerSecond;
    this.cursor = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.endTime = null;
    this.running = true;
    this.tick();
    if (this.running) this.timer = setInterval(() => this.tick(), 100);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    this.timer = null;
    this.engine.stopAll();
  }

  tick() {
    if (!this.running) return;
    const now = this.ctx.currentTime;
    if (this.endTime === null) {
      const interval = 1 / this.getNotesPerSecond();
      const plan = planBatch({
        cursor: this.cursor,
        total: this.steps.length,
        nextTime: this.nextTime,
        now,
        lookahead: this.lookahead,
        interval,
      });
      for (const { index, time } of plan.items) {
        const step = this.steps[index];
        const midis = stepMidis(step);
        if (midis.length === 0) continue; // a rest: its slot passes in silence
        for (const midi of midis) this.engine.noteOn(midi, time, interval * stepHold(step));
        this.onNote?.(step, time);
      }
      this.cursor = plan.cursor;
      this.nextTime = plan.nextTime;
      if (plan.done) {
        const more = this.getMore?.();
        if (more) {
          this.steps = more; // timing carries on from nextTime, so there is no gap at the seam
          this.cursor = 0;
        } else {
          this.endTime = plan.nextTime;
        }
      }
    }
    if (this.endTime !== null && now >= this.endTime) {
      this.running = false;
      clearInterval(this.timer);
      this.timer = null;
      this.onEnd?.();
    }
  }
}
