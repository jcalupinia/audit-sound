// Prueba de extremo a extremo del componente integrable <audit-karaoke>.
// Comprueba que se puede insertar en una pagina AJENA con una sola etiqueta,
// que funciona dentro de su Shadow DOM, que no filtra estilos hacia la pagina
// anfitriona ni los recibe de ella, y que la pagina conserva intacto su propio
// contenido.
//
// Uso: node karaoke/tests/componente_e2e.mjs      (desde la raiz)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 19900 + Math.floor(Math.random() * 90);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(join(REPO, 'catalogo/canciones/ya-viene-el-ninito/ya-viene-el-ninito.mp3'))) {
  console.error('Falta el piloto. Ejecuta: studio/producir.sh studio/scores/ya_viene_el_ninito.py ya-viene-el-ninito');
  process.exit(2);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg' };
const web = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const d = join(REPO, normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!d.startsWith(REPO)) { res.writeHead(403).end(); return; }
    const destino = d;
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
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => web.listen(PORT, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const errores = [];

try {
  const p = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage();
  p.on('pageerror', (e) => errores.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errores.push('console: ' + m.text()); });

  await p.goto(`http://127.0.0.1:${PORT}/karaoke/integracion/ejemplo-novena.html`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__EVENTOS && window.__EVENTOS.some((e) => e.ev === 'as-listo'), null, { timeout: 15000 });

  // --- 1. el elemento propio se registra y carga -------------------------
  ok(await p.evaluate(() => !!customElements.get('audit-karaoke')), 'el elemento <audit-karaoke> queda registrado');
  const listo = await p.evaluate(() => window.__EVENTOS.find((e) => e.ev === 'as-listo').detail);
  ok(listo.frases === 14, `el evento as-listo informa de las 14 frases (${listo.frases})`);
  ok(Math.abs(listo.duracion - 54.579) < 0.2, `as-listo informa de la duracion real (${listo.duracion.toFixed(2)} s)`);
  ok(/Ya viene el Ni/.test(listo.cancion.titulo), 'as-listo trae la ficha de la cancion');

  // --- 2. todo vive dentro del Shadow DOM --------------------------------
  const aislamiento = await p.evaluate(() => {
    const el = document.querySelector('audit-karaoke');
    return {
      tieneShadow: !!el.shadowRoot,
      frasesDentro: el.shadowRoot.querySelectorAll('.as-k-frase').length,
      frasesFuera: document.querySelectorAll('.as-k-frase').length,
      estilosFuera: document.querySelectorAll('head style, head link[rel=stylesheet]').length,
    };
  });
  ok(aislamiento.tieneShadow, 'el componente usa Shadow DOM');
  ok(aislamiento.frasesDentro === 14, `las 14 frases se pintan dentro del shadow (${aislamiento.frasesDentro})`);
  ok(aislamiento.frasesFuera === 0, 'el motor NO inyecta nada en el DOM de la pagina anfitriona');
  ok(aislamiento.estilosFuera === 1, `el motor no anade hojas de estilo al <head> ajeno (${aislamiento.estilosFuera} = solo la propia de la pagina)`);

  // --- 3. la pagina anfitriona conserva su contenido ----------------------
  const anfitriona = await p.evaluate(() => ({
    estampas: document.querySelectorAll('.estampa').length,
    reservados: document.querySelectorAll('.reservado').length,
    titulo: document.querySelector('.cinta h1').textContent,
    fuenteCuerpo: getComputedStyle(document.body).fontFamily,
    colorCuerpo: getComputedStyle(document.body).backgroundColor,
  }));
  ok(anfitriona.estampas === 1 && anfitriona.reservados === 2, 'los marcadores de contenido original siguen en su sitio');
  ok(/Novena al Ni/.test(anfitriona.titulo), 'la cabecera de la pagina anfitriona no se altera');
  ok(/Georgia|Times/.test(anfitriona.fuenteCuerpo), `la tipografia de la pagina no cambia (${anfitriona.fuenteCuerpo.split(',')[0]})`);
  ok(anfitriona.colorCuerpo === 'rgb(251, 247, 239)', `el fondo de la pagina no cambia (${anfitriona.colorCuerpo})`);

  // --- 4. reproduccion y eventos hacia la pagina --------------------------
  await p.evaluate(() => document.querySelector('audit-karaoke').shadowRoot.querySelector('.play').click());
  await sleep(1300);
  const t = await p.evaluate(() => document.querySelector('audit-karaoke').player.currentTime);
  ok(t > 0.4, `el boton del componente reproduce de verdad (${t.toFixed(2)} s)`);

  // Se salta al CENTRO de una frase: entre frase y frase hay huecos
  // instrumentales reales (cada una acaba con un silencio en la partitura) y
  // ahi el motor informa, correctamente, de que no hay frase activa.
  const centroFrase3 = await p.evaluate(() => {
    const el = document.querySelector('audit-karaoke');
    const l = el.player.sync.lines[3];
    el.pause();
    el.seek((l.start + l.end) / 2);
    return { medio: (l.start + l.end) / 2, inicio: l.start, fin: l.end };
  });
  await sleep(400);
  const frases = await p.evaluate(() => window.__EVENTOS.filter((e) => e.ev === 'as-frase').map((e) => e.detail));
  ok(frases.length > 0, `la pagina anfitriona recibe eventos as-frase (${frases.length})`);
  ok(frases.some((f) => f.indice === 3),
    `as-frase informa de la frase 3 al saltar a su centro (${centroFrase3.medio.toFixed(2)} s, frase ${centroFrase3.inicio.toFixed(2)}-${centroFrase3.fin.toFixed(2)} s)`);
  ok(frases.every((f) => typeof f.texto === 'string' && f.total === 14), 'as-frase incluye el texto y el total de frases');

  // En un hueco instrumental el motor informa de que no hay frase activa.
  const hueco = await p.evaluate(() => {
    const el = document.querySelector('audit-karaoke');
    const a = el.player.sync.lines[2], b = el.player.sync.lines[3];
    const t = (a.end + b.start) / 2;
    el.seek(t);
    const st = el.player.sync.stateAt(t);
    return { t, hay: b.start - a.end > 0.3, indice: st.lineIndex, siguiente: st.nextLine ? st.nextLine.index : -1 };
  });
  ok(hueco.hay, `la partitura deja huecos instrumentales entre frases (${hueco.t.toFixed(2)} s)`);
  ok(hueco.indice === -1 && hueco.siguiente === 3,
    'en el hueco no hay frase activa y el motor anuncia la siguiente');

  // --- 5. API publica -------------------------------------------------------
  const api = await p.evaluate(async () => {
    const el = document.querySelector('audit-karaoke');
    el.seek(20);
    const antes = el.player.currentTime;
    el.fraseSiguiente();
    const sig = el.player.currentTime;
    el.fraseAnterior();
    const ant = el.player.currentTime;
    const tono = el.transponer(2);
    el.transponer(0);
    return { antes, sig, ant, tono, metodos: ['cargarCancion', 'play', 'pause', 'seek', 'fraseSiguiente', 'fraseAnterior', 'transponer']
      .filter((m) => typeof el[m] === 'function').length };
  });
  ok(api.metodos === 7, `la API publica expone los 7 metodos documentados (${api.metodos})`);
  ok(api.sig !== api.antes, 'fraseSiguiente() mueve la reproduccion');
  ok(api.ant < api.sig, 'fraseAnterior() retrocede');
  ok(api.tono.semitones === 2, 'transponer() aplica los semitonos');

  // --- 6. acordes por atributo ------------------------------------------------
  const ac = await p.evaluate(() => document.querySelector('audit-karaoke').shadowRoot.querySelectorAll('.as-k-acordes').length);
  ok(ac > 0, `el atributo "acordes" muestra el cifrado (${ac} frases con acordes)`);

  // --- 7. la barrera de derechos tambien actua aqui ----------------------------
  const bloqueo = await p.evaluate(async () => {
    const el = document.createElement('audit-karaoke');
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 60));
    try {
      await el.player.load({ id: 'pirata', titulo: 'x', genero: 'pop', audio: { mp3: 'x.mp3' },
        letras: { lrc: 'x.lrc' }, derechos: { estado: 'protegido' } }, { meta: {}, lines: [] });
      return 'cargo';
    } catch (e) { return e.message; }
  });
  ok(/derechos/.test(bloqueo), 'el componente se niega a cargar material protegido');

  // --- 8. movil -----------------------------------------------------------------
  const movil = await browser.newContext({ ...devices['Pixel 7'] });
  const pm = await movil.newPage();
  const errMovil = [];
  pm.on('pageerror', (e) => errMovil.push(String(e)));
  await pm.goto(`http://127.0.0.1:${PORT}/karaoke/integracion/ejemplo-novena.html`, { waitUntil: 'networkidle' });
  await pm.waitForFunction(() => window.__EVENTOS && window.__EVENTOS.some((e) => e.ev === 'as-listo'), null, { timeout: 15000 });
  const m = await pm.evaluate(() => ({
    desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    frases: document.querySelector('audit-karaoke').shadowRoot.querySelectorAll('.as-k-frase').length,
  }));
  ok(m.frases === 14, 'el componente funciona en movil');
  ok(m.desborde <= 1, `sin desbordamiento horizontal en movil (${m.desborde} px)`);
  ok(errMovil.length === 0, 'sin errores de JavaScript en movil' + (errMovil.length ? ': ' + errMovil[0] : ''));
  await movil.close();

  ok(errores.length === 0, 'sin errores de JavaScript' + (errores.length ? ': ' + errores.slice(0, 2).join(' | ') : ''));

} catch (e) {
  ok(false, 'excepcion: ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n'));
} finally {
  await browser.close();
  web.close();
}

console.log(`\nRESULTADO: ${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
