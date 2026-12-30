export const SCALES = {
  five: { id: 'five', label: '5톤 스케일', offsets: [0, 2, 4, 5, 7, 5, 4, 2, 0] },
  nine: {
    id: 'nine',
    label: '9도 스케일',
    offsets: [0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2, 0],
  },
  onehalf: {
    id: 'onehalf',
    label: '1.5 스케일',
    offsets: [0, 4, 7, 12, 16, 19, 17, 14, 11, 7, 5, 2, 0],
  },
  repeat: {
    id: 'repeat',
    label: '옥타브 리핏 스케일',
    offsets: [0, 4, 7, 12, 12, 12, 12, 7, 4, 0],
  },
};

export const SCALE_ORDER = ['five', 'nine', 'onehalf', 'repeat'];

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function noteNameToMidi(name) {
  const m = /^([A-G]#?)(-?\d+)$/.exec(name);
  if (!m) throw new Error(`Invalid note name: ${name}`);
  return (Number(m[2]) + 1) * 12 + NAMES.indexOf(m[1]);
}

export function midiToNoteName(midi) {
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

// what a note is called when it is sung, counted from the start note (do)
const SYLLABLES = { 0: '도', 2: '레', 4: '미', 5: '파', 7: '솔', 9: '라', 11: '시' };

export function syllable(offset) {
  return SYLLABLES[offset % 12];
}

export function scaleSpan(id) {
  return Math.max(...SCALES[id].offsets);
}

export function patternNotes(id, root) {
  return SCALES[id].offsets.map((o) => root + o);
}
