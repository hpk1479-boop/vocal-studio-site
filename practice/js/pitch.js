// Finds the pitch in a short piece of sound (the McLeod pitch method: how well does the wave repeat after a given time?).
// It only measures. Whether what it finds is a voice is for the track to say.
import { VOICE, midiToHz, hzToMidi } from './notes.js';

const LOWEST_HZ = midiToHz(VOICE.lowest - 0.5);
const HIGHEST_HZ = midiToHz(VOICE.highest + 1);
const ENOUGH_HZ = 24000; // a voice needs no finer sound than this, and half the samples is a quarter of the work
const NEARLY_BEST = 0.93; // the first hump this close to the best one is the note; later ones are octaves below it

export class PitchFinder {
  constructor(sampleRate) {
    this.step = Math.max(1, Math.round(sampleRate / ENOUGH_HZ));
    this.rate = sampleRate / this.step;
    this.first = Math.floor(this.rate / HIGHEST_HZ);
    this.last = Math.ceil(this.rate / LOWEST_HZ);
    this.likeness = new Float32Array(this.last + 2);
    this.sound = new Float32Array(0);
  }

  // -> { midi, clarity, level } or null. clarity: 1 for a perfectly repeating wave. level: loudness, 1 is the most there is.
  find(samples) {
    const sound = this.#thinned(samples);
    const size = sound.length;
    let energy = 0;
    for (let i = 0; i < size; i++) energy += sound[i] * sound[i];
    const level = Math.sqrt(energy / size);
    if (level < 1e-5) return null;

    this.#compare(sound, energy);
    const peak = this.#firstGoodHump();
    if (!peak) return null;
    return { midi: hzToMidi(this.rate / peak.lag), clarity: Math.min(peak.height, 1), level };
  }

  #thinned(samples) {
    const size = Math.floor(samples.length / this.step);
    if (this.sound.length !== size) this.sound = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      let sum = 0;
      for (let k = 0; k < this.step; k++) sum += samples[i * this.step + k];
      this.sound[i] = sum / this.step;
    }
    return this.sound;
  }

  // likeness[lag]: how much the sound looks like itself `lag` samples later, from -1 to 1
  #compare(sound, energy) {
    const size = sound.length;
    let both = 2 * energy;
    for (let lag = 0; lag < this.likeness.length; lag++) {
      if (lag > 0) both -= sound[lag - 1] ** 2 + sound[size - lag] ** 2;
      let product = 0;
      for (let i = 0, end = size - lag; i < end; i++) product += sound[i] * sound[i + lag];
      this.likeness[lag] = both > 0 ? (2 * product) / both : 0;
    }
  }

  #firstGoodHump() {
    const { likeness, first, last } = this;
    const humps = []; // the top of each stretch above zero, after the wave has turned negative once
    let lag = 1;
    while (lag <= last && likeness[lag] > 0) lag++;
    let top = 0;
    for (; lag <= last; lag++) {
      if (likeness[lag] <= 0) top = 0;
      else if (!top || likeness[lag] > likeness[top]) {
        if (top) humps.pop();
        top = lag;
        humps.push(lag);
      }
    }
    const inRange = humps.filter((h) => h >= first && h < last);
    if (!inRange.length) return null;
    const tops = inRange.map((h) => this.#top(h));
    const best = Math.max(...tops.map((t) => t.height));
    return tops.find((t) => t.height >= best * NEARLY_BEST);
  }

  // The true top lies between the samples, on the parabola through the three around it. Its height matters too: the
  // humps of a high note are so narrow that the samples miss their tops, some by more than others.
  #top(peak) {
    const [before, at, after] = [this.likeness[peak - 1], this.likeness[peak], this.likeness[peak + 1]];
    const bend = before - 2 * at + after;
    if (!bend) return { lag: peak, height: at };
    const shift = (before - after) / (2 * bend);
    return { lag: peak + shift, height: at - ((before - after) * shift) / 4 };
  }
}
