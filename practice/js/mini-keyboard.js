import { KEYS, WHITE_COUNT, drawKeys } from './keyboard.js';
import { midiToNoteName } from './scales.js';

const OCTAVE = 7; // white keys

const WHITE_KEYS = KEYS.filter((k) => !k.isBlack);

// The small keyboard under the big one. It shows all the keys at once, with a frame around the part the big keyboard
// shows; dragging the frame slides the big keyboard.
export class MiniKeyboard {
  constructor(container, keyboard) {
    this.container = container;
    this.keyboard = keyboard;
    this.grab = null; // while dragging: how far into the frame it was taken hold of, in white keys
    this.#build();
    this.#bindDrag();
    this.#bindKeys();
    keyboard.onMove = (view) => this.#show(view);
    this.#show(keyboard);
  }

  get dragging() {
    return this.grab !== null;
  }

  #build() {
    const keys = document.createElement('div');
    keys.className = 'mini-keys';
    drawKeys(keys, KEYS);
    this.frame = document.createElement('div');
    this.frame.className = 'mini-frame';
    this.container.replaceChildren(keys, this.frame);
  }

  #show({ left, visible, glide = false }) {
    const c = this.container;
    this.frame.classList.toggle('glide', glide);
    this.frame.style.left = `${(left / WHITE_COUNT) * 100}%`;
    this.frame.style.width = `${(visible / WHITE_COUNT) * 100}%`;
    const first = WHITE_KEYS[Math.round(left)];
    const last = WHITE_KEYS[Math.min(Math.round(left) + visible, WHITE_COUNT) - 1];
    c.setAttribute('aria-valuemax', String(WHITE_COUNT - visible));
    c.setAttribute('aria-valuenow', String(Math.round(left)));
    c.setAttribute('aria-valuetext', `${midiToNoteName(first.midi)}부터 ${midiToNoteName(last.midi)}까지`);
  }

  // both are measured on the screen, so this holds when the page is shrunk by js/fit.js (offsetX would not)
  #placeOf(e) {
    const box = this.container.getBoundingClientRect();
    return ((e.clientX - box.left) / box.width) * WHITE_COUNT;
  }

  #bindDrag() {
    const c = this.container;
    c.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.dragging) return;
      const { left, visible } = this.keyboard;
      const place = this.#placeOf(e);
      if (place < left || place > left + visible) this.keyboard.moveTo(place - visible / 2, { glide: true });
      this.grab = place - this.keyboard.left;
      this.pointerId = e.pointerId;
      c.setPointerCapture(e.pointerId);
      c.classList.add('dragging');
    });
    c.addEventListener('pointermove', (e) => {
      if (this.dragging && e.pointerId === this.pointerId) this.keyboard.moveTo(this.#placeOf(e) - this.grab);
    });
    const end = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.grab = null;
      this.pointerId = null;
      c.classList.remove('dragging');
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('lostpointercapture', end);
  }

  #bindKeys() {
    this.container.addEventListener('keydown', (e) => {
      const { left } = this.keyboard;
      const to = {
        ArrowLeft: left - 1,
        ArrowRight: left + 1,
        PageDown: left - OCTAVE,
        PageUp: left + OCTAVE,
        Home: 0,
        End: WHITE_COUNT,
      }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      this.keyboard.moveTo(to, { glide: true });
    });
  }
}
