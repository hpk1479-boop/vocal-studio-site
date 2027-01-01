// The picture of a recording at one moment: the line over its wave, with the view following the voice. The page and the
// saved film both show it.
import { PitchChart } from './pitch-chart.js';
import { PitchView } from './pitch-view.js';
import { WaveStrip } from './wave-strip.js';
import { Track } from './track.js';

const nothing = new Track(); // to draw before there is a recording

export class PitchScene {
  #size = null;

  constructor({ chart, wave, colours }) {
    this.chart = new PitchChart(chart, colours);
    this.wave = new WaveStrip(wave, colours);
    this.view = new PitchView();
  }

  // size: { width, height, waveHeight, ratio, rows, seconds, headroom }, see PitchView
  resize(size) {
    this.#size = size;
    this.view.resize(size.width, size.height, size);
    this.chart.resize(size.width, size.height, size.ratio);
    this.wave.resize(size.width, size.waveHeight, size.ratio);
  }

  get isReady() { return this.#size !== null; }

  // another voice may be anywhere
  startOver() {
    this.view = new PitchView();
    if (this.#size) this.view.resize(this.#size.width, this.#size.height, this.#size);
  }

  // live: it is being sung right now. -> { last, moving }: what was heard last, and whether the view is still gliding
  draw({ take, cursor, elapsed, live }) {
    const { view } = this;
    const track = take?.track ?? nothing;
    const last = track.at(cursor);
    const heard = last?.sounding ? last : null;
    if (!live) this.#showRecorded(track, cursor, heard);
    else if (heard) view.follow(heard.point.midi, cursor); // nobody knows beforehand what will be sung
    const moving = view.glide(elapsed);
    this.chart.draw({ track, view, now: cursor, heard });
    this.wave.draw({ take, view, now: cursor });
    return { last, moving };
  }

  // all that is on the screen should be in view, or where there is no room for that, the note at the cursor
  #showRecorded(track, cursor, heard) {
    const { from, to } = this.view.timesShown(cursor);
    const span = track.span(from, to);
    const allInView = span !== null && this.view.include(span);
    if (!allInView && heard) this.view.include({ low: heard.point.midi, high: heard.point.midi });
  }
}
