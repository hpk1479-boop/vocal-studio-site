// What the player has chosen, and where it starts: the one home of these values. The page shows whatever this says.
import { ScaleRanges } from './ranges.js';
import { loadSaved, save } from './storage.js';

export const MAX_VOLUME = 150; // percent; above 100 is boosted
const VOLUME_KEY = 'vocal-scale-volume';

const isVolume = (v) => Number.isFinite(v) && v >= 0 && v <= MAX_VOLUME;

export class Setup {
  scaleId = 'onehalf';
  direction = 'auto';
  notesPerSecond = 3;
  low = 0; // the range comes with the scale
  high = 0;
  #volume;

  constructor(ranges = new ScaleRanges(), savedVolume = loadSaved(VOLUME_KEY)) {
    this.ranges = ranges;
    this.#volume = isVolume(savedVolume) ? savedVolume : 100;
    this.useDefaultRange();
  }

  useDefaultRange() { Object.assign(this, this.ranges.get(this.scaleId)); }

  chooseScale(id) {
    this.scaleId = id;
    this.useDefaultRange();
  }

  get volume() { return this.#volume; }

  set volume(percent) {
    this.#volume = percent;
    save(VOLUME_KEY, percent);
  }
}
