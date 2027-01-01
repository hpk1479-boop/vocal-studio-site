// What has been sung: the pitch at each moment there was a voice, and everything that is judged from it.

// A voice has to be clear to begin, and may get softer and breathier once it is going, as falsetto does.
const BEGIN = { clarity: 0.88, level: 0.003 };
const GO_ON = { clarity: 0.72, level: 0.001 };
const NEAR = 2; // semitones from one moment to the next within one sound; more than that is a new sound or a mistake
const PROVEN = 0.05; // seconds a new sound has to last before it is believed
const SAME_BREATH = 0.09; // a shorter hole, as a consonant makes, does not end the line
const AROUND = 0.16; // seconds to each side: about one swing of a vibrato, so its middle is what is judged
const STILL = 0.3; // semitones the middle may move within that time; more is a slide, and a slide is never off
const TRUE_WITHIN = 0.25; // semitones from the nearest note
const OFF_BEYOND = 0.4;
const SETTLE = 0.1; // seconds to each side over which the colour is evened out, so that it does not flicker
const NEXT_NOTE = 0.6; // the shown note changes only when the voice is clearly nearer to another
const LINGER = 1.5; // seconds a note stays readable after the voice has stopped

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

export class Track {
  points = []; // { time, midi, note, line }, oldest first; where there was no voice there are none
  #line = 0;
  #unproven = [];

  add(time, sound) {
    const last = this.points.at(-1);
    const near = (point) => point && time - point.time < SAME_BREATH && Math.abs(sound.midi - point.midi) < NEAR;
    if (!sound) return;
    if (near(last) && last.line === this.#line && passes(sound, GO_ON)) {
      this.#unproven = [];
      this.#accept({ time, midi: sound.midi });
      return;
    }
    if (!passes(sound, BEGIN)) return;
    if (!near(this.#unproven.at(-1))) this.#unproven = [];
    this.#unproven.push({ time, midi: sound.midi });
    if (time - this.#unproven[0].time < PROVEN) return;
    for (const point of this.#unproven) this.#accept(point);
    this.#unproven = [];
  }

  #accept(point) {
    const before = this.last;
    point.line = this.#line;
    this.points.push(point);
    const middle = this.#judge(this.points.length - 1).middle;
    point.note = before && Math.abs(middle - before.note) <= NEXT_NOTE ? before.note : Math.round(middle);
  }

  // The recording was interrupted here: what comes next is another line, however soon it comes.
  cut() {
    this.#line += 1;
    this.#unproven = [];
  }

  forgetBefore(time) {
    const count = this.indexAt(time);
    if (count) this.points.splice(0, count);
  }

  get first() { return this.points[0] ?? null; }

  get last() { return this.points.at(-1) ?? null; }

  // What was heard at a moment: { point, index, sounding }, or null. The last note lingers for a little while.
  at(time) {
    const next = this.indexAt(time);
    const index = this.points[next]?.time === time ? next : next - 1;
    const point = this.points[index];
    if (!point || time - point.time > LINGER) return null;
    return { point, index, sounding: time - point.time < SAME_BREATH };
  }

  // the first point at or after this time
  indexAt(time) {
    let low = 0;
    let high = this.points.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.points[mid].time < time) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  // is this point one line with the one before it?
  joins(index) {
    if (index < 1) return false;
    const [before, point] = [this.points[index - 1], this.points[index]];
    return point.line === before.line && point.time - before.time < SAME_BREATH;
  }

  // the lowest and the highest pitch between two times, or null
  span(from, to) {
    const midis = this.points.slice(this.indexAt(from), this.indexAt(to)).map((p) => p.midi);
    return midis.length ? { low: Math.min(...midis), high: Math.max(...midis) } : null;
  }

  // 0: on a note, or sliding. 1: held clearly beside one.
  off(index) {
    const point = this.points[index];
    if (point.off !== undefined) return point.off;
    const off = mean(this.#nearby(index, SETTLE).map((i) => this.#judge(i).off));
    if (this.last.time - point.time > AROUND + SETTLE) point.off = off;
    return off;
  }

  #judge(index) {
    const point = this.points[index];
    if (point.judged) return point.judged;
    const all = this.#nearby(index, AROUND).map((i) => this.points[i].midi);
    const middle = mean(all);
    // the first half against the second: a vibrato comes out even, a slide does not
    const half = all.length >> 1;
    const moved = half ? Math.abs(mean(all.slice(0, half)) - mean(all.slice(-half))) : 0;
    const beside = Math.abs(middle - Math.round(middle));
    const off = moved > STILL ? 0 : Math.min(Math.max((beside - TRUE_WITHIN) / (OFF_BEYOND - TRUE_WITHIN), 0), 1);
    const judged = { middle, off };
    if (this.last.time - point.time > AROUND) point.judged = judged; // all its neighbours are in: this will not change
    return judged;
  }

  // the points of the same line within so many seconds of this one, itself among them, in the order of time
  #nearby(index, seconds) {
    const { time } = this.points[index];
    let first = index;
    let last = index;
    while (this.joins(first) && time - this.points[first - 1].time <= seconds) first--;
    while (last + 1 < this.points.length && this.joins(last + 1) && this.points[last + 1].time - time <= seconds) last++;
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  }
}

function passes({ clarity, level }, needed) {
  return clarity >= needed.clarity && level >= needed.level;
}
