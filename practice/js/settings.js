import { SCALES, SCALE_ORDER } from './scales.js';
import { rangeFits } from './sequence.js';
import { ENDS } from './ranges.js';
import { NoteField } from './note-field.js';

const MSG_ROW_TOO_NARROW = '음역이 너무 좁아요. 간격을 넓혀 주세요.';

// The window where the default range of each scale is changed. Nothing changes until 저장 is pressed.
export class SettingsDialog {
  // ranges: a ScaleRanges. picker: a NotePicker. onSaved(changedScaleIds) runs after new defaults are stored.
  constructor(dialog, { ranges, picker }, onSaved) {
    this.dialog = dialog;
    this.ranges = ranges;
    this.picker = picker;
    this.onSaved = onSaved;
    this.saveButton = dialog.querySelector('[data-settings="save"]');
    this.rows = new Map(SCALE_ORDER.map((id) => [id, this.#buildRow(id)]));
    dialog.querySelector('[data-settings="reset"]').addEventListener('click', () => this.#fill((id) => ranges.builtIn(id)));
    dialog.querySelector('[data-settings="cancel"]').addEventListener('click', () => dialog.close());
    dialog.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.#save();
    });
  }

  open() {
    this.#fill((id) => this.ranges.get(id));
    this.dialog.showModal();
  }

  #buildRow(id) {
    const { label } = SCALES[id];
    const row = document.createElement('div');
    row.className = 'range-row';
    const name = document.createElement('span');
    name.className = 'range-name';
    name.textContent = label;
    const fields = {};
    for (const [end, title] of Object.entries(ENDS)) {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'note-field' });
      fields[end] = new NoteField(button, { picker: this.picker, title, scaleName: label, onChange: () => this.#check() });
    }
    const warning = document.createElement('p');
    warning.className = 'range-warning';
    warning.setAttribute('role', 'status');
    row.append(name, fields.low.button, fields.high.button, warning);
    this.dialog.querySelector('.range-rows').appendChild(row);
    return { ...fields, warning };
  }

  #fill(rangeOf) {
    for (const [id, row] of this.rows) {
      const { low, high } = rangeOf(id);
      row.low.note = low;
      row.high.note = high;
    }
    this.#check();
  }

  #read(id) {
    const row = this.rows.get(id);
    return { low: row.low.note, high: row.high.note };
  }

  #check() {
    let allFit = true;
    for (const [id, row] of this.rows) {
      const fits = rangeFits({ scaleId: id, ...this.#read(id) });
      row.warning.textContent = fits ? '' : MSG_ROW_TOO_NARROW;
      if (!fits) allFit = false;
    }
    this.saveButton.disabled = !allFit;
  }

  #save() {
    const changed = this.ranges.replace(Object.fromEntries(SCALE_ORDER.map((id) => [id, this.#read(id)])));
    this.dialog.close();
    this.onSaved(changed);
  }
}
