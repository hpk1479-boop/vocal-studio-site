// The piano: gets its sounds ready, sounds keys, and rests when nobody plays. Nobody else touches its AudioContext.
import { PianoEngine } from './audio.js';
import { useSoundFor, speakerDelay } from './audio-session.js';

const NAP_AFTER = 30; // seconds of silence, then the sound device is let go: a running one drains a phone
const TAIL = 0.25; // seconds a cut sound needs to fade out
const STILL_WANTED = 0.4; // a key let go of longer ago than this is not sounded any more, see press()

// equal steps of the volume should sound equally different
const gainOf = (volume) => (volume / 100) ** 2;

export class Piano {
  #ctx = null;
  #engine = null;
  #sounds = null; // the loading of the samples, a promise
  #resting = true;
  #timer = null;
  #rests = 0; // counted, so that a key still waiting to sound knows it is too late
  #volume;

  // volume: percent. onLost(): something else took the speaker, a phone call for example.
  constructor({ volume = 100, onLost = () => {}, newContext = () => new AudioContext() } = {}) {
    this.#volume = volume;
    this.onLost = onLost;
    this.newContext = newContext;
  }

  // Loads the sounds ahead of the first key. Browsers keep the piano silent until wake().
  prepare() {
    this.#open();
    return this.#load();
  }

  // Must be called inside a press: that is when browsers allow sound. Resolves when keys can sound.
  async wake() {
    this.#open();
    this.#resting = false;
    useSoundFor('playback');
    this.#napLater();
    await Promise.all([this.#ctx.resume(), this.#load()]);
  }

  // Silence at once, and the sound device is free for something else.
  rest() {
    if (!this.#ctx) return;
    this.#rests++;
    this.#engine.stopAll();
    this.#resting = true;
    useSoundFor('auto');
    this.#sleepIn(TAIL);
  }

  // A key goes down. -> { up(): it is let go, sounded: resolves when it is heard, rejects when there are no sounds }
  // The piano may still be waking up. Then the key sounds as soon as it can, but only while somebody waits for it:
  // keys tapped meanwhile must not all come at once. On a touch screen the browser allows sound only when the finger
  // is lifted, so that is another moment to wake up.
  press(midi) {
    let upAt = null;
    let release = null;
    const rests = this.#rests;
    const sound = () => {
      if (rests !== this.#rests) return;
      if (upAt !== null && performance.now() - upAt > STILL_WANTED * 1000) return;
      release = this.#engine.noteHold(midi);
      if (upAt !== null) release();
    };
    const awake = this.wake();
    if (this.#isReady) sound();
    return {
      sounded: awake.then(() => { if (!release) sound(); }),
      up: () => {
        if (upAt !== null) return;
        upAt = performance.now();
        if (release) release();
        else this.wake().catch(() => {}); // reported by `sounded`
      },
    };
  }

  set volume(volume) {
    this.#volume = volume;
    this.#engine?.setVolume(gainOf(volume));
  }

  /* ---------- for the one who plays ahead of time ---------- */

  get now() { return this.#ctx.currentTime; }

  noteOn(midi, when, duration) {
    this.#napLater();
    this.#engine.noteOn(midi, when, duration);
  }

  stopAll() { this.#engine.stopAll(); }

  // milliseconds until what is played at `when` is heard
  msUntilHeard(when) { return Math.max(when - this.now + speakerDelay(this.#ctx), 0) * 1000; }

  /* ---------- */

  get #isReady() { return this.#ctx.state === 'running' && this.#engine.isLoaded; }

  #open() {
    if (this.#ctx) return;
    this.#ctx = this.newContext();
    this.#engine = new PianoEngine(this.#ctx);
    this.#engine.setVolume(gainOf(this.#volume));
    this.#ctx.addEventListener('statechange', () => {
      if (this.#ctx.state !== 'running' && !this.#resting) this.onLost();
    });
  }

  #load() {
    this.#sounds ??= this.#engine.load().catch((error) => {
      this.#sounds = null; // the next press tries again
      throw error;
    });
    return this.#sounds;
  }

  #napLater() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      if (this.#engine.isSounding) {
        this.#napLater();
        return;
      }
      this.#resting = true;
      useSoundFor('auto');
      this.#sleepIn(0);
    }, NAP_AFTER * 1000);
  }

  #sleepIn(seconds) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#ctx.suspend().catch(() => {}), seconds * 1000);
  }
}
