import { PIANO, midiToNoteName } from './notes.js';

// every third key: C, D#, F#, A
export const SAMPLE_MIDIS = Array.from({ length: (PIANO.highest - PIANO.lowest) / 3 + 1 }, (_, i) => PIANO.lowest + 3 * i);

const MIN_HOLD = 0.35;
const NOTE_RELEASE = 0.35; // a scheduled note rings on this long after its slot, like a piano with a little pedal
const HOLD_RELEASE = 0.25; // the same for a key you let go of
const ENDING = 1.5; // the files are cut at 8 seconds; a key held that long fades out over this
const ATTACK_LEVEL = 0.03; // the note has begun when it passes this share of its own peak
const ATTACK_MARGIN = 0.001;
const REVERB_SECONDS = 1.5;
const REVERB_DECAY = 3;
const WET_LEVEL = 0.15;
const PRESENCE_DB = 4; // gentle lift above ~3 kHz so the attack of each key stays clear
const REVERB_PREDELAY = 0.03; // the hall answers a moment after the key, so the attack is not smeared
const REVERB_LOWCUT = 300; // keep low notes out of the reverb so it does not turn muddy

// A synthetic hall: stereo noise that fades out, softened so the tail is warm rather than hissy.
export function makeImpulseResponse(ctx, seconds = REVERB_SECONDS, decay = REVERB_DECAY) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      soft += 0.4 * ((Math.random() * 2 - 1) - soft); // one-pole low-pass
      data[i] = soft * (1 - i / length) ** decay;
    }
  }
  return ir;
}

// The sample files open with a few milliseconds of near silence, which would make every note late.
// Returns where the hammer strikes, in seconds, a hair early so the attack is not clipped.
export function attackStart(samples, sampleRate) {
  const length = Math.min(samples.length, Math.floor(sampleRate / 2));
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  let i = 0;
  while (i < length && Math.abs(samples[i]) <= peak * ATTACK_LEVEL) i++;
  return i < length ? Math.max(0, i / sampleRate - ATTACK_MARGIN) : 0;
}

// The end of a cut sample would click.
export function fadeEnding(samples, sampleRate) {
  const length = Math.min(samples.length, Math.floor(ENDING * sampleRate));
  const start = samples.length - length;
  for (let i = 0; i < length; i++) samples[start + i] *= 1 - (i + 1) / length;
}

export function sampleFileName(midi) {
  return `${midiToNoteName(midi).replace('#', 's')}.mp3`;
}

export function nearestSample(midi, sampleMidis) {
  let best = sampleMidis[0];
  for (const s of sampleMidis) {
    if (Math.abs(s - midi) < Math.abs(best - midi)) best = s;
  }
  return { sampleMidi: best, rate: 2 ** ((midi - best) / 12) };
}

export class PianoEngine {
  constructor(ctx, baseUrl = './assets/piano/') {
    this.ctx = ctx;
    this.baseUrl = baseUrl;
    this.buffers = new Map();
    this.attacks = new Map(); // sample midi -> seconds of near silence to skip
    this.active = new Set();
    this.impulse = makeImpulseResponse(ctx);
    this.volume = 1; // 1 = the level before the volume control existed; above 1 is boosted (the limiter keeps it clean)
    this.master = this.#newMaster();
  }

  setVolume(volume) {
    this.volume = volume;
    this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.02);
  }

  // master -> presence shelf -> limiter -> speakers (dry)
  // master -> pre-delay -> low cut -> reverb -> limiter -> speakers (wet)
  #newMaster() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = this.volume;
    const limiter = ctx.createDynamicsCompressor(); // catches peaks when the volume is turned up
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    limiter.connect(ctx.destination);
    const presence = ctx.createBiquadFilter();
    presence.type = 'highshelf';
    presence.frequency.value = 3000;
    presence.gain.value = PRESENCE_DB;
    const predelay = ctx.createDelay(0.1);
    predelay.delayTime.value = REVERB_PREDELAY;
    const lowcut = ctx.createBiquadFilter();
    lowcut.type = 'highpass';
    lowcut.frequency.value = REVERB_LOWCUT;
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse;
    const wet = ctx.createGain();
    wet.gain.value = WET_LEVEL;
    gain.connect(presence);
    presence.connect(limiter);
    gain.connect(predelay);
    predelay.connect(lowcut);
    lowcut.connect(reverb);
    reverb.connect(wet);
    wet.connect(limiter);
    this.chain = [presence, predelay, lowcut, reverb, wet, limiter];
    return gain;
  }

  get isLoaded() {
    return this.buffers.size === SAMPLE_MIDIS.length;
  }

  // is anything sounding, or about to?
  get isSounding() {
    return this.active.size > 0;
  }

  // After a failure only what is missing is loaded again.
  async load() {
    await Promise.all(
      SAMPLE_MIDIS.filter((midi) => !this.buffers.has(midi)).map(async (midi) => {
        const res = await fetch(this.baseUrl + sampleFileName(midi));
        if (!res.ok) throw new Error(`Failed to load ${sampleFileName(midi)} (${res.status})`);
        const data = await res.arrayBuffer();
        const buffer = await this.ctx.decodeAudioData(data);
        for (let ch = 0; ch < buffer.numberOfChannels; ch++) fadeEnding(buffer.getChannelData(ch), buffer.sampleRate);
        this.attacks.set(midi, attackStart(buffer.getChannelData(0), buffer.sampleRate));
        this.buffers.set(midi, buffer);
      }),
    );
  }

  // Strike a note at `when` and let it ring; null while its sample is not loaded.
  #strike(midi, when) {
    const { sampleMidi, rate } = nearestSample(midi, SAMPLE_MIDIS);
    const buffer = this.buffers.get(sampleMidi);
    if (!buffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1, when);
    src.connect(gain);
    gain.connect(this.master);
    src.start(when, this.attacks.get(sampleMidi) ?? 0);
    this.active.add(src);
    src.onended = () => this.active.delete(src);
    return { src, gain };
  }

  noteOn(midi, when, duration) {
    const note = this.#strike(midi, when);
    if (!note) return;
    const { src, gain } = note;
    const end = when + duration;
    gain.gain.setValueAtTime(1, end);
    gain.gain.linearRampToValueAtTime(0, end + NOTE_RELEASE);
    src.stop(end + NOTE_RELEASE + 0.05);
  }

  // A note that sounds until the returned function is called (like holding a piano key).
  // A quick tap still sounds for MIN_HOLD seconds so it is audible.
  noteHold(midi, when = this.ctx.currentTime) {
    const note = this.#strike(midi, when);
    if (!note) return () => {};
    const { src, gain } = note;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const t = Math.max(this.ctx.currentTime, when + MIN_HOLD);
      gain.gain.setValueAtTime(1, t);
      gain.gain.linearRampToValueAtTime(0, t + HOLD_RELEASE);
      src.stop(t + HOLD_RELEASE + 0.05);
    };
  }

  stopAll() {
    const now = this.ctx.currentTime;
    const old = this.master;
    const oldChain = this.chain;
    old.gain.setTargetAtTime(0, now, 0.02);
    for (const src of this.active) {
      try {
        src.stop(now + 0.15);
      } catch {
        /* already stopped */
      }
    }
    this.active.clear();
    this.master = this.#newMaster();
    // the old reverb is cut away with it, so a stopped run leaves no tail over the next one
    setTimeout(() => {
      old.disconnect();
      for (const node of oldChain) node.disconnect();
    }, 400);
  }
}
