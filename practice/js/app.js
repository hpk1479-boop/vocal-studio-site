import { SCALES, SCALE_ORDER, midiToNoteName, patternNotes } from './scales.js';
import { buildSteps, stepMidis, stepHold, topRoot, firstRoot, nextRoot, buildRound } from './sequence.js';
import { PianoEngine } from './audio.js';
import { Player, lookaheadFor } from './player.js';
import { Keyboard, keySpan } from './keyboard.js';
import { MiniKeyboard } from './mini-keyboard.js';
import { PlayButton } from './play-button.js';
import { Readout } from './readout.js';
import { drawShape } from './scale-shape.js';
import { bindFit } from './fit.js';
import { ScaleRanges, fillNoteSelect } from './ranges.js';
import { SettingsDialog } from './settings.js';
import { loadSaved, save } from './storage.js';

const MSG_TOO_NARROW = '음역이 너무 좁아요. 최저음과 최고음 간격을 넓혀 주세요.';
const MSG_LOADING = '로딩 중…';
const MSG_LOAD_FAILED = '피아노 소리를 불러오지 못했어요. 새로고침해 주세요.';
const MSG_FINISHED = '연주를 마쳤어요.';

const ranges = new ScaleRanges();

// The starting settings live here only (the range comes with the scale); the page shows whatever this says.
const state = { scaleId: 'onehalf', low: 0, high: 0, direction: 'auto', notesPerSecond: 3, volume: 1 };
Object.assign(state, ranges.get(state.scaleId));

const VOLUME_KEY = 'vocal-scale-volume';
const savedVolume = loadSaved(VOLUME_KEY);
if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 150) state.volume = savedVolume / 100;

const $ = (id) => document.getElementById(id);
const el = {
  keyboard: $('keyboard'),
  scales: $('scales'),
  low: $('low'),
  high: $('high'),
  speed: $('speed'),
  speedValue: $('speed-value'),
  volume: $('volume'),
  volumeValue: $('volume-value'),
  directionButtons: document.querySelectorAll('[data-direction]'),
  miniKeyboard: $('mini-keyboard'),
  settings: $('settings'),
  openSettings: $('open-settings'),
};

const keyboard = new Keyboard(el.keyboard);
const miniKeyboard = new MiniKeyboard(el.miniKeyboard, keyboard);
const readout = new Readout({ note: $('start-note'), top: $('top-note'), status: $('status'), scale: $('now-scale') });
const playButton = new PlayButton($('play'), { onPlay, onStop: stopPlayback });

/* ---------- audio ---------- */

// Made right away so the piano is loaded before the first press; browsers keep it silent until ensureAudio wakes it.
const ctx = new AudioContext();
const engine = new PianoEngine(ctx);
engine.setVolume(volumeGain(state.volume));
const player = new Player({
  engine,
  ctx,
  lookahead: lookaheadFor(document.visibilityState),
  onNote: handleNote,
  onEnd: handleEnd,
});

let playing = false;
let loading = false;
let runId = 0;
let timers = new Set();
let wakeLock = null;

let sounds = null;
function loadSounds() {
  sounds ??= engine.load().catch((err) => {
    sounds = null; // the next press tries again
    throw err;
  });
  return sounds;
}

// Must be called inside a press: that is when the browser allows sound.
function ensureAudio() {
  return Promise.all([ctx.resume(), loadSounds()]);
}

/* ---------- status / UI state ---------- */

function render() {
  const steps = buildSteps(state);
  playButton.show({ running: playing || loading, canPlay: Boolean(steps) });
  if (!playing && !loading) {
    if (!steps) {
      readout.say(MSG_TOO_NARROW, 'warn');
    } else if (readout.text === MSG_TOO_NARROW) {
      readout.say('');
    }
    previewStart(steps ? steps[0].root : state.low);
  }
  return steps;
}

// the lowest and the highest note of the current scale from this start note
function patternEnds(root) {
  const notes = patternNotes(state.scaleId, root);
  return [Math.min(...notes), Math.max(...notes)];
}

// the stretch of keyboard it takes up
function patternSpan(root) {
  return keySpan(...patternEnds(root));
}

function showRound(root) {
  const [, top] = patternEnds(root);
  readout.showRound({ start: midiToNoteName(root), top: midiToNoteName(top), scale: SCALES[state.scaleId].label });
}

// idle: show where the pattern will start
function previewStart(root) {
  showRound(root);
  keyboard.centre(patternSpan(root));
  keyboard.clearActive();
}

// playing: the keyboard only moves when the pattern leaves the view, and never out of the player's hand
function followPattern(root) {
  if (!miniKeyboard.dragging) keyboard.follow(patternSpan(root));
}

/* ---------- playback ---------- */

function clearTimers() {
  for (const t of timers) clearTimeout(t);
  timers.clear();
}

function later(fn, ms) {
  const id = setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
}

let shownRoot = null;

// "3 / 24" going one way, "내려가는 중" for auto (it never ends, so it says which way it goes).
// Worked out from the settings as they are now, so it stays right when the range is changed mid-run.
function roundStatus(root, before) {
  if (state.direction === 'auto') return before !== null && root < before ? '내려가는 중' : '올라가는 중';
  const top = topRoot(state);
  const total = top - state.low + 1;
  const index = state.direction === 'down' ? top - root + 1 : root - state.low + 1;
  return `${Math.min(Math.max(index, 1), total)} / ${total}`;
}

function handleNote(step, atTime) {
  const myRun = runId;
  const delay = Math.max(0, (atTime - ctx.currentTime) * 1000);
  const hold = (stepHold(step) / state.notesPerSecond) * 1000;
  later(() => {
    if (!playing || myRun !== runId) return;
    if (step.root !== shownRoot) {
      const before = shownRoot;
      shownRoot = step.root;
      showRound(step.root);
      followPattern(step.root);
      readout.say(roundStatus(step.root, before));
    }
    const midis = stepMidis(step);
    for (const m of midis) keyboard.setActive(m, true);
    later(() => {
      for (const m of midis) keyboard.setActive(m, false);
    }, hold);
  }, delay);
}

function handleEnd() {
  const myRun = runId;
  // let the last note finish sounding before resetting the screen
  later(() => {
    if (myRun !== runId) return;
    finishPlayback(MSG_FINISHED);
  }, 300);
}

function finishPlayback(message = '') {
  playing = false;
  loading = false;
  shownRoot = null;
  clearTimers();
  keyboard.clearActive();
  releaseWakeLock();
  readout.say(message);
  render();
}

async function onPlay() {
  if (!buildSteps(state) || playing || loading) return;
  const myRun = ++runId;
  loading = true;
  readout.say(MSG_LOADING);
  render();
  try {
    await ensureAudio();
  } catch {
    if (myRun !== runId) return;
    loading = false;
    readout.say(MSG_LOAD_FAILED, 'warn');
    render();
    return;
  }
  if (myRun !== runId) return; // stopped while loading
  loading = false;
  playing = true;
  shownRoot = null;
  readout.say('');
  render();
  acquireWakeLock();
  player.start(startRun(), () => state.notesPerSecond, nextRound);
}

function stopPlayback() {
  runId += 1;
  player.stop();
  finishPlayback('');
}

/* ---------- wake lock (optional) ---------- */

async function acquireWakeLock() {
  try {
    if (!('wakeLock' in navigator) || wakeLock) return;
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  // top up the schedule right away when the page gets hidden
  player.lookahead = lookaheadFor(document.visibilityState);
  player.tick();
  if (playing && document.visibilityState === 'visible') acquireWakeLock();
});

/* ---------- controls ---------- */

// While it plays, a changed setting is picked up by the next round and the sound carries on (only another scale
// starts over at once: see chooseScale); while it is idle, the keyboard preview just follows the new setting.
function settingsChanged() {
  if (playing) render();
  else stopPlayback();
}

// light up the chosen button of a group
function showPressed(buttons, isChosen) {
  for (const b of buttons) b.setAttribute('aria-pressed', String(isChosen(b)));
}

function showRange() {
  el.low.value = String(state.low);
  el.high.value = String(state.high);
}

// the range goes back to the scale's own default
function useDefaultRange() {
  Object.assign(state, ranges.get(state.scaleId));
  showRange();
}

// Another scale starts at once, from its own default range, like a pressed key: the old one is cut off.
function chooseScale(id) {
  state.scaleId = id;
  useDefaultRange();
  if (playing) playFrom();
  else settingsChanged();
}

function buildScaleButtons() {
  const show = () => showPressed(el.scales.children, (b) => b.dataset.scale === state.scaleId);
  for (const id of SCALE_ORDER) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.scale = id;
    b.append(drawShape(id), SCALES[id].label);
    b.addEventListener('click', () => {
      chooseScale(id);
      show();
    });
    el.scales.appendChild(b);
  }
  show();
}

function buildNoteSelects() {
  for (const select of [el.low, el.high]) fillNoteSelect(select);
  showRange();
  el.low.addEventListener('change', () => {
    state.low = Number(el.low.value);
    settingsChanged();
  });
  el.high.addEventListener('change', () => {
    state.high = Number(el.high.value);
    settingsChanged();
  });
}

function wireDirection() {
  const show = () => showPressed(el.directionButtons, (b) => b.dataset.direction === state.direction);
  for (const b of el.directionButtons) {
    b.addEventListener('click', () => {
      state.direction = b.dataset.direction;
      show();
      settingsChanged();
    });
  }
  show();
}

// slider position -> filled part of the track (the custom track paints it)
function setFill(input) {
  const pct = ((input.value - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

// value: where the slider starts; onInput(value) runs when the player moves it
function wireSlider(input, output, { value, format, onInput }) {
  const show = () => {
    output.textContent = format(Number(input.value));
    setFill(input);
  };
  input.value = String(value);
  show();
  input.addEventListener('input', () => {
    show();
    onInput(Number(input.value));
  });
}

function wireSpeed() {
  wireSlider(el.speed, el.speedValue, {
    value: state.notesPerSecond,
    format: (v) => `1초에 ${v}음`,
    onInput: (v) => {
      state.notesPerSecond = v;
    },
  });
}

// the slider is in percent; a squared curve makes equal steps sound equally different
function volumeGain(level) {
  return level * level;
}

function wireVolume() {
  wireSlider(el.volume, el.volumeValue, {
    value: Math.round(state.volume * 100),
    format: (v) => `${v}%`,
    onInput: (v) => {
      state.volume = v / 100;
      engine.setVolume(volumeGain(state.volume));
      save(VOLUME_KEY, v);
    },
  });
}

function wireSettings() {
  const dialog = new SettingsDialog(el.settings, ranges, (changed) => {
    if (!changed.includes(state.scaleId)) return;
    useDefaultRange();
    settingsChanged();
  });
  el.openSettings.addEventListener('click', () => dialog.open());
}

/* ---------- playing the keys ---------- */

const held = new Map(); // pointerId -> { up: boolean, release: (() => void) | null }

// While a scale is playing, a pressed key becomes the new start note and the scale goes on from there.
// A run is handed to the player one round at a time. `schedule` is the round most recently handed over; when it is
// done the player asks for the next one, and that is worked out from the settings as they are at that moment,
// so changing the range, scale or direction mid-run takes effect from the next round and never cuts the sound.
let schedule = null; // { root, travel }

function startRun(fromRoot) {
  const first = firstRoot({ ...state, fromRoot });
  if (!first) return null;
  schedule = first;
  return buildRound(state.scaleId, first.root);
}

function nextRound() {
  if (!schedule) return null;
  const next = nextRoot({ ...state, root: schedule.root, travel: schedule.travel });
  if (!next) return null;
  schedule = next;
  return buildRound(state.scaleId, next.root);
}

// Cut off what is playing and go on from this start note (without one: from the beginning of the range).
// Returns false, and leaves the sound alone, when the scale does not fit there.
function playFrom(root) {
  const steps = startRun(root);
  if (!steps) return false;
  runId += 1;
  clearTimers();
  keyboard.clearActive();
  shownRoot = null;
  player.start(steps, () => state.notesPerSecond, nextRound); // stops the old run first
  return true;
}

async function handleKeyDown(midi, pointerId) {
  keyboard.setPressed(midi, true);
  const entry = { up: false, release: null };
  held.set(pointerId, entry);
  if (playing) {
    if (playFrom(midi)) return; // the scale's first note is the pressed note, so no extra sound here
    readout.say(`${midiToNoteName(midi)}에서 시작하면 스케일이 최저음·최고음 범위를 벗어나요.`, 'warn');
  }
  try {
    await ensureAudio();
  } catch {
    readout.say(MSG_LOAD_FAILED, 'warn');
    return;
  }
  const release = engine.noteHold(midi);
  if (entry.up) release(); // let go while the sounds were still loading: a short tap
  else entry.release = release;
}

function handleKeyUp(midi, pointerId) {
  keyboard.setPressed(midi, false);
  const entry = held.get(pointerId);
  if (!entry) return;
  held.delete(pointerId);
  entry.up = true;
  entry.release?.();
}

keyboard.bindPress({ onDown: handleKeyDown, onUp: handleKeyUp });

buildScaleButtons();
buildNoteSelects();
wireDirection();
wireSpeed();
wireVolume();
wireSettings();
render();
bindFit(document.querySelector('.app'), document.querySelector('.desk'));
loadSounds().catch(() => {}); // a failure is reported, after another try, on the first press
