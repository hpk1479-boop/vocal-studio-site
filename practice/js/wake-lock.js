// Keeps the screen on while something runs. Browsers drop the lock whenever the page is hidden, so it is taken again
// when the page comes back. Where the browser cannot do it, nothing happens.
export class WakeLock {
  constructor({ nav = navigator, doc = document } = {}) {
    this.nav = nav;
    this.wanted = false;
    this.lock = null;
    doc.addEventListener('visibilitychange', () => {
      if (this.wanted && doc.visibilityState === 'visible') this.#take();
    });
  }

  hold() {
    this.wanted = true;
    this.#take();
  }

  release() {
    this.wanted = false;
    this.lock?.release().catch(() => {});
    this.lock = null;
  }

  async #take() {
    if (this.lock || !('wakeLock' in this.nav)) return;
    try {
      const lock = await this.nav.wakeLock.request('screen');
      if (!this.wanted || this.lock) {
        lock.release().catch(() => {});
        return;
      }
      this.lock = lock;
      lock.addEventListener('release', () => {
        if (this.lock === lock) this.lock = null;
      });
    } catch {
      /* not now: the page is hidden, or the battery is low */
    }
  }
}
