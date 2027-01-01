// Keeps a recording: makes the file, and gives it to the device or to another app. The film of a recording is made once.
import { makeFilm } from './film.js';
import { wavOf } from './wav.js';

// '녹음 2027-01-01 15시30분.mp4'
export function fileName(date, ending) {
  const two = (n) => String(n).padStart(2, '0');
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
  #made = null; // { take, end, file }
  #giveUp = null; // while a film is being made

  constructor({ colours, wakeLock, onChange }) {
    Object.assign(this, { colours, wakeLock, onChange });
  }

  get isBusy() { return this.#giveUp !== null; }

  cancel() {
    this.#giveUp?.abort();
    this.#giveUp = null;
    this.wakeLock.release();
    this.#say('');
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
      this.#say('');
    } catch (error) {
      // browsers open the share window only right after a press, and making the film may have taken longer
      if (error.name === 'NotAllowedError') this.#say('영상이 준비됐습니다. 공유를 한 번 더 눌러 주세요.');
      else if (error.name !== 'AbortError') download(file);
    }
  }

  // -> the file, or null when it was given up
  async #fileOf(take) {
    if (this.#made?.take === take && this.#made.end === take.end) return this.#made.file;
    const { end } = take;
    const giveUp = new AbortController();
    this.#giveUp = giveUp;
    this.wakeLock.hold();
    this.#say('영상을 만드는 중 0%');
    let film = null;
    try {
      film = await makeFilm(take, {
        colours: this.colours,
        signal: giveUp.signal,
        onProgress: (part) => giveUp.signal.aborted || this.#say(`영상을 만드는 중 ${Math.round(part * 100)}%`),
      });
    } catch (error) {
      if (!giveUp.signal.aborted) console.error(error); // the sound alone is better than nothing
    }
    if (giveUp.signal.aborted) return null; // another film may be on its way by now
    this.#giveUp = null;
    this.wakeLock.release();
    this.#say('');
    const file = film
      ? new File([film], fileName(take.madeAt, 'mp4'), { type: 'video/mp4' })
      : new File([wavOf(take.tape)], fileName(take.madeAt, 'wav'), { type: 'audio/wav' });
    this.#made = { take, end, file };
    if (!film) this.#say('이 브라우저에서는 영상을 만들 수 없어 소리만 담았습니다.');
    return file;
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
