// One button that starts the scale and, once it runs, stops it. The page holds both faces; this shows the right one.
export class PlayButton {
  constructor(button, { onPlay, onStop }) {
    this.button = button;
    this.playFace = button.querySelector('[data-face="play"]');
    this.stopFace = button.querySelector('[data-face="stop"]');
    this.running = false;
    button.addEventListener('click', () => (this.running ? onStop() : onPlay()));
  }

  // canPlay only matters while nothing runs: a run can always be stopped.
  show({ running, canPlay }) {
    this.running = running;
    this.button.disabled = !running && !canPlay;
    this.button.classList.toggle('running', running);
    this.playFace.hidden = running;
    this.stopFace.hidden = !running;
  }
}
