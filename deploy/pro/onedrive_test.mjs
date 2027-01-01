// Pruebas de las funciones puras del cliente OneDrive (clasificación por tipo y parseo
// de una respuesta `children` de Microsoft Graph). Sin red.
// Uso: node deploy/pro/onedrive_test.mjs   (desde la raíz del repo)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { classifyKind, normalizeChildren, isValidItemId, fromEnv } = require('./onedrive.js');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA ') + m); if (!c) fails++; };

// --- classifyKind: por mimeType y por extensión ---
ok(classifyKind('x.mp4') === 'video', '.mp4 -> video');
ok(classifyKind('x.MP3') === 'audio', '.MP3 (mayúsculas) -> audio');
ok(classifyKind('x.mov') === 'video', '.mov -> video');
ok(classifyKind('x.flac') === 'audio', '.flac -> audio');
ok(classifyKind('logo.png') === 'image', '.png -> image');
ok(classifyKind('doc.pdf') === 'pdf', '.pdf -> pdf');
ok(classifyKind('raro.xyz') === 'other', 'extensión desconocida -> other');
ok(classifyKind('sin-extension') === 'other', 'sin extensión -> other');
ok(classifyKind('x.bin', 'video/mp4') === 'video', 'mimeType manda sobre extensión');

// --- normalizeChildren: separa carpetas y archivos reproducibles, descarta PDF/otros ---
const sample = [
  { id: 'F1', name: '02. TECHNO', folder: { childCount: 12 } },
  { id: 'F2', name: '01. POP', folder: { childCount: 3 } },
  { id: 'A1', name: 'cancion.mp3', size: 5000000, file: { mimeType: 'audio/mpeg' } },
  { id: 'V1', name: 'mezcla.mp4', size: 1600000000, file: { mimeType: 'video/mp4' } },
  { id: 'P1', name: 'manual.pdf', size: 2000, file: { mimeType: 'application/pdf' } },
  { id: 'I1', name: 'logo.png', size: 1234, file: { mimeType: 'image/png' } },
  { id: 'X1', name: 'basura.txt', size: 10, file: { mimeType: 'text/plain' } },
];
const n = normalizeChildren(sample);
ok(n.folders.length === 2, 'detecta 2 carpetas');
ok(n.folders[0].name === '01. POP', 'ordena carpetas con número natural (01 antes que 02)');
ok(n.folders[0].count === 3, 'conserva el conteo de hijos de la carpeta');
ok(n.files.length === 3, 'detecta 3 archivos útiles (audio+video+imagen)');
ok(!n.files.some((f) => f.name.endsWith('.pdf')), 'descarta el PDF');
ok(!n.files.some((f) => f.name.endsWith('.txt')), 'descarta el .txt');
ok(n.files.find((f) => f.id === 'V1').kind === 'video', 'marca el .mp4 como video');
ok(n.files.find((f) => f.id === 'V1').size === 1600000000, 'conserva el tamaño del video grande');

// --- caso borde: 0 hijos y entrada vacía no rompen ---
ok(normalizeChildren([]).folders.length === 0 && normalizeChildren([]).files.length === 0, 'lista vacía -> sin resultados');
ok(normalizeChildren(null).files.length === 0, 'null -> sin crash');

// --- isValidItemId: acepta ids de Graph, rechaza inyección ---
ok(isValidItemId('01AVHN4DRH645PZMEVD5BJSUJKQSL3GBP2'), 'id típico de DriveItem válido');
ok(!isValidItemId('../secret'), 'rechaza barras / traversal');
ok(!isValidItemId('a b'), 'rechaza espacios');
ok(!isValidItemId(''), 'rechaza vacío');

// --- fromEnv: null si falta configuración, cliente si está completa ---
ok(fromEnv({}) === null, 'sin env -> null (OneDrive desactivado)');
const cli = fromEnv({
  AUDIT_SOUND_ONEDRIVE_TENANT: 't', AUDIT_SOUND_ONEDRIVE_CLIENT_ID: 'c',
  AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN: 'r', AUDIT_SOUND_ONEDRIVE_DRIVE_ID: 'd',
  AUDIT_SOUND_ONEDRIVE_FOLDER_ID: 'f',
});
ok(cli && cli.folderId === 'f' && cli.driveId === 'd', 'con env completo -> cliente configurado');

console.log(fails ? ('\nonedrive_test: ' + fails + ' FALLAS') : '\nonedrive_test OK');
process.exit(fails ? 1 : 0);
