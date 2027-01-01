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
const KEEP = 120; // seconds

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

export class Track {
  points = []; // { time, midi }, oldest first; where there was no voice there are none
  note = null; // the note being sung, for the big letters
  #unproven = [];

  add(time, sound) {
    const last = this.points.at(-1);
    const near = (point) => point && time - point.time < SAME_BREATH && Math.abs(sound.midi - point.midi) < NEAR;
    if (!sound) return;
    if (near(last) && passes(sound, GO_ON)) {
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
    this.points.push(point);
    if (point.time - this.points[0].time > KEEP * 1.1) this.points.splice(0, this.indexAt(point.time - KEEP));
    const middle = this.middle(this.points.length - 1);
    if (this.note === null || Math.abs(middle - this.note) > NEXT_NOTE) this.note = Math.round(middle);
  }

  get first() { return this.points[0] ?? null; }

  get last() { return this.points.at(-1) ?? null; }

  isSinging(time) { return this.last !== null && time - this.last.time < SAME_BREATH; }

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
    return index > 0 && this.points[index].time - this.points[index - 1].time < SAME_BREATH;
  }

  // the note sung at some earlier moment, or null
  noteAt(time) {
    const index = this.indexAt(time);
    const closest = [index - 1, index]
      .filter((i) => this.points[i] && Math.abs(this.points[i].time - time) < SAME_BREATH / 2)
      .sort((a, b) => Math.abs(this.points[a].time - time) - Math.abs(this.points[b].time - time))[0];
    return closest === undefined ? null : Math.round(this.middle(closest));
  }

  // the lowest and the highest pitch between two times, or null
  span(from, to) {
    const midis = this.points.slice(this.indexAt(from), this.indexAt(to)).map((p) => p.midi);
    return midis.length ? { low: Math.min(...midis), high: Math.max(...midis) } : null;
  }

  middle(index) { return this.#judge(index).middle; }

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
