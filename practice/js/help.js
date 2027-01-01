// Fills in what the help text says about the scales and the recorder, so that it always says what they do.
import { SCALES, SCALE_ORDER } from './scales.js';
import { KEPT_MINUTES } from './take.js';

export function fillHelp({ scales, minutes }) {
  scales.append(...SCALE_ORDER.map((id) => {
    const row = document.createElement('li');
    row.append(Object.assign(document.createElement('strong'), { textContent: SCALES[id].label }), ` ${SCALES[id].sung}`);
    return row;
  }));
  minutes.textContent = `${KEPT_MINUTES}분`;
}
