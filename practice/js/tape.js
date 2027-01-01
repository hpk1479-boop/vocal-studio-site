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

  // fills `into` with the newest sound
  latest(into) {
    let end = into.length;
    for (let i = this.#pieces.length - 1; i >= 0 && end > 0; i--) {
      const piece = this.#pieces[i];
      const count = Math.min(piece.length, end);
      end -= count;
      for (let k = 0, at = piece.length - count; k < count; k++) into[end + k] = piece[at + k] / FULL;
    }
    return into;
  }

  // everything that is left, to be played
  toBuffer(ctx) {
    const buffer = ctx.createBuffer(1, Math.max(this.to - this.from, 1), this.rate);
    const sound = buffer.getChannelData(0);
    let at = 0;
    for (const piece of this.#pieces) for (const sample of piece) sound[at++] = sample / FULL;
    return buffer;
  }

  // the same, as it is kept: Int16Arrays
  get pieces() { return this.#pieces; }
}
