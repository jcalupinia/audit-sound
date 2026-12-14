// Audit Sound · Karaoke Engine — Transpositor de tono (AudioWorkletProcessor).
//
// Desplaza el tono SIN alterar el tempo, con una linea de retardo de dos tomas
// y cruce de ganancia (el clasico "delay-line pitch shifter"). La entrada
// llega a velocidad normal, por lo que el tempo y la sincronizacion de la
// letra no se tocan; solo cambia la altura.
//
// Por que esta tecnica y no un vocoder de fase: cabe en un worklet sin FFT ni
// dependencias, no introduce latencia perceptible y su calidad es suficiente
// para una pista de acompanamiento en +-6 semitonos, que es el rango util para
// adaptar una cancion a la voz de quien canta. Por encima de ~4 semitonos
// aparece el "warble" tipico del metodo: documentado, no oculto.
//
// Se carga con audioWorklet.addModule('.../pitch-worklet.js').

const MAX_SEMITONES = 12;

class PitchShiftProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{
      name: 'semitones',
      defaultValue: 0,
      minValue: -MAX_SEMITONES,
      maxValue: MAX_SEMITONES,
      automationRate: 'k-rate',
    }];
  }

  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    // La ventana fija el compromiso: corta = menos eco, mas warble.
    this.windowSize = Math.max(256, Math.floor((opts.windowMs || 60) * sampleRate / 1000));
    this.bufferSize = this.windowSize * 4;
    this.channels = [];
    this.writeIndex = 0;
    this.readOffset = 0;   // posicion fraccionaria de la primera toma
    this.bypass = true;
  }

  _ensureChannels(count) {
    while (this.channels.length < count) {
      this.channels.push(new Float32Array(this.bufferSize));
    }
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output.length) return true;
    if (!input || !input.length) {
      for (const ch of output) ch.fill(0);
      return true;
    }

    const semitones = parameters.semitones[0];
    const frames = output[0].length;
    const chCount = Math.min(input.length, output.length);
    this._ensureChannels(chCount);

    // Paso exacto 0 => copia directa, sin coste ni artefactos.
    if (Math.abs(semitones) < 1e-6) {
      for (let c = 0; c < chCount; c++) {
        output[c].set(input[c]);
        // Mantenemos el buffer al dia para que un cambio de tono no empiece en silencio.
        const buf = this.channels[c];
        let w = this.writeIndex;
        for (let i = 0; i < frames; i++) {
          buf[w] = input[c][i];
          w = (w + 1) % this.bufferSize;
        }
      }
      this.writeIndex = (this.writeIndex + frames) % this.bufferSize;
      this.readOffset = 0;
      this.bypass = true;
      return true;
    }

    if (this.bypass) {
      // Arrancamos la toma de lectura justo una ventana por detras de la
      // escritura, para que haya material y el cruce no chasquee.
      this.readOffset = 0;
      this.bypass = false;
    }

    const ratio = Math.pow(2, semitones / 12);
    const step = ratio - 1;           // deriva por muestra entre lectura y escritura
    const win = this.windowSize;
    const size = this.bufferSize;

    for (let c = 0; c < chCount; c++) {
      const buf = this.channels[c];
      const inCh = input[c];
      const outCh = output[c];
      let write = this.writeIndex;
      let offset = this.readOffset;

      for (let i = 0; i < frames; i++) {
        buf[write] = inCh[i];

        // Dos tomas separadas media ventana; la ganancia cruzada entre ambas
        // es un coseno elevado, de suma constante.
        const phase = offset / win;
        const frac = phase - Math.floor(phase);
        const gainA = Math.cos(frac * Math.PI * 0.5);
        const gainB = Math.sin(frac * Math.PI * 0.5);

        const base = write - win + size;
        const posA = base - offset;
        const posB = posA + win * 0.5;

        outCh[i] = gainA * readLerp(buf, posA, size) + gainB * readLerp(buf, posB, size);

        offset += step;
        // Mantener la deriva acotada a una ventana: ahi es donde el cruce
        // devuelve la toma al punto de partida sin salto audible.
        if (offset >= win) offset -= win;
        else if (offset < 0) offset += win;

        write = (write + 1) % size;
      }

      if (c === chCount - 1) {
        this.writeIndex = write;
        this.readOffset = offset;
      }
    }

    // Canales de salida sobrantes (mono -> estereo): duplicamos el primero.
    for (let c = chCount; c < output.length; c++) output[c].set(output[0]);

    return true;
  }
}

function readLerp(buf, pos, size) {
  let p = pos % size;
  if (p < 0) p += size;
  const i0 = Math.floor(p);
  const i1 = (i0 + 1) % size;
  const f = p - i0;
  return buf[i0] * (1 - f) + buf[i1] * f;
}

registerProcessor('audit-pitch-shift', PitchShiftProcessor);
