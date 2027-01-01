// Shrink the whole page when the window is too short for the controls, so the keyboard, the settings and
// the play/stop buttons all stay on screen. It never enlarges, and below a minimum size the page scrolls instead.
// Shrinking also gives the layout more room (it goes wide), so the height does not simply scale with the zoom:
// the right size is found by trying sizes and measuring.

export const MIN_FIT = 0.5;
const CLOSE_ENOUGH = 0.005;

// heightAt(scale): the visible height of what must stay on screen at that scale. Returns the largest scale in
// [min, 1] that fits windowHeight (or min if even that does not fit).
// Each measurement makes the browser lay the page out again, so it aims instead of halving blindly: a smaller page
// never gets a taller layout, so a size that fits tells the largest one that possibly could.
export function bestScale(heightAt, windowHeight, min = MIN_FIT) {
  if (!(windowHeight > 0)) return 1;
  const full = heightAt(1);
  if (full <= windowHeight) return 1;
  let lo = min; // the best size so far
  let hi = 1; // nothing above this fits
  let next = windowHeight / full;
  for (let i = 0; i < 8; i++) {
    const scale = Math.max(min, Math.floor(next * 1000) / 1000);
    const height = heightAt(scale);
    if (height <= windowHeight) {
      lo = scale;
      hi = Math.min(hi, (scale * windowHeight) / height);
      next = hi;
    } else {
      hi = scale;
      next = (lo + hi) / 2;
    }
    if (hi - lo < CLOSE_ENOUGH) break;
  }
  return lo;
}

export function bindFit(app, target) {
  const heightAt = (scale) => {
    if (scale >= 1) app.style.removeProperty('--fit');
    else app.style.setProperty('--fit', scale.toFixed(3));
    return target.getBoundingClientRect().bottom + window.scrollY + (parseFloat(getComputedStyle(app).paddingBottom) || 0) * scale;
  };
  const apply = () => {
    const scale = bestScale(heightAt, window.innerHeight);
    heightAt(scale);
  };
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(apply);
  };
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  new ResizeObserver(schedule).observe(target); // the typeface arrived, or a message took another line
  apply();
  return apply; // for when it must be right before the next picture
}
