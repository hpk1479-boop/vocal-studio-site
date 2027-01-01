// Makes a film of a recording: the same moving line, wave and note as on the page, with the sound. It is made in the
// device, much faster than it plays.
import { PitchScene } from './pitch-scene.js';
import { Mp4 } from './mp4.js';
import { midiToNoteName, midiToSingerName } from './notes.js';
import { splitTime } from './transport.js';

const WIDTH = 360; // the picture as it is laid out; it is filmed at twice the size
const HEIGHT = 640;
const SCALE = 2;
const TOP = 54; // the studio's name and the time
const WAVE = 84;
const PER_SECOND = 30;
const KEY_EVERY = 60; // pictures: where a player can jump to
const PICTURE_BITS = 1_000_000; // per second: most of the picture is still and dark
const SOUND_BITS = 128_000;
const WAITING = 8; // pictures handed over and not yet done

const pictureSetup = (codec) => ({
  codec, width: WIDTH * SCALE, height: HEIGHT * SCALE, framerate: PER_SECOND, bitrate: PICTURE_BITS, bitrateMode: 'variable', avc: { format: 'avc' },
});
const soundSetup = (sampleRate) => ({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: 1, bitrate: SOUND_BITS });

// -> the setups of both encoders, or null where the browser cannot make a film
async function findSetups(rate) {
  if (!('VideoEncoder' in window) || !('AudioEncoder' in window)) return null;
  const works = async (Encoder, setup) => (await Encoder.isConfigSupported(setup).catch(() => null))?.supported;
  const sound = soundSetup(rate);
  if (!(await works(AudioEncoder, sound))) return null;
  for (const codec of ['avc1.64001f', 'avc1.4d001f', 'avc1.42001f', 'avc1.42e01f']) {
    const picture = pictureSetup(codec);
    if (await works(VideoEncoder, picture)) return { picture, sound };
  }
  return null;
}

// onProgress(part): 0 to 1. signal: to give up. -> a Blob, or null where the browser cannot do it
export async function makeFilm(take, { colours, onProgress, signal }) {
  const setups = await findSetups(take.rate);
  if (!setups) return null;
  const { start, end } = take; // it may be sung on meanwhile
  const pieces = [...take.tape.pieces];
  await document.fonts.load(`800 20px ${colours.font}`, '보컬').catch(() => {});

  const sound = new Encoding(AudioEncoder, setups.sound);
  const picture = new Encoding(VideoEncoder, setups.picture);
  try {
    let at = 0;
    for (const data of pieces) {
      const audio = new AudioData({ format: 's16', sampleRate: take.rate, numberOfChannels: 1, numberOfFrames: data.length, timestamp: Math.round((at / take.rate) * 1e6), data });
      sound.encoder.encode(audio);
      audio.close();
      at += data.length;
    }
    const painter = new Painter(take, colours);
    const count = Math.ceil((end - start) * PER_SECOND);
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      painter.paint(Math.min(start + i / PER_SECOND, end));
      const frame = new VideoFrame(painter.canvas, { timestamp: Math.round((i / PER_SECOND) * 1e6), duration: Math.round(1e6 / PER_SECOND) });
      picture.encoder.encode(frame, { keyFrame: i % KEY_EVERY === 0 });
      frame.close();
      await picture.room();
      if (i % 10 === 0) {
        onProgress(i / count);
        await new Promise((resolve) => setTimeout(resolve)); // let the page breathe
      }
    }
    await Promise.all([sound.finish(), picture.finish()]);
    signal.throwIfAborted();
    const film = new Mp4({
      video: { width: WIDTH * SCALE, height: HEIGHT * SCALE, scale: PER_SECOND * 1000, step: 1000, config: picture.config },
      audio: { rate: take.rate, step: 1024, config: sound.config },
    });
    for (const { data, isKey } of picture.chunks) film.addPicture(data, isKey);
    for (const { data } of sound.chunks) film.addSound(data);
    return film.toBlob();
  } finally {
    sound.close();
    picture.close();
  }
}

// one encoder and what comes out of it
class Encoding {
  chunks = [];
  config = null;
  #error = null;

  constructor(Encoder, setup) {
    this.encoder = new Encoder({
      output: (chunk, about) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        this.chunks.push({ data, isKey: chunk.type === 'key' });
        const config = about?.decoderConfig?.description;
        if (config) this.config ??= ArrayBuffer.isView(config) ? new Uint8Array(config.buffer, config.byteOffset, config.byteLength).slice() : new Uint8Array(config).slice();
      },
      error: (error) => {
        this.#error = error;
      },
    });
    this.encoder.configure(setup);
  }

  // waits until it can take more
  async room() {
    while (this.encoder.encodeQueueSize > WAITING && !this.#error) await new Promise((resolve) => setTimeout(resolve, 2));
    if (this.#error) throw this.#error;
  }

  async finish() {
    await this.encoder.flush();
    if (this.#error) throw this.#error;
  }

  close() {
    if (this.encoder.state !== 'closed') this.encoder.close();
  }
}

// draws the whole picture of the film at one moment
class Painter {
  constructor(take, colours) {
    this.take = take;
    this.colours = colours;
    this.canvas = canvasOf(WIDTH, HEIGHT);
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.chart = canvasOf(WIDTH, HEIGHT - TOP - WAVE);
    this.wave = canvasOf(WIDTH, WAVE);
    this.scene = new PitchScene({ chart: this.chart, wave: this.wave, colours });
    this.scene.resize({ width: WIDTH, height: HEIGHT - TOP - WAVE, waveHeight: WAVE, ratio: SCALE, rows: 24, seconds: 6, headroom: 104 });
    // the film opens with the voice already in view
    for (let i = 0; i < 3 * PER_SECOND; i++) this.scene.draw({ take, cursor: take.start, elapsed: 1 / PER_SECOND, live: false });
  }

  paint(cursor) {
    const { ctx, colours } = this;
    const { last } = this.scene.draw({ take: this.take, cursor, elapsed: 1 / PER_SECOND, live: false });
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = colours.ground;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.drawImage(this.chart, 0, TOP, WIDTH, HEIGHT - TOP - WAVE);
    ctx.drawImage(this.wave, 0, HEIGHT - WAVE, WIDTH, WAVE);
    ctx.fillStyle = colours.navy;
    ctx.fillRect(0, 0, WIDTH, TOP);
    ctx.textBaseline = 'middle';
    this.#paintName();
    this.#paintTime(cursor - this.take.start);
    if (last) this.#paintNote(last);
  }

  #write(text, x, y, { size, weight, colour, align = 'left' }) {
    const { ctx } = this;
    ctx.font = `${weight} ${size}px ${this.colours.font}`;
    ctx.textAlign = align;
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  }

  #paintName() {
    let x = 20;
    for (const [text, colour] of [['김화평의 ', '#fff'], ['보컬', this.colours.yellow], ['스튜디오', '#fff']]) {
      x += this.#write(text, x, TOP / 2 + 1, { size: 16, weight: 800, colour });
    }
  }

  #paintTime(seconds) {
    const text = Object.values(splitTime(Math.max(seconds, 0))).join('');
    // from the right, every digit in a place of its own, so that the running time stands still
    let x = WIDTH - 20;
    for (const sign of [...text].reverse()) {
      const wide = /\d/.test(sign) ? 10 : 5;
      this.#write(sign, x - wide / 2, TOP / 2 + 1, { size: 15, weight: 600, colour: this.colours.soft, align: 'center' });
      x -= wide;
    }
  }

  #paintNote({ point, sounding }) {
    const { ctx, colours } = this;
    const name = midiToNoteName(point.note);
    ctx.font = `800 46px ${colours.font}`;
    const wide = Math.max(ctx.measureText(name).width, 76) + 20;
    const fade = ctx.createLinearGradient(WIDTH - wide - 28, 0, WIDTH - wide, 0);
    fade.addColorStop(0, `${colours.ground}00`);
    fade.addColorStop(1, colours.ground);
    ctx.fillStyle = fade;
    ctx.fillRect(WIDTH - wide - 28, TOP, wide + 28, 98);
    ctx.globalAlpha = sounding ? 1 : 0.4;
    this.#write(name, WIDTH - 20, TOP + 38, { size: 46, weight: 800, colour: '#fff', align: 'right' });
    this.#write(midiToSingerName(point.note), WIDTH - 21, TOP + 76, { size: 15, weight: 400, colour: colours.soft, align: 'right' });
    ctx.globalAlpha = 1;
  }
}

const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: width * SCALE, height: height * SCALE });
