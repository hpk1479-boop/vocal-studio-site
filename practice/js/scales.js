// The scales: their notes in semitones above the start note (do), and how the help text writes them down for singing.
export const SCALES = {
  five: {
    label: '5도 스케일',
    offsets: [0, 2, 4, 5, 7, 5, 4, 2, 0],
    sung: '도레미파솔파미레도',
  },
  nine: {
    label: '9도 스케일',
    offsets: [0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2, 0],
    sung: '도레미파솔라시도레도시라솔파미레도',
  },
  onehalf: {
    label: '1.5 스케일',
    offsets: [0, 4, 7, 12, 16, 19, 17, 14, 11, 7, 5, 2, 0],
    sung: '도미솔도미솔 파레시솔파레도 (높은 솔까지 올라갔다가 내려옵니다)',
  },
  repeat: {
    label: '리핏 스케일',
    offsets: [0, 4, 7, 12, 12, 12, 12, 7, 4, 0],
    sung: '도미솔 높은 도 4번 솔미도',
  },
  // the do in the middle ends the first time and begins the second
  leap: {
    label: '브로큰 아르페지오',
    offsets: [0, 7, 4, 12, 7, 4, 0, 7, 4, 12, 7, 4, 0],
    sung: '도솔미 높은 도 솔미도를 이어서 두 번',
  },
  // the only one that begins on its highest note
  reverse: {
    label: '리버스 아르페지오',
    offsets: [12, 7, 4, 0, 4, 7, 12, 7, 4, 0, 4, 7, 12, 7, 4, 0],
    sung: '높은 도에서 솔미도로 내려왔다가 미솔도로 올라가기를 두 번 하고, 솔미도로 내려와 끝',
  },
};

export const SCALE_ORDER = Object.keys(SCALES);

export function scaleSpan(id) {
  return Math.max(...SCALES[id].offsets);
}

export function patternNotes(id, root) {
  return SCALES[id].offsets.map((o) => root + o);
}
