// Plays a recording from any place, and knows what is being heard right now.
import { useSoundFor } from './audio-session.js';

const FADE = 0.008; // seconds

export class Playback {
  #ctx = null;
  #gain = null;
  #from = 0;
  #startedAt = 0;

  // Must be called inside a press. onEnd(): it has played to the end. onLost(): something else took the speaker.
  start(take, from, { onEnd, onLost }) {
    useSoundFor('playback');
    const ctx = new AudioContext();
    const source = ctx.createBufferSource();
    source.buffer = take.tape.toBuffer(ctx);
    this.#gain = ctx.createGain();
    source.connect(this.#gain).connect(ctx.destination);
    this.#ctx = ctx;
    this.#from = from;
    this.#startedAt = ctx.currentTime;
    source.start(0, Math.max(from - take.start, 0));
    source.addEventListener('ended', () => {
      if (this.#ctx === ctx) onEnd();
    });
    let running = false;
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running') running = true;
      else if (running && this.#ctx === ctx) onLost();
    });
    ctx.resume().catch(() => {});
  }

  // where in the recording the listener is; the speaker is a little behind the computer, a wireless one quite a bit
  get position() {
    const late = this.#ctx.outputLatency || this.#ctx.baseLatency || 0;
    return this.#from + Math.max(this.#ctx.currentTime - this.#startedAt - late, 0);
  }

  stop() {
    const ctx = this.#ctx;
    if (!ctx) return;
    this.#ctx = null;
    this.#gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 3);
    setTimeout(() => ctx.close().catch(() => {}), FADE * 4000);
    useSoundFor('auto');
  }
}
