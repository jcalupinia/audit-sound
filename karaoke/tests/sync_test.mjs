// Pruebas del sincronizador del Karaoke Engine (engine/sync.js).
// Comprueban la precision frase a frase y palabra a palabra, el barrido
// progresivo y la navegacion por frases.
// Node: `node karaoke/tests/sync_test.mjs`
import { parseLyrics } from '../engine/lyrics.js';
import { LyricsSync } from '../engine/sync.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 0.001) => Math.abs(a - b) <= tol;

const LRC = `[00:05.00]Ya viene el Ninito
[00:09.00]jugando entre flores
[00:13.00]y los pajarillos
[00:20.00]le cantan amores`;

const tl = parseLyrics(LRC);
const sync = new LyricsSync(tl, { duration: 26 });

// --- linea activa ---------------------------------------------------------
ok(sync.lineIndexAt(0) === -1, 'antes de la primera frase no hay linea activa');
ok(sync.lineIndexAt(5) === 0, 'en el segundo exacto de inicio la frase ya esta activa');
ok(sync.lineIndexAt(6.2) === 0, 'dentro de la primera frase');
ok(sync.lineIndexAt(9) === 1, 'el limite entre frases pertenece a la siguiente');
ok(sync.lineIndexAt(12.99) === 1, 'ultimo instante de la segunda frase');
ok(sync.lineIndexAt(13) === 2, 'tercera frase');
ok(sync.lineIndexAt(17) === 2, 'la tercera frase cierra en la cuarta, no antes');
ok(sync.lineIndexAt(20) === 3, 'cuarta frase');
ok(sync.lineIndexAt(25.9) === 3, 'la ultima frase se extiende hasta la duracion real del audio');
ok(sync.lineIndexAt(26.5) === -1, 'pasada la duracion no hay linea activa');

// --- avance secuencial: el cursor no se pierde ----------------------------
sync.reset();
let secuenciaOk = true, instantes = 0, divergeEn = null;
// Pasos exactos en centesimas: acumular 0.05 en coma flotante introduce un
// error que falsea los limites (4.99999999999999 redondea a 5.00).
for (let i = 0; i <= 520; i++) {
  const t = Math.round(i * 5) / 100;
  const esperado = t < 5 ? -1 : t < 9 ? 0 : t < 13 ? 1 : t < 20 ? 2 : t < 26 ? 3 : -1;
  instantes++;
  if (sync.lineIndexAt(t) !== esperado) { secuenciaOk = false; divergeEn = t; break; }
}
ok(secuenciaOk, `barrido secuencial a 20 Hz: la frase activa coincide en los ${instantes} instantes${divergeEn === null ? '' : ' (diverge en ' + divergeEn + ' s)'}`);

// --- saltos hacia atras (busqueda binaria) --------------------------------
ok(sync.lineIndexAt(20) === 3 && sync.lineIndexAt(5.5) === 0, 'tras un salto atras recalcula la frase correcta');
ok(sync.lineIndexAt(13.5) === 2, 'salto adelante despues de un salto atras');

// --- estado completo --------------------------------------------------------
sync.reset();
let s = sync.stateAt(7);
ok(s.lineIndex === 0, 'stateAt: indice de linea');
ok(s.line.text === 'Ya viene el Ninito', 'stateAt: texto de la frase actual');
ok(s.nextLine && s.nextLine.text === 'jugando entre flores', 'stateAt: frase siguiente disponible');
ok(near(s.lineProgress, 0.5), 'stateAt: a mitad de la frase el progreso es 0.5');
ok(s.prevLine === null, 'stateAt: en la primera frase no hay anterior');

s = sync.stateAt(11);
ok(s.prevLine && s.prevLine.text === 'Ya viene el Ninito', 'stateAt: frase anterior disponible');
ok(s.nextLine && s.nextLine.text === 'y los pajarillos', 'stateAt: frase siguiente en la segunda');

// --- hueco instrumental entre frases ----------------------------------------
sync.reset();
const tl2 = parseLyrics('[00:05.00]primera\n[00:08.00]segunda');
tl2.lines[0].end = 6;           // hueco deliberado de 6 a 8
const sync2 = new LyricsSync(tl2, { duration: 12, lead: 1.5 });
s = sync2.stateAt(6.5);
ok(s.lineIndex === -1, 'en un hueco instrumental no hay frase activa');
ok(s.nextLine && s.nextLine.text === 'segunda', 'en el hueco anuncia la frase siguiente');
ok(near(s.countdown, 1.5), 'cuenta atras hasta la frase siguiente');
ok(s.pending === true, 'el margen de antelacion es inclusivo: a 1.5 s con lead 1.5 ya esta "entrante"');
ok(sync2.stateAt(6.4).pending === false, 'mas alla del margen de antelacion todavia no esta "entrante"');
s = sync2.stateAt(7.2);
ok(s.pending === true, 'dentro del margen de antelacion la frase esta "entrante"');
ok(near(s.countdown, 0.8), 'la cuenta atras se reduce al acercarse');

// --- palabras y barrido progresivo -------------------------------------------
const enh = parseLyrics('[00:10.00]<00:10.00>Ya <00:10.50>viene <00:11.00>el <00:11.50>Ninito\n[00:12.00]siguiente');
const syncW = new LyricsSync(enh, { duration: 16 });

s = syncW.stateAt(10.25);
ok(s.wordIndex === 0 && s.word.text === 'Ya', 'palabra activa al inicio de la frase');
ok(near(s.wordProgress, 0.5), 'progreso dentro de la palabra');

s = syncW.stateAt(10.75);
ok(s.wordIndex === 1 && s.word.text === 'viene', 'la palabra avanza con el tiempo');

s = syncW.stateAt(11.75);
ok(s.wordIndex === 3 && s.word.text === 'Ninito', 'ultima palabra de la frase');

// El barrido de caracteres debe crecer de forma monotona, sin saltos atras:
// es lo que produce el relleno continuo de izquierda a derecha.
syncW.reset();
let previo = -1, monotono = true, llegoAlFinal = false;
for (let t = 10; t < 12; t += 0.01) {
  const st = syncW.stateAt(Number(t.toFixed(2)));
  if (st.lineIndex !== 0) continue;
  if (st.charProgress < previo - 1e-9) { monotono = false; break; }
  previo = st.charProgress;
  if (previo > 0.98) llegoAlFinal = true;
}
ok(monotono, 'el barrido de izquierda a derecha nunca retrocede');
ok(llegoAlFinal, 'el barrido llega al final de la frase');
ok(previo <= 1.0000001, 'el barrido no pasa de 1');

// Sin tiempos por palabra, el barrido se interpola sobre la frase completa.
const syncPlano = new LyricsSync(parseLyrics('[00:10.00]cuatro palabras aqui mismo\n[00:14.00]fin'), { duration: 18 });
s = syncPlano.stateAt(12);
ok(near(s.charProgress, 0.5), 'sin tiempos por palabra el barrido se interpola linealmente');
ok(s.wordIndex === -1, 'sin tiempos por palabra no hay palabra activa');

// --- offset ------------------------------------------------------------------
const syncOff = new LyricsSync(parseLyrics(LRC), { duration: 26, offset: 0.5 });
ok(syncOff.lineIndexAt(4.5 + 0.5) === 0, 'un offset de +0.5 s adelanta la aparicion de la letra');
ok(near(syncOff.timeOfLine(1), 8.5), 'timeOfLine descuenta el offset para devolver el tiempo de audio');

// --- navegacion por frases -----------------------------------------------------
const nav = new LyricsSync(parseLyrics(LRC), { duration: 26 });
ok(nav.nextLineIndex(6) === 1, 'frase siguiente desde dentro de la primera');
ok(nav.nextLineIndex(0) === 0, 'frase siguiente antes de empezar es la primera');
ok(nav.nextLineIndex(25) === 3, 'frase siguiente en la ultima se queda en la ultima');
ok(nav.previousLineIndex(6) === 0, 'frase anterior recien entrada en la frase: vuelve a la previa');
ok(nav.previousLineIndex(11.5) === 1, 'frase anterior pasados 1.5 s: reinicia la frase actual');
ok(nav.previousLineIndex(9.5) === 0, 'frase anterior dentro del margen: salta a la previa');
ok(nav.previousLineIndex(17) === 2, 'frase anterior en el hueco: la ultima ya cantada');

// --- regresion: navegacion despues de un salto con preroll ------------------
// Un salto de frase deja el cabezal unas decimas ANTES del inicio, o sea dentro
// de la frase anterior. Sin tolerancia de preroll, pulsar "frase siguiente"
// devolvia al mismo punto y el boton parecia muerto.
{
  const nv = new LyricsSync(parseLyrics(LRC), { duration: 26 });
  const inicio2 = nv.timeOfLine(2);          // 13 s
  const trasSalto = inicio2 - 0.15;          // donde deja el cabezal seekToLine
  ok(nv.lineIndexAt(trasSalto) === 1, 'tras un salto el cabezal cae dentro de la frase anterior');
  ok(nv.nextLineIndex(trasSalto) === 3, 'aun asi, "frase siguiente" avanza a la frase 3, no se queda en la 2');
  ok(nv.previousLineIndex(trasSalto) === 1, '"frase anterior" desde ese punto va a la frase 1');
  // Fuera del margen de preroll el comportamiento es el normal.
  ok(nv.nextLineIndex(inicio2 - 1.0) === 2, 'a 1 s del inicio el preroll ya no aplica');
}

// --- duracion real del audio ------------------------------------------------
const sinDur = new LyricsSync(parseLyrics(LRC));
ok(near(sinDur.lyricsEnd, 24), 'sin duracion declarada la ultima frase dura la cola por defecto');
const conDur = new LyricsSync(parseLyrics(LRC), { duration: 40 });
ok(near(conDur.lyricsEnd, 40), 'con duracion declarada la ultima frase se estira hasta el final del audio');

// --- robustez -------------------------------------------------------------------
const vacio = new LyricsSync({ meta: {}, lines: [] });
ok(vacio.lineIndexAt(5) === -1, 'una letra vacia no rompe la busqueda');
ok(vacio.stateAt(5).line === null, 'una letra vacia devuelve estado sin frase');
ok(vacio.lineCount === 0, 'lineCount de una letra vacia es 0');

const unaSola = new LyricsSync(parseLyrics('[00:03.00]unica'), { duration: 10 });
ok(unaSola.lineIndexAt(5) === 0, 'una sola frase se mantiene activa hasta el final');
ok(unaSola.stateAt(5).nextLine === null, 'una sola frase no tiene siguiente');

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
