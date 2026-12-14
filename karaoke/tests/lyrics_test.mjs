// Pruebas del parser universal de letras del Karaoke Engine (engine/lyrics.js).
// Node: `node karaoke/tests/lyrics_test.mjs`
import * as L from '../engine/lyrics.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol = 0.002) => Math.abs(a - b) <= tol;

// --- deteccion de formato -------------------------------------------------
ok(L.detectFormat('WEBVTT\n\n00:00.000 --> 00:01.000\nhola') === 'vtt', 'detecta WebVTT por la cabecera');
ok(L.detectFormat('[00:12.00]hola') === 'lrc', 'detecta LRC por el sello de tiempo');
ok(L.detectFormat('{"lines":[]}') === 'json', 'detecta JSON objeto');
ok(L.detectFormat('[{"start":0,"text":"a"}]') === 'json', 'distingue un array JSON de un LRC');
ok(L.detectFormat('texto suelto') === null, 'devuelve null si no reconoce el formato');
ok(L.detectFormat({ lines: [] }) === 'json', 'acepta un objeto ya parseado');

// --- LRC basico -----------------------------------------------------------
const lrc = `[ti:Ya viene el Ninito]
[ar:Audit Sound]
[au:Salvador Bustamante Celi]
[00:05.00]Ya viene el Ninito
[00:09.50]jugando entre flores
[00:14.00]y los pajarillos`;

const tl = L.parseLRC(lrc);
ok(tl.lines.length === 3, 'LRC: lee las tres lineas');
ok(tl.meta.title === 'Ya viene el Ninito', 'LRC: lee el titulo del tag [ti:]');
ok(tl.meta.composer === 'Salvador Bustamante Celi', 'LRC: mapea [au:] a compositor');
ok(near(tl.lines[0].start, 5), 'LRC: primer tiempo = 5.00 s');
ok(near(tl.lines[1].start, 9.5), 'LRC: segundo tiempo = 9.50 s');
ok(tl.lines[0].text === 'Ya viene el Ninito', 'LRC: texto limpio sin el sello');
ok(tl.lines[0].index === 0 && tl.lines[2].index === 2, 'LRC: indices consecutivos');

// --- cierre de los `end` ---------------------------------------------------
ok(near(tl.lines[0].end, 9.5), 'cada linea termina donde empieza la siguiente');
ok(near(tl.lines[2].end, 18), 'la ultima linea dura la cola por defecto (4 s)');

// --- fracciones de segundo de 1, 2 y 3 digitos -----------------------------
const frac = L.parseLRC('[00:01.5]a\n[00:02.50]b\n[00:03.500]c');
ok(near(frac.lines[0].start, 1.5), 'fraccion de 1 digito: .5 -> 0.5 s');
ok(near(frac.lines[1].start, 2.5), 'fraccion de 2 digitos: .50 -> 0.5 s');
ok(near(frac.lines[2].start, 3.5), 'fraccion de 3 digitos: .500 -> 0.5 s');

// --- varios sellos en una misma linea (estribillo) -------------------------
const rep = L.parseLRC('[00:10.00][00:40.00][01:10.00]Estribillo');
ok(rep.lines.length === 3, 'LRC: un texto con tres sellos genera tres lineas');
ok(near(rep.lines[2].start, 70), 'LRC: el tercer sello 01:10.00 son 70 s');
ok(rep.lines.every((l) => l.text === 'Estribillo'), 'LRC: las tres repiten el mismo texto');

// --- orden: los sellos desordenados se ordenan -----------------------------
const desord = L.parseLRC('[00:20.00]segunda\n[00:10.00]primera');
ok(desord.lines[0].text === 'primera', 'LRC: ordena por tiempo aunque el archivo venga desordenado');

// --- offset global ---------------------------------------------------------
const off = L.parseLRC('[offset:+500]\n[00:10.00]a');
ok(near(off.lines[0].start, 9.5), 'LRC: [offset:+500] adelanta la letra medio segundo');

// --- LRC mejorado: tiempos por palabra -------------------------------------
const enh = L.parseLRC('[00:05.00]<00:05.00>Ya <00:05.40>viene <00:05.90>el <00:06.30>Ninito');
ok(enh.lines[0].words.length === 4, 'LRC mejorado: cuatro palabras con tiempo propio');
ok(enh.lines[0].text === 'Ya viene el Ninito', 'LRC mejorado: el texto plano queda sin marcas');
ok(near(enh.lines[0].words[1].start, 5.4), 'LRC mejorado: segunda palabra en 5.40 s');
ok(near(enh.lines[0].words[0].end, 5.4), 'LRC mejorado: cada palabra cierra en la siguiente');
ok(near(enh.lines[0].words[3].end, enh.lines[0].end), 'LRC mejorado: la ultima palabra cierra con la linea');

// --- WebVTT ----------------------------------------------------------------
const vtt = `WEBVTT

NOTE Audit-Sound-Meta: {"title":"Prueba","composer":"X"}

1
00:00:05.000 --> 00:00:09.500
Ya viene el Ninito

2
00:00:09.500 --> 00:00:14.000
jugando entre flores`;

const v = L.parseVTT(vtt);
ok(v.lines.length === 2, 'VTT: lee dos cues y descarta cabecera y NOTE');
ok(v.meta.title === 'Prueba', 'VTT: recupera los metadatos de la NOTE');
ok(near(v.lines[0].start, 5) && near(v.lines[0].end, 9.5), 'VTT: respeta inicio y fin declarados');
ok(v.lines[0].text === 'Ya viene el Ninito', 'VTT: texto del cue');

// --- WebVTT sin horas en el sello ------------------------------------------
const vttCorto = 'WEBVTT\n\n00:05.000 --> 00:09.500\nhola';
ok(near(L.parseVTT(vttCorto).lines[0].start, 5), 'VTT: admite mm:ss.mmm sin el campo de horas');

// --- WebVTT con tiempos por palabra ----------------------------------------
const vttWords = 'WEBVTT\n\n00:00:05.000 --> 00:00:07.000\nYa <00:00:05.400>viene <00:00:05.900>el';
const vw = L.parseVTT(vttWords);
ok(vw.lines[0].words.length === 3, 'VTT: tres palabras (la primera hereda el inicio del cue)');
ok(near(vw.lines[0].words[0].start, 5), 'VTT: la palabra previa al primer sello arranca con el cue');
ok(near(vw.lines[0].words[2].end, 7), 'VTT: la ultima palabra cierra con el fin del cue');
ok(vw.lines[0].text === 'Ya viene el', 'VTT: el texto plano no conserva los sellos internos');

// --- WebVTT con etiquetas de voz y clase -----------------------------------
const vttTags = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Coro><c.destacado>Gloria</c></v>';
ok(L.parseVTT(vttTags).lines[0].text === 'Gloria', 'VTT: elimina etiquetas <v> y <c>');

// --- JSON nativo -----------------------------------------------------------
const json = {
  meta: { title: 'Nativo' },
  lines: [
    { start: 5, end: 9.5, text: 'Ya viene el Ninito', words: [{ start: 5, end: 5.4, text: 'Ya' }, { start: 5.4, end: 9.5, text: 'viene' }] },
    { start: 9.5, text: 'jugando entre flores', section: 'estrofa-1' },
  ],
};
const j = L.parseJSON(json);
ok(j.lines.length === 2, 'JSON: dos lineas');
ok(j.meta.title === 'Nativo', 'JSON: conserva los metadatos');
ok(j.lines[0].words.length === 2, 'JSON: tiempos por palabra');
ok(j.lines[1].section === 'estrofa-1', 'JSON: conserva el campo section');
ok(near(j.lines[1].end, 13.5), 'JSON: completa el end ausente de la ultima linea');

// --- JSON con tiempos escritos como mm:ss ----------------------------------
const jClock = L.parseJSON({ lines: [{ start: '01:23.45', text: 'a' }] });
ok(near(jClock.lines[0].start, 83.45), 'JSON: admite tiempos en formato mm:ss.cc');

// --- JSON como array plano --------------------------------------------------
const jArr = L.parseJSON([{ t: 1, text: 'a' }, { t: 2, text: 'b' }]);
ok(jArr.lines.length === 2 && near(jArr.lines[1].start, 2), 'JSON: admite un array plano con la clave "t"');

// --- punto de entrada unico -------------------------------------------------
ok(L.parseLyrics(lrc).lines.length === 3, 'parseLyrics detecta LRC sin que se lo digan');
ok(L.parseLyrics(vtt).lines.length === 2, 'parseLyrics detecta WebVTT sin que se lo digan');
ok(L.parseLyrics(json).lines.length === 2, 'parseLyrics acepta un objeto JSON');
let lanzo = false;
try { L.parseLyrics('no soy una letra'); } catch { lanzo = true; }
ok(lanzo, 'parseLyrics lanza ante un formato irreconocible');

// --- ida y vuelta: modelo -> LRC -> modelo ----------------------------------
const rtLrc = L.parseLRC(L.toLRC(tl));
ok(rtLrc.lines.length === tl.lines.length, 'ida y vuelta LRC: conserva el numero de lineas');
ok(near(rtLrc.lines[1].start, tl.lines[1].start, 0.01), 'ida y vuelta LRC: conserva los tiempos (centesimas)');
ok(rtLrc.lines[0].text === tl.lines[0].text, 'ida y vuelta LRC: conserva el texto');

// --- ida y vuelta: modelo -> VTT -> modelo ----------------------------------
const rtVtt = L.parseVTT(L.toVTT(j));
ok(rtVtt.lines.length === j.lines.length, 'ida y vuelta VTT: conserva el numero de lineas');
ok(near(rtVtt.lines[0].start, j.lines[0].start, 0.002), 'ida y vuelta VTT: conserva el inicio (milesimas)');
ok(near(rtVtt.lines[0].end, j.lines[0].end, 0.002), 'ida y vuelta VTT: conserva el fin');

// --- formateo de tiempo ------------------------------------------------------
ok(L.formatLrcTime(65.5) === '01:05.50', 'formatLrcTime(65.5) = 01:05.50');
ok(L.formatLrcTime(0) === '00:00.00', 'formatLrcTime(0) = 00:00.00');
ok(L.formatLrcTime(3599.99) === '59:59.99', 'formatLrcTime no desborda las centesimas a 60');

// --- casos vacios -------------------------------------------------------------
ok(L.parseLRC('').lines.length === 0, 'LRC vacio no rompe');
ok(L.parseVTT('WEBVTT\n').lines.length === 0, 'VTT sin cues no rompe');
ok(L.parseJSON({ lines: [] }).lines.length === 0, 'JSON sin lineas no rompe');

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
