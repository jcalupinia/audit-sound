# Audit Sound Studio Console — diseño

Consola de grabación, mezcla y masterización con instrumentos, micrófonos e
interfaz de audio **físicos**. Lo que en el mundo profesional hacen Pro Tools,
Reaper o Logic, hecho a la medida de Audit Sound y reutilizando su motor.

Este documento es el **diseño**, no la implementación. Dice qué construir, en
qué orden, con qué piezas que ya existen, y qué no va a poder hacerse.

Estado: propuesta para aprobación · 15 de diciembre de 2026

---

## 1 · La decisión que lo condiciona todo

**El navegador no sirve para la captura.** Hay que construir un programa nativo.

No es una opinión: está medido en el propio código de Audit Sound. Así captura
hoy el micrófono la consola PRO (`web/pro/v06/src/modules/07b-microfonos.js`):

```js
if (MIC.pendLen < ctx.sampleRate / 10) return;   // bloques de ~100 ms
```

Cien milisegundos de bloque, más el trayecto por WebSocket hasta el motor. Para
hablar encima de la música —que es para lo que se hizo— está perfecto. Para que
alguien cante con auriculares, es inservible: a partir de unos 10 ms de retardo
el cantante se oye a sí mismo con eco y desafina. Pro Tools con una interfaz
decente trabaja entre 2 y 6 ms de ida y vuelta.

Y hay tres límites más del navegador que no se arreglan con mejor código:

| Límite | Consecuencia |
|---|---|
| Web Audio entrega el dispositivo de entrada **predeterminado**, normalmente en estéreo | Una interfaz de 8 entradas se ve como 2. No se puede grabar una batería ni una banda |
| No hay acceso a driver en modo exclusivo (nada de ASIO en Windows, ni del HAL de Core Audio) | La latencia la decide el sistema, no el programa |
| `getUserMedia` aplica cancelación de eco y control de ganancia | Procesado pensado para videollamadas; destroza una toma musical. Se puede desactivar, pero la cadena de captura sigue sin ser profesional |

Conviene decirlo sin rodeos porque cambia el presupuesto: **esto no es una
pantalla más de la consola web.** Es un programa que se instala.

### Lo que sí aprovecha la arquitectura actual

La buena noticia es que Audit Sound ya tiene exactamente la forma que conviene:
**motor en C++ sin interfaz + consola web que lo gobierna por una API de
control.** Un estudio con esa misma forma no es un cambio de rumbo, es la
continuación natural.

```
┌──────────────────────────────────────────────────────────────┐
│  CONSOLA (interfaz)                                          │
│  HTML/JS en una ventana nativa (Tauri o WebView del sistema)  │
│  Lo que ya sabemos hacer: la consola PRO v0.6 es esto         │
└───────────────────────────┬──────────────────────────────────┘
                            │ API de control local (IPC/HTTP)
┌───────────────────────────▼──────────────────────────────────┐
│  NÚCLEO DE AUDIO (C++, tiempo real)                          │
│  Captura y monitoreo · mezcla · inserciones · grabación      │
│  Reutiliza engine/fx, engine/voice, engine/biquad.hpp…       │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  DRIVER DE LA INTERFAZ FÍSICA                                │
│  ASIO (Windows) · Core Audio (macOS) · ALSA/JACK (Linux)     │
│  ESTO NO EXISTE HOY EN AUDIT SOUND. Es lo primero a construir│
└──────────────────────────────────────────────────────────────┘
```

---

## 2 · Qué hay hoy, verificado en el código

Auditado en `main` (`f599a6b`), 7 939 líneas de C++ en `engine/`:

| Pieza | Archivo | Sirve para el estudio |
|---|---|---|
| Rack de efectos: eco, delay, reverb, filtro, flanger, phaser, bitcrush | `engine/fx/fx_rack.hpp` | **Sí, casi tal cual.** Ya tiene destinos A/B/Master; hay que generalizarlo a inserción por pista |
| Mezclador de voz con talkover y ducking | `engine/voice/voice_mixer.hpp` | **Sí**, el remuestreo y el anillo. El ducking sobra en un estudio |
| Filtros biquad | `engine/biquad.hpp` | **Sí**, base del ecualizador de canal |
| Abstracción de salida | `engine/sinks/iaudiosink.hpp` | **Sí**, el patrón. Falta el simétrico de entrada |
| Codificación MP3 | `engine/sinks/mp3_encoder.hpp` | **Sí**, para exportar |
| Análisis de tempo y tonalidad | `engine/analyze_qm.hpp`, `beat_utils.hpp` | **Sí**, para el metrónomo y la rejilla |
| API de control con Bearer y límite de peticiones | `engine/api/control_api.*` | **Sí**, el patrón de gobierno |
| Síntesis e instrumentos | `studio/synth/` | **Sí**, como instrumentos virtuales internos |
| Consola web v0.6, puente Web Audio, worklets | `web/pro/` | **Sí**, para la interfaz |

**Lo que no existe, y es lo caro:**

- **Entrada de audio desde un dispositivo. Ninguna.** No hay ASIO, Core Audio,
  ALSA, JACK ni PortAudio en todo el repositorio. El motor nunca ha capturado.
- **Multicanal.** Todo es estéreo de punta a punta.
- **Línea de tiempo, tomas, clips, edición.** No hay nada.
- **Automatización.** No hay.
- **Alojamiento de plugins (VST3/AU).** No hay.
- **Grabación a disco.** No hay escritura de audio capturado.

---

## 3 · Arquitectura del núcleo

### Hilos

Tres, y la frontera entre ellos es la regla más importante del programa:

| Hilo | Qué hace | Prohibido |
|---|---|---|
| **Audio** (lo llama el driver) | Captura, monitoreo, mezcla, efectos, mide | Reservar memoria, tomar un cerrojo, tocar disco, lanzar excepciones |
| **Disco** | Escribe las tomas, precarga la reproducción | Bloquear al hilo de audio |
| **Interfaz** | Dibuja, atiende al usuario, guarda la sesión | Hablarle al hilo de audio salvo por cola sin cerrojos |

Todo lo que cruza esa frontera va por **colas de un productor y un consumidor,
sin cerrojos**, y por **parámetros atómicos con suavizado** —exactamente el
patrón que `engine/voice/voice_mixer.hpp` ya usa con su anillo y sus
`std::atomic`. Un `malloc` en el hilo de audio es un chasquido en la grabación;
un cerrojo es un corte.

### Grafo de señal

```
ENTRADA FÍSICA                      REPRODUCCIÓN
  canal 1..N                          pistas grabadas
     │                                     │
     ▼                                     ▼
 ┌─────────────────────────────────────────────────┐
 │  PISTA                                          │
 │  trim → inversión de fase → compuerta → EQ →    │
 │  inserciones (hasta 8) → fader → paneo          │
 └───────┬──────────────────────────┬──────────────┘
         │ directo                  │ envíos (pre/post)
         ▼                          ▼
 ┌──────────────┐            ┌──────────────┐
 │ BUS / GRUPO  │            │ BUS DE EFECTO│
 │ inserciones  │            │ reverb, delay│
 └───────┬──────┘            └──────┬───────┘
         └───────────┬──────────────┘
                     ▼
         ┌────────────────────────────┐
         │  MÁSTER                    │
         │  EQ → compresor → limitador│
         │  → medición LUFS/pico real │
         └─────┬──────────────┬───────┘
               ▼              ▼
         SALIDA FÍSICA    EXPORTACIÓN
         (monitores)      (WAV/MP3)
```

### Monitoreo: el punto delicado

Tres modos, y el usuario debe poder elegir, porque cada uno sirve para algo:

1. **Directo por hardware.** La interfaz mezcla la entrada con la reproducción
   por su cuenta. Latencia cero real. Pero no se oyen los efectos.
2. **Por software.** La señal entra al grafo y vuelve con efectos. Es lo
   deseable, y depende por completo del tamaño de búfer de la interfaz.
3. **Híbrido.** Directo para el cantante, por software para quien mezcla.

**Compensación de retardo**: cada inserción declara su latencia; el núcleo
retrasa las demás rutas para que todo quede alineado en la mezcla, y **excluye
de la ruta de monitoreo** las inserciones que introducen retardo, que es lo que
hace Pro Tools con su modo de baja latencia.

---

## 4 · Modelo de datos de una sesión

Formato abierto y legible, como el resto del proyecto. Audio aparte, en WAV; la
sesión es un JSON que lo referencia. Nada de formatos binarios propietarios: si
el programa muere, la música sigue siendo recuperable.

```
mi-sesion/
├── sesion.json              la sesión: pistas, buses, automatización
├── audio/
│   ├── voz-01_t001.wav      una toma, un archivo (WAV/BWF 24 o 32 bits)
│   └── guitarra-02_t001.wav
└── respaldos/
    └── sesion-2026-12-15T10-22.json
```

```json
{
  "version": 1,
  "nombre": "Ya viene el Niñito — voz",
  "tempoBpm": 114, "compas": "6/8", "tonalidad": "Re mayor",
  "frecuenciaMuestreo": 48000, "bits": 24,
  "pistas": [{
    "id": "voz-01", "nombre": "Voz guía", "tipo": "audio",
    "entrada": { "dispositivo": "Scarlett 2i2", "canales": [1] },
    "monitoreo": "software",
    "clips": [{ "archivo": "audio/voz-01_t001.wav", "inicio": 0.0,
                "entrada": 0.0, "duracion": 54.579, "ganancia": 0.0 }],
    "cadena": {
      "trim": 0.0, "fase": false,
      "compuerta": { "umbralDb": -45, "activa": false },
      "eq": [{ "tipo": "pasa-altos", "frecuencia": 80 },
             { "tipo": "campana", "frecuencia": 3200, "ganancia": 2.5, "q": 0.8 }],
      "inserciones": [{ "tipo": "compresor", "ratio": 3, "umbralDb": -18 }],
      "envios": [{ "bus": "reverb-sala", "nivelDb": -14, "pre": false }],
      "fader": -3.0, "pan": 0.0, "mute": false, "solo": false
    },
    "automatizacion": { "fader": [[0.0, -3.0], [31.2, -1.0]] }
  }],
  "buses": [{ "id": "reverb-sala", "tipo": "efecto",
              "inserciones": [{ "tipo": "reverb", "tamano": 0.6 }] }],
  "master": {
    "eq": [], "compresor": { "ratio": 2, "umbralDb": -12 },
    "limitador": { "techoDb": -1.0 }, "objetivoLufs": -14.0
  },
  "derechos": { "estado": "original-propio" }
}
```

Dos decisiones deliberadas:

- **Una toma, un archivo.** Nada de un gran archivo por pista. Si se corta la
  luz en mitad de una grabación, se pierde esa toma, no la sesión.
- **El bloque `derechos` es el mismo del catálogo** (`catalogo/esquema.json`).
  Lo que salga del estudio entra en el catálogo sin traducción, y el Karaoke
  Engine lo sigue rechazando si los derechos no están resueltos.

---

## 5 · La consola: qué ve el usuario

Dos vistas, como todos los programas del ramo, porque son dos trabajos distintos:

**Vista de grabación** — la línea de tiempo.

```
┌────────────────────────────────────────────────────────────────┐
│ ⏮ ⏯ ⏺ ⏭   00:00:31.88   ♩114  6/8  Re   [metrónomo] [bucle]  │
├──────────────┬─────────────────────────────────────────────────┤
│ Voz guía   ⏺ │  ░░░▓▓▓███▓▓░░░░░▓▓▓███▓▓▓░░░░                 │
│ ent 1  🎧 sw │                                                 │
├──────────────┼─────────────────────────────────────────────────┤
│ Guitarra   ⏺ │  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓                 │
│ ent 2  🎧 hw │                                                 │
├──────────────┼─────────────────────────────────────────────────┤
│ Pista base   │  ███████████████████████████████                 │
│ (del Studio) │                                                 │
└──────────────┴─────────────────────────────────────────────────┘
```

**Vista de mezcla** — la consola.

```
  Voz      Guitarra   Base     Reverb        MÁSTER
 ┌─────┐  ┌─────┐  ┌─────┐  ┌─────┐       ┌─────┐
 │ EQ  │  │ EQ  │  │ EQ  │  │     │       │ EQ  │
 │ ▁▃▅ │  │ ▃▅▃ │  │ ▅▅▃ │  │     │       │ ▃▃▃ │
 ├─────┤  ├─────┤  ├─────┤  ├─────┤       ├─────┤
 │ins 1│  │ins 1│  │     │  │Rev  │       │Comp │
 │Comp │  │     │  │     │  │Sala │       ├─────┤
 ├─────┤  ├─────┤  ├─────┤  ├─────┤       │Limit│
 │env ▬│  │env ▬│  │env ▬│  │     │       ├─────┤
 ├─────┤  ├─────┤  ├─────┤  ├─────┤       │▐▌▐▌ │
 │▐▌▐▌ │  │▐▌▐▌ │  │▐▌▐▌ │  │▐▌▐▌ │       │-14.0│
 │  ▬  │  │  ▬  │  │  ▬  │  │  ▬  │       │ LUFS│
 │-3.0 │  │-7.5 │  │-12  │  │ -14 │       │  ▬  │
 │ M S │  │ M S │  │ M S │  │ M S │       └─────┘
 └─────┘  └─────┘  └─────┘  └─────┘
```

La medición es la parte que no se puede improvisar: **pico real** (sobremuestreado,
para detectar recortes que el pico de muestra no ve), **RMS** y **LUFS según
BS.1770 con puerta relativa**. El `lufs_aprox` que tiene hoy el estudio en Python
es orientativo y está declarado como tal; para masterizar hace falta el de verdad.

---

## 6 · Efectos

Dos familias, y conviene no mezclarlas.

**Propios, en C++.** Los siete de `engine/fx/fx_rack.hpp` ya existen y funcionan
—hay pruebas que lo verifican—. Hay que añadir los que un estudio no puede no
tener: **compresor** (con detección enlazada, como el de `studio/synth/render.py`),
**compuerta de ruido**, **ecualizador paramétrico** (sobre `engine/biquad.hpp`),
**de-esser** y **limitador de pico real**. Es trabajo conocido y verificable
offline, sin hardware.

**De terceros (VST3 / Audio Unit).** Aquí hay que ser honesto en dos frentes:

- *Técnico:* alojar plugins es un subsistema grande por sí solo —escaneo,
  aislamiento para que un plugin que se cuelga no se lleve el programa, interfaz
  gráfica del plugin, estado, compensación de retardo—. No es una tarde.
- *Legal:* Audit Sound es **GPL-3.0-or-later**. Steinberg licencia el SDK de VST3
  bajo GPLv3 además de su licencia propietaria, de modo que sobre el papel
  encaja; pero eso conviene que lo confirme un abogado antes de escribir una
  línea, no yo.

**Recomendación: dejarlo para una fase posterior.** Con los efectos propios se
puede grabar, mezclar y masterizar perfectamente. Los plugins son comodidad, no
requisito.

---

## 7 · Fases

Cada fase termina en algo que se puede usar, no en un hito interno. Los plazos
son de orden de magnitud, no compromisos: dependen de cuánto tiempo se le dedique.

### Fase 1 — Grabar una voz sobre una pista · **la que más urge**

Lo mínimo que sirve para algo: abrir la interfaz, oír la pista base, grabar una
voz encima con monitoreo, y exportar.

- Capa de dispositivo con **miniaudio** (una sola cabecera, permisiva, habla
  ASIO/WASAPI, Core Audio y ALSA/JACK). Enumerar dispositivos, abrir, medir la
  latencia real de ida y vuelta.
- Captura a disco en WAV de 24 bits, una toma por archivo.
- Monitoreo por software y directo por hardware.
- Reproducción sincronizada de la pista base, metrónomo.
- Interfaz mínima: armar, grabar, parar, escuchar.

**Por qué urge: esto resuelve el bloqueo D-1.** Hoy no hay voz guía en
«Ya viene el Niñito» porque no existe aquí ningún sistema de voz sintética
autorizado. Con un micrófono y alguien cantando, ese problema desaparece, y de
paso la voz es de verdad, que suena mejor que cualquier síntesis.

*Orden de magnitud: unas semanas.*

### Fase 2 — Mezclar

Varias pistas, EQ por canal, inserciones, envíos, buses, medición, solo y mute,
y la vista de consola.

*Orden de magnitud: un mes o algo más.*

### Fase 3 — Editar

Clips, cortar, mover, fundidos de entrada y salida, fundidos cruzados, deshacer,
grabación por capas y lista de tomas.

*Orden de magnitud: un mes o algo más. Es la fase con más interfaz y más riesgo.*

### Fase 4 — Masterizar y exportar

Cadena de máster, LUFS BS.1770 de verdad, pico real, exportación a WAV y MP3 con
metadatos, y **volcado directo al catálogo** con su bloque de derechos.

*Orden de magnitud: algunas semanas.*

### Fase 5 — Automatización, plugins, multipista a fondo

Lo que convierte la herramienta en un estudio completo. Solo tiene sentido si las
cuatro anteriores están asentadas y en uso.

---

## 8 · Riesgos

| Riesgo | Por qué importa | Qué hacer |
|---|---|---|
| **La latencia real no se sabe hasta probarla** | Es lo que decide si el programa sirve o no, y depende de la interfaz, del sistema y hasta del portátil | Medirla en la fase 1, con su equipo, antes de construir nada encima. Si no baja de 15 ms, hay que replantear el monitoreo |
| Un fallo en el hilo de audio arruina una toma | Una grabación perdida es trabajo perdido de una persona que vino a cantar | Prohibición estricta de reservar memoria y de cerrojos; escritura a disco con diario; respaldo de la sesión cada pocos minutos |
| Alcance desbocado | Un DAW es de los programas más grandes que existen | Fases cerradas; cada una útil por sí sola; no empezar la siguiente sin usar la anterior |
| Windows sin ASIO | El driver genérico de Windows no baja de unos 20 ms | Documentar que hace falta el driver del fabricante o ASIO4ALL |
| Lo nativo multiplica las pruebas | Tres sistemas, muchas interfaces, y la CI no tiene tarjeta de sonido | Núcleo probado offline con dispositivo nulo; lo que toca hardware, en su máquina y anotado como tal |

---

## 9 · Costes

**De programación:** el tiempo de las fases. No hay nada que comprar en licencias:
miniaudio es permisivo, los efectos son propios, y el formato de sesión es nuestro.

**De equipo**, que es lo que sí hay que comprar y no se programa:

| Qué | Para qué | Orden de precio |
|---|---|---|
| Interfaz de audio USB de 2 entradas | Conectar micrófono e instrumento | 120 – 250 USD |
| Micrófono de condensador con su cable | Grabar voz | 100 – 300 USD |
| Auriculares cerrados | Monitoreo sin que el micrófono capte la pista | 80 – 200 USD |
| Monitores (opcional al principio) | Mezclar bien | 200 – 500 USD |

Con interfaz, micrófono y auriculares —unos 300 a 700 USD— ya se puede hacer la
fase 1 completa. Los monitores pueden esperar.

**Lo que no puedo evaluar:** si su interfaz concreta alcanza latencias de
estudio. Eso se mide enchufándola.

---

## 10 · Lo que esto no va a ser

Por sinceridad, y para que nadie se lleve una decepción:

- **No es un clon de Pro Tools.** Pro Tools lleva treinta años y un equipo
  grande detrás. Esto será una consola que graba, mezcla y masteriza bien, con
  lo que este proyecto necesita.
- **No tendrá partitura ni edición MIDI avanzada** al principio. El estudio
  actual (`studio/synth/`) cubre la parte compositiva por código.
- **No tendrá corrección de afinación** tipo Melodyne. Es un campo entero.
- **No alojará plugins hasta la fase 5**, y solo si se resuelve lo legal.
- **No funcionará en el navegador.** Esa es la decisión del apartado 1.

---

## 11 · Qué hace falta para empezar

Una sola cosa, y es suya:

**Decidir si quiere la fase 1.** Grabar una voz sobre una pista, con monitoreo y
exportación. Es lo más pequeño que resuelve un problema real que tenemos hoy
abierto —la voz guía del karaoke— y es también la fase que mide el riesgo
principal, la latencia, antes de gastar nada en lo demás.

Si dice que sí, lo primero que entregaría es la medición de latencia con su
interfaz, porque de ese número depende el resto del diseño.
