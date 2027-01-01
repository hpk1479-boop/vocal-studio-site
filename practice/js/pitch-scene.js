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

  // the strip at the left where the names of the notes stand
  get namesWidth() { return this.chart.labelWidth; }

  get isReady() { return this.#size !== null; }

  // another voice may be anywhere
  startOver() {
    this.view = new PitchView();
    if (this.#size) this.view.resize(this.#size.width, this.#size.height, this.#size);
  }

  // how many seconds are as wide as this
  secondsIn(pixels) { return pixels / this.view.perSecond; }

  // While it is sung: nobody knows beforehand what will come, so the view goes after the voice.
  // -> { last, moving }: what was heard last, and whether the view is still gliding
  drawLive({ take, cursor, elapsed }) {
    const heard = soundingAt(take.track, cursor);
    if (heard) this.view.follow(heard.point.midi, cursor);
    return this.#draw(take, cursor, elapsed);
  }

  // while it is played or looked at, or before there is a recording
  drawRecorded({ take, cursor, elapsed }) {
    if (take) this.#showAll(take.track, cursor);
    return this.#draw(take, cursor, elapsed);
  }

  // the view is where it belongs at this moment, without gliding there
  settle(take, cursor) {
    this.#showAll(take.track, cursor);
    this.view.glide(Infinity);
  }

  #draw(take, cursor, elapsed) {
    const { view } = this;
    const track = take?.track ?? nothing;
    const last = track.at(cursor);
    const moving = view.glide(elapsed);
    this.chart.draw({ track, view, now: cursor, heard: soundingAt(track, cursor) });
    this.wave.draw({ take, view, now: cursor });
    return { last, moving };
  }

  // all that is on the screen should be in view, or where there is no room for that, the note at the cursor
  #showAll(track, cursor) {
    const { from, to } = this.view.timesShown(cursor);
    const span = track.span(from, to);
    const allInView = span !== null && this.view.include(span);
    const heard = allInView ? null : soundingAt(track, cursor);
    if (heard) this.view.include({ low: heard.point.midi, high: heard.point.midi });
  }
}

function soundingAt(track, time) {
  const last = track.at(time);
  return last?.sounding ? last : null;
}
