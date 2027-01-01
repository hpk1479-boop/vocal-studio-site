// Runs beside the page, on the audio thread: passes the microphone's sound on in pieces of a sixtieth of a second.
const FADE = 0.005; // seconds: every recording begins softly, so that joined ones do not click

class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = Math.round(sampleRate / 60);
    this.piece = new Float32Array(this.size);
    this.filled = 0;
    this.gain = 0;
  }

  process([input]) {
    const sound = input[0];
    if (!sound) return true;
    for (let i = 0; i < sound.length; i++) {
      if (this.gain < 1) this.gain = Math.min(this.gain + 1 / (FADE * sampleRate), 1);
      this.piece[this.filled++] = sound[i] * this.gain;
      if (this.filled === this.size) {
        this.port.postMessage(this.piece, [this.piece.buffer]);
        this.piece = new Float32Array(this.size);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('tap', Tap);
