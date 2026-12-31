// AUDIT SOUND · Cliente de navegador para la biblioteca OneDrive de la consola.
// Habla con el puente de SOLO LECTURA del servidor (deploy/pro/onedrive.js):
//   GET /api/onedrive/children[?id=]  -> { id, folders:[{id,name,count}], tracks:[{id,name,size,ext}] }
//   GET /api/onedrive/audio?id=       -> bytes de la pista (con Range)
// El token vive solo en el servidor; aquí nunca se ve. Mismo patrón que archive.js.

export function enabled() {
  return typeof window !== 'undefined' && window.AUDIT_SOUND_ONEDRIVE === true;
}

export function rootId() {
  return (typeof window !== 'undefined' && window.AUDIT_SOUND_ONEDRIVE_ROOT) || '';
}

// Lista subcarpetas y pistas de una carpeta. Sin id usa la raíz (AUDIT SOUND MUSICA).
export async function children(id) {
  const q = id ? ('?id=' + encodeURIComponent(id)) : '';
  const res = await fetch('/api/onedrive/children' + q);
  const j = await res.json().catch(() => ({ error: 'respuesta no válida del servidor' }));
  if (!res.ok || j.error) throw new Error(j.error || ('HTTP ' + res.status));
  return { id: j.id || id || '', folders: j.folders || [], tracks: j.tracks || [] };
}

export function audioUrl(id) {
  return '/api/onedrive/audio?id=' + encodeURIComponent(id);
}

// Descarga una pista como ArrayBuffer (para el motor WASM vía bridge.load).
export async function getBytes(id) {
  const res = await fetch(audioUrl(id));
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    let msg = 'HTTP ' + res.status + ' al descargar';
    if (ct.includes('json')) { try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (e) {} }
    throw new Error(msg);
  }
  if (ct.includes('json')) {
    let msg = 'el servidor devolvió un error en vez de audio';
    try { const j = await res.json(); msg = j.error || msg; } catch (e) {}
    throw new Error(msg);
  }
  return await res.arrayBuffer();
}
