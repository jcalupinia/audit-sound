// Audit Sound · Karaoke Engine — Parser universal de letras sincronizadas.
//
// Convierte LRC, WebVTT y JSON nativo a un unico modelo interno ("timeline").
// No depende del DOM ni de ninguna libreria: se ejecuta igual en Node y en el
// navegador. La capa de reproduccion (sync.js) y la capa visual (../ui) solo
// conocen este modelo, nunca el formato de origen.
//
// Modelo interno:
//   { meta: {...}, lines: [ Line, ... ] }
//   Line = { index, start, end, text, words: [ Word, ... ] }
//   Word = { start, end, text }
// Todos los tiempos en segundos (float). `end` puede ser null cuando el
// formato de origen no lo declara; resolveEnds() lo completa.

const RE_LRC_TIME = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const RE_LRC_META = /^\[([a-zA-Z#]+):\s*(.*?)\s*\]$/;
const RE_LRC_WORD = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const RE_VTT_CUE = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})/;
const RE_VTT_WORD = /<(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})>/g;

// Normaliza fracciones de segundo escritas con 1, 2 o 3 digitos.
// "5" -> 0.5, "50" -> 0.50, "500" -> 0.500
function fraction(raw) {
  if (!raw) return 0;
  return parseInt(raw, 10) / Math.pow(10, raw.length);
}

function toSeconds(min, sec, frac) {
  return parseInt(min, 10) * 60 + parseInt(sec, 10) + fraction(frac);
}

/** Formatea segundos como mm:ss.cc (util para depurar y para exportar LRC). */
export function formatLrcTime(seconds) {
  const t = Math.max(0, seconds);
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const c = Math.round((t - Math.floor(t)) * 100);
  const cc = c === 100 ? 99 : c; // evita "60" por redondeo
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cc).padStart(2, '0')}`;
}

/** Detecta el formato por contenido, no por extension. */
export function detectFormat(source) {
  if (typeof source === 'object' && source !== null) return 'json';
  const text = String(source).trim();
  if (!text) return null;
  if (/^WEBVTT/.test(text)) return 'vtt';
  if (text[0] === '{' || text[0] === '[') {
    // Un LRC empieza por "[", asi que hay que distinguirlo de un JSON array.
    try { JSON.parse(text); return 'json'; } catch { /* es LRC */ }
  }
  if (RE_LRC_TIME.test(text)) { RE_LRC_TIME.lastIndex = 0; return 'lrc'; }
  RE_LRC_TIME.lastIndex = 0;
  return null;
}

// ---------------------------------------------------------------- LRC

export function parseLRC(text) {
  const meta = {};
  const rows = [];

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const metaMatch = line.match(RE_LRC_META);
    if (metaMatch && !/^\d/.test(metaMatch[1])) {
      meta[metaMatch[1].toLowerCase()] = metaMatch[2];
      continue;
    }

    RE_LRC_TIME.lastIndex = 0;
    const stamps = [];
    let m;
    while ((m = RE_LRC_TIME.exec(line)) !== null) {
      // Solo cuentan los sellos del prefijo: en cuanto hay texto, paramos.
      if (m.index > (stamps.length ? stamps[stamps.length - 1].end : 0)) break;
      stamps.push({ t: toSeconds(m[1], m[2], m[3]), end: m.index + m[0].length });
    }
    if (!stamps.length) continue;

    const body = line.slice(stamps[stamps.length - 1].end);
    const words = parseEnhancedLrcWords(body);
    const plain = body.replace(RE_LRC_WORD, '').trim();
    RE_LRC_WORD.lastIndex = 0;

    for (const stamp of stamps) {
      rows.push({ start: stamp.t, text: plain, words: cloneWords(words) });
    }
  }

  const offset = meta.offset ? parseFloat(meta.offset) / 1000 : 0;
  if (offset) shift(rows, -offset);

  return finalize(rows, lrcMeta(meta));
}

// LRC "mejorado": [00:12.00]<00:12.00>Ya <00:12.50>viene
function parseEnhancedLrcWords(body) {
  RE_LRC_WORD.lastIndex = 0;
  const marks = [];
  let m;
  while ((m = RE_LRC_WORD.exec(body)) !== null) {
    marks.push({ t: toSeconds(m[1], m[2], m[3]), from: m.index, to: m.index + m[0].length });
  }
  if (!marks.length) return [];

  const words = [];
  for (let i = 0; i < marks.length; i++) {
    const until = i + 1 < marks.length ? marks[i + 1].from : body.length;
    const text = body.slice(marks[i].to, until);
    if (!text.trim()) continue;
    words.push({
      start: marks[i].t,
      end: i + 1 < marks.length ? marks[i + 1].t : null,
      text: text.trim(),
    });
  }
  return words;
}

function lrcMeta(meta) {
  const out = {};
  if (meta.ti) out.title = meta.ti;
  if (meta.ar) out.artist = meta.ar;
  if (meta.al) out.album = meta.al;
  if (meta.au) out.composer = meta.au;
  if (meta.by) out.transcriber = meta.by;
  if (meta.length) out.lengthText = meta.length;
  return out;
}

// --------------------------------------------------------------- WebVTT

export function parseVTT(text) {
  const rows = [];
  const meta = {};
  const blocks = String(text).replace(/^﻿/, '').split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.length);
    if (!lines.length) continue;
    if (/^WEBVTT/.test(lines[0])) continue;
    if (/^NOTE\b/.test(lines[0])) {
      // NOTE Audit-Sound-Meta: {"title":"..."} transporta metadatos opcionales.
      const payload = block.replace(/^NOTE\s*/, '');
      const idx = payload.indexOf('{');
      if (idx >= 0) { try { Object.assign(meta, JSON.parse(payload.slice(idx))); } catch { /* nota libre */ } }
      continue;
    }
    if (/^STYLE\b|^REGION\b/.test(lines[0])) continue;

    let cueIndex = lines.findIndex((l) => RE_VTT_CUE.test(l));
    if (cueIndex < 0) continue;
    const times = lines[cueIndex].match(RE_VTT_CUE);
    const body = lines.slice(cueIndex + 1).join(' ').trim();
    if (!body) continue;

    const start = toSeconds(times[1] ? Number(times[1]) * 60 + Number(times[2]) : times[2], times[3], times[4]);
    const end = toSeconds(times[5] ? Number(times[5]) * 60 + Number(times[6]) : times[6], times[7], times[8]);

    rows.push({
      start,
      end,
      text: stripVttTags(body),
      words: parseVttWords(body, start, end),
    });
  }

  return finalize(rows, meta);
}

function stripVttTags(body) {
  return body.replace(RE_VTT_WORD, '').replace(/<\/?[cviblang.][^>]*>/g, '').trim();
}

function parseVttWords(body, cueStart, cueEnd) {
  RE_VTT_WORD.lastIndex = 0;
  const marks = [];
  let m;
  while ((m = RE_VTT_WORD.exec(body)) !== null) {
    const mins = m[1] ? Number(m[1]) * 60 + Number(m[2]) : m[2];
    marks.push({ t: toSeconds(mins, m[3], m[4]), from: m.index, to: m.index + m[0].length });
  }
  if (!marks.length) return [];

  const words = [];
  // El texto anterior al primer sello pertenece al inicio del cue.
  const head = body.slice(0, marks[0].from).replace(/<\/?[cviblang.][^>]*>/g, '').trim();
  if (head) words.push({ start: cueStart, end: marks[0].t, text: head });

  for (let i = 0; i < marks.length; i++) {
    const until = i + 1 < marks.length ? marks[i + 1].from : body.length;
    const text = body.slice(marks[i].to, until).replace(/<\/?[cviblang.][^>]*>/g, '').trim();
    if (!text) continue;
    words.push({
      start: marks[i].t,
      end: i + 1 < marks.length ? marks[i + 1].t : cueEnd,
      text,
    });
  }
  return words;
}

// ----------------------------------------------------------- JSON nativo

// Formato propio de Audit Sound. Es el unico que transporta el contrato de
// datos completo de la cancion (derechos, acordes, tonalidad...).
export function parseJSON(source) {
  const data = typeof source === 'string' ? JSON.parse(source) : source;
  const rawLines = Array.isArray(data) ? data : (data.lines || data.lyrics || []);
  const meta = Array.isArray(data) ? {} : { ...(data.meta || {}) };

  const rows = rawLines.map((raw) => {
    const start = num(raw.start ?? raw.t ?? raw.time ?? raw.begin);
    const end = raw.end === undefined && raw.stop === undefined ? null : num(raw.end ?? raw.stop);
    const words = (raw.words || []).map((w) => ({
      start: num(w.start ?? w.t ?? w.time),
      end: w.end === undefined ? null : num(w.end),
      text: String(w.text ?? w.w ?? ''),
    })).filter((w) => w.text.trim().length);

    return {
      start,
      end,
      text: String(raw.text ?? raw.line ?? words.map((w) => w.text).join(' ')).trim(),
      words,
      section: raw.section || null,
      chords: raw.chords || null,
    };
  });

  return finalize(rows, meta);
}

function num(v) {
  if (v === undefined || v === null) return 0;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  // Acepta "01:23.45" ademas de "83.45".
  const m = s.match(/^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?$/);
  if (m) return toSeconds(m[1], m[2], m[3]);
  const f = parseFloat(s);
  return Number.isFinite(f) ? f : 0;
}

// ------------------------------------------------------------- comunes

function cloneWords(words) {
  return words.map((w) => ({ ...w }));
}

function shift(rows, delta) {
  for (const r of rows) {
    r.start += delta;
    if (r.end != null) r.end += delta;
    for (const w of r.words) {
      w.start += delta;
      if (w.end != null) w.end += delta;
    }
  }
}

// Ordena, numera y cierra los huecos de `end`.
function finalize(rows, meta) {
  const lines = rows
    .filter((r) => r.text || r.words.length)
    .sort((a, b) => a.start - b.start)
    .map((r, i) => ({ index: i, ...r }));

  resolveEnds(lines);
  return { meta: meta || {}, lines };
}

/**
 * Completa los `end` ausentes: cada linea termina donde empieza la siguiente;
 * la ultima dura `tailSeconds`. Las palabras se cierran dentro de su linea.
 * Exportada porque sync.js la reaplica cuando se conoce la duracion real del
 * audio, que el archivo de letras no siempre declara.
 */
export function resolveEnds(lines, tailSeconds = 4) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.end == null) {
      line.end = i + 1 < lines.length ? lines[i + 1].start : line.start + tailSeconds;
    }
    const words = line.words;
    for (let j = 0; j < words.length; j++) {
      if (words[j].end == null) {
        words[j].end = j + 1 < words.length ? words[j + 1].start : line.end;
      }
    }
  }
  return lines;
}

/**
 * Punto de entrada unico. `format` por defecto se detecta del contenido.
 * Devuelve siempre el modelo interno, o lanza si el formato no se reconoce.
 */
export function parseLyrics(source, options = {}) {
  const format = options.format && options.format !== 'auto'
    ? options.format
    : detectFormat(source);

  switch (format) {
    case 'lrc': return parseLRC(source);
    case 'vtt': case 'webvtt': return parseVTT(source);
    case 'json': return parseJSON(source);
    default:
      throw new Error('Formato de letras no reconocido. Se admiten LRC, WebVTT y JSON.');
  }
}

/** Exporta el modelo interno a LRC (ida y vuelta para editores externos). */
export function toLRC(timeline, { words = false } = {}) {
  const out = [];
  const m = timeline.meta || {};
  if (m.title) out.push(`[ti:${m.title}]`);
  if (m.artist) out.push(`[ar:${m.artist}]`);
  if (m.composer) out.push(`[au:${m.composer}]`);
  if (m.album) out.push(`[al:${m.album}]`);
  out.push('[by:Audit Sound Karaoke Engine]');
  out.push('');
  for (const line of timeline.lines) {
    const body = words && line.words.length
      ? line.words.map((w) => `<${formatLrcTime(w.start)}>${w.text}`).join(' ')
      : line.text;
    out.push(`[${formatLrcTime(line.start)}]${body}`);
  }
  return out.join('\n') + '\n';
}

/** Exporta el modelo interno a WebVTT. */
export function toVTT(timeline) {
  const stamp = (t) => {
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = Math.floor(t % 60);
    const ms = Math.round((t - Math.floor(t)) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(Math.min(ms, 999)).padStart(3, '0')}`;
  };
  const out = ['WEBVTT', ''];
  if (timeline.meta && Object.keys(timeline.meta).length) {
    out.push(`NOTE Audit-Sound-Meta: ${JSON.stringify(timeline.meta)}`, '');
  }
  for (const line of timeline.lines) {
    out.push(`${line.index + 1}`);
    out.push(`${stamp(line.start)} --> ${stamp(line.end)}`);
    out.push(line.words.length
      ? line.words.map((w, i) => (i === 0 ? w.text : `<${stamp(w.start)}>${w.text}`)).join(' ')
      : line.text);
    out.push('');
  }
  return out.join('\n');
}
