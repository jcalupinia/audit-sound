// Pruebas del transporte del Karaoke Engine (engine/player.js) con el
// adaptador de reloj simulado: pausa, saltos, repeticion, volumen, velocidad,
// navegacion por frases y encadenado de la lista.
// Node: `node karaoke/tests/player_test.mjs`
import { parseLyrics } from '../engine/lyrics.js';
import { KaraokePlayer } from '../engine/player.js';
import { ClockAudio } from '../engine/adapters.js';
import { ESTADOS_DERECHOS } from '../engine/catalog.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

const LRC = '[00:05.00]primera frase\n[00:09.00]segunda frase\n[00:13.00]tercera frase\n[00:17.00]cuarta frase';

const cancion = (over = {}) => ({
  id: 'prueba', titulo: 'Prueba', compositor: 'X', genero: 'villancico',
  audio: { mp3: 'x.mp3' }, letras: { lrc: 'x.lrc' },
  tonalidad: 'Re mayor', tempoBpm: 96, duracionSegundos: 22,
  derechos: { estado: ESTADOS_DERECHOS.ORIGINAL_PROPIO, licencia: 'CC BY-SA 4.0', verificadoEl: '2026-12-14' },
  ...over,
});

async function nuevo(dur = 22, opts = {}) {
  const clock = new ClockAudio({ duration: dur });
  const p = new KaraokePlayer(clock, opts);
  await p.load(cancion(), parseLyrics(LRC));
  return { p, clock };
}

// --- carga ----------------------------------------------------------------
{
  const { p } = await nuevo();
  ok(p.sync !== null, 'load deja el sincronizador listo');
  ok(p.sync.lineCount === 4, 'load lee las cuatro frases');
  ok(p.duration === 22, 'load conoce la duracion');
  ok(!p.playing, 'tras cargar no esta reproduciendo');
}

// --- la barrera de derechos tambien actua en load -------------------------
{
  const p = new KaraokePlayer(new ClockAudio({ duration: 10 }));
  let msg = null;
  try {
    await p.load(cancion({ derechos: { estado: ESTADOS_DERECHOS.PROTEGIDO } }), parseLyrics(LRC));
  } catch (e) { msg = e.message; }
  ok(msg !== null, 'el reproductor se niega a cargar material protegido');
  ok(msg && /derechos/.test(msg), 'el motivo del rechazo menciona los derechos');
  ok(p.sync === null, 'tras el rechazo no queda nada cargado');
}

// --- play / pause ---------------------------------------------------------
{
  const { p, clock } = await nuevo();
  await p.play();
  ok(p.playing, 'play marca el estado como reproduciendo');
  clock.advance(6);
  p.pause();
  ok(!p.playing, 'pause detiene');
  ok(near(p.currentTime, 6), 'pause conserva la posicion');
  await p.play();
  ok(p.playing && near(p.currentTime, 6), 'reanudar continua desde donde se quedo');
}

// --- eventos de frase -----------------------------------------------------
{
  const { p, clock } = await nuevo();
  const frases = [];
  p.on('line', (s) => frases.push(s.lineIndex));
  await p.play();
  for (const t of [1, 5.5, 7, 9.5, 13.5, 17.5, 21]) { clock.currentTime = t; p._tick(); }
  ok(frases.includes(0) && frases.includes(1) && frases.includes(2) && frases.includes(3), 'emite un evento por cada frase');
  ok(frases.filter((i) => i === 0).length === 1, 'no repite el evento mientras la frase sigue activa');
  const ordenados = frases.filter((i) => i >= 0);
  ok(ordenados.every((v, i, a) => i === 0 || a[i - 1] <= v), 'los eventos de frase llegan en orden');
}

// --- saltos ---------------------------------------------------------------
{
  const { p } = await nuevo();
  p.seek(10);
  ok(near(p.currentTime, 10), 'seek coloca el tiempo exacto');
  p.seek(-5);
  ok(p.currentTime === 0, 'seek por debajo de cero se limita a 0');
  p.seek(1000);
  ok(p.currentTime < 22, 'seek mas alla del final se limita a la duracion');
  p.seek(10); p.nudge(3);
  ok(near(p.currentTime, 13), 'nudge(+3) adelanta tres segundos');
  p.nudge(-5);
  ok(near(p.currentTime, 8), 'nudge(-5) retrocede cinco segundos');
}

// --- navegacion por frases -------------------------------------------------
{
  const { p } = await nuevo();
  p.seek(10);
  p.nextLine();
  ok(near(p.currentTime, 13 - 0.15), 'frase siguiente coloca el audio al inicio de la tercera frase');
  p.previousLine();
  ok(near(p.currentTime, 9 - 0.15, 0.3), 'frase anterior vuelve a la frase previa');
  p.seekToLine(0);
  ok(near(p.currentTime, 5 - 0.15), 'seekToLine(0) va al inicio de la primera frase');
  p.seekToLine(3);
  ok(near(p.currentTime, 17 - 0.15), 'seekToLine(3) va a la cuarta frase');
  // Tras saltar, el estado debe apuntar ya a esa frase.
  const s = p.sync.stateAt(p.currentTime + 0.3);
  ok(s.lineIndex === 3, 'tras el salto la frase activa es la esperada');
}

// --- volumen ---------------------------------------------------------------
{
  const { p } = await nuevo();
  ok(p.setVolume(0.5) === 0.5 && p.volume === 0.5, 'setVolume aplica el valor');
  ok(p.setVolume(2) === 1, 'setVolume limita por arriba a 1');
  ok(p.setVolume(-1) === 0, 'setVolume limita por abajo a 0');
}

// --- velocidad --------------------------------------------------------------
{
  const { p, clock } = await nuevo();
  ok(p.applySpeed(0.8) === 0.8, 'applySpeed acepta 0.8');
  ok(clock._rate === 0.8, 'la velocidad llega al adaptador');
  ok(p.applySpeed(3) === 1.5, 'applySpeed limita a 1.5');
  ok(p.applySpeed(0.1) === 0.5, 'applySpeed limita a 0.5');
}

// --- transposicion: el motor declara si fue independiente del tempo ----------
{
  const { p } = await nuevo();
  const r = p.applyTranspose(2);
  ok(r.semitones === 2, 'applyTranspose aplica los semitonos');
  ok(r.independent === false, 'con el adaptador simulado declara que NO es independiente del tempo');
  ok(p.applyTranspose(99).semitones === 6, 'la transposicion se limita a +6 semitonos');
  ok(p.applyTranspose(-99).semitones === -6, 'la transposicion se limita a -6 semitonos');
  ok(p.capabilities.independentTranspose === false, 'capabilities refleja la limitacion del adaptador');
}

// --- repeticion de la cancion -----------------------------------------------
{
  const { p, clock } = await nuevo(22);
  p.setRepeat('song');
  ok(p.repeatMode === 'song', 'setRepeat("song") queda registrado');
  await p.play();
  clock.advance(22);                       // dispara 'ended'
  await new Promise((r) => setTimeout(r, 10));
  ok(near(p.currentTime, 0, 0.5), 'con repeticion de cancion vuelve al principio');
  ok(p.playing, 'y sigue reproduciendo');
}

// --- repeticion de una frase --------------------------------------------------
{
  const { p, clock } = await nuevo();
  p.seek(9.2);
  p.setRepeat('line');
  ok(p.repeatLine === 1, 'setRepeat("line") toma la frase activa');
  await p.play();
  clock.currentTime = 13.4;                // se ha pasado del fin de la frase
  p._tick();
  ok(near(p.currentTime, 9 - 0.15), 'al terminar la frase vuelve a su inicio');
}

// --- lista de reproduccion -------------------------------------------------
{
  const clock = new ClockAudio({ duration: 22 });
  const p = new KaraokePlayer(clock);
  const tl = parseLyrics(LRC);
  p.setPlaylist([
    { song: cancion({ id: 'uno', titulo: 'Uno' }), timeline: tl },
    { song: cancion({ id: 'dos', titulo: 'Dos' }), timeline: tl },
    { song: cancion({ id: 'tres', titulo: 'Tres' }), timeline: tl },
  ]);
  const pistas = [];
  p.on('track', (t) => pistas.push(t.song.id));

  await p.loadTrack(0);
  ok(p.song.id === 'uno', 'loadTrack(0) carga la primera');
  await p.nextTrack();
  ok(p.song.id === 'dos', 'nextTrack avanza');
  await p.previousTrack();
  ok(p.song.id === 'uno', 'previousTrack retrocede');
  await p.loadTrack(2);
  ok(await p.nextTrack() === false, 'al final de la lista sin repeticion no avanza');
  p.setRepeat('playlist');
  ok(await p.nextTrack() === true && p.song.id === 'uno', 'con repeticion de lista vuelve a la primera');
  ok(pistas.length >= 5, 'cada cambio de pista emite su evento');
}

// --- encadenado automatico al terminar ----------------------------------------
{
  const clock = new ClockAudio({ duration: 22 });
  const p = new KaraokePlayer(clock);
  const tl = parseLyrics(LRC);
  p.setPlaylist([
    { song: cancion({ id: 'uno' }), timeline: tl },
    { song: cancion({ id: 'dos' }), timeline: tl },
  ]);
  await p.loadTrack(0);
  await p.play();
  clock.advance(22);
  await new Promise((r) => setTimeout(r, 20));
  ok(p.song.id === 'dos', 'al terminar una pista encadena la siguiente de la lista');
}

// --- offset en vivo ---------------------------------------------------------
{
  const { p } = await nuevo();
  p.setOffset(0.4);
  ok(p.sync.offset === 0.4, 'setOffset ajusta la letra respecto al audio en caliente');
}

// --- un oyente que falla no derriba el motor ----------------------------------
{
  const { p, clock } = await nuevo();
  let siguienteLlamado = false;
  p.on('state', () => { throw new Error('oyente roto'); });
  p.on('state', () => { siguienteLlamado = true; });
  p.on('error', () => {});
  clock.currentTime = 6; p._tick();
  ok(siguienteLlamado, 'un oyente que lanza no impide que se notifique a los demas');
}

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
