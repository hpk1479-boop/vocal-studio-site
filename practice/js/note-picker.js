// The window where a note is chosen: every note the range can have, on piano keys, one octave to a row. Its keys make no sound.
import { PIANO, midiToNoteName } from './notes.js';
import { layoutKeys, drawKeys } from './keyboard.js';

const OCTAVE = 12;
const MARGIN = 12; // at least this far from the edge of the window
const GAP = 10; // between the window and the field it belongs to

// too small to open beside the field: then it comes up from the bottom edge
const SMALL = '(max-width: 559px), (max-height: 519px)';

// [{ from, to }], low to high, each from one C to the next, so that all are equally long. The C between two rows is in both.
export function octaveRows({ lowest, highest }) {
  const rows = [];
  for (let from = lowest; from < highest; from += OCTAVE) rows.push({ from, to: from + OCTAVE });
  return rows;
}

// Where a box goes: under the field, above it where there is more room, and always whole inside the window.
export function placeBeside(field, box, space) {
  const inside = (at, size, room) => Math.max(MARGIN, Math.min(at, room - MARGIN - size));
  const below = field.bottom + GAP;
  const above = field.top - GAP - box.height;
  const top = below + box.height > space.height - MARGIN && above >= MARGIN ? above : below;
  return { left: inside(field.left, box.width, space.width), top: inside(top, box.height, space.height) };
}

function noteName(midi) {
  return Object.assign(document.createElement('span'), { className: 'pick-name', textContent: midiToNoteName(midi) });
}

export class NotePicker {
  constructor(dialog) {
    this.dialog = dialog;
    this.small = window.matchMedia(SMALL);
    this.keys = new Map(); // midi -> the key that lights up for it: of the two keys of a C, the one that begins a row
    this.onPick = null;
    this.#build();
    this.#bind();
  }

  // note: the one chosen now. scaleName: the scale it is for, where that is not plain. onPick(midi) runs when a key is pressed.
  open({ title, scaleName = '', note, field, onPick }) {
    this.onPick = onPick;
    this.title.replaceChildren(title, Object.assign(document.createElement('small'), { textContent: scaleName }));
    for (const [midi, key] of this.keys) {
      key.setAttribute('aria-checked', String(midi === note));
      key.tabIndex = midi === note ? 0 : -1;
    }
    this.dialog.classList.toggle('sheet', this.small.matches);
    this.dialog.showModal();
    this.keys.get(note).focus(); // by itself the browser would take the first key
    this.#place(field);
  }

  #place(field) {
    const box = this.dialog.getBoundingClientRect();
    const { left, top } = placeBeside(field.getBoundingClientRect(), box, { width: window.innerWidth, height: window.innerHeight });
    this.dialog.style.setProperty('--left', `${left}px`);
    this.dialog.style.setProperty('--top', `${top}px`);
  }

  #build() {
    this.title = this.dialog.querySelector('.picker-title');
    this.dialog.querySelector('.picker-rows').append(...octaveRows(PIANO).map(({ from, to }) => {
      const row = document.createElement('div');
      row.className = 'picker-row';
      const name = document.createElement('span');
      name.className = 'picker-octave';
      name.textContent = `${midiToNoteName(from)} – ${midiToNoteName(to)}`;
      const piano = document.createElement('div');
      piano.className = 'picker-keys';
      for (const [midi, key] of drawKeys(piano, layoutKeys(from, to))) {
        key.setAttribute('role', 'radio');
        key.setAttribute('aria-checked', 'false');
        key.setAttribute('aria-label', midiToNoteName(midi));
        key.append(noteName(midi));
        this.keys.set(midi, key);
      }
      row.append(name, piano);
      return row;
    }));
  }

  #bind() {
    const { dialog } = this;
    dialog.addEventListener('click', (e) => {
      const key = e.target.closest('.key');
      if (key) this.#pick(key);
      else if (e.target === dialog) dialog.close(); // outside of it: what is inside is never the dialog itself
    });
    dialog.addEventListener('keydown', (e) => this.#key(e));
    window.addEventListener('resize', () => {
      if (!this.small.matches || !dialog.classList.contains('sheet')) dialog.close(); // the field is somewhere else now
    });
  }

  #pick(key) {
    this.dialog.close();
    this.onPick(Number(key.dataset.midi));
  }

  #key(e) {
    const key = e.target.closest('.key');
    if (!key) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.#pick(key);
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -OCTAVE, ArrowDown: OCTAVE }[e.key];
    if (!step) return;
    e.preventDefault();
    this.keys.get(Number(key.dataset.midi) + step)?.focus();
  }
}
