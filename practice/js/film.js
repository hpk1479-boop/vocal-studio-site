// Makes a film of a recording: the same moving line, wave and note as on the page, with the sound. It is made in the
// device, much faster than it plays.
import { Encoding, canEncode } from './encoding.js';
import { Painter, PICTURE } from './film-painter.js';
import { PictureTrack, filmOf } from './mp4.js';
import { soundFor } from './film-sound.js';

const KEY_EVERY = 60; // pictures: where a player can jump to
const BITS = 1_000_000; // per second: most of the picture is still and dark
const BREATH = 10; // pictures

// High, main and baseline profile, each at the level this size needs and at the next one.
const CODECS = ['avc1.64001f', 'avc1.640028', 'avc1.4d001f', 'avc1.4d0028', 'avc1.42001f', 'avc1.420028', 'avc1.42e01f'];

const setupOf = (codec) => ({
  codec, width: PICTURE.width, height: PICTURE.height, framerate: PICTURE.perSecond, bitrate: BITS, bitrateMode: 'variable', avc: { format: 'avc' },
});

// -> null where the browser cannot make films
async function findSetup() {
  if (!('VideoEncoder' in globalThis)) return null;
  for (const codec of CODECS) if (await canEncode(VideoEncoder, setupOf(codec))) return setupOf(codec);
  return null;
}

// Lets the page breathe. Not with a timer: a hidden page gets those only once a second.
function breathe() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

// onProgress(part): 0 to 1. signal: to give up. -> a Blob, or null where the browser cannot do it
export async function makeFilm(take, { colours, onProgress, signal }) {
  const setup = await findSetup();
  if (!setup) return null;
  const { start, end, rate } = take; // it may be sung on meanwhile
  const taken = [...take.tape.pieces];
  const painter = new Painter(take, colours);
  await painter.ready();
  const { sound, pieces } = await soundFor(taken, rate);
  const track = new PictureTrack(PICTURE);
  const second = 1e6; // of the encoder's clock
  let picture = null;
  try {
    picture = new Encoding(VideoEncoder, setup, (data, chunk) => (
      track.add(data, { isKey: chunk.type === 'key', number: Math.round((chunk.timestamp / second) * PICTURE.perSecond) })
    ));
    const count = Math.ceil((end - start) * PICTURE.perSecond);
    let sung = 0; // pieces of sound handed over
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      for (const due = Math.ceil(((i + 1) / count) * pieces.length); sung < due; sung++) await sound.add(pieces[sung]);
      painter.paint(Math.min(start + i / PICTURE.perSecond, end));
      const frame = new VideoFrame(painter.canvas, { timestamp: Math.round((i / PICTURE.perSecond) * second), duration: Math.round(second / PICTURE.perSecond) });
      picture.encoder.encode(frame, { keyFrame: i % KEY_EVERY === 0 });
      frame.close();
      await picture.room();
      if (i % BREATH === 0) {
        onProgress(i / count);
        await breathe();
      }
    }
    await Promise.all([sound.finish(), picture.finish()]);
    signal.throwIfAborted();
    track.config = picture.config;
    return filmOf(track, sound.track);
  } finally {
    sound.close();
    picture?.close();
  }
}
