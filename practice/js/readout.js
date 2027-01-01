const IDLE = '대기 중';
const KEY_ONLY = '건반을 누르면 그 음만 나와요.';

// Next to the play button: the big start note, the highest note the scale reaches from there, and the line that says
// what the tool is doing.
export class Readout {
  constructor({ note, top, topLine, status, scale }) {
    this.noteEl = note;
    this.topEl = top;
    this.topLine = topLine;
    this.statusEl = status;
    this.scaleEl = scale;
    this.say('');
  }

  // one round of the scale: where it starts and how high it goes
  showRound({ start, top, scale }) {
    this.#show(start, top, scale);
  }

  // no scale is chosen: the key pressed last, if any
  showKey(note = '') {
    this.#show(note, '', KEY_ONLY);
  }

  #show(note, top, line) {
    this.noteEl.textContent = note;
    this.topEl.textContent = top;
    this.topLine.hidden = !top;
    this.scaleEl.textContent = line;
  }

  // Nothing to say: the line says the tool is waiting.
  say(text, kind = '') {
    this.statusEl.textContent = text || IDLE;
    if (kind) this.statusEl.dataset.kind = kind;
    else delete this.statusEl.dataset.kind;
  }
}
