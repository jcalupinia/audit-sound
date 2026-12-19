# MEMORIA DEL PROYECTO — AUDIT SOUND

> Documento de continuidad para iniciar un chat nuevo con todo el contexto.
> Fecha de corte: **2026-12-19**. `main` en **f599a6b** (PR #88).
> Para un chat nuevo: lea este archivo primero; después `README.md`, `deploy/DESPLEGAR_AGENTE_DJ.md` y `docs/dj-agent/`.

---

## 1. Qué es AUDIT SOUND

AUDIT SOUND es un **DJ autónomo para eventos y radio**, con consola web e inteligencia artificial. Es un producto de **AuditConsulting Auditores Cía. Ltda.** / plataforma **AUDIT-IA**.

- **Licencia:** GPLv3. El motor es un fork de SideDeck y tiene código portado de Mixxx (ver `NOTICE`).
- **Arquitectura «Opción B»:** un motor C++ en el servidor mezcla la música y la emite en MP3 por Icecast. La consola web v0.6 lo controla a través de un agente DJ (FastAPI) con IA.
- **Mezclador PRO:** además existe uno que corre el mismo motor compilado a **WASM** dentro del navegador («motor profesional»).
- **Módulos nuevos de diciembre de 2026** (PR #87 y #88): **Karaoke Engine**, **Music Studio** (síntesis en Python) y **catálogo** de canciones con control de derechos.

### URLs de producción (verificadas)

| Recurso | URL |
|---|---|
| Consola v0.6 | https://sound.audit-ia.ec/v06/ |
| Login (Command Center) | https://sound.audit-ia.ec/login.html |
| Karaoke | https://sound.audit-ia.ec/karaoke/app/ |
| Catálogo | https://sound.audit-ia.ec/catalogo/catalogo.json |
| Stream MP3 | https://audit-sound.audit-ia.ec/stream.mp3 |
| Command Center (auth) | https://api.audit-ia.ec/api/v1 |

El repositorio es `jcalupinia/audit-sound`.

**Producción:** Coolify sobre Hetzner. **Cada merge a `main` se despliega solo y reinicia el stream.** Por eso se fusiona fuera de los eventos en vivo.

---

## 2. Arquitectura por componentes

### 2.1 Motor C++ (`engine/`, binario `tools/audit_sound_server.cpp`)

**Decks y análisis**
- `engine/dj_engine.{h,cpp}`: 2 decks con EQ, filtro, rate, gain, cue y keylock.
- Decodificación: `streaming_decoder.hpp`, `chunk_cache*.hpp` y `ffmpeg_aac.hpp`.
- Análisis: BPM y tonalidad con qm-dsp (`analyze_qm.hpp`); silencio y energía (`silence.hpp`).

**AutoMix** (port del Auto DJ de Mixxx)
- Código: `engine/automix/automix.{h,cpp}` y `mix_points.hpp`.
- Transición de 8 s por defecto.
- Punto de mezcla por energía.
- Regreso gradual al tempo.
- Salto de intros y breaks.
- Documentación: `docs/dj-agent/19_`, `20_`.

**Selector** (`engine/selector/`)
- Puntúa armonía Camelot, BPM, energía y frescura, con temperatura 0.5 y cooldown 5.
- El tempo pesa más que la armonía (desde 2026-11-08).

**Efectos** (`engine/fx/fx_rack.hpp`)
- 2 bancos: echo, delay, reverb, filter, flanger, phaser y crush.
- Destino: deck A, deck B o master. Los efectos se aplican antes de la voz.

**Voz** (`engine/voice/voice_mixer.hpp`)
- Entra PCM16 mono y se remuestrea.
- Talkover: 0 apagado, 1 siempre, 2 automático a −42 dBFS.
- Búfer: arranca a 120 ms y descarta lo que pase de 0,8 s.

**Salidas** (`engine/sinks/`)
- Codificador MP3 + Icecast (libshout, con `tryReconnect`) + salida offline.
- Prioridad: `ICECAST_HOST` → `MP3_OUT` → Offline.
- **SIGPIPE se ignora** (`audit_sound_server.cpp`, H-23): así una caída de Icecast ya no mata el motor.

**Título ICY:** se publica al terminar cada transición.

**Fuentes de música:** Subsonic (`engine/catalog/subsonic.*`) o la carpeta `/music` con `generos.txt` (formato `Título|género`). La lista de pistas es **estática al arrancar**.

**Control API** (`engine/api/control_api.*`, libmicrohttpd, puerto **8787**, auth Bearer, rate limit, CORS con allowlist)
- Sesión: `POST /api/login`, `/api/logout`.
- Control: `/api/control/{take,request,approve,deny,release}`. Hay **un solo controlador a la vez**.
- Consultas: `GET /api/tracks`, `/api/queue`, `/api/status`.
- Voz: `POST /api/voice`.
- `POST /api/command?action=…` acepta estas acciones:
  - modo: `set_mode_dj`, `set_mode`, `set_transition`;
  - decks: `deck_load`, `deck_play`, `deck_pause`, `deck_cue`, `deck_set_cue`;
  - mezcla: `xfader`, `eq`, `filter`, `rate`, `gain`, `talkover`, `fx`, `skip`;
  - cola: `queue_set`, `queue_append`, `queue_remove`, `queue_clear`.

**Variables de entorno del motor** (solo nombres)
- Icecast: `AUDIT_SOUND_ICECAST_{HOST,PORT,MOUNT,USER,PASSWORD}`.
- Música: `AUDIT_SOUND_MUSIC_DIR`, `AUDIT_SOUND_SUBSONIC_{URL,USER,PASS,PLAYLIST}`, `AUDIT_SOUND_BIBLIOTECA`, `AUDIT_SOUND_DEMO`.
- Control API: `AUDIT_SOUND_API_{USER,PASS,PORT,ORIGIN}`.
- Mezcla: `AUDIT_SOUND_TRANSITION`, `AUDIT_SOUND_MIX_MODE`, `AUDIT_SOUND_MIX_POINT`, `AUDIT_SOUND_TEMPO_RETURN`, `AUDIT_SOUND_MIX_MAX_ADELANTO`, `AUDIT_SOUND_INTRO_SALTO`, `AUDIT_SOUND_INTRO_MAX`, `AUDIT_SOUND_BREAK_SALTO`.
- Depuración: `AUDIT_SOUND_PCM_OUT`, `AUDIT_SOUND_MP3_OUT`.

### 2.2 Motor WASM (`wasm/`)

- **Compilación:** Emscripten **6.0.13**; genera `audit_engine.{js,wasm}`. Es single-thread y no tiene AAC.
- **Requisito:** COOP/COEP, porque usa SharedArrayBuffer.
- **Cadena de audio:** `web/pro/audio_bridge.js` → `engine_worker.js` (llama a `dj_render`) → ring SAB (`ring.js`) → `mixer_worklet.js` (AudioWorklet).
- **En la v0.6** lo carga `web/pro/v06/src/live_boot.js`.

### 2.3 Agente DJ (`services/dj-agent/`, FastAPI, Python 3.12, puerto 8790)

**Rutas** (bajo `/api/v1/dj-agent/`)
- `health`, `sessions`.
- Por sesión: `mode`, `control`, `commands`, `intent`, `plans`, `proposals` y `proposals/{pid}/decision`, `preferences`, `events`.
- Otras: `models/status`, `usage`, `catalog/tracks`.

**WebSockets**
- `/sessions/{sid}/events`: snapshot, replay y eventos en vivo.
- `/sessions/{sid}/voice`: PCM hacia el motor. Requiere el permiso `voice:broadcast`.

**Modos**
- **MANUAL:** el agente solo observa.
- **HIBRIDO:** el agente propone y una persona aprueba.
- **AUTOMATICO:** la autonomía va de 0 a 100.
  - 0–33: solo la cola.
  - 34–66: además skip, transición y modo de mezcla.
  - 67–100: además xfader, eq, filter, gain, rate y deck_play.
- `deck_load`, `deck_pause` y `deck_cue` **siempre** requieren una persona. `fx` solo lo ejecutan personas.

**Roles:** admin, operator, supervisor, listener y agent (interno).

**IA** (`orchestration/model_router.py`)
- Las intenciones van primero a Qwen local (vía LiteLLM / `LOCAL_LLM_*`) y luego a DeepSeek.
- Los planes, al revés.
- Tiene circuit breaker y presupuesto en USD. Si todo falla, usa reglas deterministas.

**Persistencia:** SQLite en `DJ_AGENT_DB_PATH=/data/dj_agent.db`.

**Auth:** sesión del Command Center (`/apps/auth/me`) o tokens `DJ_AGENT_DEV_TOKENS`.

**Variables** (solo nombres)
- Motor: `DJ_AGENT_ENGINE*`.
- Command Center: `DJ_AGENT_CC_*`.
- IA: `LOCAL_LLM_*`, `DEEPSEEK_*`, `DJ_AGENT_LLM_*`.
- Otras: `DJ_AGENT_LEASE_SECONDS`, `DJ_AGENT_SCHEDULER_*`, `DJ_AGENT_WS_REPLAY_LIMIT`.

### 2.4 Consola web v0.6 (`web/pro/v06/`)

Es JS clásico sin dependencias. Los módulos `src/modules/*.js` se concatenan en `src/app.js`, un bundle IIFE: **sus funciones no son globales**.

**Módulos**

| Módulo | Qué hace |
|---|---|
| `01-core-console` | Núcleo de la consola |
| `02-screens` | 20 pantallas |
| `03-actions-audio-video` | Acciones de audio y video |
| `04-events-forms` | Eventos y formularios |
| `05-agent-live` | Agente real por el proxy; si no hay agente, modo demo |
| `06-voice-mobile` | Voz en el celular |
| `07-video-compositor` | Compositor WebGL con respaldo 2D |
| `07b-microfonos` | Micrófonos; «Enviar al stream» por el WS de voz |
| `07c-pantalla2` | Pantalla 2 para proyector, con botón de pánico |
| `07d-efectos` | Efectos |
| `07e-videoclips-presentaciones` | Fotos, PDF, videoclips y cues de eventos |
| `07f-onda-real` | Forma de onda real |
| `08-sesion-real` | Sesión real |

**Modos de la consola**
- **«nav»:** `<audio>` HTML5 más un grafo Web Audio en el navegador.
- **«motor profesional»:** el motor WASM.

**Ganchos de QA:** `window.__ASVX`, `__ASWAVE`, `__ASLIVE`, `__ASLive`, `__ASMIC`, `__ASFX`, `__ASVJ`, `AuditSoundQA` y `__ASAGENT` (este último llega con el PR #86).

**Otros archivos de `web/pro/`** (heredados de la Etapa B): `mixer.html` (WASM), `console.html` (consola antigua), `login.html` y `commandcenter.js`, `escuchar.html`, `search.js` (Local, Jamendo, Archive, Subsonic), `library.js` (IndexedDB), `midi.js` y un service worker (PWA).

### 2.5 Proxy web `deploy/pro/server.js` (Node, sin dependencias)

**Rutas**
- `/healthz`.
- `/api/v1/dj-agent/*`: proxy HTTP y WS hacia el agente.
  - Solo reenvía las cabeceras Authorization, Content-Type, Accept, Idempotency-Key y X-Correlation-Id.
  - Rate limit de 240/min (responde 429).
- `/api/openmusic/*` (Jamendo) y `/api/archive/*`.
- `/pro/*` redirige con 301.

**Respuestas**
- Archivos estáticos con fallback SPA.
- Rangos **HTTP 206** para audio (`karaoke/`, `catalogo/`).
- Cabeceras **COOP/COEP/CORP** en todas las respuestas.
- `config.js` se genera al arrancar. Publica la URL del stream y si hay agente; nunca publica la URL interna.

### 2.6 Login con el Command Center

`web/pro/commandcenter.js` usa estas rutas del Command Center:
- `POST {CC}/apps/auth/login?app=audit_sound`;
- `/apps/auth/me`;
- `/apps/auth/change-password`.

Requisitos:
- La base de la URL incluye `/api/v1`.
- El backend `auditbrain-backend` debe tener el origen de la consola en `CORS_ALLOW_ORIGINS`.
- El agente acepta la misma sesión.

### 2.7 Karaoke Engine (`karaoke/`, PR #87)

Son módulos ES puros, sin build:
- `engine/lyrics.js`: LRC, WebVTT y JSON.
- `engine/sync.js`: sincronía por frase, palabra y carácter.
- `engine/catalog.js`: barrera de derechos. `assertPlayable` rechaza los estados `pendiente` y `protegido`.
- `engine/player.js`, `engine/adapters.js`.
- `engine/pitch-worklet.js`: transposición sin cambiar el tempo.
- `ui/renderer.js` + `karaoke.css`: barrido en dos capas.

Componente `<audit-karaoke>` con Shadow DOM: `integracion/audit-karaoke.js` y el ejemplo `ejemplo-novena.html`. Hay una app de referencia en `karaoke/app/`.

### 2.8 Music Studio (`studio/`, PR #87)

- Funciona con Python 3 + numpy, y ffmpeg para el MP3.
- `synth/{dsp,instruments,score,render}.py`:
  - 10 instrumentos;
  - master a un LUFS objetivo;
  - WAV de 24 bits.
- Audio, letra y acordes salen de la **misma partitura**, así que la sincronía es exacta.
- `producir.sh <partitura> <id>` escribe en `catalogo/canciones/<id>/` y verifica con `verificar.py`.
- Obra piloto: `studio/scores/ya_viene_el_ninito.*`.

### 2.9 Catálogo (`catalogo/`)

- `catalogo.json` (versión 1) y su esquema `esquema.json`.
- Una canción: **ya-viene-el-ninito**.
  - 114 BPM, Re mayor.
  - Colección «Novena al Niño Jesús 2026».
  - Derechos «original-propio».
- `LICENCIAS_Y_PROCEDENCIA.md`: marco legal ecuatoriano (COESCCI).

---

## 3. Despliegue (Coolify / Hetzner)

### Compose de streaming (`deploy/docker-compose.yml`)

| Servicio | Imagen | Puerto | Notas |
|---|---|---|---|
| `icecast` | `deploy/icecast/Dockerfile` | 8000 | Interno |
| `engine` | `deploy/engine/Dockerfile` | 8787 | Interno; volumen `audit_music:/music:ro` |
| `dj-agent` | `services/dj-agent/Dockerfile` | 8790 | Interno; volumen `dj_agent_data:/data` |
| `web` | `deploy/web/Dockerfile` (nginx) | 80 | Público. Proxy de `/api/` → engine y de `/stream.mp3` → icecast |

### App PRO (`deploy/pro/Dockerfile`)

Se construye en dos etapas:
1. emsdk 6.0.13 compila el WASM.
2. `node:22-alpine` sirve `web/pro/`, el WASM, `karaoke/` y `catalogo/` con `server.js`.

### Notas de operación

- El compose usa «Connect to predefined network» y el host corto `dj-agent`.
- Hetzner debe estar en la tailnet para llegar a Qwen.
- **Desde una sesión de Claude, Coolify es de solo lectura.** Los cambios de configuración los hace el dueño.

### Orden de la fuente de música (`deploy/engine/entrypoint.sh`)

1. Subsonic.
2. `/music`.
3. Biblioteca CC incluida en la imagen.
4. Demo, solo si `AUDIT_SOUND_DEMO=1`.

---

## 4. Cómo compilar y probar

### Motor C++

Dependencias (apt): `cmake g++ pkg-config libmp3lame-dev libshout3-dev libav*-dev libswresample-dev libcurl4-openssl-dev libmicrohttpd-dev`.

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5 && cmake --build build -j
```

### WASM

```bash
emcmake cmake -S wasm -B wasm/build && cmake --build wasm/build --target audit_engine
```

### Consola v0.6

Después de editar `src/modules/*.js`, regenere `app.js`:

```bash
cd web/pro/v06 && mkdir -p dist && python3 scripts/build.py && rm -rf dist
```

### Agente

```bash
cd services/dj-agent && python3.12 -m venv .venv && .venv/bin/pip install -e ".[dev]" && .venv/bin/python -m pytest
```

### Pruebas JS

`node <archivo>.mjs`. Las de la v0.6 necesitan `PYTHON=python`.

### CI (`.github/workflows/ci.yml`)

Todos los jobs corren en **ubuntu-24.04**, fijado en el PR #85.

| Job | Qué prueba |
|---|---|
| `structure` | Licencias y estructura del repo |
| `build` | Selftests del motor C++ |
| `wasm` | Compila el WASM y corre `eq_motor_profesional_e2e` (H-01) |
| `frontend` | Command Center, proxy y búsqueda |
| `karaoke` | Unitarias y E2E del karaoke |
| `studio` | Reproducción byte a byte |
| `video` | Playwright 1.63.0: video, cues (H-02), onda, sesión, agente, login y voz |
| `agente` | `ruff` + `pytest` con el motor real; falla si alguna prueba se omite |
| `microfonos-e2e` | Motor real + icecast2: micrófono, efectos y S1 ×10 (H-23) |

**Fuera de la CI:**
- `e2e/*.mjs` (consola antigua);
- soaks (`scripts/soak_*`);
- `scripts/verificar_despliegue_agente.sh <url>`;
- evaluaciones de IA (`scripts/eval_*_llm.py`).

---

## 5. Historial de trabajo (Fase 0 y Fase 1 de la auditoría, diciembre 2026)

Se hizo una **auditoría de arquitectura (Fase 0)** y luego el **plan de remediación (Fase 1)**. La carpeta original de la auditoría (`auditoria_audit_sound/`, documentos 00–10) **se perdió** al cambiar de contenedor porque nunca estuvo en el repo. Este archivo reemplaza su resumen.

### PR fusionados

| PR | Qué hizo |
|---|---|
| #81 | PR-1: el agente entra en la CI (H-13) |
| #82 | H-23: el motor ignora SIGPIPE y no muere si Icecast se cae; S1 ×10 en la CI |
| #83 | PR-2: EQ del motor WASM (H-01). Corrige `d.eq.high` vs `hi` y añade protección NaN en `dj_set_eq` |
| #85 | CI fijada a ubuntu-24.04 (la imagen 26.04 tenía DNS caído) |
| #84 | PR-3: el cue «Automático» se conserva al recargar y avisa de los cues vencidos (H-02) |
| #87 | Music Studio + Karaoke Engine (otra sesión) |
| #88 | El Preview PRO sirve el karaoke y el catálogo, con rangos 206 (otra sesión) |

Antes de esto ya se habían fusionado los PR #76–#80: historial de decisiones, contador del deck, onda real en la v0.6 y otros.

### PR abiertos (borrador, sin fusionar)

**#86, H-25** (rama `claude/agente-propuestas-carrera`, CI 14/14 en verde)
- **Problema:** una sincronización vieja de `/proposals` borraba una propuesta nueva.
- **Arreglo:** contador `agentSyncSeq` en `05-agent-live.js`. Además expone el gancho `window.__ASAGENT`.
- **Prueba:** `agente_propuestas_carrera_e2e.mjs`. Sin el arreglo falla; con él pasa.
- **Pendiente:** fusionarlo cuando el dueño lo ordene, fuera de un evento.

**#89, diseño** (rama `feature/diseno-consola-estudio`): consola de estudio tipo Pro Tools con instrumentos físicos y micrófonos.
- **Conclusión del diseño:** la captura en el navegador tarda unos 100 ms por bloque más el salto por WebSocket, lo que no sirve para cantar con retorno. Web Audio tampoco da acceso a ASIO, Core Audio ni multicanal. Por eso la captura necesita **un programa nativo**; el motor actual no tiene capa de dispositivos.
- **Pregunta pendiente al dueño:** «¿Construyo la fase 1 (grabar una voz sobre la pista base, con monitoreo y exportación)?»

---

## 6. Hallazgos de la auditoría y su estado

| ID | Hallazgo | Estado |
|---|---|---|
| H-01 | La EQ del motor WASM silenciaba los agudos | **CORREGIDO** #83 |
| H-02 | El cue «Automático» se perdía al recargar | **CORREGIDO** #84 |
| H-03 | El audio de los videoclips no llega al stream | **PENDIENTE.** El dueño eligió la «opción completa»; en el local suena el audio del computador del DJ. Falta elegir el enfoque (ver §7) |
| H-04 | Loop y keylock en modo «nav» | PENDIENTE (PR-4). Decisión del dueño: hacerlos funcionar o desactivarlos |
| H-05 | VU, jog y pre-escucha son decorativos | P2 |
| H-06 | Faltan pruebas con hardware real (teléfonos, micrófonos, 2 pantallas) | Pendiente |
| H-07 | IA real sin verificar. En producción Qwen y DeepSeek aparecen configurados pero con `last_outcome` null | Pendiente |
| H-09 | Sin SHA del build (`/health` dice versión 0.1.0) | Pendiente |
| H-10 | Un PDF grande no muestra progreso ni tiene límite | Pendiente |
| H-11 | Imagen de la CI | Resuelto con #85 |
| H-12 | Documentación desactualizada (p. ej. `web/pro/v06/docs/PENDIENTES_Y_RIESGOS.md`) | Pendiente |
| H-13 | El agente no estaba en la CI | **CORREGIDO** #81 |
| H-14 | Cada merge reinicia el stream | El dueño debe configurar las «watch paths» en Coolify; los documentos de PR-6 están pendientes |
| H-15 | Pruebas transversales X-01…X-10 | Pendiente (PR-9) |
| H-16 / H-17 | Loudness y tempo | P2 |
| H-18 | Umbral del soak | P2 |
| H-19 / H-20 | Cues del lado del servidor; calidad del video | P2 |
| H-21 | Pruebas de EQ y SYNC | P2 |
| H-22 | Fuentes de música reales | Bloqueado por el entorno |
| H-23 | El motor moría por SIGPIPE | **CORREGIDO** #82 |
| H-24 | Se pierde un clic durante un re-render de la consola | P2 |
| H-25 | Una sincronización vieja borraba una propuesta nueva | Arreglo en #86, sin fusionar |

### Riesgos de seguridad anotados

- La credencial de la Control API es compartida: `DJ_AGENT_ENGINE_USER/PASS` toman los valores de `AUDIT_SOUND_API_USER/PASS`.
- Puede que `DJ_AGENT_DEV_TOKENS` esté puesta en producción. No verificado.
- La rotación de la clave de DeepSeek (ya expuesta) no está verificada. **No usar esa clave.**
- Icecast envía `ACAO *`. Aceptado.
- `/admin` de Icecast no está expuesto en el dominio público. Verificado.

---

## 7. Decisiones pendientes del dueño

1. **H-03, enfoque para llevar el audio de los videoclips al stream.** Hay tres opciones:
   1. Enviar el audio del clip en vivo por el canal de voz/micrófono. Es la recomendada; necesita estéreo y toma unos 3–4 días.
   2. Subir el archivo al servidor y que el motor lo reproduzca.
   3. Retransmitir todo el máster del navegador al stream.
2. **PR-4 (H-04):** hacer funcionar loop y keylock en modo «nav», o desactivarlos.
3. **Fusionar el PR #86**, fuera de un evento en vivo.
4. **PR #89:** decidir si se construye la fase 1 de la consola de estudio (programa nativo).
5. **Acciones del dueño en Coolify:**
   - «watch paths» para que los cambios en docs o en el karaoke no reinicien el stream;
   - `SOURCE_COMMIT` para el SHA del build;
   - revisar `DJ_AGENT_DEV_TOKENS`.
6. **Rotar la clave de DeepSeek** y verificar la IA real (H-07).

### Pendientes documentados en el repo

- Hoja de ruta (`README.md`):
  - falta M1 en dispositivo real (pantalla bloqueada en iOS y Android);
  - faltan M6 (handoff) y M7 (MVP).
- Fase 7 (`docs/dj-agent/17_`): faltan teléfonos físicos y un soak de 4 h continuas. Hay un log parcial en `evidencias/`.
- Micrófonos: los 4 canales se suman en una sola voz y no hay limitador. En modo WASM la música local no se atenúa.
- Karaoke, fase 2: micrófono, grabación con consentimiento, dúos, puntuación de afinación y pruebas en dispositivos reales.
- Studio, bloqueantes:
  - D-1: no hay motor de canto con licencia;
  - D-2: falta la transcripción autorizada de la melodía.

---

## 8. Reglas de trabajo (obligatorias)

- **Idioma:** responder siempre en **español**. El dueño no es técnico, así que hay que explicar con claridad.
- **Ramas y merges:**
  - Nunca hacer push a `main`. Trabajar con una rama por tarea y un PR en borrador.
  - **Fusionar solo con orden expresa del dueño** y fuera de los eventos en vivo, porque el merge reinicia el stream.
- **Producción:** no cambiar Coolify, Hetzner, Icecast, el Command Center ni ningún servicio de producción. No contratar servicios ni aumentar el consumo de infraestructura.
- **Secretos:** no mostrarlos, guardarlos ni pedirlos por chat. No usar la clave de DeepSeek que quedó expuesta.
- **Pruebas:**
  - No reemplazar funcionalidades reales por simulaciones.
  - No usar mocks como evidencia de integración real.
  - Antes de decir «listo», verificar con pruebas reales y reportar la evidencia.
- **Diseño:** no modificar la identidad visual aprobada de la consola.
- **Informe final de cada tarea** con estas secciones:
  - RESUMEN DEL CAMBIO
  - ENLACE PARA PROBAR MI CAMBIO
  - ESTADO DE LAS PRUEBAS
  - CÓMO PROBARLO
  - PENDIENTES

  **Nunca inventar URLs ni resultados.**
- **GitHub:**
  - Solo `gh api` REST. `gh pr`, `gh issue` y similares fallan porque GraphQL está bloqueado.
  - CI: `gh api repos/jcalupinia/audit-sound/commits/{sha}/check-runs`.
- **Commits:** sin identificadores de modelo en el texto.

---

## 9. Sesiones de Claude relacionadas

- **«Auditoría de arquitectura AUDIT SOUND»:** auditoría Fase 0 y 1, PR #81–#86 y este documento.
- **«Auditoría de arquitectura AUDIT SOUND, fase 1»** (8–15 dic): Karaoke, Studio, catálogo y los PR #87–#89.
  - El dueño pidió probar la canción, el link de la app y si tenemos home studio.
  - Luego pidió diseñar una consola tipo Pro Tools para conectar instrumentos físicos. De ahí sale el PR #89, que sigue en espera de decisión.
