// The thin upright line at the moment that is heard: it runs through the chart and on through the wave under it.

// the nearest whole pixel of the screen: a thin line between two of them would be blurred
export const crisp = (value, ratio) => Math.round(value * ratio) / ratio;

export function drawNow(ctx, { view, ratio, colour, top, bottom }) {
  ctx.fillStyle = colour;
  ctx.fillRect(crisp(view.nowX, ratio), top, 1, bottom - top);
}
