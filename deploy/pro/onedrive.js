// Cliente OneDrive / Microsoft Graph (SOLO LECTURA) para el servidor de la consola.
// Reutiliza el mismo esquema de autorización que el motor C++ (engine/catalog/onedrive):
// OAuth2 por *refresh token* delegado, scopes Files.Read + offline_access. Microsoft
// rota el refresh token en cada refresco; si se configura un tokenStore, se persiste el
// nuevo y se prefiere sobre el inicial. No guarda copias de los archivos: solo lista
// carpetas y devuelve la URL de descarga pre-autenticada de Graph para hacer streaming.
//
// Config por entorno (todas opcionales salvo las marcadas como requeridas para activar):
//   AUDIT_SOUND_ONEDRIVE_TENANT        (req) GUID de directorio o dominio
//   AUDIT_SOUND_ONEDRIVE_CLIENT_ID     (req) id de la app registrada en Entra ID
//   AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN (req) refresh token delegado inicial
//   AUDIT_SOUND_ONEDRIVE_DRIVE_ID      (req) driveId de la unidad (confina el acceso a ESA unidad)
//   AUDIT_SOUND_ONEDRIVE_FOLDER_ID     (req) itemId de la carpeta raíz a navegar
//   AUDIT_SOUND_ONEDRIVE_CLIENT_SECRET (opc) solo si la app es de cliente confidencial
//   AUDIT_SOUND_ONEDRIVE_TOKEN_STORE   (opc) ruta donde persistir el refresh token rotado
'use strict';

const fs = require('fs');

// Clasifica un DriveItem por tipo de contenido, por mimeType cuando está y si no por la
// extensión del nombre. 'other' = ni audio ni video ni imagen ni pdf (no reproducible).
const EXT_AUDIO = new Set(['mp3', 'flac', 'm4a', 'wav', 'opus', 'ogg', 'oga', 'aac', 'aif', 'aiff', 'wma']);
const EXT_VIDEO = new Set(['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'mpg', 'mpeg', 'wmv', 'flv', '3gp']);
const EXT_IMAGE = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg']);

function classifyKind(name, mimeType) {
  const mt = String(mimeType || '').toLowerCase();
  if (mt.startsWith('audio/')) return 'audio';
  if (mt.startsWith('video/')) return 'video';
  if (mt.startsWith('image/')) return 'image';
  if (mt === 'application/pdf') return 'pdf';
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  const ext = m ? m[1].toLowerCase() : '';
  if (EXT_AUDIO.has(ext)) return 'audio';
  if (EXT_VIDEO.has(ext)) return 'video';
  if (EXT_IMAGE.has(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

// Normaliza el arreglo `value` de una respuesta `children` de Graph en {folders, files}.
// folders: subcarpetas (para navegar). files: solo audio/video/imagen (reproducibles o
// útiles como logo); descarta PDF y otros. Ordena por nombre, con número al frente natural.
function normalizeChildren(items) {
  const folders = [];
  const files = [];
  for (const it of items || []) {
    if (!it || !it.id || !it.name) continue;
    if (it.folder) {
      folders.push({ id: it.id, name: it.name, count: (it.folder && it.folder.childCount) || 0 });
    } else if (it.file || it.size != null) {
      const kind = classifyKind(it.name, it.file && it.file.mimeType);
      if (kind === 'audio' || kind === 'video' || kind === 'image') {
        files.push({ id: it.id, name: it.name, size: Number(it.size || 0), kind });
      }
    }
  }
  const byName = (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' });
  folders.sort(byName);
  files.sort(byName);
  return { folders, files };
}

const GRAPH = 'https://graph.microsoft.com/v1.0';

class OneDriveClient {
  constructor(cfg) {
    this.tenant = cfg.tenant;
    this.clientId = cfg.clientId;
    this.refreshToken = cfg.refreshToken;
    this.driveId = cfg.driveId;
    this.folderId = cfg.folderId;
    this.clientSecret = cfg.clientSecret || '';
    this.tokenStore = cfg.tokenStore || '';
    this.accessToken = '';
    this.expiry = 0;
    // Si hay un refresh token persistido de un refresco anterior, se prefiere.
    if (this.tokenStore) {
      try {
        const saved = fs.readFileSync(this.tokenStore, 'utf8').trim();
        if (saved) this.refreshToken = saved;
      } catch (e) { /* aún no existe: se usa el inicial */ }
    }
  }

  // Refresca el access token si falta o le quedan ≤60 s. Adopta y persiste el refresh
  // token si Graph lo rota. Lanza Error con mensaje claro si falla.
  async ensureToken() {
    if (this.accessToken && Date.now() < this.expiry - 60000) return;
    const body = new URLSearchParams({
      client_id: this.clientId,
      grant_type: 'refresh_token',
      refresh_token: this.refreshToken,
      scope: 'Files.Read offline_access',
    });
    if (this.clientSecret) body.set('client_secret', this.clientSecret);
    const url = `https://login.microsoftonline.com/${encodeURIComponent(this.tenant)}/oauth2/v2.0/token`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    let j = {};
    try { j = await r.json(); } catch (e) { /* se maneja abajo */ }
    if (!r.ok || !j.access_token) {
      throw new Error('token OneDrive: ' + (j.error_description || j.error || ('HTTP ' + r.status)));
    }
    this.accessToken = j.access_token;
    this.expiry = Date.now() + (Number(j.expires_in) || 3600) * 1000;
    if (j.refresh_token && j.refresh_token !== this.refreshToken) {
      this.refreshToken = j.refresh_token;
      if (this.tokenStore) {
        try { fs.writeFileSync(this.tokenStore, this.refreshToken, { mode: 0o600 }); } catch (e) { /* no crítico */ }
      }
    }
  }

  async graphGet(url) {
    await this.ensureToken();
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + this.accessToken } });
    if (!r.ok) {
      let detail = 'HTTP ' + r.status;
      try { const j = await r.json(); detail = (j.error && (j.error.message || j.error.code)) || detail; } catch (e) { /* */ }
      const err = new Error('Graph ' + detail);
      err.status = r.status;
      throw err;
    }
    return r.json();
  }

  // Lista los hijos de un item (carpeta). Sigue @odata.nextLink hasta agotar.
  async listChildren(itemId) {
    const id = itemId || this.folderId;
    let url = `${GRAPH}/drives/${encodeURIComponent(this.driveId)}/items/${encodeURIComponent(id)}` +
      '/children?$select=id,name,size,folder,file&$top=200';
    const all = [];
    let guard = 0;
    while (url && guard++ < 50) {
      const j = await this.graphGet(url);
      if (Array.isArray(j.value)) all.push(...j.value);
      url = j['@odata.nextLink'] || '';
    }
    return normalizeChildren(all);
  }

  // URL de descarga pre-autenticada de Graph (corta vida, admite Range). Para streaming.
  // IMPORTANTE: Graph solo incluye la anotación @microsoft.graph.downloadUrl cuando NO se
  // restringe la respuesta con $select (al usar $select la omite). Por eso se pide el item
  // completo; si aun así no viniera, se cae al endpoint /content, que responde 302 hacia la
  // misma URL pre-autenticada.
  async getDownloadUrl(itemId) {
    const j = await this.graphGet(
      `${GRAPH}/drives/${encodeURIComponent(this.driveId)}/items/${encodeURIComponent(itemId)}`);
    let dl = j['@microsoft.graph.downloadUrl'] || j['@content.downloadUrl'];
    if (!dl) {
      await this.ensureToken();
      const r = await fetch(
        `${GRAPH}/drives/${encodeURIComponent(this.driveId)}/items/${encodeURIComponent(itemId)}/content`,
        { headers: { Authorization: 'Bearer ' + this.accessToken }, redirect: 'manual' });
      dl = r.headers.get('location') || '';
    }
    if (!dl) throw new Error('el item no tiene URL de descarga (¿es una carpeta?)');
    return { url: dl, name: j.name || '', size: Number(j.size || 0) };
  }

  // Valida token + acceso de lectura a la carpeta raíz (una llamada acotada).
  async ping() {
    await this.ensureToken();
    const url = `${GRAPH}/drives/${encodeURIComponent(this.driveId)}/items/${encodeURIComponent(this.folderId)}` +
      '/children?$select=id&$top=1';
    await this.graphGet(url);
    return true;
  }
}

// Construye el cliente desde el entorno, o devuelve null si no está configurado (la
// consola entonces no ofrece OneDrive, sin romper nada).
function fromEnv(env) {
  env = env || process.env;
  const cfg = {
    tenant: env.AUDIT_SOUND_ONEDRIVE_TENANT || '',
    clientId: env.AUDIT_SOUND_ONEDRIVE_CLIENT_ID || '',
    refreshToken: env.AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN || '',
    driveId: env.AUDIT_SOUND_ONEDRIVE_DRIVE_ID || '',
    folderId: env.AUDIT_SOUND_ONEDRIVE_FOLDER_ID || '',
    clientSecret: env.AUDIT_SOUND_ONEDRIVE_CLIENT_SECRET || '',
    tokenStore: env.AUDIT_SOUND_ONEDRIVE_TOKEN_STORE || '',
  };
  if (!cfg.tenant || !cfg.clientId || !cfg.refreshToken || !cfg.driveId || !cfg.folderId) return null;
  return new OneDriveClient(cfg);
}

// Un id de DriveItem de Graph es alfanumérico con algunos símbolos (! . _ ~ -); nunca
// barras ni espacios. Rechazamos todo lo demás para evitar inyección en la URL de Graph.
function isValidItemId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9!._~-]{1,512}$/.test(id);
}

module.exports = { classifyKind, normalizeChildren, OneDriveClient, fromEnv, isValidItemId };
