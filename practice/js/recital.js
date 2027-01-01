// Playing the scale: waiting, loading or playing. What is played is a route, see routes.js. Every state is an object that knows what a press, another setting
// or a pressed key means to it. The recorder of the other tab is built the same way.
import { Player } from './player.js';
import { buildRound, stepMidis } from './sequence.js';
import { Run, Once } from './routes.js';

const LAST_NOTE = 300; // ms: the last note may finish before the screen goes back

class State {
  isRunning = false;
  followsSettings = false; // is the page free to show changed settings?
  showsStart = false; // does the page go to where a run would start?
  message = null; // what to tell the player meanwhile: 'loading'

  constructor(recital) {
    this.recital = recital;
  }

  enter() {}
  leave() {}
  play() {}
  stop() {}
  restart() {}
  startFrom() { return false; } // is the pressed key taken as the start note?
  interrupt() { this.stop(); } // the speaker is gone

  begin(route) { this.recital.go(new Loading(this.recital, route)); }

  // begins the route if the scale has room there, and says so if not
  take(route) {
    const { setup, view } = this.recital;
    const fits = Boolean(route.first(setup));
    if (fits) this.begin(route);
    else view.onOutside(route.root, route.edge);
    return fits;
  }
}

class Waiting extends State {
  followsSettings = true;

  // route: what was played before
  constructor(recital, route = new Run()) {
    super(recital);
    this.showsStart = route.returns;
  }

  play() {
    const run = new Run();
    if (run.first(this.recital.setup)) this.begin(run);
  }

  startFrom(root) { return this.recital.setup.scaleId !== null && this.take(new Once(root)); }
}

class Loading extends State {
  isRunning = true;
  followsSettings = true;
  message = 'loading';

  constructor(recital, route) {
    super(recital);
    this.route = route;
    this.showsStart = route.returns;
  }

  async enter() {
    const { recital, route } = this;
    try {
      await recital.piano.wake();
    } catch {
      if (recital.state === this) recital.go(new Waiting(recital, route), 'failed');
      return;
    }
    if (recital.state !== this) return; // stopped meanwhile
    recital.go(route.first(recital.setup) ? new Playing(recital, route) : new Waiting(recital, route));
  }

  stop() { this.recital.go(new Waiting(this.recital, this.route)); }

  startFrom(root) { return this.take(this.route.from(root)); }
}

// It is handed to the player one round at a time. When a round is done the next one is worked out from the settings
// as they are at that moment, so changing the range or the direction never cuts the sound.
class Playing extends State {
  isRunning = true;
  #round = null; // { root, travel }: the round handed over last
  #shownRoot = null;
  #timers = new Set();

  constructor(recital, route) {
    super(recital);
    this.route = route;
    this.player = new Player({
      piano: recital.piano,
      onNote: (...note) => this.#show(...note),
      onEnd: () => this.#later(() => recital.go(new Waiting(recital, this.route), 'finished'), LAST_NOTE),
    });
  }

  enter() {
    this.recital.wakeLock.hold();
    this.begin(this.route);
  }

  leave() {
    this.player.close();
    this.#forget();
    this.recital.wakeLock.release();
  }

  stop() { this.recital.go(new Waiting(this.recital, this.route)); }

  interrupt() { this.recital.go(new Waiting(this.recital, this.route), 'lost'); }

  restart() { this.take(this.route.again()); }

  startFrom(root) { return this.take(this.route.from(root)); }

  // cuts off what is playing and goes on with this route
  begin(route) {
    const { setup } = this.recital;
    this.#forget();
    this.route = route;
    this.#round = route.first(setup);
    this.player.start(buildRound(setup.scaleId, this.#round.root), {
      notesPerSecond: () => setup.notesPerSecond,
      more: () => this.#next(),
    });
  }

  #next() {
    const { setup } = this.recital;
    const next = this.route.next(setup, this.#round);
    if (!next) return null;
    this.#round = next;
    return buildRound(setup.scaleId, next.root);
  }

  // The player works a little ahead. The page shows a note when it is heard.
  #show(step, when, length) {
    const { view, piano, setup } = this.recital;
    const midis = stepMidis(step);
    const start = piano.msUntilHeard(when);
    this.#later(() => {
      if (step.root !== this.#shownRoot) {
        view.onRound(step.root, this.route.progress(setup, step.root, this.#shownRoot));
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
  // view: { onChange(state, news), onRound(root, progress), onLight(midis, on), onDark(), onOutside(root, edge) }
  // progress and edge: see routes.js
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

  // when it plays: another scale starts at once
  restart() { this.state.restart(); }

  // A key of the piano was pressed. False: it is just a key and has to sound by itself.
  startFrom(root) { return this.state.startFrom(root); }

  interrupt() { this.state.interrupt(); }
}
