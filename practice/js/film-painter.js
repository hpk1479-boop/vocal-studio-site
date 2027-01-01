// Draws the whole picture of a film at one moment: the studio's name and the time, the line with its note, the wave.
import { PitchScene } from './pitch-scene.js';
import { midiToNoteName, midiToSingerName } from './notes.js';
import { clockText } from './clock.js';

const WIDTH = 360; // the picture as it is laid out; it is filmed at twice the size
const HEIGHT = 640;
const SCALE = 2;
const TOP = 54; // the studio's name and the time
const WAVE = 84;
const PER_SECOND = 30;
const CHART = { rows: 24, seconds: 6, headroom: 104 }; // see PitchView: a picture of its own, the same on every screen

export const PICTURE = { width: WIDTH * SCALE, height: HEIGHT * SCALE, perSecond: PER_SECOND };

export class Painter {
  constructor(take, colours) {
    this.take = take;
    this.colours = colours;
    this.canvas = canvasOf(WIDTH, HEIGHT);
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.chart = canvasOf(WIDTH, HEIGHT - TOP - WAVE);
    this.wave = canvasOf(WIDTH, WAVE);
    this.scene = new PitchScene({ chart: this.chart, wave: this.wave, colours });
    this.scene.resize({ width: WIDTH, height: HEIGHT - TOP - WAVE, waveHeight: WAVE, ratio: SCALE, ...CHART });
    this.scene.settle(take, take.start); // the film opens with the voice already in view
  }

  // every weight that is written with: a canvas does not wait for its typeface
  async ready() {
    await Promise.all([400, 500, 600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px ${this.colours.font}`, '보컬A1').catch(() => {})));
  }

  paint(cursor) {
    const { ctx, colours } = this;
    const { last } = this.scene.drawRecorded({ take: this.take, cursor, elapsed: 1 / PER_SECOND });
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = colours.ground;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(this.chart, 0, TOP, WIDTH, HEIGHT - TOP - WAVE);
    ctx.drawImage(this.wave, 0, HEIGHT - WAVE, WIDTH, WAVE);
    ctx.fillStyle = colours.navy;
    ctx.fillRect(0, 0, WIDTH, TOP);
    ctx.textBaseline = 'middle';
    this.#paintName();
    this.#paintTime(cursor - this.take.start);
    if (last) this.#paintNote(last);
  }

  #write(text, x, y, { size, weight, colour, align = 'left' }) {
    const { ctx } = this;
    ctx.font = `${weight} ${size}px ${this.colours.font}`;
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  }

  #paintName() {
    let x = 20;
    for (const { text, colour } of this.colours.name) x += this.#write(text, x, TOP / 2 + 1, { size: 16, weight: 800, colour });
  }

  #paintTime(seconds) {
    const text = clockText(Math.max(seconds, 0));
    // from the right, every digit in a place of its own, so that the running time stands still
    let x = WIDTH - 20;
    for (const sign of [...text].reverse()) {
      const wide = /\d/.test(sign) ? 10 : 5;
      this.#write(sign, x - wide / 2, TOP / 2 + 1, { size: 15, weight: 600, colour: this.colours.soft, align: 'center' });
      x -= wide;
    }
  }

  #paintNote({ point, sounding }) {
    const { ctx, colours } = this;
    const name = midiToNoteName(point.note);
    ctx.font = `800 46px ${colours.font}`;
    const wide = Math.max(ctx.measureText(name).width, 76) + 20;
    const fade = ctx.createLinearGradient(WIDTH - wide - 28, 0, WIDTH - wide, 0);
    fade.addColorStop(0, `${colours.ground}00`);
    fade.addColorStop(1, colours.ground);
    ctx.fillStyle = fade;
    ctx.fillRect(WIDTH - wide - 28, TOP, wide + 28, 98);
    ctx.globalAlpha = sounding ? 1 : 0.4;
    this.#write(name, WIDTH - 20, TOP + 38, { size: 46, weight: 800, colour: '#fff', align: 'right' });
    this.#write(midiToSingerName(point.note), WIDTH - 21, TOP + 76, { size: 15, weight: 400, colour: colours.soft, align: 'right' });
    ctx.globalAlpha = 1;
  }
}

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: width * SCALE, height: height * SCALE });
