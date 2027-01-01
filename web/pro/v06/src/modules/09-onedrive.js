// --- Biblioteca OneDrive en la consola (navegación del árbol real) ---
// Se activa cuando el servidor publica window.AUDIT_SOUND_ONEDRIVE=true (hay credenciales
// Graph). Muestra en la Biblioteca un navegador de carpetas: Bloque → género → pistas,
// con audio y video, y botones A/B/Cola. El archivo se reproduce por streaming desde el
// servidor (/api/onedrive/stream), que soporta Range (salto y videos grandes). Solo tras
// iniciar sesión, como el resto de la consola.
const OD_CFG = { enabled: window.AUDIT_SOUND_ONEDRIVE === true, root: String(window.AUDIT_SOUND_ONEDRIVE_ROOT || '') };
function odEnabled() { return OD_CFG.enabled && !!OD_CFG.root; }

// path: migas de pan [{id,name}] desde la raíz. items: {folders,files} de la carpeta actual.
const odState = { path: [], items: null, loading: false, error: '', loaded: false };
function odCurrent() { return odState.path.length ? odState.path[odState.path.length - 1] : { id: OD_CFG.root, name: 'AUDIT SOUND MUSICA' }; }

async function odLoadList() {
  if (!odEnabled()) return;
  odState.loading = true; odState.error = ''; render();
  try {
    const r = await fetch('/api/onedrive/list?id=' + encodeURIComponent(odCurrent().id), { credentials: 'omit' });
    const j = await r.json();
    if (!r.ok) throw new Error(j && j.error || ('HTTP ' + r.status));
    odState.items = j; odState.loaded = true;
  } catch (e) {
    odState.items = null; odState.error = (e && e.message) || String(e);
  } finally {
    odState.loading = false; render();
  }
}
async function odHome() { odState.path = []; await odLoadList(); }
async function odOpen(id, name) { odState.path.push({ id, name }); await odLoadList(); }
async function odCrumb(i) { odState.path = odState.path.slice(0, i); await odLoadList(); }

// Añade un archivo de OneDrive a la biblioteca (si no estaba) y, si se indica deck, lo carga.
// El id de pista lleva prefijo 'od:' para distinguirlo; mediaUrls apunta al stream del
// servidor, así loadToDeck/vjLoad lo reproducen igual que un archivo local.
async function odLoad(itemId, name, kind, deck) {
  if (!onedriveIdOk(itemId)) { toast('Archivo de OneDrive no válido.', true); return; }
  const trackId = 'od:' + itemId;
  if (!state.tracks.some((t) => t.id === trackId)) {
    const streamUrl = '/api/onedrive/stream?id=' + encodeURIComponent(itemId);
    const cleanName = String(name || 'OneDrive').replace(/\.[^.]+$/, '');
    state.tracks.push({ id: trackId, name: cleanName, artist: 'OneDrive · ' + odCurrent().name, kind, genre: odCurrent().name, bpm: 120, duration: 0, src: null, demo: false, od: true, odId: itemId });
    mediaUrls.set(trackId, streamUrl);
  }
  if (deck) { await loadToDeck(trackId, deck); }
  else { command('catalog.import', { id: trackId, name, type: kind, status: 'OneDrive' }, 'LIVE'); render(); toast('«' + name + '» añadido a la biblioteca.'); }
}
function onedriveIdOk(id) { return typeof id === 'string' && /^[A-Za-z0-9!._~-]{1,512}$/.test(id); }

// Panel que se inyecta en la página Biblioteca (ver 02-screens.js).
function onedrivePanel() {
  if (!odEnabled()) return '';
  if (!state.logged) return '<section class="panel"><h2>♫ Biblioteca OneDrive</h2><p class="muted">Inicia sesión para ver tu música y videos de OneDrive.</p></section>';
  if (!odState.loaded && !odState.loading && !odState.error) { setTimeout(odLoadList, 0); }
  const cur = odCurrent();
  const crumbs = [`${button('⌂ AUDIT SOUND MUSICA', 'od-home')}`]
    .concat(odState.path.map((p, i) => `<span class="od-sep">›</span>${button(esc(p.name), 'od-crumb', { i: i + 1 })}`)).join(' ');
  let bodyHtml;
  if (odState.loading) bodyHtml = '<div class="empty">Cargando de OneDrive…</div>';
  else if (odState.error) bodyHtml = `<div class="empty">No se pudo leer OneDrive: ${esc(odState.error)}</div>`;
  else if (odState.items) {
    const fol = odState.items.folders || [], fil = odState.items.files || [];
    const folHtml = fol.map((f) => `<button class="od-folder" type="button" data-action="od-open" data-id="${esc(f.id)}" data-name="${esc(f.name)}"><span class="od-ic">📁</span><span class="od-nm">${esc(f.name)}</span>${f.count ? `<span class="od-ct">${f.count}</span>` : ''}</button>`).join('');
    const filHtml = fil.map((t) => `<article class="asset"><div class="art">${t.kind === 'video' ? '▷' : t.kind === 'image' ? '▧' : '♫'}</div><h3>${esc(t.name)}</h3><small>${t.kind}${t.size ? ' · ' + odSize(t.size) : ''}</small><div class="pillbar spaced">${button('A', 'od-load', { id: t.id, name: t.name, kind: t.kind, deck: 'A' })}${button('B', 'od-load', { id: t.id, name: t.name, kind: t.kind, deck: 'B' })}${button('+ Biblioteca', 'od-load', { id: t.id, name: t.name, kind: t.kind })}</div></article>`).join('');
    bodyHtml = (folHtml ? `<div class="od-folders">${folHtml}</div>` : '') +
      (fil.length ? `<div class="cardlist">${filHtml}</div>` : (folHtml ? '' : '<div class="empty">Esta carpeta no tiene audio ni video.</div>'));
  } else bodyHtml = '<div class="empty">—</div>';
  return `<section class="panel"><div class="panel-head"><h2>♫ Biblioteca OneDrive</h2>${button('↻ Actualizar', 'od-refresh')}</div><div class="od-crumbs">${crumbs}</div><div class="small spaced">Carpeta: <b>${esc(cur.name)}</b>. Elige un video o pista y cárgalo al Deck A o B para mezclar.</div>${bodyHtml}</section>`;
}
function odSize(n) { if (n >= 1e9) return (n / 1e9).toFixed(1) + ' GB'; if (n >= 1e6) return Math.round(n / 1e6) + ' MB'; return Math.round(n / 1e3) + ' KB'; }

// Cierra la IIFE abierta en 01-core-console.js. El bloque OneDrive debe quedar DENTRO del
// mismo ámbito para ver state/button/esc/render/etc. (antes cerraba en 08 y OneDrive quedaba fuera).
})();
