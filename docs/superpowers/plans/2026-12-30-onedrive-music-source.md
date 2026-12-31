# Fuente de música OneDrive (Microsoft Graph) — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que AUDIT SOUND reproduzca por streaming la música de la carpeta OneDrive «AUDIT SOUND MUSICA» con autorización delegada de solo lectura, sin dejar copias persistentes en disco.

**Architecture:** Tercera fuente del motor en paralelo a Subsonic. Un cliente Graph en C++ (`engine/catalog/onedrive`) refresca un token delegado, lista la carpeta y descarga cada pista a una ruta en RAM (tmpfs); un proveedor en `audit_sound_server.cpp` la entrega al motor y purga la caché. Autorización inicial por device code (una vez).

**Tech Stack:** C++17, libcurl (ya enlazado), CMake, Microsoft Graph v1.0, Entra ID (OAuth2 device code + refresh token), Docker Compose/Coolify.

**Spec:** `docs/superpowers/specs/2026-12-30-onedrive-music-source-design.md`

## Global Constraints

- No agregar dependencias nuevas: usar **libcurl** y parseo JSON mínimo al estilo de `engine/catalog/subsonic.cpp`.
- Permisos de Graph: **solo** `Files.Read` + `offline_access` (delegados). Nunca permisos de aplicación ni `Files.Read.All`.
- **Nada persistente en disco**: la caché de pistas vive en una ruta respaldada por RAM (`/dev/shm` o tmpfs). Solo lectura sobre OneDrive.
- No commitear secretos (ni `refresh_token` ni `client_secret`). Comentarios en español, como el resto del motor.
- Seguir el estilo y firmas de `engine/catalog/subsonic.{h,cpp}` y `tools/subsonic_test.cpp`.
- `driveId` = `b!Dk4LTl7bgUi93ylzjIooe8ccFYPxXXtDn_UC4rPPGD8W5HGsZDOqQYtdL8JZIeCD`; `folderId` = `01AVHN4DRH645PZMEVD5BJSUJKQSL3GBP2`.

## Review Focus

- **Refresh token rotado/expirado:** `ensureToken` debe refrescar antes de expirar y, si Graph devuelve un `refresh_token` nuevo, adoptarlo sin caerse. → Task 1.
- **`children` paginado (>200 ítems):** `listSongs` debe seguir `@odata.nextLink` hasta agotar. → Task 1.
- **Archivos no-audio en la carpeta (PDF, video/VJ):** deben filtrarse por extensión y no intentar reproducirse. → Task 1 (parser).
- **tmpfs lleno / descarga fallida:** el proveedor salta la pista y sigue; no corta el stream ni crashea. → Task 2.
- **Fallo de token/red al arrancar:** `ping` da error claro y NO cae silenciosamente a otra fuente. → Task 2 (selección) + Task 1 (`ping`).

---

## Task 0: Autorización en Microsoft (interactivo, en sesión — no TDD)

Se ejecuta con el usuario en su Chrome; produce los valores de configuración que necesitan las pruebas en vivo. No tiene ciclo de test; su criterio de "hecho" es que `listSongs` devuelve las pistas reales de la carpeta.

- [ ] **Paso 1:** Registrar en Entra ID una app «AUDIT SOUND — OneDrive (solo lectura)», tipo **cliente público** (habilitar "Allow public client flows"). Guiado por Claude en el Chrome del usuario; el **usuario** hace inicio de sesión, consentimiento y, si el tenant obliga, el *secret*.
- [ ] **Paso 2:** Añadir permisos delegados de Graph `Files.Read` + `offline_access` y otorgar consentimiento.
- [ ] **Paso 3:** Device code flow (`POST {authority}/oauth2/v2.0/devicecode`, scope `Files.Read offline_access`); el usuario ingresa el `user_code` en microsoft.com/devicelogin. Poll del token → obtener `refresh_token`.
- [ ] **Paso 4:** Anotar `tenant` (GUID o dominio) y `client_id`. Guardar `refresh_token` como secreto (Coolify / local para pruebas). **No** commitear.
- [ ] **Paso 5 (verificación):** Con esos valores, una llamada `children` a la carpeta devuelve ≥1 archivo de audio. (Se confirma del todo con el modo en vivo de `onedrive_test` en Task 1.)

Produce: `AUDIT_SOUND_ONEDRIVE_TENANT`, `AUDIT_SOUND_ONEDRIVE_CLIENT_ID`, `AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN` (+ `CLIENT_SECRET` solo si cliente confidencial).

---

## Task 1: Cliente Graph `engine/catalog/onedrive.{h,cpp}`

**Files:**
- Create: `engine/catalog/onedrive.h`, `engine/catalog/onedrive.cpp`
- Create (test): `tools/onedrive_test.cpp`
- Modify: `CMakeLists.txt` (añadir `onedrive.cpp` a la lib `audit_sound_engine`, ~línea 54; añadir ejecutable `onedrive_test`, ~línea 102)

**Interfaces:**
- Produces:
  - `struct OneDriveSong { std::string id; std::string name; std::string suffix; };`
  - `std::vector<OneDriveSong> onedrive_parse_children(const std::string& json);` — libre, testeable offline; extrae ítems de audio (por extensión de `name`: mp3/flac/m4a/wav/opus/ogg/aac) de una respuesta `children` de Graph.
  - `class OneDriveClient`:
    - `OneDriveClient(std::string tenant, std::string clientId, std::string refreshToken, std::string driveId, std::string folderId, std::string clientSecret = "");`
    - `bool ensureToken(std::string* err = nullptr);` — refresca si falta ≤60s para expirar; adopta `refresh_token` rotado.
    - `std::vector<OneDriveSong> listSongs(std::string* err = nullptr);` — sigue `@odata.nextLink`.
    - `bool download(const OneDriveSong& song, const std::string& outPath);` — GET `.../items/{id}/content` con `CURLOPT_FOLLOWLOCATION`; true si escribe archivo no vacío.
    - `bool ping(std::string* err = nullptr);` — `listSongs` acotado para validar token+acceso.

- [ ] **Step 1: Escribir el test que falla (offline, parser).** En `tools/onedrive_test.cpp`, sección sin red (sin args), con una respuesta `children` de ejemplo embebida (3 audios + 1 PDF + 1 carpeta):

```cpp
// parse: extrae solo los 3 audios, con id/name/suffix correctos; descarta PDF y carpeta.
auto v = onedrive_parse_children(kSampleChildrenJson);
assert(v.size() == 3);
assert(v[0].suffix == "mp3");
assert(v[2].suffix == "flac");
// ninguno con suffix vacío o extensión no soportada
```

- [ ] **Step 2: Compilar y correr; verificar que falla** (símbolo `onedrive_parse_children` no definido).
Run: `cmake --build build --target onedrive_test && ./build/onedrive_test`
Expected: FAIL (no compila / assert).

- [ ] **Step 3: Implementar** `onedrive_parse_children` y `OneDriveClient` en `engine/catalog/onedrive.{h,cpp}`, al estilo de `subsonic.cpp` (helpers `writeToString`/`writeToFile`, extracción de valores string por clave). Token: `POST https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token` con `grant_type=refresh_token`, `client_id`, `scope=Files.Read offline_access`, (`client_secret` si no vacío). Listado: `GET https://graph.microsoft.com/v1.0/drives/{driveId}/items/{folderId}/children?$select=id,name,size&$top=200` con `Authorization: Bearer`.

- [ ] **Step 4: Compilar y correr; verificar que pasa.**
Run: `cmake --build build --target onedrive_test && ./build/onedrive_test`
Expected: `onedrive_test (offline) OK`.

- [ ] **Step 5: Añadir cobertura de Review Focus** en el mismo test offline: (a) JSON con `@odata.nextLink` presente → el parser no se confunde con ítems; (b) lista con 0 audios → vector vacío, sin crash. Correr y pasar.

- [ ] **Step 6: Modo en vivo** (cuando estén `OD_TENANT/OD_CLIENT_ID/OD_REFRESH_TOKEN/OD_DRIVE_ID/OD_FOLDER_ID`): `ensureToken` → `listSongs` (imprime nombres) → `download` de 1 pista a `/dev/shm/od_test.<suf>` → assert tamaño>0. Correr con los valores de Task 0.
Run: `OD_TENANT=… OD_CLIENT_ID=… OD_REFRESH_TOKEN=… OD_DRIVE_ID=… OD_FOLDER_ID=… ./build/onedrive_test`
Expected: lista las pistas reales y `onedrive_test (live) OK`.

- [ ] **Step 7: Commit.**
```bash
git add engine/catalog/onedrive.h engine/catalog/onedrive.cpp tools/onedrive_test.cpp CMakeLists.txt
git commit -m "feat(catalog): cliente OneDrive/Graph de solo lectura (listar + descargar)"
```

---

## Task 2: Proveedor OneDrive y selección de fuente en `tools/audit_sound_server.cpp`

**Files:**
- Modify: `tools/audit_sound_server.cpp`

**Interfaces:**
- Consumes: `OneDriveClient`, `OneDriveSong` (Task 1).
- Produces: comportamiento del binario `audit_sound_server` cuando `AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN` está definido.

- [ ] **Step 1:** Añadir `#include "onedrive.h"` y un `struct OneDriveProvider` + `static int nextOneDrive(void* user, char* out, int cap)`, calcado de `SubsonicProvider`/`nextSubsonic`: cola de listado barajado en bucle; descarga a `cacheDir + "/tN.<suf>"`; registra el título (`song.name`) en `gTitles`; conserva las últimas N y purga con `std::remove`.

- [ ] **Step 2:** En `main`, **antes** del bloque Subsonic, añadir la rama de selección: si `AUDIT_SOUND_ONEDRIVE_REFRESH_TOKEN` está definido, construir `OneDriveClient` con las env (`_TENANT/_CLIENT_ID/_REFRESH_TOKEN/_DRIVE_ID/_FOLDER_ID` [+`_CLIENT_SECRET`]), `cacheDir` = `AUDIT_SOUND_ONEDRIVE_CACHE_DIR` (default `/dev/shm/audit_sound_onedrive`), `create_directories`, `ping` (si falla → `fprintf` claro y `return 1`, NO caer a otra fuente), `automix_set_next_track(am, nextOneDrive, &od)`.

- [ ] **Step 3 (Review Focus — tmpfs lleno/descarga fallida):** En `nextOneDrive`, si `download` devuelve false, saltar a la siguiente pista de la cola (reintentar hasta agotar la tanda) en vez de devolver 0 al primer fallo; si la tanda se agota, re-listar. Sin crash.

- [ ] **Step 4: Compilar.**
Run: `cmake --build build --target audit_sound_server`
Expected: compila sin errores.

- [ ] **Step 5 (verificación en vivo, humo):** Arrancar el server con las env de OneDrive y un sink de archivo/offline (p. ej. `AUDIT_SOUND_PCM_OUT`), dejar que encadene 2-3 pistas; confirmar que suena y que en `cacheDir` quedan ≤N archivos y **nada** se escribió en disco persistente.

- [ ] **Step 6: Commit.**
```bash
git add tools/audit_sound_server.cpp
git commit -m "feat(server): fuente OneDrive (caché en RAM) con prioridad sobre Subsonic y carpeta"
```

---

## Task 3: Configuración y despliegue

**Files:**
- Modify: `deploy/.env.example`
- Modify: `deploy/docker-compose.yml`

- [ ] **Step 1:** Añadir a `deploy/.env.example` el bloque «Fuente de música C) OneDrive (Microsoft Graph, solo lectura)» con: `AUDIT_SOUND_ONEDRIVE_TENANT`, `_CLIENT_ID`, `_REFRESH_TOKEN`, `_DRIVE_ID` (prellenado), `_FOLDER_ID` (prellenado), `_CACHE_DIR=/dev/shm/audit_sound_onedrive`, y `# _CLIENT_SECRET=` comentado; nota de que es solo lectura y que el token sale del paso de autorización.

- [ ] **Step 2:** En `deploy/docker-compose.yml`, servicio `engine`: pasar esas variables y garantizar que `_CACHE_DIR` quede respaldado por RAM — montar `tmpfs` en esa ruta o subir el tamaño de `/dev/shm` (p. ej. 512 MB) para 2-4 pistas FLAC.

- [ ] **Step 3: Verificar** que el compose es válido.
Run: `docker compose -f deploy/docker-compose.yml config >/dev/null && echo OK`
Expected: `OK`.

- [ ] **Step 4: Commit.**
```bash
git add deploy/.env.example deploy/docker-compose.yml
git commit -m "chore(deploy): variables y tmpfs para la fuente OneDrive"
```

---

## Entrega
- Rama `claude/onedrive-music-source`, PR draft (flujo habitual del repo). El `refresh_token` real se carga como secreto en Coolify, nunca en el repo.
