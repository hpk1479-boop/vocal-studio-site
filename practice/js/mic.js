// The microphone: open, its sound arrives in small pieces; closed, it is let go completely. Nothing leaves the device.
import { useSoundFor } from './audio-session.js';

// What phones do to make speech clearer eats long sung notes, so all of it is off.
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

const REASONS = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
  NotReadableError: 'busy',
  AbortError: 'busy',
};
const INSIDE_AN_APP = /NAVER|KAKAOTALK|Instagram|FBAN|FBAV|Line\//i;

const WAKING = 2000; // ms

// Why it did not open: 'denied', 'missing', 'busy', 'offline' (a part of this page did not arrive), 'in-app' (the
// browser inside another app) or 'unsupported'.
export function reasonFor(error, userAgent) {
  if (error?.reason) return error.reason;
  if (INSIDE_AN_APP.test(userAgent)) return 'in-app';
  return REASONS[error?.name] ?? 'unsupported';
}

export class Microphone {
  #opening = 0;
  #stream = null;
  #ctx = null;
  #tap = null;
  #listener = null;

  // Must be called inside a press: that is when browsers allow it. sampleRate: to go on with an earlier recording.
  // -> the sample rate, or null if it was closed meanwhile. Throws an Error whose `reason` is one of those above.
  async open(sampleRate) {
    const mine = ++this.#opening;
    let ctx = null;
    let stream = null;
    try {
      useSoundFor('play-and-record');
      ctx = new AudioContext(sampleRate ? { sampleRate } : {});
      const awake = ctx.resume();
      const ready = ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url)).catch((cause) => {
        throw Object.assign(new Error('mic-worklet.js', { cause }), { reason: 'offline' });
      });
      ready.catch(() => {}); // reported below, unless the microphone fails first
      stream = await navigator.mediaDevices.getUserMedia({ audio: RAW });
      await Promise.all([awake, ready]);
      await stillAwake(ctx);
      if (mine === this.#opening) this.#connect(stream, ctx);
    } catch (error) {
      letGo(stream, ctx);
      if (mine !== this.#opening) return null;
      throw Object.assign(new Error('microphone', { cause: error }), { reason: reasonFor(error, navigator.userAgent) });
    }
    if (mine !== this.#opening) {
      letGo(stream, ctx);
      return null;
    }
    return ctx.sampleRate;
  }

  #connect(stream, ctx) {
    const tap = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    ctx.createMediaStreamSource(stream).connect(tap);
    tap.connect(ctx.destination); // it puts out silence, but some browsers only run what leads somewhere
    this.#stream = stream;
    this.#ctx = ctx;
    this.#tap = tap;
    const lost = () => {
      if (this.#ctx === ctx) this.#listener?.onLost();
    };
    stream.getAudioTracks()[0].addEventListener('ended', lost);
    ctx.addEventListener('statechange', () => {
      if (ctx.state !== 'running') lost();
    });
  }

  // onSound(samples): the next piece. onLost(): it stopped by itself, unplugged or for a phone call.
  listen(listener) {
    this.#listener = listener;
    this.#tap.port.onmessage = ({ data }) => this.#listener?.onSound(data);
  }

  close() {
    this.#opening++;
    const [stream, ctx] = [this.#stream, this.#ctx];
    this.#stream = this.#ctx = this.#tap = this.#listener = null;
    letGo(stream, ctx);
    useSoundFor('auto');
  }
}

// While the browser asks for permission, an iPhone may put the sound device back to sleep.
async function stillAwake(ctx) {
  if (ctx.state === 'running') return;
  await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, WAKING))]);
  if (ctx.state !== 'running') throw Object.assign(new Error('asleep'), { reason: 'busy' });
}

function letGo(stream, ctx) {
  for (const track of stream?.getTracks() ?? []) track.stop(); // this also puts out the browser's microphone sign
  ctx?.close().catch(() => {});
}
