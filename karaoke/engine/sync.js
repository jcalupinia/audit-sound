// Audit Sound · Karaoke Engine — Sincronizador.
//
// Responde a una sola pregunta: "en el segundo t, que hay que mostrar".
// Es puro: no toca el DOM, no toca el audio, no guarda estado de reproduccion.
// Eso lo convierte en la pieza verificable del motor (tests en ../tests) y
// permite reutilizarlo con cualquier fuente de tiempo: <audio>, AudioContext,
// un stream de Icecast o un reloj de pruebas.
//
// Coste: O(1) amortizado en reproduccion normal (avanza con un cursor) y
// O(log n) tras un salto (busqueda binaria). No reasigna objetos por frame.

import { resolveEnds } from './lyrics.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class LyricsSync {
  /**
   * @param {{meta:object, lines:Array}} timeline  salida de parseLyrics()
   * @param {{duration?:number, offset?:number, lead?:number}} options
   *   duration: duracion real del audio; cierra la ultima linea con exactitud.
   *   offset:   correccion global en segundos (+ adelanta la letra).
   *   lead:     antelacion con la que una linea se considera "entrante".
   */
  constructor(timeline, options = {}) {
    this.timeline = timeline;
    this.lines = timeline.lines || [];
    this.offset = options.offset || 0;
    this.lead = options.lead != null ? options.lead : 1.2;
    this.duration = options.duration || null;

    if (this.duration && this.lines.length) {
      const last = this.lines[this.lines.length - 1];
      last.end = null;
      resolveEnds(this.lines, Math.max(0.5, this.duration - last.start));
    }

    this._cursor = 0;   // linea candidata; se mueve hacia delante casi siempre
    this._wordCursor = 0;
    this._state = this._blankState();
  }

  _blankState() {
    return {
      time: 0,
      lineIndex: -1, line: null, prevLine: null, nextLine: null,
      wordIndex: -1, word: null,
      lineProgress: 0, wordProgress: 0, charProgress: 0,
      pending: false,  // true cuando aun no empieza la primera linea
      countdown: 0,    // segundos que faltan para la proxima linea (si pending)
      finished: false,
    };
  }

  /** Numero de lineas con texto. */
  get lineCount() { return this.lines.length; }

  /** Duracion util de la letra (fin de la ultima linea). */
  get lyricsEnd() {
    return this.lines.length ? this.lines[this.lines.length - 1].end : 0;
  }

  /**
   * Indice de la linea activa en el segundo t, o -1 si ninguna lo esta.
   * Mantiene el cursor para que la reproduccion secuencial no recorra el array.
   */
  lineIndexAt(t) {
    const lines = this.lines;
    const n = lines.length;
    if (!n) return -1;

    // Caso normal: seguimos en la misma linea o avanzamos una o dos.
    let i = this._cursor;
    if (i >= 0 && i < n && lines[i].start <= t && t < lines[i].end) return i;

    if (i < n && t >= lines[i].end) {
      let j = i;
      while (j + 1 < n && lines[j + 1].start <= t) j++;
      if (j !== i && t < lines[j].end) { this._cursor = j; return j; }
      if (j + 1 >= n && t >= lines[n - 1].end) { this._cursor = n - 1; return -1; }
      if (t < lines[j].end) { this._cursor = j; return j; }
      // Estamos en un hueco instrumental entre lineas.
      this._cursor = j;
      return -1;
    }

    // Salto hacia atras o primer acceso: busqueda binaria.
    let lo = 0, hi = n - 1, found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].start <= t) { found = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (found < 0) { this._cursor = 0; return -1; }
    this._cursor = found;
    return t < lines[found].end ? found : -1;
  }

  /** Primera linea que todavia no ha empezado en el segundo t (o null). */
  nextLineAt(t) {
    const lines = this.lines;
    for (let i = Math.max(0, this._cursor); i < lines.length; i++) {
      if (lines[i].start > t) return lines[i];
    }
    return null;
  }

  /**
   * Estado completo en el segundo t. Reutiliza el mismo objeto entre llamadas
   * (la UI lee los campos y no lo retiene), asi no genera basura por frame.
   */
  stateAt(rawTime) {
    const t = rawTime + this.offset;
    const s = this._state;
    const lines = this.lines;

    s.time = rawTime;
    s.finished = lines.length > 0 && t >= this.lyricsEnd;

    const idx = this.lineIndexAt(t);
    const line = idx >= 0 ? lines[idx] : null;

    s.lineIndex = idx;
    s.line = line;
    s.prevLine = idx > 0 ? lines[idx - 1] : (idx === -1 && this._cursor < lines.length && lines[this._cursor].end <= t ? lines[this._cursor] : null);

    if (line) {
      const span = line.end - line.start || 1;
      s.lineProgress = clamp01((t - line.start) / span);
      s.nextLine = idx + 1 < lines.length ? lines[idx + 1] : null;
      s.pending = false;
      s.countdown = 0;
      this._fillWord(s, line, t);
    } else {
      s.lineProgress = 0;
      s.wordIndex = -1;
      s.word = null;
      s.wordProgress = 0;
      s.charProgress = 0;
      const next = this.nextLineAt(t);
      s.nextLine = next;
      s.pending = !!next && (next.start - t) <= this.lead;
      s.countdown = next ? Math.max(0, next.start - t) : 0;
    }

    return s;
  }

  _fillWord(s, line, t) {
    const words = line.words;
    if (!words.length) {
      // Sin tiempos por palabra: el relleno progresivo se interpola linealmente
      // sobre la duracion de la linea. Es exactamente lo que hace un karaoke
      // clasico con un LRC simple.
      s.wordIndex = -1;
      s.word = null;
      s.wordProgress = 0;
      s.charProgress = s.lineProgress;
      return;
    }

    let i = this._wordCursor;
    if (!(i >= 0 && i < words.length && words[i].start <= t && t < words[i].end)) {
      i = -1;
      for (let j = 0; j < words.length; j++) {
        if (words[j].start <= t && t < words[j].end) { i = j; break; }
      }
      if (i === -1) {
        // Entre palabras: nos quedamos en la ultima ya cantada.
        for (let j = words.length - 1; j >= 0; j--) {
          if (words[j].end <= t) { i = j; break; }
        }
      }
      this._wordCursor = Math.max(0, i);
    }

    if (i < 0) {
      // Antes de la primera palabra de la linea.
      s.wordIndex = -1;
      s.word = null;
      s.wordProgress = 0;
      s.charProgress = 0;
      return;
    }

    const w = words[i];
    const span = w.end - w.start || 1;
    const inside = t >= w.start && t < w.end;
    s.wordIndex = i;
    s.word = w;
    s.wordProgress = inside ? clamp01((t - w.start) / span) : 1;
    s.charProgress = this._charProgress(line, i, s.wordProgress);
  }

  /**
   * Avance del relleno medido en caracteres sobre el texto completo de la
   * linea, normalizado a 0..1. Es lo que permite el barrido continuo de
   * izquierda a derecha en lugar de un salto palabra a palabra.
   */
  _charProgress(line, wordIndex, wordProgress) {
    if (line._charTotal === undefined) {
      // Cacheado una sola vez por linea.
      let total = 0;
      const starts = [];
      for (const w of line.words) {
        starts.push(total);
        total += w.text.length + 1; // +1 por el espacio separador
      }
      line._charStarts = starts;
      line._charTotal = Math.max(1, total - 1);
    }
    const start = line._charStarts[wordIndex];
    const len = line.words[wordIndex].text.length;
    return clamp01((start + len * wordProgress) / line._charTotal);
  }

  /** Tiempo de inicio de la linea n (con el offset ya descontado). */
  timeOfLine(index) {
    const line = this.lines[index];
    return line ? Math.max(0, line.start - this.offset) : 0;
  }

  /**
   * Indice de la linea a la que saltaria "frase anterior" desde el segundo t.
   * Si llevamos mas de `grace` segundos dentro de la linea actual, vuelve al
   * principio de esta (comportamiento esperado en karaoke); si no, a la previa.
   */
  previousLineIndex(t, grace = 1.5, preroll = 0.3) {
    const now = t + this.offset;
    const idx = this._indiceConPreroll(now, preroll);
    if (idx < 0) {
      // En un hueco: la anterior es la ultima ya terminada.
      for (let i = this.lines.length - 1; i >= 0; i--) {
        if (this.lines[i].end <= now) return i;
      }
      return 0;
    }
    if (now - this.lines[idx].start > grace) return idx;
    return Math.max(0, idx - 1);
  }

  /** Indice de la linea a la que saltaria "frase siguiente" desde el segundo t. */
  nextLineIndex(t, preroll = 0.3) {
    const now = t + this.offset;
    const idx = this._indiceConPreroll(now, preroll);
    if (idx >= 0) return Math.min(this.lines.length - 1, idx + 1);
    const next = this.nextLineAt(now);
    return next ? next.index : this.lines.length - 1;
  }

  /**
   * Como lineIndexAt, pero una posicion situada hasta `preroll` segundos ANTES
   * del inicio de una frase cuenta ya como esa frase.
   *
   * Hace falta porque seekToLine deja el cabezal un poco antes del inicio (para
   * que no se pierda la primera silaba). Sin esta tolerancia, el cabezal queda
   * dentro de la frase ANTERIOR y pulsar "frase siguiente" devolvia al mismo
   * punto una y otra vez.
   */
  _indiceConPreroll(now, preroll) {
    const idx = this.lineIndexAt(now);
    if (preroll > 0) {
      // Las frases suelen ser contiguas (una acaba donde empieza la otra), asi
      // que el cabezal tras un salto cae DENTRO de la frase anterior, no en un
      // hueco: hay que mirar la siguiente tambien cuando idx >= 0.
      const siguiente = idx >= 0 ? this.lines[idx + 1] : this.nextLineAt(now);
      if (siguiente && siguiente.start - now > 0 && siguiente.start - now <= preroll) {
        return siguiente.index;
      }
    }
    return idx;
  }

  /** Reinicia los cursores. Llamar tras un salto grande o un cambio de pista. */
  reset() {
    this._cursor = 0;
    this._wordCursor = 0;
    this._state = this._blankState();
  }
}

/** Azucar: construye el sincronizador directamente desde texto sin parsear. */
export function createSync(source, options = {}) {
  // Import diferido para no acoplar sync.js al parser cuando ya hay timeline.
  const { parseLyrics } = options._parser || {};
  if (typeof source === 'object' && source && Array.isArray(source.lines)) {
    return new LyricsSync(source, options);
  }
  if (!parseLyrics) {
    throw new Error('createSync con texto requiere options._parser; usa parseLyrics() y new LyricsSync().');
  }
  return new LyricsSync(parseLyrics(source, options), options);
}
