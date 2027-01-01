// The time, the three buttons of the recorder, and what can be done with a recording. Which faces the buttons have is
// for the recorder to say.
import { clockText, splitTime } from './clock.js';
import { setText } from './dom.js';

export class Transport {
  // onKeep('save' or 'share')
  constructor(root, { onPress, onKeep }) {
    this.buttons = [...root.querySelectorAll('[data-press]')];
    for (const button of this.buttons) button.addEventListener('click', () => onPress(button.dataset.press));
    this.keepers = [...root.querySelectorAll('[data-keep]')];
    for (const button of this.keepers) button.addEventListener('click', () => onKeep(button.dataset.keep));
    const part = (name) => root.querySelector(`.time-${name}`);
    this.rec = part('rec');
    this.zeros = part('zeros');
    this.digits = part('digits');
    this.total = part('total');
  }

  // faces: { play, record, stop }, each { icon, label } or null when it cannot be pressed
  showButtons(faces) {
    for (const button of this.buttons) {
      const face = faces[button.dataset.press];
      button.disabled = !face;
      if (face) {
        button.dataset.icon = face.icon;
        button.setAttribute('aria-label', face.label);
      }
    }
  }

  // the red point beside the time
  showRecording(on) { this.rec.hidden = !on; }

  // labels: { save, share }, null: not there now
  showKeepers(labels) {
    for (const button of this.keepers) {
      const label = labels[button.dataset.keep];
      button.hidden = !label;
      if (label) setText(button, label);
    }
  }

  // total: the length of the recording, or null while it is still growing
  showTime({ time, total }) {
    const { zeros, digits } = splitTime(time);
    setText(this.zeros, zeros);
    setText(this.digits, digits);
    setText(this.total, total === null ? '' : ` / ${clockText(total)}`);
  }
}
