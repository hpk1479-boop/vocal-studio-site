// The recorded sound itself, in the pieces it came in, as the 16-bit numbers that a sound file holds too. Places on it
// are counted in samples from the very beginning, also after the beginning has been thrown away.
const FADE = 0.005; // seconds
const FULL = 32767; // the loudest sample

export class Tape {
  #pieces = [];

  constructor(rate) {
    this.rate = rate;
    this.from = 0;
    this.to = 0;
  }

  // samples: from -1 to 1
  add(samples) {
    this.#pieces.push(Int16Array.from(samples, (v) => Math.round(Math.min(Math.max(v, -1), 1) * FULL)));
    this.to += samples.length;
  }

  // the sound ends here for now: softly, so that it does not click
  end() {
    const last = this.#pieces.at(-1);
    if (!last) return;
    const fade = Math.min(Math.round(FADE * this.rate), last.length);
    for (let i = 0; i < fade; i++) last[last.length - 1 - i] *= i / fade;
  }

  // throws away whole pieces, as long as everything from this sample on stays
  forgetBefore(sample) {
    let count = 0;
    while (count < this.#pieces.length && this.from + this.#pieces[count].length <= sample) {
      this.from += this.#pieces[count].length;
      count++;
    }
    if (count) this.#pieces.splice(0, count);
  }

  // Fills `into` with the sound from this sample on. It looks from the end, where most of what is asked for is.
  read(from, into) {
    let start = this.to; // where the piece begins
    for (let i = this.#pieces.length - 1; i >= 0 && start > from; i--) {
      const piece = this.#pieces[i];
      start -= piece.length;
      const end = Math.min(piece.length, from + into.length - start);
      for (let k = Math.max(from - start, 0); k < end; k++) into[start + k - from] = piece[k] / FULL;
    }
    return into;
  }

  // fills `into` with the newest sound
  latest(into) { return this.read(this.to - into.length, into); }

  // everything that is left, as it is kept: Int16Arrays
  get pieces() { return this.#pieces; }
}
