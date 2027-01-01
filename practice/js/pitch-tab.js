// The pitch tab: records a voice, draws it as a line over its wave, names the note, and plays it back.
import { Microphone } from './mic.js';
import { Playback } from './playback.js';
import { Recorder } from './recorder.js';
import { Transport } from './transport.js';
import { Track } from './track.js';
import { PitchView } from './pitch-view.js';
import { PitchChart } from './pitch-chart.js';
import { WaveStrip } from './wave-strip.js';
import { WakeLock } from './wake-lock.js';
import { midiToNoteName, midiToSingerName } from './notes.js';

const MESSAGES = {
  ready: ['녹음을 누르고 노래해 보세요', '소리는 이 기기에만 남고 어디로도 보내지 않습니다. 새로 녹음하거나 창을 닫으면 지워집니다.'],
  asking: ['마이크를 허용해 주세요', '브라우저가 묻는 창에서 허용을 누르면 바로 녹음합니다.'],
};
const TROUBLES = {
  lost: ['마이크가 끊겼어요', '연결을 확인하고 녹음을 다시 눌러 주세요.'],
  denied: ['마이크가 막혀 있어요', '브라우저의 사이트 설정에서 마이크를 허용하고 녹음을 다시 눌러 주세요.'],
  missing: ['마이크를 찾지 못했어요', '마이크나 이어폰을 꽂고 녹음을 다시 눌러 주세요.'],
  busy: ['다른 앱이 마이크를 쓰고 있어요', '통화나 녹음 앱을 닫고 녹음을 다시 눌러 주세요.'],
  'in-app': ['이 앱 안에서는 마이크를 쓸 수 없어요', '메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리로 열어 주세요.'],
  unsupported: ['이 브라우저에서는 녹음할 수 없어요', '크롬이나 사파리로 열어 주세요.'],
};
const HINT_PULL = '옆으로 밀어 들을 자리를 고르세요';
const HINT_CUT = '최근 2분만 남습니다';
const hintTrouble = (name) => `${TROUBLES[name][0]}. 지금까지의 녹음은 남아 있습니다.`;

const $ = (id) => document.getElementById(id);
const el = {
  stage: $('pitch-stage'),
  field: $('pitch-field'),
  wave: $('pitch-wave'),
  note: $('pitch-note'),
  singer: $('pitch-singer'),
  current: $('pitch-current'),
  message: $('pitch-message'),
  hint: $('pitch-hint'),
};

const nothing = new Track(); // to draw before there is a recording
const chart = new PitchChart($('pitch-canvas'));
const wave = new WaveStrip(el.wave);
const recorder = new Recorder({ mic: new Microphone(), playback: new Playback(), wakeLock: new WakeLock(), onChange });
const transport = new Transport($('transport'), { onPress: (button) => recorder.press(button) });

let view = new PitchView();
let shownTake = null;
let trouble = null;
let hasPulled = false; // then they know how
let drawnAt = 0;
let frame = 0;

function onChange(state, newTrouble) {
  trouble = newTrouble;
  transport.showButtons(state.buttons);
  if (recorder.take !== shownTake) {
    shownTake = recorder.take;
    view = new PitchView(); // another voice may be anywhere
    measure();
  }
  showMessage();
  nextFrame();
}

/* ---------- each picture ---------- */

function nextFrame() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

function tick() {
  if (!view.width) return; // the page opened on the other tab: there is nothing to draw on yet
  const time = performance.now() / 1000;
  const elapsed = Math.min(time - drawnAt, 0.1);
  drawnAt = time;
  recorder.tick(elapsed);
  const { take, cursor, state } = recorder;
  const track = take?.track ?? nothing;
  const last = track.at(cursor);
  const heard = last?.sounding ? last : null;

  // what is being sung nobody knows beforehand; of a recording, all that is on the screen should be in view
  const inView = !state.live && showAllAround(track, cursor);
  if (!inView && heard) view.follow(heard.point.midi, cursor);
  const gliding = view.glide(elapsed);

  chart.draw({ track, view, now: cursor, heard });
  wave.draw({ take, view, now: cursor });
  showNote(last);
  transport.showTime(cursor, take && state.buttons.play ? take.end : null);
  showHint();
  if (state.moving || gliding) nextFrame();
}

// -> did it all fit?
function showAllAround(track, cursor) {
  const { from, to } = view.timesShown(cursor);
  const span = track.span(from, to);
  return span !== null && view.include(span);
}

function showNote(last) {
  el.current.hidden = !recorder.take;
  el.current.classList.toggle('quiet', !last?.sounding);
  setText(el.note, last ? midiToNoteName(last.point.note) : '–');
  setText(el.singer, last ? midiToSingerName(last.point.note) : '');
}

/* ---------- words ---------- */

// two lines in the middle of the chart; never over a recording
function showMessage() {
  const lines = recorder.take ? null : (TROUBLES[trouble] ?? MESSAGES[recorder.state.message]);
  el.message.hidden = !lines;
  el.message.replaceChildren(...(lines ?? []).map((line) => Object.assign(document.createElement('p'), { textContent: line })));
}

// one line under a recording
function showHint() {
  const { take, state } = recorder;
  let text = '';
  if (take && trouble) text = hintTrouble(trouble);
  else if (take?.isCut) text = HINT_CUT;
  else if (take && !state.moving && !hasPulled) text = HINT_PULL;
  el.hint.hidden = !text;
  setText(el.hint, text);
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/* ---------- the size of the chart, and pulling it sideways ---------- */

function measure() {
  const { clientWidth: width, clientHeight: height } = el.field;
  if (!width || !height) return; // the other tab is showing
  const style = getComputedStyle(el.stage);
  const number = (name) => Number(style.getPropertyValue(name));
  view.resize(width, height, { rows: number('--rows'), seconds: number('--seconds'), headroom: number('--headroom') });
  chart.resize(width, height);
  wave.resize(width, el.wave.clientHeight);
  nextFrame();
}

function bindPulling() {
  let from = null;
  el.stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    from = e.clientX;
    el.stage.setPointerCapture(e.pointerId);
  });
  el.stage.addEventListener('pointermove', (e) => {
    if (from === null || e.clientX === from) return;
    pull((from - e.clientX) / view.perSecond);
    from = e.clientX;
  });
  const end = () => {
    from = null;
  };
  el.stage.addEventListener('pointerup', end);
  el.stage.addEventListener('pointercancel', end);
  el.stage.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -0.25, ArrowRight: 0.25 }[e.key];
    if (!step) return;
    e.preventDefault();
    pull(step);
  });
}

function pull(by) {
  if (recorder.take) hasPulled = true;
  recorder.drag(by);
  nextFrame();
}

bindPulling();
new ResizeObserver(measure).observe(el.field);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') recorder.interrupt();
});
onChange(recorder.state, null);

export const pitchTab = {
  enter: measure,
  leave() {
    recorder.interrupt(); // the microphone must not hear the piano of the other tab
  },
};
