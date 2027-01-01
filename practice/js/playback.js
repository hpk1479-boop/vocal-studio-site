// Plays a recording from any place, and knows what is being heard right now.
import { useSoundFor, speakerDelay } from './audio-session.js';

const FADE = 0.008; // seconds
const PART = 1; // seconds of sound handed over at a time: a long recording starts at once and is never copied whole
const AHEAD = 3; // seconds that are always handed over before they are needed
const TICK = 300; // ms

export class Playback {
  #run = null;

  // Must be called inside a press. onEnd(): it has played to the end. onLost(): something else took the speaker.
  start(take, from, { onEnd, onLost }) {
    this.stop();
    useSoundFor('playback');
    const run = new Run(take, from, {
      onEnd: () => { if (this.#run === run) onEnd(); },
      onLost: () => { if (this.#run === run) onLost(); },
    });
    this.#run = run;
  }

  // where in the recording the listener is
  get position() { return this.#run.position; }

  stop() {
    if (!this.#run) return;
    this.#run.close();
    this.#run = null;
    useSoundFor('auto');
  }
}

// one press of play
class Run {
  constructor(take, from, { onEnd, onLost }) {
    const { tape } = take;
    this.tape = tape;
    this.onEnd = onEnd;
    this.ctx = new AudioContext({ sampleRate: tape.rate }); // the same clock as the tape: the parts join without a seam
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    this.from = Math.max(Math.round(from * tape.rate), tape.from); // samples, as all places here
    this.next = this.from;
    this.startedAt = Math.ceil(this.ctx.currentTime * tape.rate);
    let wasRunning = this.ctx.state === 'running';
    this.ctx.addEventListener('statechange', () => {
      if (this.ctx.state === 'running') wasRunning = true;
      else if (wasRunning) onLost();
    });
    this.ctx.resume().catch(() => {});
    this.timer = setInterval(() => this.#fill(), TICK);
    this.#fill();
  }

  get position() {
    const { rate } = this.tape;
    return this.from / rate + Math.max(this.ctx.currentTime - this.startedAt / rate - speakerDelay(this.ctx), 0);
  }

  #fill() {
    const { tape, ctx } = this;
    const needed = this.from + ctx.currentTime * tape.rate - this.startedAt + AHEAD * tape.rate;
    while (this.next < tape.to && this.next < needed) {
      const sound = new Float32Array(Math.min(PART * tape.rate, tape.to - this.next));
      const buffer = ctx.createBuffer(1, sound.length, tape.rate);
      buffer.copyToChannel(tape.read(this.next, sound), 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.gain);
      source.start((this.startedAt + this.next - this.from) / tape.rate);
      this.next += sound.length;
      if (this.next < tape.to) continue;
      clearInterval(this.timer);
      // the end is still on its way to a wireless speaker
      source.addEventListener('ended', () => setTimeout(this.onEnd, speakerDelay(ctx) * 1000));
    }
  }

  close() {
    clearInterval(this.timer);
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, FADE / 3);
    setTimeout(() => this.ctx.close().catch(() => {}), FADE * 4000);
  }
}
