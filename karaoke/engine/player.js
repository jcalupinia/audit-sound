// Audit Sound · Karaoke Engine — Transporte.
//
// Orquesta una fuente de audio y un LyricsSync, y emite estado hacia la UI.
// No conoce el DOM de la interfaz: solo habla con un "adaptador de audio" que
// cumple la interfaz AudioAdapter (ver adapters.js). Asi el mismo motor sirve
// para un <audio>, para un grafo de Web Audio con transposicion real, o para
// un reloj simulado en los tests.
//
// Interfaz AudioAdapter:
//   load(url) -> Promise<void>
//   play() -> Promise<void> | void
//   pause() -> void
//   get currentTime / set currentTime
//   get duration
//   get volume / set volume          (0..1)
//   setRate(rate, { preservePitch })  rate 1 = normal
//   setTranspose(semitones)          -> true si lo aplico de forma
//                                       independiente del tempo, false si no
//   get capabilities -> { independentTranspose:boolean, streaming:boolean }
//   on(event, cb) / destroy()

import { LyricsSync } from './sync.js';
import { assertPlayable } from './catalog.js';

const EVENTS = [
  'ready',      // pista cargada, duracion conocida
  'state',      // tick de reproduccion con el estado de la letra
  'line',       // cambio de linea activa
  'play', 'pause', 'ended', 'seek',
  'track',      // cambio de pista en la lista
  'error',
];

export class KaraokePlayer {
  /**
   * @param {object} adapter  AudioAdapter
   * @param {object} options  { autoAdvance, lead, tickHz }
   */
  constructor(adapter, options = {}) {
    if (!adapter) throw new Error('KaraokePlayer requiere un adaptador de audio.');
    this.audio = adapter;
    this.options = {
      autoAdvance: options.autoAdvance !== false, // encadena la lista al terminar
      lead: options.lead != null ? options.lead : 1.2,
      tickHz: options.tickHz || 60,
      ...options,
    };

    this.sync = null;
    this.song = null;
    this.playlist = [];
    this.trackIndex = -1;

    this.repeatMode = 'off';     // 'off' | 'song' | 'line' | 'playlist'
    this.repeatLine = -1;        // linea en bucle cuando repeatMode === 'line'
    this.speed = 1;
    this.semitones = 0;

    this._listeners = new Map(EVENTS.map((e) => [e, new Set()]));
    this._raf = null;
    this._lastLine = -2;
    this._playing = false;
    this._tickHandle = null;

    this.audio.on('ended', () => this._onEnded());
    this.audio.on('error', (err) => this.emit('error', err));
  }

  // ------------------------------------------------------------ eventos

  on(event, cb) {
    const set = this._listeners.get(event);
    if (!set) throw new Error(`Evento desconocido: ${event}`);
    set.add(cb);
    return () => set.delete(cb);
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const cb of set) {
      try { cb(payload); } catch (err) { /* un oyente roto no detiene el motor */
        if (event !== 'error') this.emit('error', err);
      }
    }
  }

  // ------------------------------------------------------------- carga

  /**
   * Carga una cancion del catalogo (contrato de datos de ../catalogo).
   * @param {object} song   entrada del catalogo ya resuelta
   * @param {object} timeline  salida de parseLyrics() para esa cancion
   */
  async load(song, timeline) {
    // Barrera de derechos: el motor no carga una pista cuyo estado legal no
    // este resuelto, aunque alguien la haya anadido al catalogo.
    assertPlayable(song);
    this.song = song;
    this._lastLine = -2;
    await this.audio.load(song.audio && (song.audio.mp3 || song.audio.wav || song.audio.url) || song.audioUrl);

    const duration = this.audio.duration || (song.duracionSegundos || null);
    this.sync = new LyricsSync(timeline, { duration, lead: this.options.lead, offset: song.offsetSegundos || 0 });

    this.applySpeed(this.speed);
    this.applyTranspose(this.semitones);

    this.emit('ready', { song, duration: this.audio.duration, lines: this.sync.lineCount });
    this._pushState();
    return this;
  }

  /** Define la lista de reproduccion (array de {song, timeline} ya resueltos). */
  setPlaylist(entries, startIndex = 0) {
    this.playlist = entries || [];
    this.trackIndex = this.playlist.length ? startIndex : -1;
    return this;
  }

  async loadTrack(index) {
    if (!this.playlist.length) return false;
    const i = ((index % this.playlist.length) + this.playlist.length) % this.playlist.length;
    const entry = this.playlist[i];
    this.trackIndex = i;
    await this.load(entry.song, entry.timeline);
    this.emit('track', { index: i, song: entry.song, total: this.playlist.length });
    return true;
  }

  async nextTrack() {
    if (this.trackIndex < 0) return false;
    const last = this.trackIndex === this.playlist.length - 1;
    if (last && this.repeatMode !== 'playlist') return false;
    return this.loadTrack(this.trackIndex + 1);
  }

  async previousTrack() {
    if (this.trackIndex < 0) return false;
    return this.loadTrack(this.trackIndex - 1);
  }

  // --------------------------------------------------------- transporte

  async play() {
    if (!this.sync) return;
    await this.audio.play();
    this._playing = true;
    this._startTicking();
    this.emit('play', { time: this.currentTime });
  }

  pause() {
    this.audio.pause();
    this._playing = false;
    this._stopTicking();
    this._pushState();
    this.emit('pause', { time: this.currentTime });
  }

  toggle() { return this._playing ? (this.pause(), Promise.resolve()) : this.play(); }

  get playing() { return this._playing; }
  get currentTime() { return this.audio.currentTime || 0; }
  get duration() { return this.audio.duration || 0; }

  seek(seconds) {
    const d = this.duration || Infinity;
    const t = Math.max(0, Math.min(seconds, d > 0 ? d - 0.01 : seconds));
    this.audio.currentTime = t;
    if (this.sync) this.sync.reset();
    this._lastLine = -2;
    this._pushState();
    this.emit('seek', { time: t });
    return t;
  }

  /** Salto relativo, en segundos. Negativo retrocede. */
  nudge(delta) { return this.seek(this.currentTime + delta); }

  /** Va al inicio de la frase anterior (o reinicia la actual). */
  previousLine() {
    if (!this.sync) return;
    const idx = this.sync.previousLineIndex(this.currentTime);
    return this.seekToLine(idx);
  }

  /** Va al inicio de la frase siguiente. */
  nextLine() {
    if (!this.sync) return;
    const idx = this.sync.nextLineIndex(this.currentTime);
    return this.seekToLine(idx);
  }

  /** Va al inicio de una frase concreta, con un pequeno margen de entrada. */
  seekToLine(index, prerollSeconds = 0.15) {
    if (!this.sync) return;
    const t = this.sync.timeOfLine(index);
    return this.seek(Math.max(0, t - prerollSeconds));
  }

  // ----------------------------------------------------------- ajustes

  /** Volumen 0..1. */
  setVolume(v) {
    const value = Math.max(0, Math.min(1, v));
    this.audio.volume = value;
    return value;
  }
  get volume() { return this.audio.volume; }

  /**
   * Velocidad de reproduccion. Por defecto conserva el tono: en los
   * navegadores actuales `preservesPitch` es estandar, asi que cambiar el
   * tempo NO desafina la pista.
   */
  applySpeed(rate) {
    this.speed = Math.max(0.5, Math.min(1.5, rate));
    this.audio.setRate(this.speed, { preservePitch: true });
    return this.speed;
  }

  /**
   * Transposicion en semitonos. Devuelve un informe honesto de lo que ocurrio:
   *   { semitones, independent }
   * `independent:false` significa que el adaptador no puede separar tono y
   * tempo, de modo que la pista tambien cambia de velocidad. La UI debe
   * advertirlo en lugar de fingir que no pasa nada.
   */
  applyTranspose(semitones) {
    this.semitones = Math.max(-6, Math.min(6, Math.round(semitones)));
    const independent = this.audio.setTranspose(this.semitones) === true;
    return { semitones: this.semitones, independent };
  }

  get capabilities() {
    return { independentTranspose: false, streaming: true, ...(this.audio.capabilities || {}) };
  }

  /** 'off' | 'song' | 'line' | 'playlist' */
  setRepeat(mode) {
    this.repeatMode = mode;
    if (mode === 'line' && this.sync) {
      const s = this.sync.stateAt(this.currentTime);
      this.repeatLine = s.lineIndex >= 0 ? s.lineIndex : (s.nextLine ? s.nextLine.index : 0);
    } else {
      this.repeatLine = -1;
    }
    return this.repeatMode;
  }

  /** Desplaza la letra respecto al audio, en segundos. */
  setOffset(seconds) {
    if (this.sync) { this.sync.offset = seconds; this.sync.reset(); this._pushState(); }
    return seconds;
  }

  // -------------------------------------------------------------- tick

  _startTicking() {
    if (this._tickHandle) return;
    const hasRaf = typeof requestAnimationFrame === 'function';
    if (hasRaf) {
      const loop = () => {
        if (!this._playing) return;
        this._tick();
        this._raf = requestAnimationFrame(loop);
      };
      this._tickHandle = 'raf';
      this._raf = requestAnimationFrame(loop);
    } else {
      this._tickHandle = setInterval(() => this._tick(), 1000 / this.options.tickHz);
    }
  }

  _stopTicking() {
    if (this._tickHandle === 'raf') {
      if (this._raf != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._raf);
    } else if (this._tickHandle) {
      clearInterval(this._tickHandle);
    }
    this._tickHandle = null;
    this._raf = null;
  }

  _tick() {
    if (!this.sync) return;

    if (this.repeatMode === 'line' && this.repeatLine >= 0) {
      const line = this.sync.lines[this.repeatLine];
      if (line && this.currentTime + this.sync.offset >= line.end) {
        this.seekToLine(this.repeatLine);
        return;
      }
    }

    this._pushState();
  }

  _pushState() {
    if (!this.sync) return;
    const state = this.sync.stateAt(this.currentTime);
    if (state.lineIndex !== this._lastLine) {
      this._lastLine = state.lineIndex;
      this.emit('line', state);
    }
    this.emit('state', state);
  }

  async _onEnded() {
    this._playing = false;
    this._stopTicking();
    this.emit('ended', { song: this.song });

    if (this.repeatMode === 'song') {
      this.seek(0);
      await this.play();
      return;
    }
    if (this.options.autoAdvance && this.playlist.length) {
      const moved = await this.nextTrack();
      if (moved) await this.play();
    }
  }

  destroy() {
    this._stopTicking();
    for (const set of this._listeners.values()) set.clear();
    if (this.audio.destroy) this.audio.destroy();
  }
}
