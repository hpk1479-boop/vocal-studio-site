// The recorder: what its three buttons do at each moment. Every state is an object that knows which faces the buttons
// have, what a press leads to, and how the cursor (the moment of the recording at the upright line) moves.
import { Take } from './take.js';

const AT_THE_END = 0.15; // seconds: nearer to the end than this, play begins from the start
const PULL = 0.12; // how strongly the cursor is drawn to the newest sound, see Recording

const face = (icon, label) => ({ icon, label });
const PLAY = face('play', '재생');
const STOP = face('stop', '정지');

class State {
  buttons = { play: null, record: null, stop: null }; // null: cannot be pressed
  moving = false; // does the cursor run by itself?
  isLive = false; // is it a voice that is being sung right now?
  canKeep = false; // is there a finished piece of sound to save?
  message = null; // what to tell the singer: 'ready' or 'asking'

  constructor(recorder) {
    this.recorder = recorder;
  }

  // the time to show, and the length of the recording or null while that is still growing
  get clock() {
    const { take, cursor } = this.recorder;
    return take ? { time: cursor - take.start, total: take.length } : { time: 0, total: null };
  }

  enter() {}
  leave() {}
  play() {}
  record() {}
  stop() {}
  drag() {}
  interrupt() {} // the page is hidden, or the other tab is opened
  tick() {}
}

class Empty extends State {
  buttons = { play: null, record: face('record', '녹음'), stop: null };
  message = 'ready';

  record() { this.recorder.go(new Opening(this.recorder, this, null)); }
}

// Waiting for the microphone. Until it is there nothing is lost: what was recorded before is still on the screen.
class Opening extends State {
  buttons = { play: null, record: null, stop: STOP };
  message = 'asking';

  // back: where to return when it fails. take: the recording to go on with, or null for a new one.
  constructor(recorder, back, take) {
    super(recorder);
    this.back = back;
    this.take = take;
  }

  async enter() {
    const { recorder } = this;
    let rate;
    try {
      rate = await recorder.mic.open(this.take?.rate);
    } catch (error) {
      recorder.mic.close();
      recorder.go(this.back, error.reason);
      return;
    }
    if (rate === null) return; // given up meanwhile
    const before = { take: recorder.take, state: this.back, cursor: recorder.cursor };
    recorder.take = this.take ?? new Take(rate);
    recorder.go(new Recording(recorder, before));
  }

  stop() {
    this.recorder.mic.close();
    this.recorder.go(this.back);
  }

  interrupt() { this.stop(); }
}

class Recording extends State {
  buttons = { play: null, record: face('pause', '녹음 일시정지'), stop: STOP };
  moving = true;
  isLive = true;

  // before: what was there, { take, state, cursor }. It comes back when not a sound is recorded.
  constructor(recorder, before) {
    super(recorder);
    this.before = before;
  }

  get clock() { return { time: this.recorder.cursor, total: null }; }

  enter() {
    const { recorder } = this;
    recorder.cursor = recorder.take.end;
    recorder.wakeLock.hold();
    recorder.mic.listen({
      onSound: (samples) => recorder.take.hear(samples),
      onLost: () => this.#rest(Held, 'lost'),
    });
  }

  leave() {
    const { recorder } = this;
    recorder.mic.close();
    recorder.wakeLock.release();
    recorder.take.pause();
    recorder.cursor = recorder.take.end;
  }

  #rest(Next, trouble = null) {
    const { recorder, before } = this;
    if (recorder.take.length > 0) {
      recorder.go(new Next(recorder), trouble);
      return;
    }
    recorder.go(before.state, trouble, before.take);
    if (before.take) recorder.moveTo(before.cursor);
  }

  record() { this.#rest(Held); }

  stop() {
    this.#rest(Done);
    const { recorder } = this;
    if (recorder.take) recorder.moveTo(recorder.take.start);
  }

  interrupt() { this.record(); }

  // Sound arrives in bursts. The cursor runs evenly and is only drawn towards the newest sound, so the line flows.
  tick(elapsed) {
    const { recorder } = this;
    const next = recorder.cursor + elapsed;
    recorder.cursor = Math.max(next + (recorder.take.end - next) * PULL, 0);
  }
}

// a recording that is not running: it can be pulled sideways and played
class Resting extends State {
  canKeep = true;

  drag(by) { this.recorder.moveTo(this.recorder.cursor + by); }

  play() { this.recorder.go(new Playing(this.recorder, this)); }
}

// the recording is paused and can go on
class Held extends Resting {
  buttons = { play: PLAY, record: face('record', '이어서 녹음'), stop: STOP };

  record() { this.recorder.go(new Opening(this.recorder, this, this.recorder.take)); }

  stop() { this.recorder.goToStart(new Done(this.recorder)); }
}

// the recording is finished: the next one takes its place
class Done extends Resting {
  buttons = { play: PLAY, record: face('record', '새로 녹음'), stop: STOP };

  record() { this.recorder.go(new Opening(this.recorder, this, null)); }

  stop() { this.recorder.goToStart(this); }
}

class Playing extends State {
  buttons = { play: face('pause', '재생 일시정지'), record: null, stop: STOP };
  moving = true;
  canKeep = true;

  // rest: Held or Done, where it goes back to
  constructor(recorder, rest) {
    super(recorder);
    this.rest = rest;
  }

  enter() {
    const { recorder } = this;
    const { take } = recorder;
    if (recorder.cursor > take.end - AT_THE_END) recorder.moveTo(take.start);
    recorder.wakeLock.hold();
    recorder.playback.start(take, recorder.cursor, {
      onEnd: () => {
        recorder.go(this.rest);
        recorder.moveTo(take.end);
      },
      onLost: () => this.play(),
    });
  }

  leave() {
    this.recorder.playback.stop();
    this.recorder.wakeLock.release();
  }

  play() { this.recorder.go(new Paused(this.recorder, this.rest)); }

  stop() { this.recorder.goToStart(this.rest); }

  drag(by) {
    this.play();
    this.recorder.drag(by);
  }

  interrupt() { this.play(); }

  tick() { this.recorder.moveTo(this.recorder.playback.position); }
}

// playing is paused
class Paused extends Resting {
  constructor(recorder, rest) {
    super(recorder);
    this.rest = rest;
    this.buttons = { play: PLAY, record: rest.buttons.record, stop: STOP };
  }

  play() { this.recorder.go(new Playing(this.recorder, this.rest)); }

  record() { this.rest.record(); }

  stop() { this.recorder.goToStart(this.rest); }
}

export class Recorder {
  take = null;
  cursor = 0; // seconds of recorded sound

  // onChange(state, trouble): trouble is why the microphone is gone, see mic.js, or 'lost'
  constructor({ mic, playback, wakeLock, onChange }) {
    Object.assign(this, { mic, playback, wakeLock, onChange });
    this.state = new Empty(this);
  }

  // take: another recording to show from now on
  go(state, trouble = null, take = this.take) {
    this.state.leave();
    this.state = state;
    if (take !== this.take) {
      this.take = take;
      this.cursor = take?.end ?? 0;
    }
    state.enter();
    if (this.state === state) this.onChange(state, trouble);
  }

  // what the stop button always does: the time goes back to zero
  goToStart(state) {
    this.go(state);
    this.moveTo(this.take.start);
  }

  moveTo(time) { this.cursor = Math.min(Math.max(time, this.take.start), this.take.end); }

  press(button) { this.state[button](); }

  drag(by) { this.state.drag(by); }

  interrupt() { this.state.interrupt(); }

  tick(elapsed) { this.state.tick(elapsed); }
}
