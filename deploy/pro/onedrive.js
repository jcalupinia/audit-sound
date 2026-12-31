// Puente de SOLO LECTURA a OneDrive (Microsoft Graph) para la consola PRO.
//
// Permite que la BIBLIOTECA del navegador muestre tu carpeta "AUDIT SOUND MUSICA"
// (navegando Bloque -> Género -> pistas) y cargue cualquier pista (MP3 o video MP4)
// a un plato. El servidor habla con Graph usando el MISMO refresh token que la radio
// (variables AUDIT_SOUND_ONEDRIVE_*), así el token vive solo aquí (entorno) y nunca
// llega al navegador ni al repo.
//
// Expone una fábrica createOneDrive({ headers }) que devuelve:
//   enabled            -> true si hay refresh token configurado
//   folderId           -> id de la carpeta raíz (AUDIT SOUND MUSICA)
//   handleChildren(u, res)        -> lista subcarpetas + pistas de una carpeta (JSON)
//   handleAudio(req, u, res)      -> entrega (stream, con Range) una pista por su id
//
// No usa dependencias externas: fetch nativo (Node 18+) y stream.Readable.fromWeb.
const { Readable } = require('stream');

const GRAPH = 'https://graph.microsoft.com/v1.0';

// Extensiones que la consola sabe reproducir/mezclar (audio y video).
const MEDIA_RE = /\.(mp3|wav|wave|flac|ogg|oga|opus|m4a|aac|mp4|m4v|mov|webm|mkv|avi|3gp|ogv)$/i;

function createOneDrive(deps) {
  const headers = (deps && deps.headers) || ((t) => ({ 'Content-Type': t || 'text/plain; charset=utf-8' }));
  const sendJson = (res, code, obj) => { res.writeHead(code, headers('application/json')); res.end(JSON.stringify(obj)); };

  const OD = {
    tenant: process.env.AUDIT_SOUND_ONEDRIVE_TENANT || '',
    clientId: process.env.AUDIT_SOUND_ONEDRIVE_CLIENT_ID || '',
    clientSecret: process.env.AUDIT_SOUND_ONEDRIVE_CLIENT_SECRET || '',
    refreshToken: process.env.AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN || '',
    driveId: process.env.AUDIT_SOUND_ONEDRIVE_DRIVE_ID || '',
    folderId: process.env.AUDIT_SOUND_ONEDRIVE_FOLDER_ID || '',
    scope: process.env.AUDIT_SOUND_ONEDRIVE_SCOPE || 'offline_access Files.Read.All Sites.Read.All',
    // Tope por pista: los videos pesan; 300 MB cubre un MP4 largo sin abrir la puerta a abusos.
    maxBytes: parseInt(process.env.AUDIT_SOUND_ONEDRIVE_MAX_BYTES || String(300 * 1024 * 1024), 10),
  };
  const enabled = !!OD.refreshToken;

  // --- Token: canjea el refresh token por un access token y lo cachea hasta ~1 min antes de expirar.
  //     Microsoft ROTA el refresh token en cada canje; lo guardamos en memoria (y, si se define
  //     AUDIT_SOUND_ONEDRIVE_TOKEN_STORE, en disco) para no quemar el original.
  let _access = '';          // access token vigente
  let _accessExp = 0;        // epoch ms de expiración
  let _refresh = OD.refreshToken;
  let _refreshing = null;    // promesa en curso (evita canjes simultáneos)

  const tokenStore = process.env.AUDIT_SOUND_ONEDRIVE_TOKEN_STORE || '';
  if (tokenStore) {
    try { const t = require('fs').readFileSync(tokenStore, 'utf8').trim(); if (t) _refresh = t; } catch (e) { /* primer arranque */ }
  }
  function persistRefresh(tok) {
    _refresh = tok;
    if (!tokenStore) return;
    try { require('fs').writeFileSync(tokenStore, tok, { mode: 0o600 }); } catch (e) { /* no crítico */ }
  }

  async function refreshAccess() {
    const url = `https://login.microsoftonline.com/${encodeURIComponent(OD.tenant)}/oauth2/v2.0/token`;
    const form = new URLSearchParams();
    form.set('client_id', OD.clientId);
    form.set('grant_type', 'refresh_token');
    form.set('refresh_token', _refresh);
    form.set('scope', OD.scope);
    if (OD.clientSecret) form.set('client_secret', OD.clientSecret);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      const msg = (j && (j.error_description || j.error)) || ('HTTP ' + r.status);
      throw new Error('no se pudo renovar el token de OneDrive: ' + String(msg).split('\n')[0]);
    }
    _access = j.access_token;
    _accessExp = Date.now() + (Number(j.expires_in || 3600) * 1000);
    if (j.refresh_token && j.refresh_token !== _refresh) persistRefresh(j.refresh_token);
    return _access;
  }

  async function getAccess() {
    if (_access && Date.now() < _accessExp - 60000) return _access;
    if (!_refreshing) {
      _refreshing = refreshAccess().finally(() => { _refreshing = null; });
    }
    return _refreshing;
  }

  async function graphGet(pathAndQuery) {
    const tok = await getAccess();
    const r = await fetch(GRAPH + pathAndQuery, { headers: { Authorization: 'Bearer ' + tok } });
    if (r.status === 401) {           // token caducó entre medias: fuerza un canje y reintenta una vez
      _access = ''; _accessExp = 0;
      const tok2 = await getAccess();
      return fetch(GRAPH + pathAndQuery, { headers: { Authorization: 'Bearer ' + tok2 } });
    }
    return r;
  }

  function driveItemsBase() {
    // Si hay driveId trabajamos sobre ESA unidad; si no, sobre el OneDrive del usuario autorizado.
    return OD.driveId ? `/drives/${encodeURIComponent(OD.driveId)}` : '/me/drive';
  }

  // --- Lista hijos de una carpeta: devuelve { folders:[{id,name}], tracks:[{id,name,size,ext}] }.
  //     Sin ?id= usa la carpeta raíz configurada (AUDIT SOUND MUSICA). Pagina con @odata.nextLink.
  async function handleChildren(u, res) {
    if (!enabled) return sendJson(res, 503, { error: 'OneDrive no está configurado en la consola (falta el refresh token).' });
    const id = (u.searchParams.get('id') || OD.folderId || '').trim();
    if (!id) return sendJson(res, 400, { error: 'falta el id de carpeta (ni ?id= ni AUDIT_SOUND_ONEDRIVE_FOLDER_ID).' });
    if (!/^[A-Za-z0-9!._\-]+$/.test(id)) return sendJson(res, 400, { error: 'id de carpeta inválido' });

    const folders = [];
    const tracks = [];
    let next = `${driveItemsBase()}/items/${encodeURIComponent(id)}/children` +
      `?$top=200&$select=id,name,size,folder,file,audio,video&$orderby=name`;
    let guard = 0;
    try {
      while (next && guard++ < 50) {
        const r = await graphGet(next);
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          const msg = (j && j.error && j.error.message) || ('HTTP ' + r.status);
          return sendJson(res, 502, { error: 'OneDrive respondió: ' + String(msg).split('\n')[0] });
        }
        const j = await r.json();
        for (const it of (j.value || [])) {
          if (it.folder) { folders.push({ id: it.id, name: it.name, count: (it.folder.childCount || 0) }); continue; }
          if (!MEDIA_RE.test(it.name || '')) continue;      // solo audio/video reproducibles
          const m = /\.([A-Za-z0-9]+)$/.exec(it.name || '');
          tracks.push({ id: it.id, name: it.name, size: it.size || 0, ext: m ? m[1].toLowerCase() : '' });
        }
        // El nextLink de Graph es absoluto; recórtalo a lo que va tras /v1.0.
        const nl = j['@odata.nextLink'] || '';
        next = nl ? nl.replace(/^https?:\/\/[^/]+\/v1\.0/, '') : '';
      }
    } catch (e) {
      return sendJson(res, 502, { error: String((e && e.message) || e) });
    }
    sendJson(res, 200, { id, folders, tracks });
  }

  // --- Entrega una pista por su id, con soporte de Range (streaming, sin bufferizar todo).
  //     Graph /content responde 302 a una URL de descarga preautenticada que SÍ admite Range;
  //     reenviamos la cabecera Range y devolvemos 206 con Content-Range cuando corresponde.
  async function handleAudio(req, u, res) {
    if (!enabled) return sendJson(res, 503, { error: 'OneDrive no está configurado en la consola.' });
    const id = (u.searchParams.get('id') || '').trim();
    if (!/^[A-Za-z0-9!._\-]+$/.test(id)) return sendJson(res, 400, { error: 'id de pista inválido' });

    let tok;
    try { tok = await getAccess(); } catch (e) { return sendJson(res, 502, { error: String((e && e.message) || e) }); }

    const fwdHeaders = { Authorization: 'Bearer ' + tok };
    if (req.headers.range) fwdHeaders.Range = req.headers.range;

    let r;
    try {
      r = await fetch(GRAPH + `${driveItemsBase()}/items/${encodeURIComponent(id)}/content`, {
        headers: fwdHeaders, redirect: 'follow',
      });
    } catch (e) { return sendJson(res, 502, { error: 'no se pudo descargar la pista: ' + ((e && e.message) || e) }); }

    if (r.status === 401) {               // token caducó: reintenta una vez
      _access = 0; _accessExp = 0;
      try {
        const tok2 = await getAccess();
        const h2 = { Authorization: 'Bearer ' + tok2 };
        if (req.headers.range) h2.Range = req.headers.range;
        r = await fetch(GRAPH + `${driveItemsBase()}/items/${encodeURIComponent(id)}/content`, { headers: h2, redirect: 'follow' });
      } catch (e) { return sendJson(res, 502, { error: String((e && e.message) || e) }); }
    }
    if (!r.ok && r.status !== 206) {
      return sendJson(res, 502, { error: 'OneDrive respondió HTTP ' + r.status + ' al descargar la pista' });
    }

    const len = Number(r.headers.get('content-length') || 0);
    if (len && len > OD.maxBytes) return sendJson(res, 413, { error: 'la pista supera el tope de tamaño del servidor' });

    const ct = r.headers.get('content-type') || 'application/octet-stream';
    const out = { ...headers(ct), 'Accept-Ranges': 'bytes' };
    const cr = r.headers.get('content-range'); if (cr) out['Content-Range'] = cr;
    if (r.headers.get('content-length')) out['Content-Length'] = r.headers.get('content-length');
    res.writeHead(r.status, out);
    if (req.method === 'HEAD' || !r.body) { return res.end(); }
    try {
      Readable.fromWeb(r.body).pipe(res);
    } catch (e) {
      // Reserva: si fromWeb no está disponible, bufferiza (pistas pequeñas).
      r.arrayBuffer().then((ab) => res.end(Buffer.from(ab))).catch(() => res.end());
    }
  }

  return { enabled, folderId: OD.folderId, handleChildren, handleAudio };
}

module.exports = { createOneDrive, MEDIA_RE };
