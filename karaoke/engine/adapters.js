// Audit Sound · Karaoke Engine — Adaptadores de audio.
//
// Tres implementaciones de la misma interfaz AudioAdapter:
//
//   ClockAudio    reloj simulado, sin audio. Es lo que permite probar el
//                 motor completo en Node, sin navegador ni archivos.
//   ElementAudio  <audio> puro. Maxima compatibilidad (iPhone, Android, TV),
//                 streaming, consumo minimo. Transposicion acoplada al tempo.
//   GraphAudio    <audio> + Web Audio + worklet de transposicion. Conserva el
//                 streaming y ademas transpone sin alterar el tempo. Requiere
//                 AudioWorklet y un gesto del usuario para arrancar.
//
// Todos emiten los eventos 'ended' y 'error'.

function emitter() {
  const map = new Map([['ended', new Set()], ['error', new Set()], ['timeupdate', new Set()]]);
  return {
    on(event, cb) { const s = map.get(event); if (s) s.add(cb); return () => s && s.delete(cb); },
    fire(event, payload) { const s = map.get(event); if (s) for (const cb of s) { try { cb(payload); } catch { /* ignorar */ } } },
  };
}

// ------------------------------------------------------- ClockAudio (tests)

export class ClockAudio {
  constructor({ duration = 0, realtime = false } = {}) {
    this._t = 0;
    this._duration = duration;
    this._volume = 1;
    this._rate = 1;
    this._semitones = 0;
    this._playing = false;
    this._realtime = realtime;
    this._timer = null;
    this._ev = emitter();
  }

  get capabilities() { return { independentTranspose: false, streaming: false, simulated: true }; }

  async load(url) { this.url = url || null; this._t = 0; }

  async play() {
    this._playing = true;
    if (this._realtime) {
      const started = Date.now();
      const base = this._t;
      this._timer = setInterval(() => {
        this._t = base + ((Date.now() - started) / 1000) * this._rate;
        if (this._duration && this._t >= this._duration) { this._t = this._duration; this.pause(); this._ev.fire('ended'); }
      }, 16);
    }
  }

  pause() { this._playing = false; if (this._timer) { clearInterval(this._timer); this._timer = null; } }

  /** Avanza el reloj a mano. Es la base de los tests deterministas. */
  advance(seconds) {
    this._t += seconds;
    if (this._duration && this._t >= this._duration) { this._t = this._duration; this._ev.fire('ended'); }
    return this._t;
  }

  get currentTime() { return this._t; }
  set currentTime(v) { this._t = Math.max(0, v); }
  get duration() { return this._duration; }
  set duration(v) { this._duration = v; }
  get volume() { return this._volume; }
  set volume(v) { this._volume = v; }
  setRate(rate) { this._rate = rate; }
  setTranspose(semitones) { this._semitones = semitones; return false; }
  get semitones() { return this._semitones; }
  on(e, cb) { return this._ev.on(e, cb); }
  destroy() { this.pause(); }
}

// --------------------------------------------------- ElementAudio (<audio>)

export class ElementAudio {
  /** @param {HTMLAudioElement} [element] reutiliza uno existente si se le pasa. */
  constructor(element) {
    if (!element && typeof document === 'undefined') {
      throw new Error('ElementAudio necesita un documento; en Node usa ClockAudio.');
    }
    this.el = element || new Audio();
    this.el.preload = 'auto';
    this.el.crossOrigin = this.el.crossOrigin || 'anonymous';
    this._ev = emitter();
    this._rate = 1;
    this._semitones = 0;
    this._objetivo = null;   // salto pendiente de aplicar

    this.el.addEventListener('ended', () => this._ev.fire('ended'));
    this.el.addEventListener('seeked', () => { this._objetivo = null; });
    this.el.addEventListener('error', () => {
      const e = this.el.error;
      this._ev.fire('error', new Error(`No se pudo cargar el audio (codigo ${e ? e.code : '?'}): ${this.el.currentSrc || this.el.src}`));
    });
  }

  get capabilities() {
    return {
      independentTranspose: false,
      streaming: true,
      // `preservesPitch` sin prefijo es el estandar; Safari antiguo usaba
      // webkitPreservesPitch. Si no existe ninguno, cambiar la velocidad
      // tambien desafina, y la UI debe avisar.
      pitchPreservedOnSpeed: ('preservesPitch' in this.el) || ('webkitPreservesPitch' in this.el),
    };
  }

  load(url) {
    if (!url) return Promise.reject(new Error('Pista sin URL de audio.'));
    return new Promise((resolve, reject) => {
      const ok = () => { cleanup(); resolve(); };
      const bad = () => { cleanup(); reject(new Error(`No se pudo cargar el audio: ${url}`)); };
      const cleanup = () => {
        this.el.removeEventListener('loadedmetadata', ok);
        this.el.removeEventListener('error', bad);
      };
      this.el.addEventListener('loadedmetadata', ok, { once: true });
      this.el.addEventListener('error', bad, { once: true });
      this.el.src = url;
      this.el.load();
    });
  }

  play() { return this.el.play(); }
  pause() { this.el.pause(); }

  /**
   * Devuelve el salto pendiente mientras lo haya, no la posicion real del
   * elemento: para el motor, saltar a la frase 7 significa estar en la frase 7
   * aunque el navegador todavia no haya descargado ese trozo.
   */
  get currentTime() { return this._objetivo != null ? this._objetivo : this.el.currentTime; }

  /**
   * Un <audio> IGNORA en silencio una escritura de currentTime cuando todavia
   * no tiene datos en ese punto (readyState bajo, o un servidor que no sirve
   * peticiones por rango). Saltar a una frase antes de pulsar reproducir es
   * una accion normal en un karaoke, asi que el salto se guarda y se reaplica
   * en cuanto el elemento puede atenderlo, en lugar de perderse.
   */
  set currentTime(v) {
    const objetivo = Math.max(0, v);
    this._objetivo = objetivo;
    try { this.el.currentTime = objetivo; } catch { /* InvalidStateError: aun no se puede */ }

    if (Math.abs(this.el.currentTime - objetivo) <= 0.05) {
      this._objetivo = null;
      return;
    }
    this._programarSalto(objetivo);
  }

  _programarSalto(objetivo) {
    if (this._reintento) return;   // ya hay uno en cola; su objetivo es this._objetivo
    const aplicar = () => {
      this._reintento = null;
      if (this._objetivo == null) return;
      const destino = this._objetivo;
      try { this.el.currentTime = destino; } catch { /* todavia no */ }
      if (Math.abs(this.el.currentTime - destino) <= 0.05) this._objetivo = null;
      else this._programarSalto(destino);
    };
    this._reintento = aplicar;
    for (const ev of ['loadeddata', 'canplay', 'canplaythrough', 'progress']) {
      this.el.addEventListener(ev, aplicar, { once: true });
    }
  }
  get duration() { return Number.isFinite(this.el.duration) ? this.el.duration : 0; }
  get volume() { return this.el.volume; }
  set volume(v) { this.el.volume = v; }

  setRate(rate, { preservePitch = true } = {}) {
    this._rate = rate;
    if ('preservesPitch' in this.el) this.el.preservesPitch = preservePitch;
    if ('webkitPreservesPitch' in this.el) this.el.webkitPreservesPitch = preservePitch;
    this.el.playbackRate = rate * this._transposeRate();
  }

  /**
   * Sin Web Audio, la unica transposicion posible es por velocidad: cambia el
   * tono Y el tempo a la vez. Devolvemos false para que el motor lo declare.
   */
  setTranspose(semitones) {
    this._semitones = semitones;
    if (semitones !== 0) {
      if ('preservesPitch' in this.el) this.el.preservesPitch = false;
      if ('webkitPreservesPitch' in this.el) this.el.webkitPreservesPitch = false;
    } else if ('preservesPitch' in this.el) {
      this.el.preservesPitch = true;
    }
    this.el.playbackRate = this._rate * this._transposeRate();
    return false;
  }

  _transposeRate() { return this._semitones ? Math.pow(2, this._semitones / 12) : 1; }

  on(e, cb) { return this._ev.on(e, cb); }
  destroy() {
    this._objetivo = null;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }
}

// --------------------------------------- GraphAudio (<audio> + Web Audio)

export class GraphAudio extends ElementAudio {
  /**
   * @param {object} options
   *   workletUrl: ruta de pitch-worklet.js (obligatoria para transponer)
   *   context: AudioContext existente, si la app ya tiene uno
   */
  constructor(options = {}) {
    super(options.element);
    this.workletUrl = options.workletUrl || new URL('./pitch-worklet.js', import.meta.url).href;
    this.ctx = options.context || null;
    this.node = null;
    this.gain = null;
    this.source = null;
    this._ready = null;
    this._independent = false;
  }

  get capabilities() {
    return { ...super.capabilities, independentTranspose: this._independent, webAudio: true };
  }

  /**
   * Monta el grafo. Debe invocarse desde un gesto del usuario (click/tap), que
   * es cuando el navegador permite arrancar un AudioContext.
   * Si el worklet no esta disponible, el adaptador sigue funcionando como
   * ElementAudio: la transposicion pasa a ser por velocidad.
   */
  async enableGraph() {
    if (this._ready) return this._ready;
    this._ready = (async () => {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = this.ctx || new Ctx();
      if (this.ctx.state === 'suspended') await this.ctx.resume();

      this.source = this.ctx.createMediaElementSource(this.el);
      this.gain = this.ctx.createGain();

      try {
        await this.ctx.audioWorklet.addModule(this.workletUrl);
        this.node = new AudioWorkletNode(this.ctx, 'audit-pitch-shift', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { windowMs: 60 },
        });
        this.source.connect(this.node).connect(this.gain).connect(this.ctx.destination);
        this._independent = true;
      } catch (err) {
        // Sin worklet: cadena directa, transposicion por velocidad.
        this.source.connect(this.gain).connect(this.ctx.destination);
        this._independent = false;
      }
      // El volumen pasa a vivir en el grafo; el elemento queda a tope para no
      // atenuar dos veces.
      this.gain.gain.value = this.el.volume;
      this.el.volume = 1;
      return this._independent;
    })();
    return this._ready;
  }

  get volume() { return this.gain ? this.gain.gain.value : super.volume; }
  set volume(v) {
    if (this.gain) this.gain.gain.value = v;
    else super.volume = v;
  }

  setTranspose(semitones) {
    this._semitones = semitones;
    if (this.node && this._independent) {
      // Tono por worklet; el elemento conserva su velocidad original.
      this.node.parameters.get('semitones').value = semitones;
      if ('preservesPitch' in this.el) this.el.preservesPitch = true;
      this.el.playbackRate = this._rate;
      return true;
    }
    return super.setTranspose(semitones);
  }

  setRate(rate, opts) {
    this._rate = rate;
    if (this.node && this._independent) {
      if ('preservesPitch' in this.el) this.el.preservesPitch = true;
      this.el.playbackRate = rate;
      return;
    }
    super.setRate(rate, opts);
  }

  async play() {
    if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
    return super.play();
  }

  destroy() {
    super.destroy();
    if (this.node) try { this.node.disconnect(); } catch { /* ya desconectado */ }
    if (this.gain) try { this.gain.disconnect(); } catch { /* ya desconectado */ }
  }
}
