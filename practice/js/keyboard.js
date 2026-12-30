import { midiToNoteName } from './scales.js';

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
const FIRST_KEY = 36; // C2: the lowest sample
const LAST_KEY = 95; // B6: the piano samples end at C6, so keys further up would sound thin

// Places on the keyboard are counted in white keys from its left end: 0 is C2, 7 is C3, 7.5 is the middle of C3.

// The stretch of keyboard that the notes lo..hi take up.
export function keySpan(lo, hi) {
  const first = KEYS[lo - FIRST_KEY];
  const last = KEYS[hi - FIRST_KEY];
  return { start: first.pos, end: last.pos + last.width };
}

// Where to put a view of `visible` white keys so the stretch sits in its middle, without running off either end.
export function centredOn({ start, end }, visible) {
  return clampView((start + end - visible) / 2, visible);
}

export function clampView(left, visible) {
  return Math.min(Math.max(left, 0), Math.max(WHITE_COUNT - visible, 0));
}

export function isInView({ start, end }, left, visible) {
  const slack = 0.01; // rounding
  return start >= left - slack && end <= left + visible + slack;
}

export function layoutKeys(from, to) {
  const keys = [];
  let whiteIndex = 0;
  for (let midi = from; midi <= to; midi++) {
    if (BLACK_PITCH_CLASSES.has(midi % 12)) {
      keys.push({ midi, isBlack: true, pos: whiteIndex - 0.3, width: 0.6 });
    } else {
      keys.push({ midi, isBlack: false, pos: whiteIndex, width: 1 });
      whiteIndex += 1;
    }
  }
  return keys;
}

export const KEYS = layoutKeys(FIRST_KEY, LAST_KEY);
export const WHITE_COUNT = KEYS.filter((k) => !k.isBlack).length;

// Draws the keys into a positioned flex row and returns them by midi number. How they look is in css/brand.css.
// labelOf(midi), if given, makes the label for a white key.
export function drawKeys(row, keys, labelOf = null) {
  const whites = keys.filter((k) => !k.isBlack).length;
  const elements = new Map();
  for (const key of keys) {
    const el = document.createElement('div');
    el.className = key.isBlack ? 'key black' : 'key white';
    el.dataset.midi = String(key.midi);
    if (key.isBlack) {
      el.style.left = `${(key.pos / whites) * 100}%`;
      el.style.width = `${(key.width / whites) * 100}%`;
    } else if (labelOf) {
      el.appendChild(labelOf(key.midi));
    }
    row.appendChild(el);
    elements.set(key.midi, el);
  }
  return elements;
}

function noteLabel(midi) {
  const label = document.createElement('span');
  label.className = midi % 12 === 0 ? 'key-label key-label-c' : 'key-label';
  label.textContent = midiToNoteName(midi);
  return label;
}

// The whole keyboard on a strip that slides sideways behind the frame. How many white keys the frame shows comes from
// the style sheet (--visible), since that depends on the width of the page.
export class Keyboard {
  constructor(container) {
    this.container = container;
    this.pointers = new Map(); // pointerId -> midi
    this.left = 0; // white keys hidden to the left of the frame
    this.visible = this.#readVisible();
    this.span = null; // the stretch the scale is using now
    this.onMove = null; // onMove({ left, visible, glide }) runs whenever the view changes
    this.#build();
    new ResizeObserver(() => this.#resized()).observe(container);
  }

  #readVisible() {
    return Number(getComputedStyle(this.container).getPropertyValue('--visible'));
  }

  #resized() {
    const visible = this.#readVisible();
    if (visible === this.visible) return;
    this.visible = visible;
    if (this.span) this.follow(this.span);
    this.moveTo(this.left);
  }

  #build() {
    this.strip = document.createElement('div');
    this.strip.className = 'strip';
    this.strip.style.setProperty('--total', WHITE_COUNT);
    this.elements = drawKeys(this.strip, KEYS, noteLabel);
    this.container.replaceChildren(this.strip);
  }

  // Slide so that `left` white keys are hidden on the left. glide: ease there instead of jumping (not while dragging).
  moveTo(left, { glide = false } = {}) {
    this.left = clampView(left, this.visible);
    this.strip.classList.toggle('glide', glide);
    this.strip.style.transform = `translateX(${(-this.left / WHITE_COUNT) * 100}%)`;
    this.onMove?.({ left: this.left, visible: this.visible, glide });
  }

  // Put the stretch in the middle. The first time, when the page opens, it is simply there.
  centre(span) {
    const glide = this.span !== null;
    this.span = span;
    this.moveTo(centredOn(span, this.visible), { glide });
  }

  // Stay where the player left the view for as long as the stretch is in it.
  follow(span) {
    if (isInView(span, this.left, this.visible)) this.span = span;
    else this.centre(span);
  }

  // Make the keys playable. onDown(midi, pointerId) / onUp(midi, pointerId) work with mouse, touch and pen.
  bindPress({ onDown, onUp }) {
    const c = this.container;
    c.addEventListener('pointerdown', (e) => {
      const keyEl = e.target.closest?.('.key');
      if (!keyEl || e.button > 0) return;
      e.preventDefault();
      const midi = Number(keyEl.dataset.midi);
      this.pointers.set(e.pointerId, midi);
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer may already be gone */
      }
      onDown(midi, e.pointerId);
    });
    const end = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const midi = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      onUp(midi, e.pointerId);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('lostpointercapture', end);
  }

  setPressed(midi, on) {
    this.elements.get(midi)?.classList.toggle('pressed', on);
  }

  setActive(midi, on) {
    this.elements.get(midi)?.classList.toggle('active', on);
  }

  clearActive() {
    for (const el of this.elements.values()) el.classList.remove('active');
  }
}
