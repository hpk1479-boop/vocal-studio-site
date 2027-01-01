// One encoder of the browser and what comes out of it.
const WAITING = 8; // pieces handed over and not yet done

export const canEncode = async (Encoder, setup) => Boolean((await Encoder.isConfigSupported(setup).catch(() => null))?.supported);

export class Encoding {
  config = null; // what a player has to know beforehand
  #error = null;
  #wake = () => {};

  // onChunk(data, chunk): data is a Uint8Array
  constructor(Encoder, setup, onChunk) {
    this.encoder = new Encoder({
      output: (chunk, about) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        this.config ??= copyOf(about?.decoderConfig?.description);
        onChunk(data, chunk);
      },
      error: (error) => {
        this.#error = error;
        this.#wake();
      },
    });
    this.encoder.addEventListener('dequeue', () => this.#wake());
    this.encoder.configure(setup);
  }

  // Waits until it can take more. No timers: a hidden page gets those only once a second.
  async room() {
    while (this.encoder.encodeQueueSize > WAITING && !this.#error) await new Promise((resolve) => { this.#wake = resolve; });
    if (this.#error) throw this.#error;
  }

  async finish() {
    await this.encoder.flush();
    if (this.#error) throw this.#error;
  }

  close() {
    if (this.encoder.state !== 'closed') this.encoder.close();
  }
}

function copyOf(buffer) {
  if (!buffer) return null;
  return ArrayBuffer.isView(buffer) ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength).slice() : new Uint8Array(buffer).slice();
}
