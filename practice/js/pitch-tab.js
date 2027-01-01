// The pitch tab: shows the note that is being sung, and draws the voice as a line.
import { Microphone } from './mic.js';
import { PitchFinder } from './pitch.js';
import { Track } from './track.js';
import { PitchView } from './pitch-view.js';
import { PitchChart } from './pitch-chart.js';
import { PlayButton } from './play-button.js';
import { WakeLock } from './wake-lock.js';
import { midiToNoteName, midiToSingerName } from './notes.js';

const MSG_READY = ['시작을 누르고 노래해 보세요', '소리는 이 기기 안에서만 읽습니다. 녹음하거나 보내지 않습니다.'];
const MSG_ASKING = ['마이크를 허용해 주세요', '브라우저가 묻는 창에서 허용을 누르면 바로 시작합니다.'];
const MSG_LOST = ['마이크가 끊겼어요', '연결을 확인하고 시작을 다시 눌러 주세요.'];
const MSG_FAILED = {
  denied: ['마이크가 막혀 있어요', '브라우저의 사이트 설정에서 마이크를 허용하고 시작을 다시 눌러 주세요.'],
  missing: ['마이크를 찾지 못했어요', '마이크나 이어폰을 꽂고 시작을 다시 눌러 주세요.'],
  busy: ['다른 앱이 마이크를 쓰고 있어요', '통화나 녹음 앱을 닫고 시작을 다시 눌러 주세요.'],
  'in-app': ['이 앱 안에서는 마이크를 쓸 수 없어요', '메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리로 열어 주세요.'],
  unsupported: ['이 브라우저에서는 마이크를 쓸 수 없어요', '크롬이나 사파리로 열어 주세요.'],
};

const READ_EVERY = 0.012; // seconds: once per picture on most screens, every second one on a 120 Hz phone
const FORGET_NOTE = 1.5; // seconds of silence until the big note is gone

const $ = (id) => document.getElementById(id);
const el = {
  stage: $('pitch-stage'),
  note: $('pitch-note'),
  singer: $('pitch-singer'),
  current: $('pitch-current'),
  message: $('pitch-message'),
  hint: $('pitch-hint'),
};

const seconds = () => performance.now() / 1000;

const chart = new PitchChart($('pitch-canvas'));
const mic = new Microphone({ onLost: () => stop(MSG_LOST) });
const wakeLock = new WakeLock();
const button = new PlayButton($('pitch-play'), { onPlay: start, onStop: () => stop() });

let view = new PitchView();
let track = new Track();
let finder = null; // there is one while it listens
let stoppedAt = 0;
let readAt = 0;
let drawnAt = 0;
let frame = 0;

/* ---------- start and stop ---------- */

async function start() {
  button.show({ running: true, canPlay: true });
  say(MSG_ASKING);
  wakeLock.hold();
  let sampleRate;
  try {
    sampleRate = await mic.open();
  } catch (error) {
    stop(MSG_FAILED[error.reason]);
    return;
  }
  if (sampleRate === null) return; // stopped while it asked
  finder = new PitchFinder(sampleRate);
  track = new Track();
  view = new PitchView();
  measure();
  say(null);
  nextFrame();
}

// What was sung stays on the screen.
function stop(message = track.last ? null : MSG_READY) {
  mic.close();
  wakeLock.release();
  if (finder) stoppedAt = seconds();
  finder = null;
  button.show({ running: false, canPlay: true });
  say(message);
  nextFrame();
}

/* ---------- each picture ---------- */

function nextFrame() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

function tick() {
  const time = seconds();
  const elapsed = Math.min(time - drawnAt, 0.1);
  drawnAt = time;
  if (finder) {
    listen(time);
    view.glide(elapsed);
    show(time, liveNote(time));
    nextFrame();
  } else {
    const moving = view.glide(elapsed);
    show(stoppedAt, track.noteAt(stoppedAt - view.back));
    if (moving) nextFrame();
  }
}

function listen(time) {
  if (time - readAt < READ_EVERY) return;
  readAt = time;
  track.add(time, finder.find(mic.read()));
  if (track.isSinging(time)) view.follow(track.last.midi, time);
}

// the note stays readable for a moment after the voice has stopped
function liveNote(time) {
  return track.last && time - track.last.time < FORGET_NOTE ? track.note : null;
}

function show(now, note) {
  const sounding = finder ? track.isSinging(now) : note !== null;
  chart.draw({ track, view, now, note: sounding ? note : null });
  el.current.hidden = !finder && !track.last;
  el.current.classList.toggle('quiet', !sounding);
  setText(el.note, note === null ? '–' : midiToNoteName(note));
  setText(el.singer, note === null ? '' : midiToSingerName(note));
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// two lines in the middle of the chart, or nothing
function say(message) {
  el.message.hidden = !message;
  el.message.replaceChildren(...(message ?? []).map((line) => Object.assign(document.createElement('p'), { textContent: line })));
  el.hint.hidden = Boolean(finder) || Boolean(message) || !track.last;
}

/* ---------- the size of the chart, and looking back ---------- */

function measure() {
  const { clientWidth: width, clientHeight: height } = el.stage;
  if (!width || !height) return; // the other tab is showing
  const style = getComputedStyle(el.stage);
  view.resize(width, height, {
    rows: Number(style.getPropertyValue('--rows')),
    seconds: Number(style.getPropertyValue('--seconds')),
    headroom: Number(style.getPropertyValue('--headroom')),
  });
  chart.resize(width, height);
  nextFrame();
}

// pull the stopped line to the right to see what came before; the note under the upright line is named
function bindLookingBack() {
  let from = null;
  el.stage.addEventListener('pointerdown', (e) => {
    if (finder || !track.last || e.button > 0) return;
    from = e.clientX;
    el.stage.setPointerCapture(e.pointerId);
  });
  el.stage.addEventListener('pointermove', (e) => {
    if (from === null || finder) return;
    lookBack((e.clientX - from) / view.perSecond);
    from = e.clientX;
  });
  const end = () => {
    from = null;
  };
  el.stage.addEventListener('pointerup', end);
  el.stage.addEventListener('pointercancel', end);
  el.stage.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: 0.25, ArrowRight: -0.25 }[e.key];
    if (!step || finder || !track.last) return;
    e.preventDefault();
    lookBack(step);
  });
}

function lookBack(by) {
  view.pullBack(by, stoppedAt - track.first.time);
  const { from, to } = view.timesShown(stoppedAt);
  const span = track.span(from, to);
  if (span) view.include(span);
  nextFrame();
}

bindLookingBack();
new ResizeObserver(measure).observe(el.stage);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') leave();
});
button.show({ running: false, canPlay: true });
say(MSG_READY);

function leave() {
  if (button.running) stop();
}

export const pitchTab = { enter: measure, leave };
