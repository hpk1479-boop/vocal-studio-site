// Where a run of the scale goes: which round is first and which one comes after it. The recital plays whatever route it
// is given and does not ask which one it is.
import { scaleSpan } from './scales.js';
import { KEYBOARD } from './notes.js';
import { firstRoot, nextRoot, placeInRun } from './sequence.js';

// The play button: by semitones through the range, from one end or from a pressed key.
export class Run {
  edge = 'range'; // what a start note can be outside of
  returns = true; // afterwards the page shows again where the next run starts

  constructor(root) {
    this.root = root;
  }

  first(setup) { return firstRoot({ ...setup, fromRoot: this.root }); }

  next(setup, round) { return nextRoot({ ...setup, ...round }); }

  // the same with another start note, and with another scale
  from(root) { return new Run(root); }
  again() { return new Run(); }

  // { index, total } going one way; auto never ends, so it is 'up' or 'down'
  progress(setup, root, before) {
    return placeInRun(setup, root) ?? (before !== null && root < before ? 'down' : 'up');
  }
}

// A key of the piano: the scale once from there. The range is for runs, so it does not matter here, only whether
// there are keys enough.
export class Once {
  edge = 'keyboard';
  returns = false; // the next key is likely to be near

  constructor(root) {
    this.root = root;
  }

  first({ scaleId }) {
    return this.root + scaleSpan(scaleId) <= KEYBOARD.highest ? { root: this.root, travel: 'up' } : null;
  }

  next() { return null; }

  from(root) { return new Once(root); }
  again() { return this; }

  progress() { return 'once'; }
}
