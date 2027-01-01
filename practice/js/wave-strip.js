// Draws the sound as a row of fine upright bars, like a phone's voice recorder. Where a moment is, the view says.
import { SLOT } from './loudness.js';

const BAR = 1.5; // pixels
const PITCH = 3; // pixels from one bar to the next, about
const QUIETEST = -48; // decibels: a dot
const LOUDEST = -3; // decibels: the full height
const BEND = 1.5; // more than 1: loud singing keeps its ups and downs
const ROOM = 7; // pixels above and below the tallest bar

// how much of the height a loudness of 0 to 1 gets
export function fullness(peak) {
  if (peak <= 0) return 0;
  const part = (20 * Math.log10(peak) - QUIETEST) / (LOUDEST - QUIETEST);
  return Math.min(Math.max(part, 0), 1) ** BEND;
}

export class WaveStrip {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.colour = getComputedStyle(canvas).getPropertyValue('--sound').trim();
  }

  resize(width, height) {
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.height = height;
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
  }

  // take: the recording, or null
  draw({ take, view, now }) {
    const { ctx, height } = this;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, view.width, height);
    if (take) this.#drawBars(take, view, now);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(Math.round(view.nowX * this.ratio) / this.ratio, 0, 1, height);
  }

  // The bars belong to moments, not to places on the screen: they travel with the sound and keep their height.
  #drawBars(take, view, now) {
    const slots = Math.max(Math.round(PITCH / view.perSecond / SLOT), 1);
    const long = slots * SLOT;
    const shown = view.timesShown(now);
    const first = Math.ceil(Math.max(shown.from, take.start) / long);
    const last = Math.floor(Math.min(shown.to, take.end) / long);
    const heard = new Path2D();
    const toCome = new Path2D();
    for (let i = first; i < last; i++) {
      const x = view.x((i + 0.5) * long, now);
      const tall = Math.max(fullness(take.loudness.peak(i * slots, slots)) * (this.height - 2 * ROOM), BAR);
      (x <= view.nowX ? heard : toCome).roundRect(x - BAR / 2, (this.height - tall) / 2, BAR, tall, BAR / 2);
    }
    this.ctx.fillStyle = this.colour;
    this.ctx.fill(heard);
    this.ctx.globalAlpha = 0.32;
    this.ctx.fill(toCome);
    this.ctx.globalAlpha = 1;
  }
}
