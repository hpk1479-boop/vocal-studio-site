// Which notes a run plays. It is worked out round by round, from the settings as they are right then, so the range and
// the direction can be changed while it plays without cutting the sound.
import { scaleSpan, patternNotes } from './scales.js';

// The highest start note from which the whole scale still ends inside the range.
export function topRoot({ scaleId, high }) {
  return high - scaleSpan(scaleId);
}

// No scale chosen fits nowhere.
export function rangeFits({ scaleId, low, high }) {
  return scaleId !== null && low <= topRoot({ scaleId, high });
}

// Each round: the major chord of the start note (root, +4, +7) played together for one beat, one beat of rest, the
// pattern, and a beat of rest before whatever comes next.
export function buildRound(scaleId, root) {
  const steps = [{ chord: [root, root + 4, root + 7], root }, { midi: null, root }];
  for (const midi of patternNotes(scaleId, root)) steps.push({ midi, root });
  steps.push({ midi: null, root });
  return steps;
}

// The pitches a step sounds: the three notes of a chord, one note, or nothing for a rest.
export function stepMidis(step) {
  if (step.chord) return step.chord;
  return step.midi === null ? [] : [step.midi];
}

// How long a step sounds, in beats: a chord sustains through the rest beat after it, a note is short.
export function stepHold(step) {
  return step.chord ? 1.9 : 0.9;
}

// The first round of a run: { root, travel } or null when nothing fits. fromRoot is a key the player pressed.
// direction: 'up' climbs from the lowest start note, 'down' falls from the highest, and 'auto' goes up and down for ever.
export function firstRoot({ scaleId, low, high, direction, fromRoot }) {
  if (!rangeFits({ scaleId, low, high })) return null;
  const top = topRoot({ scaleId, high });
  if (fromRoot !== undefined && (fromRoot < low || fromRoot > top)) return null;
  if (direction === 'down') return { root: fromRoot ?? top, travel: 'down' };
  return { root: fromRoot ?? low, travel: 'up' };
}

// The round after `root`, or null when the run is over ('up' and 'down' end at the far end, 'auto' never does).
// travel is which way an 'auto' run is going; a root outside a range that was just changed is pulled back inside.
export function nextRoot({ scaleId, low, high, direction, root, travel }) {
  if (!rangeFits({ scaleId, low, high })) return null;
  const top = topRoot({ scaleId, high });
  if (direction === 'up') {
    const r = Math.max(root + 1, low);
    return r <= top ? { root: r, travel: 'up' } : null;
  }
  if (direction === 'down') {
    const r = Math.min(root - 1, top);
    return r >= low ? { root: r, travel: 'down' } : null;
  }
  if (travel === 'down') {
    const r = Math.min(root - 1, top);
    if (r >= low) return { root: r, travel: 'down' };
    return { root: Math.min(Math.max(root, low) + 1, top), travel: 'up' }; // bottom reached: turn round
  }
  const r = Math.max(root + 1, low);
  if (r <= top) return { root: r, travel: 'up' };
  return { root: Math.max(Math.min(root, top) - 1, low), travel: 'down' }; // top reached: turn round
}

// Where a round stands in a run that ends: { index, total }, or null when it has no end, or the range was made too narrow.
export function placeInRun({ scaleId, low, high, direction }, root) {
  if (direction === 'auto' || !rangeFits({ scaleId, low, high })) return null;
  const top = topRoot({ scaleId, high });
  const total = top - low + 1;
  const index = direction === 'down' ? top - root + 1 : root - low + 1;
  return { index: Math.min(Math.max(index, 1), total), total };
}
