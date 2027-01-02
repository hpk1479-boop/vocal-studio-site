// A button that shows the chosen note and opens the window where another is chosen, see note-picker.js.
import { midiToNoteName } from './notes.js';

const NONE = '–';

export class NoteField {
  #note = null;

  // title, scaleName: what the note is for, as in NotePicker.open. onChange(midi) runs when the player chose another note.
  constructor(button, { picker, title, scaleName = '', onChange }) {
    this.button = button;
    this.label = `${scaleName} ${title}`.trim();
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => picker.open({
      title,
      scaleName,
      note: this.#note,
      field: button.closest('.field') ?? button, // with its name, where that is beside it
      onPick: (midi) => {
        if (midi === this.#note) return;
        this.note = midi;
        onChange(midi);
      },
    }));
    this.note = null;
  }

  get note() { return this.#note; }

  // null: there is none to choose
  set note(midi) {
    this.#note = midi;
    const name = midi === null ? NONE : midiToNoteName(midi);
    this.button.textContent = name;
    this.button.setAttribute('aria-label', `${this.label} ${name}`);
    this.button.disabled = midi === null;
  }
}
