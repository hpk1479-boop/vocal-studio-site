// The recorded sound itself, in the pieces it came in. Places on it are counted in samples from the very beginning,
// also after the beginning has been thrown away.
const FADE = 0.005; // seconds

export class Tape {
  #pieces = [];

  constructor(rate) {
    this.rate = rate;
    this.from = 0;
    this.to = 0;
  }

  add(samples) {
    this.#pieces.push(samples);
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
    this.#pieces.splice(0, count);
  }

  // fills `into` with the newest sound
  latest(into) {
    let end = into.length;
    for (let i = this.#pieces.length - 1; i >= 0 && end > 0; i--) {
      const piece = this.#pieces[i];
      const part = piece.length > end ? piece.subarray(piece.length - end) : piece;
      end -= part.length;
      into.set(part, end);
    }
    return into;
  }

  // everything that is left, to be played
  toBuffer(ctx) {
    const buffer = ctx.createBuffer(1, Math.max(this.to - this.from, 1), this.rate);
    const sound = buffer.getChannelData(0);
    let at = 0;
    for (const piece of this.#pieces) {
      sound.set(piece, at);
      at += piece.length;
    }
    return buffer;
  }
}
