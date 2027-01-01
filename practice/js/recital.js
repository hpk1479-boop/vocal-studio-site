// A run of the scale: waiting, loading or playing. Every state is an object that knows what a press, another setting
// or a pressed key means to it. The recorder of the other tab is built the same way.
import { Player } from './player.js';
import { firstRoot, nextRoot, buildRound, stepMidis } from './sequence.js';

const LAST_NOTE = 300; // ms: the last note may finish before the screen goes back

class State {
  isRunning = false;
  followsSettings = false; // does the page show where a run would start?
  message = null; // what to tell the player meanwhile: 'loading'

  constructor(recital) {
    this.recital = recital;
  }

  enter() {}
  leave() {}
  play() {}
  stop() {}
  restart() {}
  startFrom() { return false; } // is the pressed key taken as the new start note?
  interrupt() { this.stop(); } // the speaker is gone
}

class Waiting extends State {
  followsSettings = true;

  play() {
    if (firstRoot(this.recital.setup)) this.recital.go(new Loading(this.recital));
  }
}

class Loading extends State {
  isRunning = true;
  followsSettings = true;
  message = 'loading';

  async enter() {
    const { recital } = this;
    try {
      await recital.piano.wake();
    } catch {
      if (recital.state === this) recital.go(new Waiting(recital), 'failed');
      return;
    }
    if (recital.state !== this) return; // stopped meanwhile
    recital.go(firstRoot(recital.setup) ? new Playing(recital) : new Waiting(recital));
  }

  stop() { this.recital.go(new Waiting(this.recital)); }
}

// It is handed to the player one round at a time. When a round is done the next one is worked out from the settings
// as they are at that moment, so changing the range or the direction never cuts the sound.
class Playing extends State {
  isRunning = true;
  #round = null; // { root, travel }: the round handed over last
  #shownRoot = null;
  #timers = new Set();

  constructor(recital) {
    super(recital);
    this.player = new Player({
      piano: recital.piano,
      onNote: (...note) => this.#show(...note),
      onEnd: () => this.#later(() => recital.go(new Waiting(recital), 'finished'), LAST_NOTE),
    });
  }

  enter() {
    this.recital.wakeLock.hold();
    this.#begin(firstRoot(this.recital.setup));
  }

  leave() {
    this.player.close();
    this.#forget();
    this.recital.wakeLock.release();
  }

  stop() { this.recital.go(new Waiting(this.recital)); }

  interrupt() { this.recital.go(new Waiting(this.recital), 'lost'); }

  restart() {
    const first = firstRoot(this.recital.setup);
    if (first) this.#begin(first);
  }

  startFrom(root) {
    const first = firstRoot({ ...this.recital.setup, fromRoot: root });
    if (first) this.#begin(first);
    else this.recital.view.onOutside(root);
    return Boolean(first);
  }

  // cuts off what is playing and goes on with this round
  #begin(round) {
    const { setup } = this.recital;
    this.#forget();
    this.#round = round;
    this.player.start(buildRound(setup.scaleId, round.root), {
      notesPerSecond: () => setup.notesPerSecond,
      more: () => this.#next(),
    });
  }

  #next() {
    const { setup } = this.recital;
    const next = nextRoot({ ...setup, ...this.#round });
    if (!next) return null;
    this.#round = next;
    return buildRound(setup.scaleId, next.root);
  }

  // The player works a little ahead. The page shows a note when it is heard.
  #show(step, when, length) {
    const { view, piano } = this.recital;
    const midis = stepMidis(step);
    const start = piano.msUntilHeard(when);
    this.#later(() => {
      if (step.root !== this.#shownRoot) {
        view.onRound(step.root, this.#shownRoot);
        this.#shownRoot = step.root;
      }
      view.onLight(midis, true);
    }, start);
    this.#later(() => view.onLight(midis, false), start + length * 1000);
  }

  #later(act, ms) {
    const id = setTimeout(() => {
      this.#timers.delete(id);
      act();
    }, ms);
    this.#timers.add(id);
  }

  #forget() {
    for (const id of this.#timers) clearTimeout(id);
    this.#timers.clear();
    this.#shownRoot = null;
    this.recital.view.onDark();
  }
}

export class Recital {
  // setup: the settings, read as they are at each moment.
  // view: { onChange(state, news), onRound(root, before), onLight(midis, on), onDark(), onOutside(root) }
  // news: why it stopped by itself: 'finished', 'failed' (no sounds) or 'lost' (no speaker)
  constructor({ piano, setup, wakeLock, view }) {
    Object.assign(this, { piano, setup, wakeLock, view });
    this.state = new Waiting(this);
  }

  go(state, news = null) {
    this.state.leave();
    this.state = state;
    state.enter();
    if (this.state === state) this.view.onChange(state, news);
  }

  play() { this.state.play(); }

  stop() { this.state.stop(); }

  // from the beginning, when it plays: another scale starts at once
  restart() { this.state.restart(); }

  startFrom(root) { return this.state.startFrom(root); }

  interrupt() { this.state.interrupt(); }
}
