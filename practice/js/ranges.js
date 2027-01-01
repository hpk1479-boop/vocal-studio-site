import { SCALE_ORDER } from './scales.js';
import { midiToNoteName, noteNameToMidi } from './notes.js';
import { rangeFits } from './sequence.js';
import { loadSaved, save } from './storage.js';

export const MIN_NOTE = 36; // C2
export const MAX_NOTE = 84; // C6

// The range each scale starts with until the player saves another one in the settings window.
const BUILT_IN = {
  five: ['G3', 'D#5'],
  nine: ['G3', 'D#5'],
  onehalf: ['G2', 'D#5'],
  repeat: ['G3', 'D#5'],
  leap: ['A3', 'D#5'],
  reverse: ['A3', 'D#5'],
};

const STORAGE_KEY = 'vocal-scale-ranges';

const isNote = (m) => Number.isInteger(m) && m >= MIN_NOTE && m <= MAX_NOTE;

function isUsable(scaleId, range) {
  return Boolean(range) && isNote(range.low) && isNote(range.high) && rangeFits({ scaleId, low: range.low, high: range.high });
}

// The default range of every scale: the player's own where one is saved, the built-in one otherwise.
export class ScaleRanges {
  constructor(saved = loadSaved(STORAGE_KEY)) {
    this.own = {};
    for (const id of SCALE_ORDER) {
      if (isUsable(id, saved?.[id])) this.own[id] = { low: saved[id].low, high: saved[id].high };
    }
  }

  builtIn(scaleId) {
    const [low, high] = BUILT_IN[scaleId].map(noteNameToMidi);
    return { low, high };
  }

  get(scaleId) {
    return { ...(this.own[scaleId] ?? this.builtIn(scaleId)) };
  }

  // ranges: { [scaleId]: { low, high } }. One that equals the built-in range is not kept as the player's own.
  // Returns the ids of the scales whose default range is now different.
  replace(ranges) {
    const changed = Object.keys(ranges).filter((id) => {
      const before = this.get(id);
      return before.low !== ranges[id].low || before.high !== ranges[id].high;
    });
    this.own = {};
    for (const [id, { low, high }] of Object.entries(ranges)) {
      const builtIn = this.builtIn(id);
      if (low !== builtIn.low || high !== builtIn.high) this.own[id] = { low, high };
    }
    save(STORAGE_KEY, this.own);
    return changed;
  }
}

// Fill a <select> with every note that can be chosen.
export function fillNoteSelect(select) {
  for (let m = MIN_NOTE; m <= MAX_NOTE; m++) {
    const o = document.createElement('option');
    o.value = String(m);
    o.textContent = midiToNoteName(m);
    select.appendChild(o);
  }
}
