// What the chart, the wave and the film take from the page: the colours and the typeface, as the style sheet has them at
// the stage, and the studio's name as it stands at the top.
export function pageLook({ stage, logo }) {
  const style = getComputedStyle(stage);
  const colour = (name) => style.getPropertyValue(name).trim();
  return {
    ground: colour('--stage'),
    label: colour('--stage-label'),
    line: colour('--stage-line'),
    now: colour('--stage-now'),
    soft: colour('--on-navy-soft'),
    sound: colour('--sound'),
    off: colour('--off'),
    navy: colour('--navy'),
    yellow: colour('--yellow'),
    font: style.fontFamily,
    name: partsOf(logo),
  };
}

// -> [{ text, colour }]
function partsOf(logo) {
  return [...logo.childNodes].map((node) => ({
    text: node.textContent,
    colour: getComputedStyle(node.nodeType === Node.TEXT_NODE ? logo : node).color,
  }));
}
