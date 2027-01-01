// Prueba de integración de los endpoints OneDrive del servidor, con Microsoft Graph
// SIMULADO (se reemplaza globalThis.fetch). Valida: /api/onedrive/list devuelve el árbol
// normalizado, y /api/onedrive/stream propaga el Range y responde 206 con Content-Range,
// sirviendo el cuerpo por chunks. Sin red ni credenciales reales.
// Uso: node deploy/pro/onedrive_server_test.mjs   (desde la raíz del repo)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// Config mínima para que fromEnv construya el cliente ANTES de requerir el servidor.
process.env.AUDIT_SOUND_ONEDRIVE_TENANT = 'tenant-test';
process.env.AUDIT_SOUND_ONEDRIVE_CLIENT_ID = 'client-test';
process.env.AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN = 'refresh-test';
process.env.AUDIT_SOUND_ONEDRIVE_DRIVE_ID = 'drive-test';
process.env.AUDIT_SOUND_ONEDRIVE_FOLDER_ID = 'ROOTFOLDER';
process.env.PORT = '0';
process.env.WEB_ROOT = '.';

const FILE_BYTES = Buffer.from('0123456789ABCDEFGHIJ'); // 20 bytes de prueba

// --- Graph simulado (las llamadas al propio servidor de prueba usan el fetch real) ---
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('127.0.0.1') || u.includes('localhost')) return realFetch(url, opts);
  if (u.includes('/oauth2/v2.0/token')) {
    return new Response(JSON.stringify({ access_token: 'AT', expires_in: 3600 }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.includes('/children')) {
    return new Response(JSON.stringify({ value: [
      { id: 'SUB1', name: '01. POP', folder: { childCount: 2 } },
      { id: 'VID1', name: 'mezcla.mp4', size: FILE_BYTES.length, file: { mimeType: 'video/mp4' } },
    ] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.includes('downloadUrl') || u.includes('$select=id,name,size,%40microsoft') || u.includes('items/VID1?')) {
    return new Response(JSON.stringify({ id: 'VID1', name: 'mezcla.mp4', size: FILE_BYTES.length, '@microsoft.graph.downloadUrl': 'https://dl.example/stream-mezcla' }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (u.startsWith('https://dl.example/')) {
    const range = opts.headers && (opts.headers.Range || opts.headers.range);
    if (range) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      const start = Number(m[1]); const end = m[2] ? Number(m[2]) : FILE_BYTES.length - 1;
      const chunk = FILE_BYTES.subarray(start, end + 1);
      return new Response(chunk, { status: 206, headers: { 'content-type': 'video/mp4', 'content-range': `bytes ${start}-${end}/${FILE_BYTES.length}`, 'content-length': String(chunk.length) } });
    }
    return new Response(FILE_BYTES, { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': String(FILE_BYTES.length) } });
  }
  throw new Error('fetch no simulado: ' + u);
};

const { server } = require('./server.js');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA ') + m); if (!c) fails++; };

await new Promise((resolve) => server.listen(0, resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

// 1) list devuelve carpetas y archivos normalizados
{
  const r = await fetch(`${base}/api/onedrive/list`);
  const j = await r.json();
  ok(r.status === 200, 'list responde 200');
  ok(j.folders && j.folders.length === 1 && j.folders[0].name === '01. POP', 'list devuelve la subcarpeta');
  ok(j.files && j.files.length === 1 && j.files[0].kind === 'video', 'list devuelve el video');
}

// 2) list con id inválido -> 400
{
  const r = await fetch(`${base}/api/onedrive/list?id=${encodeURIComponent('../x')}`);
  ok(r.status === 400, 'list rechaza id inválido con 400');
}

// 3) stream con Range -> 206 + Content-Range + cuerpo correcto
{
  const r = await fetch(`${base}/api/onedrive/stream?id=VID1`, { headers: { Range: 'bytes=5-9' } });
  const txt = await r.text();
  ok(r.status === 206, 'stream con Range responde 206');
  ok(r.headers.get('content-range') === `bytes 5-9/${FILE_BYTES.length}`, 'propaga Content-Range');
  ok(r.headers.get('accept-ranges') === 'bytes', 'anuncia Accept-Ranges');
  ok(txt === '56789', 'sirve exactamente los bytes pedidos');
}

// 4) stream sin Range -> 200 completo
{
  const r = await fetch(`${base}/api/onedrive/stream?id=VID1`);
  const txt = await r.text();
  ok(r.status === 200, 'stream sin Range responde 200');
  ok(txt === FILE_BYTES.toString(), 'sirve el archivo completo');
}

await new Promise((resolve) => server.close(resolve));
console.log(fails ? ('\nonedrive_server_test: ' + fails + ' FALLAS') : '\nonedrive_server_test OK');
process.exit(fails ? 1 : 0);
