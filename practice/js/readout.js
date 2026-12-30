const IDLE = '대기 중';

// Next to the play button: the big start note, the highest note the scale reaches from there, and the line that says
// what the tool is doing.
export class Readout {
  constructor({ note, top, status, scale }) {
    this.noteEl = note;
    this.topEl = top;
    this.statusEl = status;
    this.scaleEl = scale;
    this.say('');
  }

  // one round of the scale: where it starts and how high it goes
  showRound({ start, top, scale }) {
    this.noteEl.textContent = start;
    this.topEl.textContent = top;
    this.scaleEl.textContent = scale;
  }

  // Nothing to say: the line says the tool is waiting.
  say(text, kind = '') {
    this.text = text;
    this.statusEl.textContent = text || IDLE;
    if (kind) this.statusEl.dataset.kind = kind;
    else delete this.statusEl.dataset.kind;
  }
}
