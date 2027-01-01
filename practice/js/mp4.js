// Puts encoded pictures and sound into one MP4 file. The table of contents comes first, so that it plays while it loads.

const bytes = (...parts) => {
  const flat = parts.map((part) => (typeof part === 'number' ? [part] : typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part));
  const all = new Uint8Array(flat.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of flat) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const u16 = (v) => [(v >> 8) & 255, v & 255];
const u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const many32 = (values) => bytes(...values.map(u32));
const zeros = (count) => new Uint8Array(count);

const box = (name, ...parts) => {
  const body = bytes(...parts);
  return bytes(u32(body.length + 8), name, body);
};
const fullBox = (name, flags, ...parts) => box(name, u32(flags), ...parts);

const UNITY = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]; // not turned, not scaled
const MILLI = 1000; // the clock of the whole film

const sizeOf = (parts) => parts.reduce((sum, part) => sum + part.byteLength, 0);

/* ---------- the tracks: each kind knows what is special about it ---------- */

class Track {
  // brand: what kind of file it needs. Ordinary films hold everything but plain sound.
  brand = { type: 'video/mp4', marks: ['isom', u32(512), 'isom', 'iso2', 'avc1', 'mp41'] };
  samples = []; // { data, ... }

  // scale: clock ticks per second. step: ticks per sample.
  constructor({ scale, step }) {
    Object.assign(this, { scale, step });
  }

  get count() { return this.samples.length; }

  get length() { return Math.round((this.count * this.step * MILLI) / this.scale); }

  // the samples that begin within this second -> { count, parts }
  partOf(second) {
    const place = (s) => Math.ceil((s * this.scale) / this.step);
    const samples = this.samples.slice(place(second), place(second + 1));
    return { count: samples.length, parts: samples.map((s) => s.data) };
  }

  sizes() { return fullBox('stsz', 0, u32(0), u32(this.count), many32(this.samples.map((s) => s.data.length))); }

  edits() { return []; }

  order() { return []; } // the tables about single samples

  /* to be said by each kind: handler, loudness, frame(), media(), entry() */
}

export class PictureTrack extends Track {
  handler = 'vide';
  loudness = 0;
  config = null; // the avcC bytes

  constructor({ width, height, perSecond }) {
    super({ scale: perSecond * 1000, step: 1000 });
    Object.assign(this, { width, height });
  }

  // number: when it is shown, counted in pictures. Some encoders hand pictures over in another order.
  add(data, { isKey, number = this.count }) { this.samples.push({ data, isKey, number }); }

  // how many pictures later everything has to be shown, so that none is due before it has arrived
  get #wait() { return this.samples.reduce((most, s, i) => Math.max(most, i - s.number), 0); }

  frame() { return [u32(this.width * 0x10000), u32(this.height * 0x10000)]; }

  media() { return fullBox('vmhd', 1, zeros(8)); }

  edits() {
    const wait = this.#wait;
    return wait ? [box('edts', fullBox('elst', 0, u32(1), u32(this.length), u32(wait * this.step), u32(0x10000)))] : [];
  }

  order() {
    const keys = this.samples.flatMap((s, i) => (s.isKey ? [i + 1] : []));
    const tables = [fullBox('stss', 0, u32(keys.length), many32(keys))];
    const wait = this.#wait;
    if (wait) tables.push(fullBox('ctts', 0, u32(this.count), many32(this.samples.flatMap((s, i) => [1, (s.number - i + wait) * this.step]))));
    return tables;
  }

  entry() {
    return box(
      'avc1', zeros(6), u16(1), zeros(16), u16(this.width), u16(this.height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), u16(0xffff),
      box('avcC', this.config),
      box('colr', 'nclx', u16(1), u16(1), u16(1), 0), // the usual colours of video
    );
  }
}

class SoundTrack extends Track {
  handler = 'soun';
  loudness = 0x100;

  add(data) { this.samples.push({ data }); }

  frame() { return [zeros(8)]; }

  media() { return fullBox('smhd', 0, zeros(4)); }

  // one channel, 16 bits
  describe(name, ...more) { return box(name, zeros(6), u16(1), zeros(8), u16(1), u16(16), zeros(4), u16(this.scale), zeros(2), ...more); }
}

export class AacTrack extends SoundTrack {
  config = null; // the AAC AudioSpecificConfig

  constructor({ rate }) {
    super({ scale: rate, step: 1024 });
  }

  entry() {
    const part = (tag, ...body) => {
      const content = bytes(...body);
      return bytes(tag, content.length, content);
    };
    return this.describe('mp4a', fullBox('esds', 0, part(3, u16(1), 0, part(4, 0x40, 0x15, zeros(3), zeros(8), part(5, this.config)), part(6, 2))));
  }
}

// plain 16-bit samples; the pieces may be of any length
export class PlainTrack extends SoundTrack {
  brand = { type: 'video/quicktime', marks: ['qt  ', u32(512), 'qt  '] };

  constructor({ rate }) {
    super({ scale: rate, step: 1 });
  }

  get count() { return this.samples.reduce((sum, s) => sum + s.data.length, 0); }

  partOf(second) {
    const [from, to] = [second * this.scale, (second + 1) * this.scale];
    const parts = [];
    let at = 0;
    for (const { data } of this.samples) {
      if (at < to && at + data.length > from) parts.push(data.subarray(Math.max(from - at, 0), to - at));
      at += data.length;
    }
    return { count: parts.reduce((sum, part) => sum + part.length, 0), parts };
  }

  sizes() { return fullBox('stsz', 0, u32(2), u32(this.count)); }

  entry() { return this.describe('sowt'); }
}

/* ---------- the file ---------- */

// -> a Blob
export function filmOf(picture, sound) {
  const tracks = [picture, sound];
  const chunks = chunksOf(tracks);
  const { type, marks } = sound.brand;
  const head = box('ftyp', ...marks);
  const size = head.length + contents(tracks, chunks, 0).length + 8; // the places do not change the size of the table
  const table = contents(tracks, chunks, size);
  const length = chunks.reduce((sum, chunk) => sum + chunk.size, 0);
  return new Blob([head, table, bytes(u32(length + 8), 'mdat'), ...chunks.flatMap((c) => c.parts)], { type });
}

// one second of pictures, then the same second of sound, and so on: a player reads both at once
function chunksOf(tracks) {
  const chunks = [];
  const seconds = Math.ceil(Math.max(...tracks.map((t) => t.length)) / MILLI) + 1;
  for (let second = 0; second < seconds; second++) {
    for (const track of tracks) {
      const { count, parts } = track.partOf(second);
      if (count) chunks.push({ track, count, parts, size: sizeOf(parts) });
    }
  }
  return chunks;
}

function contents(tracks, chunks, start) {
  let at = start;
  for (const chunk of chunks) {
    chunk.at = at;
    at += chunk.size;
  }
  const length = Math.max(...tracks.map((t) => t.length));
  return box(
    'moov',
    fullBox('mvhd', 0, zeros(8), u32(MILLI), u32(length), u32(0x10000), u16(0x100), zeros(10), many32(UNITY), zeros(24), u32(tracks.length + 1)),
    ...tracks.map((track, i) => trackBox(track, i + 1, chunks.filter((chunk) => chunk.track === track))),
  );
}

function trackBox(track, id, chunks) {
  // only where the number of samples in a chunk changes
  const groups = chunks.map((chunk, i) => [i + 1, chunk.count, 1]).filter(([i, count]) => i === 1 || count !== chunks[i - 2].count);
  return box(
    'trak',
    fullBox('tkhd', 3, zeros(8), u32(id), zeros(4), u32(track.length), zeros(12), u16(track.loudness), zeros(2), many32(UNITY), ...track.frame()),
    ...track.edits(),
    box(
      'mdia',
      fullBox('mdhd', 0, zeros(8), u32(track.scale), u32(track.count * track.step), u16(0x55c4), zeros(2)),
      fullBox('hdlr', 0, zeros(4), track.handler, zeros(13)),
      box(
        'minf',
        track.media(),
        box('dinf', fullBox('dref', 0, u32(1), fullBox('url ', 1))),
        box(
          'stbl',
          fullBox('stsd', 0, u32(1), track.entry()),
          fullBox('stts', 0, u32(1), u32(track.count), u32(track.step)),
          ...track.order(),
          fullBox('stsc', 0, u32(groups.length), many32(groups.flat())),
          track.sizes(),
          fullBox('stco', 0, u32(chunks.length), many32(chunks.map((chunk) => chunk.at))),
        ),
      ),
    ),
  );
}
