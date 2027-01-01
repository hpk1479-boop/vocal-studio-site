// The time, the three buttons of the recorder, and what can be done with a recording. Which faces the buttons have is for the recorder to say.

// 5.94 -> '00:05.9', split where the meaningful digits begin
export function splitTime(seconds) {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const two = (n) => String(n).padStart(2, '0');
  const text = `${two(Math.floor(tenths / 600))}:${two(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
  const start = Math.min(text.search(/[1-9]/) + 1 || Infinity, text.length - 2) - 1;
  return { zeros: text.slice(0, start), digits: text.slice(start) };
}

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
    this.rec.hidden = faces.record?.icon !== 'pause';
  }

  // labels: { save, share }, null: not there now
  showKeepers(labels) {
    for (const button of this.keepers) {
      const label = labels[button.dataset.keep];
      button.hidden = !label;
      if (label) setText(button, label);
    }
  }

  // total: the length of the recording, or null while it is still growing
  showTime(seconds, total) {
    const { zeros, digits } = splitTime(seconds);
    setText(this.zeros, zeros);
    setText(this.digits, digits);
    setText(this.total, total === null ? '' : ` / ${Object.values(splitTime(total)).join('')}`);
  }
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
