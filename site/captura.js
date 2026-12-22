/* Microfone em PCM de 16 bits a 16 kHz, blocos de 40 ms, seja qual for a taxa do aparelho. */
class Captura extends AudioWorkletProcessor {
  constructor() { super(); this.passo = sampleRate / 16000; this.soma = 0; this.n = 0; this.pos = 0; this.b = new Int16Array(640); this.i = 0; }
  process(e) {
    const x = e[0][0];
    if (x) for (let k = 0; k < x.length; k++) {
      this.soma += x[k]; this.n++; this.pos++;
      if (this.pos >= this.passo) {
        this.pos -= this.passo;
        this.b[this.i++] = Math.max(-1, Math.min(1, this.soma / this.n)) * 32767; this.soma = 0; this.n = 0;
        if (this.i === 640) { const c = this.b.slice(); this.port.postMessage(c.buffer, [c.buffer]); this.i = 0; }
      }
    }
    return true;
  }
}
registerProcessor('captura', Captura);
