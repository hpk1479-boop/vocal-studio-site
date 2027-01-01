// The colours and the typeface of the chart and the wave, as the style sheet has them at this element.
export function stageColours(element) {
  const style = getComputedStyle(element);
  const colour = (name) => style.getPropertyValue(name).trim();
  return {
    ground: colour('--stage'),
    label: colour('--stage-label'),
    soft: colour('--on-navy-soft'),
    sound: colour('--sound'),
    off: colour('--off'),
    navy: colour('--navy'),
    yellow: colour('--yellow'),
    font: style.fontFamily,
  };
}
