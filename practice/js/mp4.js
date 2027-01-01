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

export class Mp4 {
  // video: { width, height, scale, step, config }. scale: clock ticks per second, step: ticks per picture,
  // config: the avcC bytes. audio: { rate, step, config }, config: the AAC AudioSpecificConfig.
  constructor({ video, audio }) {
    this.video = { ...video, samples: [] };
    this.audio = { ...audio, scale: audio.rate, samples: [] };
  }

  addPicture(data, isKey) { this.video.samples.push({ data, isKey }); }

  addSound(data) { this.audio.samples.push({ data }); }

  toBlob() {
    const chunks = this.#chunks();
    const head = box('ftyp', 'isom', u32(512), 'isom', 'iso2', 'avc1', 'mp41');
    const size = head.length + this.#contents(chunks, 0).length + 8; // the places do not change the size of the table
    const contents = this.#contents(chunks, size);
    const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    return new Blob([head, contents, bytes(u32(length + 8), 'mdat'), ...chunks.flatMap((c) => c.samples.map((s) => s.data))], { type: 'video/mp4' });
  }

  // one second of pictures, then the same second of sound, and so on: a player reads both at once
  #chunks() {
    const chunks = [];
    const seconds = Math.max(...[this.video, this.audio].map((t) => Math.ceil((t.samples.length * t.step) / t.scale)));
    for (let second = 0; second < seconds; second++) {
      for (const track of [this.video, this.audio]) {
        const place = (s) => Math.ceil((s * track.scale) / track.step);
        const samples = track.samples.slice(place(second), place(second + 1));
        if (samples.length) chunks.push({ track, samples, length: samples.reduce((sum, s) => sum + s.data.length, 0) });
      }
    }
    return chunks;
  }

  #contents(chunks, start) {
    let at = start;
    for (const chunk of chunks) {
      chunk.at = at;
      at += chunk.length;
    }
    const length = Math.max(lengthOf(this.video), lengthOf(this.audio));
    return box(
      'moov',
      fullBox('mvhd', 0, zeros(8), u32(MILLI), u32(length), u32(0x10000), u16(0x100), zeros(10), many32(UNITY), zeros(24), u32(3)),
      this.#track(1, this.video, chunks, { handler: 'vide', media: fullBox('vmhd', 1, zeros(8)), entry: pictureEntry(this.video) }),
      this.#track(2, this.audio, chunks, { handler: 'soun', media: fullBox('smhd', 0, zeros(4)), entry: soundEntry(this.audio) }),
    );
  }

  #track(id, track, chunks, { handler, media, entry }) {
    const { samples, scale, step } = track;
    const own = chunks.filter((chunk) => chunk.track === track);
    const isVideo = handler === 'vide';
    const size = isVideo ? [u32(track.width * 0x10000), u32(track.height * 0x10000)] : [zeros(8)];
    const keys = samples.flatMap((s, i) => (s.isKey ? [i + 1] : []));
    const groups = own.map((chunk, i) => [i + 1, chunk.samples.length, 1]).filter(([i, count]) => i === 1 || count !== own[i - 2].samples.length);
    return box(
      'trak',
      fullBox('tkhd', 3, zeros(8), u32(id), zeros(4), u32(lengthOf(track)), zeros(12), u16(isVideo ? 0 : 0x100), zeros(2), many32(UNITY), ...size),
      box(
        'mdia',
        fullBox('mdhd', 0, zeros(8), u32(scale), u32(samples.length * step), u16(0x55c4), zeros(2)),
        fullBox('hdlr', 0, zeros(4), handler, zeros(13)),
        box(
          'minf',
          media,
          box('dinf', fullBox('dref', 0, u32(1), fullBox('url ', 1))),
          box(
            'stbl',
            fullBox('stsd', 0, u32(1), entry),
            fullBox('stts', 0, u32(1), u32(samples.length), u32(step)),
            ...(isVideo ? [fullBox('stss', 0, u32(keys.length), many32(keys))] : []),
            fullBox('stsc', 0, u32(groups.length), many32(groups.flat())),
            fullBox('stsz', 0, u32(0), u32(samples.length), many32(samples.map((s) => s.data.length))),
            fullBox('stco', 0, u32(own.length), many32(own.map((chunk) => chunk.at))),
          ),
        ),
      ),
    );
  }
}

const lengthOf = ({ samples, step, scale }) => Math.round((samples.length * step * MILLI) / scale);

function pictureEntry({ width, height, config }) {
  return box(
    'avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), u16(0xffff),
    box('avcC', config),
    box('colr', 'nclx', u16(1), u16(1), u16(1), 0), // the usual colours of video
  );
}

function soundEntry({ rate, config }) {
  const part = (tag, ...body) => {
    const content = bytes(...body);
    return bytes(tag, content.length, content);
  };
  return box(
    'mp4a', zeros(6), u16(1), zeros(8), u16(1), u16(16), zeros(4), u16(rate), zeros(2),
    fullBox('esds', 0, part(3, u16(1), 0, part(4, 0x40, 0x15, zeros(3), zeros(8), part(5, config)), part(6, 2))),
  );
}
