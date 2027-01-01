// Time as text.
export const two = (n) => String(n).padStart(2, '0');

// 5.94 -> '00:05.9'
export function clockText(seconds) {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  return `${two(Math.floor(tenths / 600))}:${two(Math.floor(tenths / 10) % 60)}.${tenths % 10}`;
}

// the same, split where the meaningful digits begin
export function splitTime(seconds) {
  const text = clockText(seconds);
  const start = Math.min(text.search(/[1-9]/) + 1 || Infinity, text.length - 2) - 1;
  return { zeros: text.slice(0, start), digits: text.slice(start) };
}
