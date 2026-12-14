// Audit Sound · Karaoke Engine — Contrato de datos y catalogo musical.
//
// Una cancion del catalogo es el unico objeto que el motor acepta reproducir.
// El contrato incluye los campos de derechos, y la validacion NO es decorativa:
// `assertPlayable()` rechaza cualquier pista cuyo estado de derechos no este
// resuelto. La restriccion "no reproducir material protegido sin permiso" vive
// aqui, en el codigo, no solo en la documentacion.
//
// Contrato (ver tambien ../../catalogo/esquema.json):
//   id                 identificador unico y estable (slug)
//   titulo             titulo de la obra
//   compositor         autor de la musica
//   letrista           autor de la letra (puede coincidir con compositor)
//   interprete         quien ejecuta ESTA version
//   arreglista         quien firma ESTE arreglo
//   genero             genero musical
//   coleccion          agrupacion (p. ej. "Novena al Nino Jesus 2026")
//   audio              { wav, mp3, url } rutas relativas al catalogo
//   letras             { json, lrc, vtt } rutas del archivo sincronizado
//   partitura          { musicxml, pdf, midi } opcional
//   acordes            { cifrado, tono } opcional
//   tonalidad          p. ej. "Re mayor"
//   tempoBpm           numero
//   duracionSegundos   numero
//   derechos           { estado, licencia, fuenteMelodia, fuenteLetra,
//                        notas, verificadoEl, verificadoPor }
//   produccion         { motor, version, generadoEl, determinista }

/** Vocabulario cerrado de estados de derechos. */
export const ESTADOS_DERECHOS = Object.freeze({
  DOMINIO_PUBLICO: 'dominio-publico',   // obra con plazo de proteccion vencido
  ORIGINAL_PROPIO: 'original-propio',    // compuesto/arreglado por el proyecto
  LICENCIA_ABIERTA: 'licencia-abierta',  // CC-BY, CC0, etc., con atribucion
  AUTORIZADO: 'autorizado',              // permiso expreso del titular
  PENDIENTE: 'pendiente',                // sin resolver -> NO reproducible
  PROTEGIDO: 'protegido',                // protegido sin permiso -> NO reproducible
});

const REPRODUCIBLES = new Set([
  ESTADOS_DERECHOS.DOMINIO_PUBLICO,
  ESTADOS_DERECHOS.ORIGINAL_PROPIO,
  ESTADOS_DERECHOS.LICENCIA_ABIERTA,
  ESTADOS_DERECHOS.AUTORIZADO,
]);

const CAMPOS_OBLIGATORIOS = ['id', 'titulo', 'genero', 'audio', 'letras', 'derechos'];

/**
 * Valida una entrada de catalogo. Devuelve { ok, errores[], avisos[] }.
 * Los errores impiden publicar; los avisos solo senalan campos incompletos.
 */
export function validarCancion(song) {
  const errores = [];
  const avisos = [];

  if (!song || typeof song !== 'object') {
    return { ok: false, errores: ['La entrada no es un objeto.'], avisos };
  }

  for (const campo of CAMPOS_OBLIGATORIOS) {
    if (song[campo] === undefined || song[campo] === null || song[campo] === '') {
      errores.push(`Falta el campo obligatorio "${campo}".`);
    }
  }

  if (song.id && !/^[a-z0-9][a-z0-9-]*$/.test(song.id)) {
    errores.push(`El id "${song.id}" debe ser un slug en minusculas (a-z, 0-9, guion).`);
  }

  const audio = song.audio || {};
  if (!(audio.mp3 || audio.wav || audio.url)) {
    errores.push('El campo "audio" debe declarar al menos una de: mp3, wav, url.');
  }

  const letras = song.letras || {};
  if (!(letras.json || letras.lrc || letras.vtt)) {
    errores.push('El campo "letras" debe declarar al menos una de: json, lrc, vtt.');
  }

  const d = song.derechos || {};
  const estados = Object.values(ESTADOS_DERECHOS);
  if (!d.estado) {
    errores.push('Falta "derechos.estado".');
  } else if (!estados.includes(d.estado)) {
    errores.push(`"derechos.estado" debe ser uno de: ${estados.join(', ')}.`);
  }

  if (REPRODUCIBLES.has(d.estado)) {
    if (!d.licencia) errores.push('Una pista reproducible debe declarar "derechos.licencia".');
    if (!d.verificadoEl) avisos.push('Sin "derechos.verificadoEl": la verificacion no esta fechada.');
    if (d.estado === ESTADOS_DERECHOS.DOMINIO_PUBLICO && !d.fuenteMelodia) {
      avisos.push('Dominio publico sin "derechos.fuenteMelodia": no queda registrada la procedencia.');
    }
    if (d.estado === ESTADOS_DERECHOS.LICENCIA_ABIERTA && !d.atribucion) {
      errores.push('Una licencia abierta exige "derechos.atribucion".');
    }
  }

  if (!song.compositor) avisos.push('Sin "compositor": la autoria musical queda sin registrar.');
  if (!song.tonalidad) avisos.push('Sin "tonalidad": la transposicion no podra mostrar el tono resultante.');
  if (!song.tempoBpm) avisos.push('Sin "tempoBpm".');
  if (!song.duracionSegundos) avisos.push('Sin "duracionSegundos": la barra de progreso dependera del archivo.');

  return { ok: errores.length === 0, errores, avisos };
}

/** true si el estado de derechos permite reproducir la pista. */
export function esReproducible(song) {
  return !!song && !!song.derechos && REPRODUCIBLES.has(song.derechos.estado);
}

/**
 * Lanza si la cancion no se puede reproducir. El reproductor la invoca antes
 * de cargar nada: es la barrera que impide publicar material sin derechos
 * resueltos aunque alguien anada la entrada al catalogo por descuido.
 */
export function assertPlayable(song) {
  const v = validarCancion(song);
  if (!v.ok) {
    throw new Error(`Cancion "${song && song.id || '?'}" invalida: ${v.errores.join(' ')}`);
  }
  if (!esReproducible(song)) {
    throw new Error(
      `Cancion "${song.id}" con derechos en estado "${song.derechos.estado}": ` +
      'el motor no reproduce material cuyos derechos no esten resueltos.'
    );
  }
  return true;
}

/** Resumen legible de los derechos, para mostrarlo en la interfaz. */
export function resumenDerechos(song) {
  const d = (song && song.derechos) || {};
  const etiquetas = {
    [ESTADOS_DERECHOS.DOMINIO_PUBLICO]: 'Dominio publico',
    [ESTADOS_DERECHOS.ORIGINAL_PROPIO]: 'Obra propia',
    [ESTADOS_DERECHOS.LICENCIA_ABIERTA]: 'Licencia abierta',
    [ESTADOS_DERECHOS.AUTORIZADO]: 'Uso autorizado',
    [ESTADOS_DERECHOS.PENDIENTE]: 'Derechos pendientes',
    [ESTADOS_DERECHOS.PROTEGIDO]: 'Protegido sin permiso',
  };
  return {
    estado: d.estado || 'desconocido',
    etiqueta: etiquetas[d.estado] || 'Sin determinar',
    licencia: d.licencia || null,
    atribucion: d.atribucion || null,
    reproducible: esReproducible(song),
  };
}

// ------------------------------------------------------------- catalogo

export class Catalogo {
  /**
   * @param {object} data  { version, canciones: [...] }
   * @param {object} options  { baseUrl } prefijo para resolver rutas relativas
   */
  constructor(data = {}, options = {}) {
    this.version = data.version || 1;
    this.baseUrl = options.baseUrl || '';
    this.canciones = (data.canciones || []).map((s) => this._resolver(s));
  }

  _resolver(song) {
    const base = this.baseUrl;
    const fix = (obj) => {
      if (!obj) return obj;
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = (typeof v === 'string' && base && !/^(https?:|data:|blob:|\/)/.test(v))
          ? base.replace(/\/$/, '') + '/' + v.replace(/^\.?\//, '')
          : v;
      }
      return out;
    };
    return { ...song, audio: fix(song.audio), letras: fix(song.letras), partitura: fix(song.partitura) };
  }

  /** Todas las canciones reproducibles (las demas quedan fuera del listado). */
  get reproducibles() { return this.canciones.filter(esReproducible); }

  /** Canciones cuyos derechos estan sin resolver, para auditarlas. */
  get bloqueadas() { return this.canciones.filter((s) => !esReproducible(s)); }

  porId(id) { return this.canciones.find((s) => s.id === id) || null; }

  /** Filtra por coleccion; sin argumento devuelve las colecciones existentes. */
  porColeccion(nombre) {
    if (nombre === undefined) {
      return [...new Set(this.canciones.map((s) => s.coleccion).filter(Boolean))];
    }
    return this.reproducibles.filter((s) => s.coleccion === nombre);
  }

  porGenero(genero) { return this.reproducibles.filter((s) => s.genero === genero); }

  /** Busqueda simple y sin acentos sobre titulo, compositor e interprete. */
  buscar(texto) {
    const q = normalizar(texto);
    if (!q) return this.reproducibles;
    return this.reproducibles.filter((s) =>
      normalizar([s.titulo, s.compositor, s.letrista, s.interprete, s.coleccion, s.genero].join(' ')).includes(q));
  }

  /** Informe de validacion de todo el catalogo. */
  validar() {
    const porCancion = this.canciones.map((s) => ({ id: s.id, ...validarCancion(s) }));
    return {
      total: this.canciones.length,
      validas: porCancion.filter((r) => r.ok).length,
      reproducibles: this.reproducibles.length,
      bloqueadas: this.bloqueadas.map((s) => ({ id: s.id, estado: s.derechos && s.derechos.estado })),
      detalle: porCancion,
      ok: porCancion.every((r) => r.ok),
    };
  }

  /** Comprueba que no haya ids repetidos. */
  idsDuplicados() {
    const vistos = new Set();
    const dup = new Set();
    for (const s of this.canciones) {
      if (vistos.has(s.id)) dup.add(s.id);
      vistos.add(s.id);
    }
    return [...dup];
  }
}

function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Carga un catalogo por HTTP (navegador) y resuelve las rutas relativas. */
export async function cargarCatalogo(url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`No se pudo leer el catalogo (${res.status}): ${url}`);
  const data = await res.json();
  const baseUrl = url.replace(/\/[^/]*$/, '');
  return new Catalogo(data, { baseUrl });
}
