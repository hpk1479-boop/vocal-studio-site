// The pitch tab: records a voice, draws it as a line over its wave, names the note, plays it back, and saves
// it as a film.
import { Microphone } from './mic.js';
import { Playback } from './playback.js';
import { Recorder } from './recorder.js';
import { Transport } from './transport.js';
import { PitchScene } from './pitch-scene.js';
import { pageLook } from './page-look.js';
import { Keeper, canShare } from './keeper.js';
import { WakeLock } from './wake-lock.js';
import { bindPull } from './pulling.js';
import { setText } from './dom.js';
import { KEPT_MINUTES } from './take.js';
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
  offline: ['녹음 준비를 마치지 못했어요', '인터넷 연결을 확인하고 녹음을 다시 눌러 주세요.'],
  'in-app': ['이 앱 안에서는 마이크를 쓸 수 없어요', '메뉴에서 "다른 브라우저로 열기"를 눌러 크롬이나 사파리로 열어 주세요.'],
  unsupported: ['이 브라우저에서는 녹음할 수 없어요', '크롬이나 사파리로 열어 주세요.'],
};
const HINT_PULL = '옆으로 밀어 들을 자리를 고르세요';
const HINT_CUT = `최근 ${KEPT_MINUTES}분만 남습니다`;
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

const SHARPEST = 2; // pixels per pixel: more is work that nobody sees

const colours = pageLook({ stage: el.stage, logo: document.querySelector('.logo') });
const scene = new PitchScene({ chart: $('pitch-canvas'), wave: el.wave, colours });
const keeper = new Keeper({ colours, wakeLock: new WakeLock(), onChange: onKeeperChange });
const sharing = canShare();
const recorder = new Recorder({ mic: new Microphone(), playback: new Playback(), wakeLock: new WakeLock(), onChange });
const transport = new Transport($('transport'), {
  onPress: (button) => recorder.press(button),
  onKeep: (how) => (keeper.isBusy ? keeper.cancel() : keeper[how](recorder.take)),
});

let shownTake = null;
let trouble = null;
let hasPulled = false; // then they know how
let drawnAt = null; // while the picture stands still
let frame = 0;

function onChange(state, newTrouble) {
  trouble = newTrouble;
  transport.showButtons(state.buttons);
  transport.showRecording(state.isLive);
  if (!state.canKeep) keeper.startOver(); // singing comes first
  if (recorder.take !== shownTake) {
    shownTake = recorder.take;
    scene.startOver();
  }
  showKeepers();
  showMessage();
  nextFrame();
}

function onKeeperChange() {
  showKeepers();
  nextFrame();
}

function showKeepers() {
  const can = recorder.state.canKeep;
  const busy = keeper.isBusy;
  transport.showKeepers({ save: can ? (busy ? '취소' : '저장') : null, share: can && sharing && !busy ? '공유' : null });
}

/* ---------- each picture ---------- */

function nextFrame() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(tick);
}

function tick() {
  if (!scene.isReady) return; // the page opened on the other tab: there is nothing to draw on yet
  if (recorder.state.moving) nextFrame(); // first of all: should one picture fail, the ones after it still come
  const time = performance.now() / 1000;
  const elapsed = drawnAt === null ? 0 : Math.min(time - drawnAt, 0.1);
  recorder.tick(elapsed);
  const { take, cursor, state } = recorder;
  const moment = { take, cursor, elapsed };
  const { last, moving } = state.isLive ? scene.drawLive(moment) : scene.drawRecorded(moment);
  showNote(last);
  transport.showTime(state.clock);
  showHint();
  const goesOn = state.moving || moving;
  drawnAt = goesOn ? time : null;
  if (goesOn) nextFrame();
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
  if (keeper.words) text = keeper.words; // the newest news
  else if (take && state.message) [text] = MESSAGES[state.message];
  else if (take && trouble) text = hintTrouble(trouble);
  else if (take?.isCut) text = HINT_CUT;
  else if (take && !state.moving && !hasPulled) text = HINT_PULL;
  el.hint.hidden = !text;
  setText(el.hint, text);
}

/* ---------- the size of the chart, and pulling it sideways ---------- */

function measure() {
  const { clientWidth: width, clientHeight: height } = el.field;
  if (!width || !height) return; // the other tab is showing
  const style = getComputedStyle(el.stage);
  const number = (name) => Number(style.getPropertyValue(name));
  scene.resize({
    width,
    height,
    waveHeight: el.wave.clientHeight,
    ratio: Math.min(window.devicePixelRatio || 1, SHARPEST),
    rows: number('--rows'),
    seconds: number('--seconds'),
    headroom: number('--headroom'),
  });
  el.stage.style.setProperty('--names', `${scene.namesWidth}px`);
  nextFrame();
}

// to the left is later
bindPull(el.stage, (pixels) => pull(-scene.secondsIn(pixels)));
el.stage.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: -0.25, ArrowRight: 0.25 }[e.key];
  if (!step) return;
  e.preventDefault();
  pull(step);
});

function pull(by) {
  const before = recorder.cursor;
  recorder.drag(by);
  if (recorder.cursor !== before) hasPulled = true;
  nextFrame();
}

document.fonts.addEventListener('loadingdone', nextFrame); // the names of the notes were drawn with another typeface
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
