// Draws the chart: thin lines for the notes, and the voice across them. What it shows is decided elsewhere.
import { isBlackKey, midiToNoteName } from './notes.js';

const SHARPEST = 2; // pixels per pixel: more is work that nobody sees
const SHADES = 6; // steps between a true and an off colour

export class PitchChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    const style = getComputedStyle(canvas);
    const colour = (name) => style.getPropertyValue(name).trim();
    this.colours = {
      ground: colour('--stage'),
      label: colour('--stage-label'),
      labelC: colour('--on-navy-soft'),
      shades: blend(colour('--sound'), colour('--off'), SHADES),
    };
    this.font = style.fontFamily;
  }

  resize(width, height) {
    this.ratio = Math.min(window.devicePixelRatio || 1, SHARPEST);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    this.small = width < 560;
    this.labelWidth = this.small ? 46 : 68;
  }

  // heard: what sounds at the upright line, see Track.at, or null
  draw({ track, view, now, heard }) {
    const { ctx } = this;
    const note = heard?.point.note ?? null;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.fillStyle = this.colours.ground;
    ctx.fillRect(0, 0, view.width, view.height);
    this.#drawNotes(view, note);
    this.#drawNow(view);
    this.#drawVoice(track, view, now);
    this.#drawVeil(view);
    if (heard) this.#drawHead(view.y(heard.point.midi), view.nowX, this.#shade(track, heard.index));
    this.#drawLabels(view, note);
  }

  #drawNotes(view, note) {
    for (const midi of view.notes()) {
      const strength = midi === note ? 0.5 : midi % 12 === 0 ? 0.24 : isBlackKey(midi) ? 0.05 : 0.11;
      this.ctx.fillStyle = `rgba(214, 211, 240, ${strength})`;
      this.ctx.fillRect(0, this.#crisp(view.y(midi)), view.width, 1 / this.ratio > 0.5 ? 1 : 2 / this.ratio);
    }
  }

  #drawNow(view) {
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    this.ctx.fillRect(this.#crisp(view.nowX), view.headroom, 1, view.height - view.headroom);
  }

  // what is still to come is paler
  #drawVeil(view) {
    const left = this.#crisp(view.nowX) + 1;
    this.ctx.globalAlpha = 0.58;
    this.ctx.fillStyle = this.colours.ground;
    this.ctx.fillRect(left, 0, view.width - left, view.height);
    this.ctx.globalAlpha = 1;
  }

  #shade(track, index) { return Math.round(track.off(index) * (SHADES - 1)); }

  #drawVoice(track, view, now) {
    const { ctx } = this;
    const { from, to } = view.timesShown(now);
    const { points } = track;
    ctx.lineWidth = this.small ? 4 : 5;
    ctx.lineCap = ctx.lineJoin = 'round';
    const at = (i) => [view.x(points[i].time, now), view.y(points[i].midi)];
    const shade = (i) => this.#shade(track, i);
    const end = Math.min(track.indexAt(to) + 1, points.length);
    let i = Math.max(track.indexAt(from) - 1, 0);
    while (i < end) {
      // one stroke: as far as the line goes on in the same colour; it begins where the one before it ended
      const colour = shade(i);
      ctx.strokeStyle = this.colours.shades[colour];
      ctx.beginPath();
      ctx.moveTo(...at(track.joins(i) ? i - 1 : i));
      ctx.lineTo(...at(i));
      for (i++; i < end && track.joins(i) && shade(i) === colour; i++) ctx.lineTo(...at(i));
      ctx.stroke();
    }
  }

  #drawHead(y, x, shade) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, this.small ? 8 : 9.5, 0, 2 * Math.PI);
    ctx.fillStyle = this.colours.ground;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, this.small ? 6 : 7, 0, 2 * Math.PI);
    ctx.fillStyle = this.colours.shades[shade];
    ctx.fill();
  }

  // the line runs out under the names
  #drawLabels(view, note) {
    const { ctx, colours } = this;
    const fade = ctx.createLinearGradient(this.labelWidth * 0.6, 0, this.labelWidth * 1.5, 0);
    fade.addColorStop(0, colours.ground);
    fade.addColorStop(1, `${colours.ground}00`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, this.labelWidth * 1.5, view.height);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (const midi of view.notes()) {
      const lit = midi === note;
      const y = view.y(midi);
      if (y < 9 || y > view.height - 9) continue; // it would be cut off
      if (isBlackKey(midi) && !lit) continue;
      // a lit sharp takes the place of its neighbours' names
      if (!lit && note !== null && isBlackKey(note) && Math.abs(midi - note) === 1) continue;
      const isC = midi % 12 === 0;
      ctx.font = `${lit || isC ? 700 : 500} ${this.small ? 12 : 14}px ${this.font}`;
      ctx.fillStyle = lit ? '#fff' : isC ? colours.labelC : colours.label;
      ctx.fillText(midiToNoteName(midi), this.labelWidth - 12, y + 0.5);
    }
  }

  #crisp(value) { return Math.round(value * this.ratio) / this.ratio; }
}

// `steps` colours from one to the other, both given as #rrggbb
function blend(from, to, steps) {
  const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [parts(from), parts(to)];
  return Array.from({ length: steps }, (_, s) => `rgb(${a.map((v, i) => Math.round(v + ((b[i] - v) * s) / (steps - 1))).join(' ')})`);
}
