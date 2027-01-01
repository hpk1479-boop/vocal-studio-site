// Pulls something sideways with a finger or the mouse. A press that hardly moves is not a pull, and a second finger
// does not count. onPull(pixels) runs for every bit of the way, to the right is more.
const SLOP = 6; // pixels

export function bindPull(element, onPull) {
  let pointer = null; // { id, x, pulls }
  element.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || pointer) return;
    pointer = { id: e.pointerId, x: e.clientX, pulls: false };
    element.setPointerCapture(e.pointerId);
  });
  element.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer?.id) return;
    const by = e.clientX - pointer.x;
    if (!by || (!pointer.pulls && Math.abs(by) < SLOP)) return;
    if (pointer.pulls) onPull(by);
    pointer.pulls = true; // the first few pixels are left out, so nothing jumps
    pointer.x = e.clientX;
  });
  const end = (e) => {
    if (e.pointerId === pointer?.id) pointer = null;
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) element.addEventListener(type, end);
}
