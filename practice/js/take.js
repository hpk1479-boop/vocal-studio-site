// One recording: its sound, how loud it is, and the notes in it. All three run on the same clock, the seconds of
// recorded sound, and lose their beginning together.
import { Tape } from './tape.js';
import { Loudness } from './loudness.js';
import { Track } from './track.js';
import { PitchFinder } from './pitch.js';

export const KEPT_MINUTES = 5; // a longer recording loses its beginning
const KEEP = KEPT_MINUTES * 60; // seconds
const WINDOW = 0.0427; // seconds of sound that one reading of the pitch looks at

export class Take {
  #joint = 0; // the sample where the recording was last taken up again

  constructor(rate) {
    this.rate = rate;
    this.madeAt = new Date();
    this.tape = new Tape(rate);
    this.loudness = new Loudness(rate);
    this.track = new Track();
    this.finder = new PitchFinder(rate);
    this.window = new Float32Array(Math.round(rate * WINDOW));
  }

  get start() { return this.tape.from / this.rate; }

  get end() { return this.tape.to / this.rate; }

  get length() { return this.end - this.start; }

  // has the beginning been thrown away?
  get isCut() { return this.tape.from > 0; }

  hear(samples) {
    this.tape.add(samples);
    this.loudness.add(samples);
    if (this.tape.to - this.#joint >= this.window.length) {
      // the pitch belongs to the middle of the sound it was read from
      const time = this.end - this.window.length / this.rate / 2;
      this.track.add(time, this.finder.find(this.tape.latest(this.window)));
    }
    this.tape.forgetBefore(this.tape.to - KEEP * this.rate);
    this.loudness.forgetBefore(this.start);
    this.track.forgetBefore(this.start);
  }

  // The recording stops here, for now or for good. What is added later is a new breath.
  pause() {
    this.tape.end();
    this.track.cut();
    this.#joint = this.tape.to;
  }
}
