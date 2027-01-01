// The scale tab: shows what is chosen and what is played, and passes presses on. What sounds is for the piano
// (piano.js), when is for the recital (recital.js), and the settings live in setup.js.
import { SCALES, SCALE_ORDER, patternNotes } from './scales.js';
import { midiToNoteName } from './notes.js';
import { firstRoot, placeInRun } from './sequence.js';
import { Piano } from './piano.js';
import { Recital } from './recital.js';
import { Setup, MAX_VOLUME } from './setup.js';
import { Keyboard, keySpan } from './keyboard.js';
import { MiniKeyboard } from './mini-keyboard.js';
import { PlayButton } from './play-button.js';
import { Readout } from './readout.js';
import { bindChoice, bindSlider } from './controls.js';
import { drawShape } from './scale-shape.js';
import { fillNoteSelect } from './ranges.js';
import { SettingsDialog } from './settings.js';
import { WakeLock } from './wake-lock.js';

const TOO_NARROW = '음역이 너무 좁아요. 최저음과 최고음 간격을 넓혀 주세요.';
const MESSAGES = { loading: '로딩 중…' };
const NEWS = {
  finished: { text: '연주를 마쳤어요.' },
  failed: { text: '피아노 소리를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', kind: 'warn' },
  lost: { text: '소리가 끊겨서 멈췄어요. 재생을 다시 눌러 주세요.', kind: 'warn' },
};

const $ = (id) => document.getElementById(id);
const el = { scales: $('scales'), low: $('low'), high: $('high'), speed: $('speed'), volume: $('volume') };

const setup = new Setup();
const keyboard = new Keyboard($('keyboard'));
const miniKeyboard = new MiniKeyboard($('mini-keyboard'), keyboard);
const readout = new Readout({ note: $('start-note'), top: $('top-note'), status: $('status'), scale: $('now-scale') });
const piano = new Piano({ volume: setup.volume, onLost: () => recital.interrupt() });
const recital = new Recital({
  piano,
  setup,
  wakeLock: new WakeLock(),
  view: {
    onChange: (state, newNews) => {
      news = newNews;
      show();
    },
    onRound: showRound,
    onLight: (midis, on) => midis.forEach((midi) => keyboard.setActive(midi, on)),
    onDark: () => keyboard.clearActive(),
    onOutside: (root) => readout.say(`${midiToNoteName(root)}에서 시작하면 스케일이 최저음·최고음 범위를 벗어나요.`, 'warn'),
  },
});
const playButton = new PlayButton($('play'), { onPlay: () => recital.play(), onStop: () => recital.stop() });

let news = null; // why it stopped by itself, see recital.js

/* ---------- what is shown ---------- */

function show() {
  const { state } = recital;
  const first = firstRoot(setup);
  playButton.show({ running: state.isRunning, canPlay: Boolean(first) });
  const { text, kind } = NEWS[news] ?? { text: MESSAGES[state.message] ?? '' };
  if (!state.followsSettings) {
    readout.say(text, kind);
    return;
  }
  if (first) readout.say(text, kind);
  else readout.say(TOO_NARROW, 'warn');
  keyboard.centre(showPattern(first?.root ?? setup.low));
}

// the start and the highest note of the scale from here -> the stretch of keyboard it takes up
function showPattern(root) {
  const notes = patternNotes(setup.scaleId, root);
  const top = Math.max(...notes);
  readout.showRound({ start: midiToNoteName(root), top: midiToNoteName(top), scale: SCALES[setup.scaleId].label });
  return keySpan(Math.min(...notes), top);
}

// While it plays, the keyboard only moves when the pattern leaves the view, and never out of the player's hand.
function showRound(root, before) {
  const span = showPattern(root);
  if (!miniKeyboard.dragging) keyboard.follow(span);
  readout.say(roundStatus(root, before));
}

// "3 / 24" going one way; auto never ends, so it says which way it goes
function roundStatus(root, before) {
  const place = placeInRun(setup, root);
  if (place) return `${place.index} / ${place.total}`;
  return before !== null && root < before ? '내려가는 중' : '올라가는 중';
}

/* ---------- controls ---------- */

// While it plays, the next round picks up a changed setting by itself.
function settingsChanged() {
  if (!recital.state.followsSettings) return;
  news = null;
  show();
}

function showRange() {
  el.low.value = String(setup.low);
  el.high.value = String(setup.high);
}

function bindScales() {
  for (const id of SCALE_ORDER) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.scale = id;
    b.append(drawShape(id), SCALES[id].label);
    el.scales.appendChild(b);
  }
  bindChoice([...el.scales.children], {
    value: setup.scaleId,
    nameOf: (b) => b.dataset.scale,
    onChoose: (id) => {
      setup.chooseScale(id);
      showRange();
      recital.restart(); // another scale starts at once, like a pressed key
      settingsChanged();
    },
  });
}

function bindRange() {
  for (const end of ['low', 'high']) {
    fillNoteSelect(el[end]);
    el[end].addEventListener('change', () => {
      setup[end] = Number(el[end].value);
      settingsChanged();
    });
  }
  showRange();
}

function bindDirection() {
  bindChoice(document.querySelectorAll('[data-direction]'), {
    value: setup.direction,
    nameOf: (b) => b.dataset.direction,
    onChoose: (direction) => {
      setup.direction = direction;
      settingsChanged();
    },
  });
}

function bindSliders() {
  bindSlider(el.speed, $('speed-value'), {
    value: setup.notesPerSecond,
    format: (v) => `1초에 ${v}음`,
    onInput: (v) => { setup.notesPerSecond = v; },
  });
  el.volume.max = String(MAX_VOLUME);
  bindSlider(el.volume, $('volume-value'), {
    value: setup.volume,
    format: (v) => `${v}%`,
    onInput: (v) => { setup.volume = piano.volume = v; },
  });
}

function bindSettings() {
  const dialog = new SettingsDialog($('settings'), setup.ranges, (changed) => {
    if (!changed.includes(setup.scaleId)) return;
    setup.useDefaultRange();
    showRange();
    settingsChanged();
  });
  $('open-settings').addEventListener('click', () => dialog.open());
}

/* ---------- playing the keys ---------- */

const held = new Map(); // pointerId -> a pressed key of the piano

// While a scale is playing, a pressed key becomes the new start note and the scale goes on from there. Its first note
// is the pressed one, so the key itself does not sound.
function keyDown(midi, pointerId) {
  keyboard.setPressed(midi, true);
  if (recital.startFrom(midi)) return;
  const key = piano.press(midi);
  held.set(pointerId, key);
  key.sounded.then(() => tell(null), () => tell('failed'));
}

function keyUp(midi, pointerId) {
  keyboard.setPressed(midi, false);
  held.get(pointerId)?.up();
  held.delete(pointerId);
}

// what a pressed key has to say about the sounds: they failed, or they are back
function tell(newNews) {
  if (!recital.state.followsSettings || (newNews ?? news) !== 'failed') return;
  news = newNews;
  show();
}

keyboard.bindPress({ onDown: keyDown, onUp: keyUp });
bindScales();
bindRange();
bindDirection();
bindSliders();
bindSettings();
show();

export const scaleTab = {
  enter() {
    piano.prepare().catch(() => {}); // a failure is reported, after another try, on the first press
  },
  // the piano must not sound into the microphone of the other tab
  leave() {
    recital.stop();
    keyboard.letGo();
    piano.rest();
  },
};
