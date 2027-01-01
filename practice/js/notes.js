// The names of notes, and which of them are black keys. Notes are MIDI numbers: C4 is 60.

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const SOLFEGE = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];

export function noteNameToMidi(name) {
  const m = /^([A-G]#?)(-?\d+)$/.exec(name);
  if (!m) throw new Error(`Invalid note name: ${name}`);
  return (Number(m[2]) + 1) * 12 + NAMES.indexOf(m[1]);
}

export function midiToNoteName(midi) {
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

// The way singers in Korea say it: C4 is "2옥타브 도" and C5 is "3옥타브 도".
export function midiToSingerName(midi) {
  return `${Math.floor(midi / 12) - 3}옥타브 ${SOLFEGE[midi % 12]}`;
}

export function isBlackKey(midi) {
  return NAMES[midi % 12].length === 2;
}
