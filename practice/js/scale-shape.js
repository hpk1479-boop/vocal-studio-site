import { SCALES, SCALE_ORDER, scaleSpan } from './scales.js';

const SVG = 'http://www.w3.org/2000/svg';
const MARK = 4; // height of one note mark

// All shapes are drawn to the same measure, so a longer or higher scale also looks longer or higher.
const MOST_NOTES = Math.max(...SCALE_ORDER.map((id) => SCALES[id].offsets.length));
const WIDEST_SPAN = Math.max(...SCALE_ORDER.map(scaleSpan));

// One mark per note, left to right in the order they are played, higher notes higher up. In a 100 x 46 box.
export function shapeMarks(scaleId) {
  const step = 100 / MOST_NOTES;
  return SCALES[scaleId].offsets.map((offset, i) => ({
    x: i * step,
    y: (1 - offset / WIDEST_SPAN) * (46 - MARK),
    width: step - 1,
    height: MARK,
  }));
}

export function drawShape(scaleId) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 46');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const mark of shapeMarks(scaleId)) {
    const rect = document.createElementNS(SVG, 'rect');
    for (const [name, value] of Object.entries(mark)) rect.setAttribute(name, value.toFixed(2));
    svg.appendChild(rect);
  }
  return svg;
}
