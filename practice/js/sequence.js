import { scaleSpan, patternNotes } from './scales.js';

// The highest start note from which the whole scale still ends inside the range.
export function topRoot({ scaleId, high }) {
  return high - scaleSpan(scaleId);
}

export function rangeFits({ scaleId, low, high }) {
  return low <= topRoot({ scaleId, high });
}

// direction: 'up' climbs from the lowest start note, 'down' falls from the highest, and 'auto' climbs to the
// highest and then turns round and falls back down. 'auto' is meant to go round and round: its cycle leaves out the
// lowest note on the way down (the next climb starts there) and plays the highest only once, at the turn.
// fromRoot (optional): continue the run from this start note instead of from the range's end.
export function buildRoots({ scaleId, low, high, direction, fromRoot }) {
  if (!rangeFits({ scaleId, low, high })) return null;
  const top = topRoot({ scaleId, high });
  if (fromRoot !== undefined && (fromRoot < low || fromRoot > top)) return null;
  const all = [];
  for (let r = low; r <= top; r++) all.push(r);
  if (direction === 'auto') {
    const start = fromRoot ?? low;
    const climb = all.filter((r) => r >= start);
    const fall = all.filter((r) => r < top && r > low).reverse();
    return [...climb, ...fall];
  }
  let roots = direction === 'down' ? [...all].reverse() : all;
  if (fromRoot !== undefined) {
    roots = roots.filter((r) => (direction === 'down' ? r <= fromRoot : r >= fromRoot));
  }
  return roots;
}

// Each round: the major chord of the start note (root, +4, +7) played together for one beat, one beat of rest, then the pattern.
// One beat of rest separates the rounds; the next round starts one semitone away, so the chord follows the key.
export function buildSteps(opts) {
  const roots = buildRoots(opts);
  if (!roots) return null;
  const steps = [];
  roots.forEach((root, i) => {
    if (i > 0) steps.push({ midi: null, root: roots[i - 1] });
    steps.push({ chord: [root, root + 4, root + 7], root });
    steps.push({ midi: null, root }); // one beat of rest after the chord
    for (const midi of patternNotes(opts.scaleId, root)) steps.push({ midi, root });
  });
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

// ---- live runs: the next start note is worked out round by round, from the settings as they are right then,
// so the range, the scale and the direction can be changed while it plays without cutting the sound.

// The first round of a run: { root, travel } or null when nothing fits. fromRoot is a key the player pressed.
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

// One round: the chord, a beat of rest, the pattern, and a beat of rest before whatever comes next.
export function buildRound(scaleId, root) {
  const steps = [{ chord: [root, root + 4, root + 7], root }, { midi: null, root }];
  for (const midi of patternNotes(scaleId, root)) steps.push({ midi, root });
  steps.push({ midi: null, root });
  return steps;
}
