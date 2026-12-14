// Prueba de extremo a extremo del Karaoke Engine en un Chromium real.
// Comprueba lo que ninguna prueba de Node puede comprobar: que la pagina carga
// sin errores de JavaScript, que el MP3 producido por el estudio se decodifica
// en el navegador, que la letra avanza SINCRONIZADA CON EL AUDIO REAL y que
// los controles mueven de verdad la reproduccion.
//
// Uso: node karaoke/tests/karaoke_e2e.mjs        (desde la raiz del repositorio)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const PORT = 19000 + Math.floor(Math.random() * 900);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PISTA = 'catalogo/canciones/ya-viene-el-ninito/ya-viene-el-ninito.mp3';
if (!existsSync(join(REPO, PISTA))) {
  console.error(`Falta ${PISTA}. Produce el piloto primero:\n` +
    '  studio/producir.sh studio/scores/ya_viene_el_ninito.py ya-viene-el-ninito');
  process.exit(2);
}

// --- servidor estatico minimo (sin dependencias) --------------------------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.lrc': 'text/plain; charset=utf-8' };

const web = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const destino = join(REPO, normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!destino.startsWith(REPO)) { res.writeHead(403).end(); return; }
    const st = await stat(destino);
    const tipo = TIPOS[extname(destino)] || 'application/octet-stream';
    const cuerpo = await readFile(destino);
    // Peticiones por rango: sin ellas el navegador no puede saltar dentro de un
    // MP3 que aun no ha descargado entero, que es justo lo que hace un karaoke.
    const rango = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (rango) {
      const ini = rango[1] ? Number(rango[1]) : 0;
      const fin = rango[2] ? Number(rango[2]) : st.size - 1;
      res.writeHead(206, { 'content-type': tipo, 'accept-ranges': 'bytes',
        'content-range': `bytes ${ini}-${fin}/${st.size}`, 'content-length': fin - ini + 1 });
      res.end(cuerpo.subarray(ini, fin + 1));
      return;
    }
    res.writeHead(200, { 'content-type': tipo, 'content-length': st.size, 'accept-ranges': 'bytes' });
    res.end(cuerpo);
  } catch { res.writeHead(404).end('no encontrado'); }
});
await new Promise((r) => web.listen(PORT, '127.0.0.1', r));

const browser = await chromium.launch({
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const errores = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });

  await p.goto(`http://127.0.0.1:${PORT}/karaoke/app/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__ASK && window.__ASK.player && window.__ASK.player.sync, null, { timeout: 15000 });

  // --- 1. carga de catalogo y pista -------------------------------------
  const titulo = await p.locator('#t-titulo').textContent();
  ok(/Ya viene el Ni/.test(titulo), `el titulo de la obra se muestra ("${titulo.trim()}")`);

  const noVisible = await p.locator('#aviso').evaluate((el) => !el.classList.contains('visible'));
  ok(noVisible, 'la pagina carga sin mostrar ningun aviso de error');

  const info = await p.evaluate(() => ({
    duracion: window.__ASK.player.duration,
    frases: window.__ASK.player.sync.lineCount,
    palabras: window.__ASK.player.sync.lines.reduce((n, l) => n + l.words.length, 0),
    src: window.__ASK.player.audio.el.currentSrc,
    reproducibles: window.__ASK.catalogo.reproducibles.length,
    bloqueadas: window.__ASK.catalogo.bloqueadas.length,
  }));
  ok(/\.mp3$/.test(info.src), 'el navegador ha cargado el MP3 producido por el estudio');
  ok(Math.abs(info.duracion - 54.579) < 0.2, `la duracion decodificada coincide con el WAV maestro (${info.duracion.toFixed(3)} s)`);
  ok(info.frases === 14, `la letra tiene las 14 frases (${info.frases})`);
  ok(info.palabras === 38, `la letra tiene las 38 palabras con tiempo propio (${info.palabras})`);
  ok(info.bloqueadas === 0, 'ninguna pista del catalogo queda bloqueada por derechos');

  // --- 2. el DOM de la letra esta montado --------------------------------
  const frasesDom = await p.locator('.as-k-frase').count();
  ok(frasesDom === 14, `el renderizador ha pintado las 14 frases (${frasesDom})`);
  const capas = await p.locator('.as-k-frase').first().evaluate((el) => ({
    base: !!el.querySelector('.as-k-base'), relleno: !!el.querySelector('.as-k-relleno'),
  }));
  ok(capas.base && capas.relleno, 'cada frase tiene sus dos capas (base y relleno del barrido)');

  // --- 3. reproduccion real ----------------------------------------------
  await p.locator('#b-play').click();
  await sleep(1200);
  const t1 = await p.evaluate(() => window.__ASK.player.currentTime);
  ok(t1 > 0.4, `al pulsar reproducir el audio avanza de verdad (${t1.toFixed(2)} s)`);
  ok(await p.locator('#b-play').textContent() === '⏸', 'el boton pasa a mostrar pausa');

  await p.locator('#b-play').click();
  await sleep(250);
  const t2 = await p.evaluate(() => window.__ASK.player.currentTime);
  await sleep(500);
  const t3 = await p.evaluate(() => window.__ASK.player.currentTime);
  ok(Math.abs(t3 - t2) < 0.05, 'al pausar, el tiempo deja de avanzar');

  // --- 4. SINCRONIZACION contra el audio real ----------------------------
  // Se comprueba en varios instantes que la frase resaltada es la que marca la
  // partitura. Es la prueba del criterio de aceptacion §10.2.
  const esperados = await p.evaluate(() => window.__ASK.player.sync.lines.map((l) => ({
    i: l.index, start: l.start, end: l.end, text: l.text })));

  let sincroOk = 0, sincroMal = [];
  for (const ln of esperados) {
    const medio = (ln.start + ln.end) / 2;
    const r = await p.evaluate(async (t) => {
      const K = window.__ASK;
      K.player.seek(t);
      await new Promise((res) => requestAnimationFrame(res));
      const activa = document.querySelector('.as-k-frase.as-k-activa');
      return {
        indiceMotor: K.player.sync.stateAt(K.player.currentTime).lineIndex,
        indiceDom: activa ? Number(activa.dataset.linea) : -1,
        texto: activa ? activa.querySelector('.as-k-base').textContent : null,
      };
    }, medio);
    if (r.indiceDom === ln.i && r.indiceMotor === ln.i && r.texto === ln.text) sincroOk++;
    else sincroMal.push(`frase ${ln.i} en ${medio.toFixed(2)}s: motor=${r.indiceMotor} dom=${r.indiceDom}`);
  }
  ok(sincroMal.length === 0,
    `la frase resaltada coincide con la partitura en las ${sincroOk}/${esperados.length} frases` +
    (sincroMal.length ? ' — fallos: ' + sincroMal.slice(0, 3).join('; ') : ''));

  // --- 5. barrido progresivo de izquierda a derecha ----------------------
  const barrido = await p.evaluate(async () => {
    const K = window.__ASK;
    const l = K.player.sync.lines[0];
    const anchos = [];
    for (let f = 0; f <= 10; f++) {
      K.player.seek(l.start + (l.end - l.start) * (f / 10) * 0.985 + 0.001);
      await new Promise((res) => requestAnimationFrame(res));
      const el = document.querySelector('.as-k-frase.as-k-activa .as-k-relleno');
      anchos.push(el ? parseFloat(el.style.width) || 0 : -1);
    }
    return anchos;
  });
  const creciente = barrido.every((v, i) => i === 0 || v >= barrido[i - 1] - 0.01);
  ok(creciente, `el relleno avanza siempre hacia la derecha (${barrido.map((v) => Math.round(v)).join(' ')} %)`);
  ok(barrido[barrido.length - 1] > 80, 'el relleno llega casi al final de la frase');

  // --- 6. navegacion por frases -------------------------------------------
  const nav = await p.evaluate(async () => {
    const K = window.__ASK;
    K.player.seek(K.player.sync.lines[5].start + 0.5);
    const antes = K.player.currentTime;
    K.player.nextLine();
    const despues = K.player.currentTime;
    K.player.previousLine();
    const atras = K.player.currentTime;
    return { antes, despues, atras, inicio5: K.player.sync.lines[5].start, inicio6: K.player.sync.lines[6].start };
  });
  ok(Math.abs(nav.despues - (nav.inicio6 - 0.15)) < 0.05, 'el boton de frase siguiente salta al inicio de la frase siguiente');
  ok(nav.atras < nav.despues, 'el boton de frase anterior retrocede');

  await p.locator('#b-next').click();
  await sleep(120);
  ok(await p.evaluate(() => window.__ASK.player.currentTime) !== nav.atras, 'el boton ⏭ de la interfaz mueve la reproduccion');

  // --- 7. repeticion -------------------------------------------------------
  const rep = await p.evaluate(() => {
    const K = window.__ASK;
    document.getElementById('b-repetir').click();            // cancion
    const m1 = K.player.repeatMode;
    document.getElementById('b-repetir').click();            // frase
    const m2 = K.player.repeatMode;
    document.getElementById('b-repetir').click();            // ninguna
    return { m1, m2, m3: K.player.repeatMode };
  });
  ok(rep.m1 === 'song' && rep.m2 === 'line' && rep.m3 === 'off', 'el boton de repeticion recorre los tres modos');

  // --- 8. volumen, velocidad y tono ---------------------------------------
  await p.locator('#r-vol').evaluate((el) => { el.value = 40; el.oninput({ target: el }); });
  ok(Math.abs(await p.evaluate(() => window.__ASK.player.volume) - 0.4) < 0.02, 'el control de volumen aplica el valor');

  await p.locator('#r-vel').evaluate((el) => { el.value = 85; el.oninput({ target: el }); });
  const vel = await p.evaluate(() => ({ motor: window.__ASK.player.speed, el: window.__ASK.player.audio.el.playbackRate }));
  ok(Math.abs(vel.motor - 0.85) < 0.01 && Math.abs(vel.el - 0.85) < 0.01, 'el control de velocidad llega al elemento de audio');

  const tono = await p.evaluate(() => {
    const r = window.__ASK.player.applyTranspose(2);
    return { ...r, caps: window.__ASK.player.capabilities };
  });
  ok(tono.semitones === 2, 'la transposicion aplica los semitonos');
  ok(typeof tono.independent === 'boolean',
    `el motor DECLARA si la transposicion es independiente del tempo (independent=${tono.independent}, worklet=${tono.caps.independentTranspose})`);
  await p.evaluate(() => window.__ASK.player.applyTranspose(0));

  // --- 9. barra de progreso interactiva -----------------------------------
  const marcas = await p.locator('.as-k-progreso-marca').count();
  ok(marcas === 14, `la barra de progreso marca el inicio de las 14 frases (${marcas})`);

  const caja = await p.locator('#progreso').boundingBox();
  await p.mouse.click(caja.x + caja.width * 0.7, caja.y + caja.height / 2);
  await sleep(200);
  const tras = await p.evaluate(() => window.__ASK.player.currentTime);
  ok(Math.abs(tras - 54.579 * 0.7) < 2.5, `pulsar al 70 % de la barra salta a ese punto (${tras.toFixed(1)} s)`);

  // --- 10. acordes opcionales ----------------------------------------------
  ok(await p.locator('.as-k-acordes').count() === 0, 'los acordes estan ocultos por defecto');
  await p.locator('#b-acordes').click();
  await sleep(200);
  ok(await p.locator('.as-k-acordes').count() > 0, 'el boton de acordes los muestra');
  await p.locator('#b-acordes').click();

  // --- 11. ficha de derechos -------------------------------------------------
  await p.locator('#b-ficha').click();
  await sleep(200);
  const ficha = await p.locator('#ficha').textContent();
  ok(/Obra propia|Dominio|autorizado|Licencia abierta/i.test(ficha), 'la ficha declara el estado de derechos');
  ok(/NO es transcripci/i.test(ficha), 'la ficha advierte que la musica no es transcripcion de la obra original');
  await p.evaluate(() => document.getElementById('d-ficha').close());

  // --- 12. teclado ------------------------------------------------------------
  await p.evaluate(() => window.__ASK.player.seek(20));
  await p.locator('#letra').press('ArrowRight');
  await sleep(150);
  ok(await p.evaluate(() => window.__ASK.player.currentTime) !== 20, 'la flecha derecha avanza de frase (mando de television)');

  // --- 13. movil --------------------------------------------------------------
  const movil = await browser.newContext({ ...require('playwright').devices['iPhone 13'] });
  const pm = await movil.newPage();
  const erroresMovil = [];
  pm.on('pageerror', (e) => erroresMovil.push(String(e)));
  await pm.goto(`http://127.0.0.1:${PORT}/karaoke/app/`, { waitUntil: 'networkidle' });
  await pm.waitForFunction(() => window.__ASK && window.__ASK.player && window.__ASK.player.sync, null, { timeout: 15000 });
  const medidas = await pm.evaluate(() => ({
    desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    frases: document.querySelectorAll('.as-k-frase').length,
    altoPlay: document.getElementById('b-play').getBoundingClientRect().height,
    anchoPlay: document.getElementById('b-play').getBoundingClientRect().width,
  }));
  ok(medidas.frases === 14, 'en movil tambien se pintan las 14 frases');
  ok(medidas.desborde <= 1, `sin desbordamiento horizontal en movil (${medidas.desborde} px)`);
  ok(medidas.altoPlay >= 44 && medidas.anchoPlay >= 44,
    `el boton principal mantiene area tactil de 44 px (${Math.round(medidas.anchoPlay)}x${Math.round(medidas.altoPlay)})`);
  ok(erroresMovil.length === 0, 'sin errores de JavaScript en movil' + (erroresMovil.length ? ': ' + erroresMovil[0] : ''));
  await movil.close();

  // --- 14. sin errores de JavaScript en toda la sesion -------------------------
  ok(errores.length === 0, 'sin errores de JavaScript en escritorio' + (errores.length ? ': ' + errores.slice(0, 2).join(' | ') : ''));

} catch (e) {
  ok(false, 'excepcion: ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n'));
} finally {
  await browser.close();
  web.close();
}

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
