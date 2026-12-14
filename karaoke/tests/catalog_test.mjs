// Pruebas del contrato de datos y el catalogo (engine/catalog.js).
// El punto critico: la barrera de derechos debe impedir reproducir material
// cuyo estado legal no este resuelto.
// Node: `node karaoke/tests/catalog_test.mjs`
import { Catalogo, ESTADOS_DERECHOS, validarCancion, esReproducible, assertPlayable, resumenDerechos } from '../engine/catalog.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const base = () => ({
  id: 'ya-viene-el-ninito',
  titulo: 'Ya viene el Ninito',
  compositor: 'Salvador Bustamante Celi',
  interprete: 'Audit Sound Music Studio',
  genero: 'villancico',
  coleccion: 'Novena al Nino Jesus 2026',
  audio: { mp3: 'audio/ya-viene.mp3', wav: 'audio/ya-viene.wav' },
  letras: { json: 'letras/ya-viene.json', lrc: 'letras/ya-viene.lrc' },
  tonalidad: 'Re mayor',
  tempoBpm: 96,
  duracionSegundos: 120,
  derechos: {
    estado: ESTADOS_DERECHOS.DOMINIO_PUBLICO,
    licencia: 'Dominio publico (melodia) / CC BY-SA 4.0 (arreglo)',
    fuenteMelodia: 'IMSLP',
    verificadoEl: '2026-12-14',
  },
});

// --- validacion del contrato ----------------------------------------------
ok(validarCancion(base()).ok, 'una entrada completa valida');
ok(validarCancion(base()).errores.length === 0, 'una entrada completa no produce errores');

for (const campo of ['id', 'titulo', 'genero', 'audio', 'letras', 'derechos']) {
  const s = base(); delete s[campo];
  const v = validarCancion(s);
  ok(!v.ok && v.errores.some((e) => e.includes(campo)), `falta "${campo}" -> error que lo nombra`);
}

ok(!validarCancion({ ...base(), id: 'Mayus Culas' }).ok, 'un id con mayusculas y espacios se rechaza');
ok(!validarCancion({ ...base(), id: 'con_guion_bajo' }).ok, 'un id con guion bajo se rechaza');
ok(validarCancion({ ...base(), id: 'a1-b2' }).ok, 'un slug valido se acepta');

ok(!validarCancion({ ...base(), audio: {} }).ok, 'audio sin mp3/wav/url se rechaza');
ok(validarCancion({ ...base(), audio: { url: 'https://x/y.mp3' } }).ok, 'audio solo con url se acepta');
ok(!validarCancion({ ...base(), letras: {} }).ok, 'letras sin json/lrc/vtt se rechaza');

// --- estados de derechos ----------------------------------------------------
const estadoCon = (estado, extra = {}) => ({ ...base(), derechos: { ...base().derechos, estado, ...extra } });

ok(esReproducible(estadoCon(ESTADOS_DERECHOS.DOMINIO_PUBLICO)), 'dominio publico es reproducible');
ok(esReproducible(estadoCon(ESTADOS_DERECHOS.ORIGINAL_PROPIO)), 'obra propia es reproducible');
ok(esReproducible(estadoCon(ESTADOS_DERECHOS.AUTORIZADO)), 'uso autorizado es reproducible');
ok(esReproducible(estadoCon(ESTADOS_DERECHOS.LICENCIA_ABIERTA, { atribucion: 'Autor X' })), 'licencia abierta con atribucion es reproducible');
ok(!esReproducible(estadoCon(ESTADOS_DERECHOS.PENDIENTE)), 'derechos pendientes NO es reproducible');
ok(!esReproducible(estadoCon(ESTADOS_DERECHOS.PROTEGIDO)), 'material protegido NO es reproducible');
ok(!esReproducible({ ...base(), derechos: {} }), 'sin estado de derechos NO es reproducible');
ok(!esReproducible(null), 'null no es reproducible');

ok(!validarCancion({ ...base(), derechos: { estado: 'inventado', licencia: 'x' } }).ok, 'un estado fuera del vocabulario se rechaza');
ok(!validarCancion(estadoCon(ESTADOS_DERECHOS.DOMINIO_PUBLICO, { licencia: undefined })).ok, 'una pista reproducible sin licencia declarada se rechaza');
ok(!validarCancion(estadoCon(ESTADOS_DERECHOS.LICENCIA_ABIERTA)).ok, 'licencia abierta sin atribucion se rechaza');

// --- la barrera: assertPlayable ----------------------------------------------
let lanzo = false;
try { assertPlayable(base()); } catch { lanzo = true; }
ok(!lanzo, 'assertPlayable deja pasar una pista con derechos resueltos');

const bloquea = (song, etiqueta) => {
  let msg = null;
  try { assertPlayable(song); } catch (e) { msg = e.message; }
  ok(msg !== null, etiqueta);
  return msg;
};
const m1 = bloquea(estadoCon(ESTADOS_DERECHOS.PROTEGIDO), 'assertPlayable BLOQUEA material protegido');
ok(m1 && /derechos/.test(m1), 'el mensaje de bloqueo explica que es por derechos');
bloquea(estadoCon(ESTADOS_DERECHOS.PENDIENTE), 'assertPlayable BLOQUEA derechos pendientes');
bloquea({ ...base(), audio: {} }, 'assertPlayable BLOQUEA una entrada invalida');

// --- resumen para la interfaz ---------------------------------------------------
const r = resumenDerechos(base());
ok(r.etiqueta === 'Dominio publico', 'resumenDerechos devuelve una etiqueta legible');
ok(r.reproducible === true, 'resumenDerechos marca la pista como reproducible');
ok(resumenDerechos(estadoCon(ESTADOS_DERECHOS.PROTEGIDO)).reproducible === false, 'resumenDerechos marca lo protegido como no reproducible');

// --- catalogo -----------------------------------------------------------------
const data = {
  version: 1,
  canciones: [
    base(),
    { ...base(), id: 'segunda', titulo: 'Dulce Jesus mio', coleccion: 'Novena al Nino Jesus 2026' },
    { ...base(), id: 'rock-prueba', titulo: 'Prueba de otro genero', genero: 'rock', coleccion: 'Pruebas' },
    { ...base(), id: 'sin-permiso', titulo: 'Grabacion comercial', derechos: { estado: ESTADOS_DERECHOS.PROTEGIDO } },
  ],
};
const cat = new Catalogo(data, { baseUrl: '/catalogo' });

ok(cat.canciones.length === 4, 'el catalogo carga las cuatro entradas');
ok(cat.reproducibles.length === 3, 'solo tres son reproducibles');
ok(cat.bloqueadas.length === 1 && cat.bloqueadas[0].id === 'sin-permiso', 'la pista sin permiso queda en bloqueadas');
ok(cat.porId('segunda').titulo === 'Dulce Jesus mio', 'porId localiza una cancion');
ok(cat.porId('no-existe') === null, 'porId devuelve null si no existe');

ok(cat.canciones[0].audio.mp3 === '/catalogo/audio/ya-viene.mp3', 'resuelve rutas relativas contra baseUrl');
ok(new Catalogo({ canciones: [{ ...base(), audio: { url: 'https://x/y.mp3' } }] }, { baseUrl: '/c' }).canciones[0].audio.url === 'https://x/y.mp3', 'no toca las URL absolutas');

// Colecciones y generos: la prueba de que el motor sirve para otros repertorios.
ok(cat.porColeccion().length === 2, 'lista las colecciones existentes');
ok(cat.porColeccion('Novena al Nino Jesus 2026').length === 2, 'filtra por coleccion');
ok(cat.porGenero('rock').length === 1, 'filtra por genero distinto del villancico');
ok(cat.porGenero('villancico').length === 2, 'el filtro por genero excluye la pista bloqueada');

ok(cat.buscar('dulce').length === 1, 'busca por titulo');
ok(cat.buscar('BUSTAMANTE').length === 3, 'busca por compositor sin distinguir mayusculas');
ok(cat.buscar('Niño').length === 2, 'la busqueda ignora acentos y ene');
ok(cat.buscar('').length === 3, 'una busqueda vacia devuelve todo lo reproducible');
ok(cat.buscar('grabacion comercial').length === 0, 'la busqueda nunca devuelve material bloqueado');

const informe = cat.validar();
ok(informe.total === 4 && informe.reproducibles === 3, 'el informe cuenta total y reproducibles');
ok(informe.bloqueadas[0].estado === ESTADOS_DERECHOS.PROTEGIDO, 'el informe nombra el estado de lo bloqueado');

ok(cat.idsDuplicados().length === 0, 'sin ids duplicados');
ok(new Catalogo({ canciones: [base(), base()] }).idsDuplicados().length === 1, 'detecta un id duplicado');

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
