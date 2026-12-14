# Audit Sound · Karaoke Engine

Motor de karaoke universal: reproduce pistas autorizadas y sincroniza su letra.
No es «el karaoke de la novena»; es un motor que la novena usa como cliente, y
que sirve igual para cualquier otro repertorio y género.

**Sin dependencias.** JavaScript estándar (módulos ES), sin empaquetador, sin
biblioteca, sin paso de compilación. Se sirve tal cual.

---

## 1 · Por qué está separado del resto de Audit Sound

El encargo pide no duplicar lo que ya existe y no alterar las funciones
actuales. Este motor vive en `karaoke/`, como hermano de `engine/` y de `web/`,
y **no toca nada de lo anterior**:

| Qué se reutiliza de Audit Sound | Cómo |
|---|---|
| Convención de pruebas `*_test.mjs` sin dependencias | Las cuatro suites de `karaoke/tests/` la siguen |
| Estructura de trabajos de la CI | Se añaden dos trabajos nuevos, no se modifican los existentes |
| `engine/voice/voice_mixer.hpp` (mezclador de micrófono, talkover) | Reservado para el micrófono de karaoke del servidor (fase 2) |
| `web/pro/v06/src/modules/07b-microfonos.js` | Reservado para el micrófono de navegador (fase 2) |
| `web/pro/v06/src/modules/07c-pantalla2.js` (ventana en segunda pantalla) | Reservado para la pantalla externa de letra (fase 2) |
| `web/pro/audio_bridge.js`, `ring.js`, `mixer_worklet.js` | Patrón de puente Web Audio; el motor usa su propio adaptador, más simple |
| `catalogo/` y `karaoke/engine/catalog.js` | Contrato de datos nuevo; no sustituye a `engine/catalog/subsonic.*` |

**Qué NO se ha tocado:** `engine/`, `wasm/`, `web/pro/`, `tools/`, `deploy/`,
`agente/`. Comprobado: los 7 binarios de prueba de C++ y las 7 suites de
frontend que ejecuta la CI siguen pasando (ver el apartado 7).

---

## 2 · Arquitectura

```
                        ┌──────────────────────────────┐
                        │   CATÁLOGO MUSICAL           │
                        │   catalogo/catalogo.json     │
                        │   metadatos · archivos ·     │
                        │   acordes · DERECHOS         │
                        └──────────────┬───────────────┘
                                       │ contrato de datos
   ┌───────────────────────┐           ▼           ┌────────────────────────┐
   │  MUSIC STUDIO         │   ┌───────────────┐   │  APLICACIONES CLIENTE  │
   │  studio/              │──▶│ KARAOKE       │◀──│  karaoke/app/ (ref.)   │
   │  produce y prepara    │   │ ENGINE        │   │  <audit-karaoke>       │
   │  los materiales       │   │ karaoke/      │   │  novena 2026           │
   └───────────────────────┘   └───────────────┘   └────────────────────────┘
        audio · letra              reproduce             consumen el motor
        acordes · partitura        y sincroniza          por sus interfaces
```

Los dos módulos **no se conocen entre sí**. El estudio escribe en el catálogo;
el motor lee del catálogo. Se puede sustituir cualquiera de los dos sin tocar
el otro.

### Capas del motor

| Capa | Archivo | Qué hace | Toca el DOM | Toca el audio |
|---|---|---|---|---|
| Letras | `engine/lyrics.js` | LRC / WebVTT / JSON → modelo interno | No | No |
| Sincronización | `engine/sync.js` | «en el segundo *t*, qué se muestra» | No | No |
| Contrato y catálogo | `engine/catalog.js` | Valida y **bloquea por derechos** | No | No |
| Transporte | `engine/player.js` | Reproducción, saltos, repetición, lista | No | Por adaptador |
| Adaptadores | `engine/adapters.js` | `ClockAudio`, `ElementAudio`, `GraphAudio` | No | Sí |
| Transpositor | `engine/pitch-worklet.js` | Cambia el tono sin alterar el tempo | No | Sí (worklet) |
| Vista | `ui/renderer.js` | Pinta la letra y la barra de progreso | **Sí** | No |
| Estilo | `ui/karaoke.css` | Capas del barrido y estados | — | — |
| Integración | `integracion/audit-karaoke.js` | Elemento `<audit-karaoke>` | Shadow DOM | — |

Las cuatro primeras capas son **puras**: se ejecutan en Node y por eso se pueden
probar sin navegador. Es lo que permite tener 220 aserciones de unidad.

### Dos decisiones que conviene conocer

**La sincronización no se estima.** El estudio renderiza el audio *a partir de*
la partitura, así que el segundo en que suena la nota de «Ya» es, por
definición, el segundo que lleva la palabra «Ya» en el archivo de letra. No hay
detección de onsets ni alineamiento forzado: ambas salidas vienen de la misma
fuente. La precisión no depende de un algoritmo.

**El barrido progresivo se pinta en dos capas.** Cada frase se dibuja dos veces,
una sobre otra: debajo el texto en reposo, encima el mismo texto en color de
resalte, recortado por la derecha. Mover ese recorte de 0 a 100 % produce un
relleno continuo de izquierda a derecha —no un salto palabra a palabra— y sólo
cambia una propiedad por fotograma.

---

## 3 · Uso

### A · El elemento `<audit-karaoke>` (lo más sencillo)

```html
<script type="module" src="karaoke/integracion/audit-karaoke.js"></script>

<audit-karaoke
    catalogo="/catalogo/catalogo.json"
    cancion="ya-viene-el-ninito"
    acordes></audit-karaoke>
```

Usa Shadow DOM: **no inyecta nada en el DOM de la página anfitriona ni añade
hojas de estilo a su `<head>`**, y la página no le filtra estilos. Comprobado en
`tests/componente_e2e.mjs`.

Atributos: `catalogo`, `cancion`, `acordes`, `compacto`, `tema`.
Eventos (burbujean): `as-listo`, `as-frase`, `as-estado`, `as-fin`, `as-error`.
API: `cargarCancion(id)`, `play()`, `pause()`, `seek(s)`, `fraseSiguiente()`,
`fraseAnterior()`, `transponer(n)`, y `el.player` para integraciones avanzadas.

### B · El motor directamente

```js
import { parseLyrics }     from './karaoke/engine/lyrics.js';
import { KaraokePlayer }   from './karaoke/engine/player.js';
import { GraphAudio }      from './karaoke/engine/adapters.js';
import { Catalogo }        from './karaoke/engine/catalog.js';
import { KaraokeRenderer } from './karaoke/ui/renderer.js';

const catalogo = new Catalogo(await (await fetch('/catalogo/catalogo.json')).json(),
                              { baseUrl: '/catalogo' });
const cancion  = catalogo.porId('ya-viene-el-ninito');
const timeline = parseLyrics(await (await fetch(cancion.letras.json)).json());

const player = new KaraokePlayer(new GraphAudio());
const vista  = new KaraokeRenderer(document.querySelector('#letra'));

await player.load(cancion, timeline);   // lanza si los derechos no están resueltos
vista.montar(timeline);
player.on('state', (s) => vista.render(s));
await player.play();                    // desde un gesto del usuario
```

### C · Sólo la sincronización, con tu propio reproductor

```js
import { parseLyrics } from './karaoke/engine/lyrics.js';
import { LyricsSync }  from './karaoke/engine/sync.js';

const sync = new LyricsSync(parseLyrics(textoLrc), { duration: miAudio.duration });
const s = sync.stateAt(miAudio.currentTime);
// s.line, s.wordIndex, s.charProgress, s.nextLine, s.pending, s.countdown …
```

El motor no impone cómo reproduces ni cómo pintas.

---

## 4 · Funcionalidades

### Implementadas y probadas

| § | Función | Dónde | Comprobado en |
|---|---|---|---|
| 4.1 | Reproducir y pausar | `player.js` | unidad + navegador |
| 4.2 | Letra por frase y por palabra | `lyrics.js`, `sync.js` | unidad + navegador |
| 4.3 | Resaltado progresivo izquierda→derecha | `sync.js`, `renderer.js` | navegador (0→99 %) |
| 4.4 | Desplazamiento automático | `renderer.js` | navegador |
| 4.5 | Frase anterior y siguiente visibles | `renderer.js` | navegador |
| 4.6 | Barra de progreso interactiva, con marcas por frase | `renderer.js` | navegador |
| 4.7 | Repetir: canción, frase, lista | `player.js` | unidad |
| 4.8 | Volumen | `player.js` | unidad + navegador |
| 4.9 | Velocidad (conservando el tono) | `adapters.js` | unidad + navegador |
| 4.10 | **Transposición sin alterar el tempo** | `pitch-worklet.js` | navegador: `independent=true` |
| 4.11 | LRC, WebVTT y JSON (y conversión entre ellos) | `lyrics.js` | 61 aserciones |
| 4.12 | Listas y catálogo musical | `player.js`, `catalog.js` | unidad |
| 4.13 | Acordes y cifrado opcionales | `renderer.js` | navegador |
| 4.14 | Interfaz para móvil, ordenador y televisor | `karaoke.css` | navegador: iPhone 13, Pixel 7 |

Sobre la transposición: con `GraphAudio` el tono cambia **sin tocar el tempo**,
mediante un worklet de línea de retardo con cruce de ganancia; está verificado
funcionando en Chromium. Con `ElementAudio` (sin Web Audio) sólo cabe transponer
por velocidad, y entonces **el motor lo declara**: `applyTranspose()` devuelve
`{ semitones, independent:false }` y la interfaz avisa al usuario en lugar de
fingir que no pasa nada.

### Arquitecturadas, no implementadas (fase 2)

No bloquean el MVP. Para cada una ya existe la pieza reutilizable:

| Función | Qué reutilizar | Falta |
|---|---|---|
| Micrófono y monitoreo de voz | `web/pro/v06/src/modules/07b-microfonos.js` | Conectarlo al grafo del karaoke |
| Mezcla pista + micrófono | `engine/voice/voice_mixer.hpp` (servidor), nodo de ganancia (navegador) | Controles de mezcla |
| Grabar la interpretación | `MediaRecorder` sobre el grafo | **Consentimiento explícito del usuario**, obligatorio |
| Dúos y perfiles de cantante | Contrato de datos (campo nuevo) | Modelo de usuarios |
| Evaluación de afinación | Autocorrelación, ya usada en `studio/tests` | Interfaz y criterio de puntuación |
| Pantalla externa de letra | `web/pro/v06/src/modules/07c-pantalla2.js` | `KaraokeRenderer` en la ventana secundaria |
| Control remoto desde otro dispositivo | API de control de `engine/api/control_api.*` | Canal y emparejamiento |

---

## 5 · Derechos: una barrera, no una advertencia

`engine/catalog.js` no se limita a documentar los derechos: los **hace cumplir**.

```js
await player.load(cancionProtegida, timeline);
// Error: Cancion "x" con derechos en estado "protegido": el motor no
// reproduce material cuyo estado de derechos no esté resuelto.
```

Estados reproducibles: `dominio-publico`, `original-propio`, `licencia-abierta`
(con atribución obligatoria), `autorizado`. Los demás se rechazan, y
`Catalogo.reproducibles` ni siquiera los lista. Ver
`catalogo/LICENCIAS_Y_PROCEDENCIA.md`.

---

## 6 · Pruebas

```bash
node karaoke/tests/lyrics_test.mjs        # 61 aserciones · parsers y conversión
node karaoke/tests/sync_test.mjs          # 56 · precisión de sincronización
node karaoke/tests/catalog_test.mjs       # 53 · contrato y barrera de derechos
node karaoke/tests/player_test.mjs        # 50 · transporte
node karaoke/tests/karaoke_e2e.mjs        # 35 · Chromium real (reproductor)
node karaoke/tests/componente_e2e.mjs     # 28 · Chromium real (componente)
```

Las dos últimas necesitan Playwright y el piloto ya producido.

Las seis corren en la CI, en el trabajo `karaoke` de `.github/workflows/ci.yml`
(y las del estudio en el trabajo `studio`, que además comprueba que el audio
publicado se reproduce byte a byte desde la partitura).

### Pruebas pendientes en dispositivo físico

**No están hechas y no se pueden hacer aquí.** La emulación de Chromium cubre
maquetación, desbordamiento y área táctil; no cubre lo siguiente:

- [ ] iPhone con Safari real: `AudioWorklet` y la transposición sin cambio de tempo.
- [ ] iPhone: reproducción con la pantalla bloqueada y en segundo plano.
- [ ] Android con Chrome real: latencia audio↔letra en un teléfono lento.
- [ ] Altavoz de teléfono: el balance de graves se oye muy distinto que en monitores.
- [ ] Televisor con mando: navegación por foco (implementada por teclado y
      probada así; el mando real no).
- [ ] Red móvil lenta: comportamiento del salto diferido con el MP3 sin descargar.
- [ ] Varias horas seguidas: fugas de memoria al encadenar muchas canciones.

---

## 7 · Comprobación de no regresión

Ejecutado el 14 de diciembre de 2026 sobre esta rama:

| Suite | Resultado |
|---|---|
| `engine_selftest`, `selector_test`, `control_api_test`, `playback_recovery_test`, `mix_points_test`, `voice_test`, `fx_test` | 7 de 7 pasan |
| `commandcenter_test`, `commandcenter_changepw_test`, `search_test`, `proxy_test`, `agent_proxy_test`, `stream_url_test`, `setai_test` | 7 de 7 pasan |
| Compilación del motor C++ | Correcta |

Este trabajo no modifica ningún archivo de `engine/`, `wasm/`, `web/`, `tools/`,
`deploy/` ni `agente/`.
