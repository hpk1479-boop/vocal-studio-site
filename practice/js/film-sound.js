// The sound of a film: packed as AAC where the browser can do that, plain samples otherwise. Both take the recording
// piece by piece with add(), and have the finished `track` after finish().
import { Encoding, canEncode } from './encoding.js';
import { AacTrack, PlainTrack } from './mp4.js';

const BITS = 128_000; // per second
const USUAL = 48000; // a rate every encoder knows
const HIGHEST_PLAIN = 48000;

const setupOf = (sampleRate) => ({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: 1, bitrate: BITS });

// pieces: Int16Arrays. -> { sound, pieces }, the pieces maybe at another rate: that of a wireless microphone, for
// example, is too low for AAC
export async function soundFor(pieces, rate) {
  if ('AudioEncoder' in globalThis) {
    for (const possible of [rate, USUAL]) {
      if (await canEncode(AudioEncoder, setupOf(possible))) return { sound: new AacSound(possible), pieces: await atRate(pieces, rate, possible) };
    }
  }
  const plain = Math.min(rate, HIGHEST_PLAIN);
  return { sound: new PlainSound(plain), pieces: await atRate(pieces, rate, plain) };
}

async function atRate(pieces, from, to) {
  if (from === to) return pieces;
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  if (!length) return pieces;
  const ctx = new OfflineAudioContext(1, Math.ceil((length * to) / from), to);
  const buffer = ctx.createBuffer(1, length, from);
  const sound = buffer.getChannelData(0);
  let at = 0;
  for (const piece of pieces) for (const sample of piece) sound[at++] = sample / 32768;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start();
  const changed = (await ctx.startRendering()).getChannelData(0);
  const size = Math.round(to / 60);
  return Array.from({ length: Math.ceil(changed.length / size) }, (_, i) => (
    Int16Array.from(changed.subarray(i * size, (i + 1) * size), (v) => Math.round(Math.min(Math.max(v, -1), 1) * 32767))
  ));
}

class AacSound {
  #at = 0; // samples

  constructor(rate) {
    this.rate = rate;
    this.track = new AacTrack({ rate });
    this.encoding = new Encoding(AudioEncoder, setupOf(rate), (data) => this.track.add(data));
  }

  async add(data) {
    const timestamp = Math.round((this.#at / this.rate) * 1e6);
    const audio = new AudioData({ format: 's16', sampleRate: this.rate, numberOfChannels: 1, numberOfFrames: data.length, timestamp, data });
    this.encoding.encoder.encode(audio);
    audio.close();
    this.#at += data.length;
    await this.encoding.room();
  }

  async finish() {
    await this.encoding.finish();
    this.track.config = this.encoding.config;
  }

  close() { this.encoding.close(); }
}

// Safari before 26 makes pictures, but no AAC. Apple's own film format also holds plain samples.
class PlainSound {
  constructor(rate) {
    this.rate = rate;
    this.track = new PlainTrack({ rate });
  }

  async add(data) { this.track.add(data); }

  async finish() {}

  close() {}
}
