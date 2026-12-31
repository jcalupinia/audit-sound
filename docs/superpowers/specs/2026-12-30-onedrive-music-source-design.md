# Diseño — Fuente de música OneDrive (Microsoft Graph) para AUDIT SOUND

Fecha: 2026-12-30
Autor: Jorge Calupiña (Lider Audit-IA) con Claude
Estado: propuesta — pendiente de aprobación

## 1. Intención y porqué

AUDIT SOUND debe poder tomar la música (y a futuro videos/VJ) desde la carpeta
**«AUDIT SOUND MUSICA»** del OneDrive del usuario y reproducirla por *streaming*,
**sin guardar copias persistentes** ni en el PC ni en el servidor de Hetzner/Coolify.
Hoy esa integración y su autorización de solo lectura constan como pendientes en el
proyecto. El objetivo es cerrar ese pendiente de punta a punta: autorización en
Microsoft + código en el motor.

Ubicación confirmada de la carpeta (cuenta de **trabajo .com**):
- Cuenta: `jcalupinia@auditconsultingec.com`
- Ruta: OneDrive › Documents › AUDIT SOUND MUSICA
- `driveId`: `b!Dk4LTl7bgUi93ylzjIooe8ccFYPxXXtDn_UC4rPPGD8W5HGsZDOqQYtdL8JZIeCD`
- `itemId` (carpeta): `01AVHN4DRH645PZMEVD5BJSUJKQSL3GBP2`

## 2. Objetivos / no objetivos / anti-objetivos

**Objetivos**
- Autorización de **solo lectura** vía Microsoft Graph sobre el OneDrive del usuario.
- Reproducir las pistas de la carpeta como una **tercera fuente** del motor, en
  paralelo a la carpeta local y a Subsonic/Navidrome.
- **Ninguna copia persistente en disco**: la caché de reproducción vive en RAM (tmpfs)
  y se purga sola.
- Renovación de token automática: una sola autorización interactiva; luego el motor
  refresca solo, sin intervención.

**No objetivos**
- Escritura/modificación de archivos en OneDrive (jamás; solo lectura).
- Análisis inteligente por pista (BPM/tonalidad) para esta fuente — igual que Subsonic
  hoy, la fuente OneDrive reproduce en orden/aleatorio sin correr el analizador M4.
- Soporte de video/VJ en esta primera entrega (el diseño no lo impide, pero no se
  construye ahora).

**Anti-objetivos (haría fracasar el encargo aunque "funcione")**
- Que el servidor deje copias de la música en disco persistente.
- Pedir un permiso de Graph tan amplio que dé acceso a archivos de otras personas del
  tenant (p. ej. `Files.Read.All` de aplicación).
- Dejar un *client secret* de larga vida embebido en el repo o en la imagen.

## 3. Restricciones

- El motor es C++; su contrato interno de "fuente" entrega al motor una **ruta de
  archivo** (`char* out`). El decodificador (`ChunkCache::open(path)`) y el analizador
  (`dj_analyze_file(path)`) abren **por ruta**. Por eso la fuente materializa cada pista
  como un archivo efímero en una ruta **respaldada por RAM** (tmpfs), no en disco.
- Cuenta de OneDrive = trabajo/escuela (tenant `auditconsultingecu`). La autoridad
  OAuth será *tenant-specific*.
- El servidor es *headless* (Coolify/Hetzner): la autorización inicial usa **device
  code flow**, que no requiere exponer un endpoint de callback.
- No se commitean secretos. El *refresh token* vive en los secretos de Coolify.

## 4. Enfoques considerados

**(A) Descarga a temporal en disco (como Subsonic hoy).** Mínimo cambio, reutiliza el
patrón probado. Rechazado como opción primaria: escribe copias efímeras en el **disco**
del servidor, lo que viola el requisito "nada en disco".

**(B) Streaming 100% en memoria (sin archivos).** El decodificador abriría desde un
búfer en RAM alimentado por Graph. Honra el requisito al pie de la letra, pero obliga a
modificar el **núcleo** del motor (`StreamingDecoder`, ambas `ChunkCache`, y el
analizador por ruta) — mucho más trabajo y riesgo para pistas que son de pocos MB.
Rechazado por desproporcionado para esta entrega (queda como evolución futura).

**(C) ELEGIDO — Caché temporal en RAM (tmpfs), replicando Subsonic.** Igual que la
fuente Subsonic, pero la carpeta temporal apunta a RAM (`/dev/shm` o un `tmpfs` de
Coolify): la pista nunca toca el disco del servidor, se purga sola y se conservan solo
las últimas 2-4. Cambio pequeño, de bajo riesgo, consistente con el código existente, y
honra el espíritu de "nada en disco" (nada persistente, nada en el disco físico).

Decisión del usuario (2026-12-30): **Enfoque C**.

## 5. Diseño — cómo se construye

### 5.1 Autorización en Microsoft (Entra ID)
- Registrar en **Entra ID** (portal de Azure del tenant) una aplicación, p. ej.
  «AUDIT SOUND — OneDrive (solo lectura)».
- Tipo: **cliente público** (mobile & desktop apps) para habilitar *device code flow*
  sin *secret*. *(Call del constructor: si una política de Acceso Condicional del
  tenant bloquea clientes públicos / device code, se cambia a cliente confidencial con
  client secret guardado en Coolify; es el único cambio.)*
- Permisos **delegados** de Microsoft Graph: `Files.Read` + `offline_access`
  (+ `openid`, `profile`). **No** permisos de aplicación.
- Consentimiento: lo otorga el usuario al iniciar sesión en el *device code flow*
  (sobre su propia cuenta; no requiere consentimiento de administrador para estos
  scopes delegados).

### 5.2 Autorización inicial (una sola vez)
- Script/arranque en modo "auth": POST a
  `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/devicecode` con `client_id` y
  `scope`. Muestra al usuario el `user_code` y `verification_uri`
  (microsoft.com/devicelogin). El usuario ingresa el código en su navegador.
- Se *poll*ea el endpoint de token hasta obtener `access_token` + **`refresh_token`**.
- El `refresh_token` se guarda como **secreto de Coolify** (`AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN`).

### 5.3 Cliente Graph en el motor — `engine/catalog/onedrive.{h,cpp}`
Paralelo a `engine/catalog/subsonic.{h,cpp}`. Usa **libcurl** (como Subsonic).
- Construcción con: `tenant`, `clientId`, `refreshToken`, `driveId`, `folderItemId`.
- `bool ensureToken(err)`: refresca el `access_token` vía
  `POST {authority}/oauth2/v2.0/token` (`grant_type=refresh_token`). Cachea el token y
  su expiración; refresca antes de expirar. Si Microsoft rota el `refresh_token`, lo
  actualiza en memoria y avisa por log (el nuevo token también puede persistirse).
- `std::vector<OneDriveSong> listSongs()`:
  `GET /v1.0/drives/{driveId}/items/{folderItemId}/children?$select=id,name,file,size&$top=200`,
  con paginación por `@odata.nextLink`. Filtra por extensión de audio
  (mp3/flac/m4a/wav/opus/ogg/aac). `OneDriveSong { id, name, suffix }`.
- `bool download(song, outPath)`:
  `GET /v1.0/drives/{driveId}/items/{song.id}/content` con
  `CURLOPT_FOLLOWLOCATION` (Graph responde 302 a una URL pre-autenticada con soporte de
  rangos) y escribe los bytes en `outPath` (que estará en tmpfs). Devuelve true si el
  archivo no quedó vacío.
- `bool ping(err)`: una llamada `listSongs` acotada para validar token + acceso a la
  carpeta al arrancar.

### 5.4 Proveedor en `tools/audit_sound_server.cpp`
Nuevo `OneDriveProvider` + `nextOneDrive(...)`, calcado de `SubsonicProvider`/
`nextSubsonic`:
- Mantiene una cola (listado barajado, en bucle; re-lista periódicamente).
- Descarga la siguiente pista a `cacheDir + "/tN.<suf>"`, entrega la ruta al motor, y
  purga para conservar solo las últimas N (default 3).
- Títulos para el stream: usa `song.name` (como Subsonic usa `song.title`).

Selección de fuente (orden de prioridad propuesto, antes del bloque Subsonic actual):
```
AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN definido  -> fuente OneDrive
else AUDIT_SOUND_SUBSONIC_URL definido       -> fuente Subsonic (actual)
else carpeta local
```

### 5.5 Variables de entorno (nuevas) — `deploy/.env.example`
```
AUDIT_SOUND_ONEDRIVE_TENANT=<tenant id o dominio>
AUDIT_SOUND_ONEDRIVE_CLIENT_ID=<app id de Entra>
AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN=<secreto; sale del paso de auth inicial>
AUDIT_SOUND_ONEDRIVE_DRIVE_ID=b!Dk4LTl7bgUi93ylzjIooe8ccFYPxXXtDn_UC4rPPGD8W5HGsZDOqQYtdL8JZIeCD
AUDIT_SOUND_ONEDRIVE_FOLDER_ID=01AVHN4DRH645PZMEVD5BJSUJKQSL3GBP2
# RAM-backed; en docker se monta tmpfs o se usa /dev/shm con tamaño suficiente
AUDIT_SOUND_ONEDRIVE_CACHE_DIR=/dev/shm/audit_sound_onedrive
# AUDIT_SOUND_ONEDRIVE_CLIENT_SECRET=  # solo si el tenant obliga cliente confidencial
```

### 5.6 Despliegue — `deploy/docker-compose.yml` (servicio engine)
- Pasar las variables anteriores al servicio `engine`.
- Garantizar que `AUDIT_SOUND_ONEDRIVE_CACHE_DIR` esté respaldado por RAM: montar un
  `tmpfs` en esa ruta, **o** subir el tamaño de `/dev/shm` del contenedor (su default de
  64 MB puede ser corto para 2-4 pistas FLAC; dimensionar p. ej. 512 MB).

### 5.7 CMake
- Añadir `engine/catalog/onedrive.cpp` a la compilación del `audit_sound_server`
  (junto a `subsonic.cpp`); ya se enlaza libcurl.

## 6. Pruebas
- Unit (parseo JSON de `children`, filtrado por extensión, construcción de URLs Graph).
- `ping`/`listSongs` contra la carpeta real (prueba manual con token de dev).
- E2E opcional estilo `e2e/*.mjs`: arrancar el server con la fuente OneDrive y verificar
  que emite al sink.
- Verificar que, tras reproducir, en `AUDIT_SOUND_ONEDRIVE_CACHE_DIR` solo quedan ≤N
  archivos y que **nada** se escribe en disco persistente.

## 7. Qué queda a criterio del constructor
- Nombres exactos de símbolos y firma fina del cliente (siguiendo el estilo de `subsonic`).
- Política de re-listado (cada cuántas pistas o minutos se vuelve a pedir `children`).
- Número N de pistas a conservar en la caché RAM (default 3).
- Manejo de rotación/persistencia del `refresh_token` si Microsoft lo rota.

## 8. Pasos de ejecución de esta sesión
1. Registrar la app en Entra ID (en el Chrome del usuario; el usuario hace el
   consentimiento y, si aplica, el secret). **Acciones que quedan al usuario**:
   consentimiento, contraseña y cualquier *secret*.
2. Device code flow para obtener el `refresh_token` y verificar lectura de la carpeta.
3. Implementar `engine/catalog/onedrive.{h,cpp}` + proveedor en `audit_sound_server.cpp`
   + CMake + env + compose, en una rama `claude/...` y PR draft (flujo habitual del repo).
