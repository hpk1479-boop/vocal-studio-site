// The microphone. The sound is only looked at, moment by moment: nothing is recorded, kept or sent.

const WINDOW = 0.04; // seconds of sound per look: a low C needs about three of its waves in it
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

// Why it did not open: 'denied', 'missing', 'busy', 'in-app' (the browser inside another app) or 'unsupported'.
export function reasonFor(error, userAgent) {
  if (INSIDE_AN_APP.test(userAgent)) return 'in-app';
  return REASONS[error?.name] ?? 'unsupported';
}

export class Microphone {
  #opening = 0;
  #stream = null;
  #ctx = null;
  #analyser = null;
  #samples = null;

  // onLost() runs when it stops by itself: unplugged, or a phone call came in
  constructor({ onLost }) {
    this.onLost = onLost;
  }

  // Must be called inside a press: that is when browsers allow it. -> the sample rate, or null if it was closed
  // meanwhile. Throws an Error whose `reason` is one of those above.
  async open() {
    const mine = ++this.#opening;
    let ctx = null;
    let stream = null;
    try {
      ctx = new AudioContext();
      const awake = ctx.resume();
      stream = await navigator.mediaDevices.getUserMedia({ audio: RAW });
      await awake;
    } catch (error) {
      letGo(stream, ctx);
      if (mine !== this.#opening) return null;
      throw Object.assign(new Error('microphone', { cause: error }), { reason: reasonFor(error, navigator.userAgent) });
    }
    if (mine !== this.#opening) {
      letGo(stream, ctx);
      return null;
    }
    this.#stream = stream;
    this.#ctx = ctx;
    this.#analyser = ctx.createAnalyser();
    this.#analyser.fftSize = 2 ** Math.ceil(Math.log2(ctx.sampleRate * WINDOW));
    this.#samples = new Float32Array(this.#analyser.fftSize);
    ctx.createMediaStreamSource(stream).connect(this.#analyser); // and no further: it must not come out of the speaker
    const lost = () => {
      if (this.#ctx === ctx) this.onLost();
    };
    stream.getAudioTracks()[0].addEventListener('ended', lost);
    ctx.addEventListener('statechange', () => {
      if (ctx.state !== 'running') lost();
    });
    return ctx.sampleRate;
  }

  // the most recent moment of sound
  read() {
    this.#analyser.getFloatTimeDomainData(this.#samples);
    return this.#samples;
  }

  close() {
    this.#opening++;
    const [stream, ctx] = [this.#stream, this.#ctx];
    this.#stream = this.#ctx = this.#analyser = null;
    letGo(stream, ctx);
  }
}

function letGo(stream, ctx) {
  for (const track of stream?.getTracks() ?? []) track.stop(); // this also puts out the browser's microphone sign
  ctx?.close().catch(() => {});
}
