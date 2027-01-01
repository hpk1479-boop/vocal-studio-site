// Keeps a recording: makes the file, and gives it to the device or to another app. The film of a recording is made once.
import { makeFilm } from './film.js';
import { wavOf } from './wav.js';
import { two } from './clock.js';

const WORDS = {
  ready: '영상이 준비됐습니다. 공유를 한 번 더 눌러 주세요.',
  failed: '영상을 만들지 못했습니다. 한 번 더 눌러 주세요.',
  soundOnly: '영상을 만들 수 없어 소리만 담았습니다.',
  making: (part) => `영상을 만드는 중 ${Math.round(part * 100)}%`,
};
const ENDINGS = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'audio/wav': 'wav' };

// '녹음 2027-01-01 15시30분.mp4'
export function fileName(date, ending) {
  const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
  return `녹음 ${day} ${two(date.getHours())}시${two(date.getMinutes())}분.${ending}`;
}

// Phones can hand a file to other apps. Computers mostly can too, but there the file itself is what people want.
export function canShare() {
  const isPhone = matchMedia('(pointer: coarse)').matches;
  return isPhone && Boolean(navigator.canShare?.({ files: [new File([''], 'a.mp4', { type: 'video/mp4' })] }));
}

export class Keeper {
  words = ''; // what to tell about it
  #file = null; // of the recording as it is now
  #giveUp = null; // while a film is being made
  #failures = 0;

  constructor({ colours, wakeLock, onChange, film = makeFilm, doc = document }) {
    Object.assign(this, { colours, wakeLock, onChange, film, doc });
  }

  get isBusy() { return this.#giveUp !== null; }

  // The recording is about to change: what was made of it is of no use any more, and large.
  startOver() {
    this.#file = null;
    this.#failures = 0;
    this.cancel();
  }

  cancel() {
    this.#giveUp?.abort();
    this.#rest('');
  }

  async save(take) {
    const file = await this.#fileOf(take);
    if (file) download(file);
  }

  async share(take) {
    const file = await this.#fileOf(take);
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // browsers open the share window only right after a press, and making the film may have taken longer
      if (error.name === 'NotAllowedError') this.#say(WORDS.ready);
      else if (error.name !== 'AbortError') download(file);
    }
  }

  // -> the file, or null when it was given up or has to be tried again
  async #fileOf(take) {
    if (this.#file) {
      this.#say('');
      return this.#file;
    }
    const giveUp = new AbortController();
    this.#giveUp = giveUp;
    this.wakeLock.hold();
    let film = null;
    let words = '';
    try {
      film = await this.#make(take, giveUp.signal);
      if (!film) words = WORDS.soundOnly; // this browser cannot do it
    } catch (error) {
      if (giveUp.signal.aborted) return null; // another film may be on its way by now
      console.error(error);
      this.#failures++;
      words = this.#failures > 1 ? WORDS.soundOnly : WORDS.failed;
    }
    if (giveUp.signal.aborted) return null;
    this.#rest(words);
    if (words === WORDS.failed) return null;
    const blob = film ?? wavOf(take.tape); // the sound alone is better than nothing
    const file = new File([blob], fileName(take.madeAt, ENDINGS[blob.type]), { type: blob.type });
    if (film || !this.#failures) this.#file = file;
    return file;
  }

  // A phone may take the encoder away from a page that is hidden. Then the film is begun again when it is back.
  async #make(take, signal) {
    for (;;) {
      let wasHidden = this.doc.visibilityState === 'hidden';
      const watch = () => { wasHidden = true; };
      this.doc.addEventListener('visibilitychange', watch);
      this.#say(WORDS.making(0));
      try {
        return await this.film(take, { colours: this.colours, signal, onProgress: (part) => signal.aborted || this.#say(WORDS.making(part)) });
      } catch (error) {
        if (signal.aborted || !wasHidden) throw error;
      } finally {
        this.doc.removeEventListener('visibilitychange', watch);
      }
      await this.#untilVisible(signal);
    }
  }

  #untilVisible(signal) {
    return new Promise((resolve, reject) => {
      const look = () => {
        if (this.doc.visibilityState === 'hidden' && !signal.aborted) return;
        this.doc.removeEventListener('visibilitychange', look);
        if (signal.aborted) reject(signal.reason);
        else resolve();
      };
      this.doc.addEventListener('visibilitychange', look);
      signal.addEventListener('abort', look, { once: true });
      look();
    });
  }

  #rest(words) {
    this.#giveUp = null;
    this.wakeLock.release();
    this.#say(words);
  }

  #say(words) {
    this.words = words;
    this.onChange();
  }
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // the browser may still be reading it
}
