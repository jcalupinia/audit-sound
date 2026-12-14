// Prueba de la configuracion de DESPLIEGUE del Karaoke Engine.
//
// No prueba el motor (eso lo hacen karaoke/tests/*): prueba que el servidor de
// deploy/pro lo sirve bien. Monta el mismo arbol que arma deploy/pro/Dockerfile,
// levanta server.js y abre /karaoke/app/ en Chromium real.
//
// Lo que verifica, y por que importa:
//   · MIME audio/mpeg      sin el, el navegador puede negarse a reproducir
//   · HTTP 206 por rangos  sin el, <audio> no puede saltar hasta descargar todo,
//                          y «frase siguiente» no funciona en una red lenta
//   · COOP/COEP intactas   el mezclador PRO las necesita; no se rompen al añadir karaoke
//   · el mezclador sigue en pie (sin regresion)
//
//   node deploy/pro/karaoke_deploy_test.mjs

import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Igual que el resto de pruebas de navegador del repositorio: playwright se instala
// sin guardar en package.json, asi que se resuelve por require, no por import.
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let ok = 0, fail = 0;
const comprobar = (c, m, extra = '') => {
  if (c) { ok++; console.log(`  OK  ${m}${extra ? ' · ' + extra : ''}`); }
  else { fail++; console.log(`  FAIL ${m}${extra ? ' · ' + extra : ''}`); }
};

// El mismo arbol que construye el Dockerfile.
const raizWeb = mkdtempSync(path.join(tmpdir(), 'audit-deploy-'));
cpSync(path.join(RAIZ, 'web/pro'), raizWeb, { recursive: true });
cpSync(path.join(RAIZ, 'karaoke'), path.join(raizWeb, 'karaoke'), { recursive: true });
cpSync(path.join(RAIZ, 'catalogo'), path.join(raizWeb, 'catalogo'), { recursive: true });
rmSync(path.join(raizWeb, 'karaoke/tests'), { recursive: true, force: true });

const PUERTO = 8137;
const BASE = `http://127.0.0.1:${PUERTO}`;
const srv = spawn(process.execPath, [path.join(RAIZ, 'deploy/pro/server.js')], {
  env: { ...process.env, WEB_ROOT: raizWeb, PORT: String(PUERTO) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const limpiar = () => { srv.kill('SIGTERM'); rmSync(raizWeb, { recursive: true, force: true }); };
process.on('exit', limpiar);

async function esperarServidor() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/healthz`)).ok) return true; } catch { /* aun no */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('el servidor no respondio en 12 s');
}

const MP3 = '/catalogo/canciones/ya-viene-el-ninito/ya-viene-el-ninito.mp3';

try {
  await esperarServidor();
  console.log('\n· Servicio de archivos');

  const r1 = await fetch(`${BASE}${MP3}`);
  comprobar(r1.status === 200, 'el MP3 del catalogo se sirve', `${r1.status}`);
  comprobar(r1.headers.get('content-type') === 'audio/mpeg',
    'el MP3 lleva MIME audio/mpeg', r1.headers.get('content-type') || 'sin tipo');
  comprobar(r1.headers.get('accept-ranges') === 'bytes',
    'anuncia Accept-Ranges: bytes', r1.headers.get('accept-ranges') || 'no');

  const r2 = await fetch(`${BASE}${MP3}`, { headers: { Range: 'bytes=0-1023' } });
  const cuerpo = Buffer.from(await r2.arrayBuffer());
  comprobar(r2.status === 206, 'un rango devuelve 206 Partial Content', `${r2.status}`);
  comprobar(cuerpo.length === 1024, 'devuelve exactamente los bytes pedidos', `${cuerpo.length}`);
  comprobar(/^bytes 0-1023\/\d+$/.test(r2.headers.get('content-range') || ''),
    'el Content-Range es correcto', r2.headers.get('content-range') || 'sin cabecera');

  const r3 = await fetch(`${BASE}${MP3}`, { headers: { Range: 'bytes=99999999-' } });
  comprobar(r3.status === 416, 'un rango fuera del archivo devuelve 416', `${r3.status}`);

  const r4 = await fetch(`${BASE}/catalogo/catalogo.json`);
  comprobar(r4.status === 200 && (r4.headers.get('content-type') || '').includes('application/json'),
    'el catalogo se sirve como JSON', `${r4.status}`);
  const cat = await r4.json();
  comprobar(Array.isArray(cat.canciones) && cat.canciones.length > 0,
    'el catalogo servido trae canciones', `${cat.canciones?.length}`);

  const r5 = await fetch(`${BASE}/karaoke/engine/player.js`);
  comprobar((r5.headers.get('content-type') || '').includes('text/javascript'),
    'los modulos del motor se sirven como JavaScript', r5.headers.get('content-type') || '');

  const r6 = await fetch(`${BASE}/mixer.html`);
  comprobar(r6.status === 200, 'el mezclador PRO sigue sirviendose (sin regresion)', `${r6.status}`);
  comprobar(r6.headers.get('cross-origin-opener-policy') === 'same-origin'
         && r6.headers.get('cross-origin-embedder-policy') === 'require-corp',
    'las cabeceras COOP/COEP del mezclador siguen intactas');

  console.log('\n· El reproductor en Chromium real, servido por deploy/pro/server.js');
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(String(e)));

  // Peticiones de audio: hay que ver un 206 de verdad desde el navegador.
  const respuestas = [];
  pagina.on('response', (r) => { if (r.url().endsWith('.mp3')) respuestas.push(r.status()); });

  await pagina.goto(`${BASE}/karaoke/app/`, { waitUntil: 'load' });
  await pagina.waitForFunction(() => window.__ASK && window.__ASK.player && window.__ASK.player.sync, null,
    { timeout: 20000 });

  const info = await pagina.evaluate(() => ({
    frases: window.__ASK.player.sync.lineCount,
    cancion: window.__ASK.player.song?.id || null,
    duracion: window.__ASK.player.duration,
  }));
  comprobar(info.cancion === 'ya-viene-el-ninito', 'carga la cancion del catalogo servido', info.cancion || 'ninguna');
  comprobar(info.frases === 14, 'carga las 14 frases de la letra', `${info.frases}`);
  comprobar(info.duracion > 50 && info.duracion < 60,
    'el navegador lee la duracion real del MP3', `${info.duracion?.toFixed(2)} s`);

  // Saltar de frase: esto es lo que se rompe sin rangos.
  await pagina.evaluate(() => window.__ASK.arrancar());
  await pagina.waitForTimeout(600);
  const antes = await pagina.evaluate(() => window.__ASK.player.currentTime);
  await pagina.evaluate(() => window.__ASK.player.seekToLine(7));
  await pagina.waitForTimeout(400);
  const despues = await pagina.evaluate(() => ({
    t: window.__ASK.player.currentTime,
    frase: window.__ASK.player.sync.stateAt(window.__ASK.player.currentTime + 0.2).lineIndex,
  }));
  comprobar(despues.t > antes + 10, 'saltar a una frase mueve el cabezal de verdad',
    `${antes.toFixed(2)} s -> ${despues.t.toFixed(2)} s`);
  comprobar(despues.frase === 7, 'tras el salto suena la frase pedida', `frase ${despues.frase}`);
  comprobar(respuestas.some((s) => s === 206), 'el navegador recibio al menos un 206',
    respuestas.join(', ') || 'ninguna peticion');
  comprobar(errores.length === 0, 'sin errores de JavaScript', errores.join(' | ') || 'ninguno');

  await navegador.close();
} catch (e) {
  fail++;
  console.log(`  FAIL excepcion · ${e && e.message ? e.message : e}`);
} finally {
  limpiar();
}

console.log(`\nRESULTADO: ${ok} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
