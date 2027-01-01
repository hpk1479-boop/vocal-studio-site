// Which pitches and which stretch of time the chart shows, and where on it each of them is. `now` is always the
// moment at the upright line, be it just sung, being played or only looked at.
import { VOICE } from './notes.js';

const NOW_AT = 0.8; // the "now" line, from the left
const EDGE = 3; // semitones: a voice this near to the top or the bottom moves the view
const STAYED = 0.15; // seconds it has to be there first
const GLIDE = 0.16; // seconds: how quickly the view gets there (two thirds of the way in this time)
const LOWEST = VOICE.lowest - 2; // with a little room
const HIGHEST = VOICE.highest + 2;
const START = 60; // C4, before anyone has sung

export class PitchView {
  width = 0;
  height = 0;
  rows = 24; // semitones from the bottom to the top
  seconds = 6; // from the left edge to the now line
  headroom = 0; // pixels at the top that the big note covers
  #centre = START;
  #goal = START;
  #edgeSince = null;
  #met = false; // has a voice been heard yet?

  resize(width, height, { rows, seconds, headroom = 0 }) {
    Object.assign(this, { width, height, rows, seconds, headroom });
    this.#aim(this.#goal);
    this.#centre = this.#goal;
  }

  get nowX() { return this.width * NOW_AT; }

  get perSecond() { return this.nowX / this.seconds; }

  y(midi) { return this.height / 2 - ((midi - this.#centre) * this.height) / this.rows; }

  x(time, now) { return this.nowX - (now - time) * this.perSecond; }

  // the times at the left and the right edge
  timesShown(now) {
    return { from: now - this.seconds, to: now + (this.width - this.nowX) / this.perSecond };
  }

  // every whole note in view, from the lowest
  notes() {
    const notes = [];
    const low = Math.ceil(this.#centre - this.rows / 2);
    for (let midi = low; midi <= this.#centre + this.rows / 2; midi++) notes.push(midi);
    return notes;
  }

  // While someone sings. The first sound is simply in the middle; after that the view stays still as long as it can.
  follow(midi, time) {
    if (!this.#met) {
      this.#met = true;
      this.#aim(midi);
      this.#centre = this.#goal;
      return;
    }
    const half = this.rows / 2;
    if (midi >= this.#goal - half + EDGE && midi <= this.#goal + half - Math.max(EDGE, this.#covered)) {
      this.#edgeSince = null;
      return;
    }
    this.#edgeSince ??= time;
    if (time - this.#edgeSince < STAYED) return;
    this.#edgeSince = null;
    const third = this.rows / 6; // it comes to rest a third of the way in
    this.#aim(midi > this.#goal ? midi - third : midi + third);
  }

  // While a recording plays or is looked at: have all of these pitches in view, clear of the big note. -> was there room?
  include({ low, high }) {
    const highest = low + this.rows / 2 - 1; // where the middle may be at most, and at least
    const lowest = high - this.rows / 2 + Math.max(this.#covered, 1);
    if (lowest > highest) return false;
    if (this.#goal > highest) this.#aim(Math.floor(highest));
    else if (this.#goal < lowest) this.#aim(Math.ceil(lowest));
    return true;
  }

  // semitones at the top that are behind the big note
  get #covered() { return (this.headroom * this.rows) / this.height; }

  // one step of the glide; -> is it still moving?
  glide(elapsed) {
    const left = this.#goal - this.#centre;
    if (Math.abs(left) < 0.01) {
      this.#centre = this.#goal;
      return false;
    }
    this.#centre += left * (1 - Math.exp(-elapsed / GLIDE));
    return true;
  }

  #aim(midi) {
    const half = this.rows / 2;
    this.#goal = Math.min(Math.max(Math.round(midi), LOWEST + half), HIGHEST - half);
  }
}
