// How loud the recording is over time: the loudest sample of every fiftieth of a second, for drawing the wave.
export const SLOT = 0.02; // seconds

export class Loudness {
  #peaks = [];
  #first = 0; // the number of the oldest slot that is kept
  #count = 0; // samples so far

  constructor(rate) {
    this.size = Math.round(rate * SLOT);
  }

  add(samples) {
    for (let i = 0; i < samples.length; i++) {
      const slot = Math.floor(this.#count++ / this.size) - this.#first;
      this.#peaks[slot] = Math.max(this.#peaks[slot] ?? 0, Math.abs(samples[i]));
    }
  }

  forgetBefore(time) {
    const first = Math.floor(time / SLOT);
    if (first <= this.#first) return;
    this.#peaks.splice(0, first - this.#first);
    this.#first = first;
  }

  // the loudest within `count` slots from this one on, 0 to 1
  peak(slot, count) {
    let loudest = 0;
    for (let i = slot - this.#first, end = i + count; i < end; i++) loudest = Math.max(loudest, this.#peaks[i] ?? 0);
    return loudest;
  }
}
