# Dependencias externas que limitan la producción musical

Este documento responde a una instrucción explícita del encargo: *«Identifica
explícitamente cualquier dependencia externa que impida completar la producción
musical.»* Está escrito desde lo que se comprobó en este entorno, no desde lo
que sería deseable.

## Resumen

| # | Qué falta | Qué impide | Estado |
|---|---|---|---|
| D-1 | Motor de síntesis de canto con licencia | Voz guía cantada | **Bloqueante** |
| D-2 | Transcripción autorizada de la melodía de Bustamante Celi | Usar la melodía original del villancico | **Bloqueante** |
| D-3 | Motor de notación (MuseScore / LilyPond) | Partitura en PDF y MusicXML | Bloqueante, con rodeo parcial |
| D-4 | Proveedor de IA musical con términos verificados | Generación asistida de arreglos | No evaluable aquí |
| D-5 | Renderizador de bancos de sonido (soundfont / sampler) | Timbres grabados en lugar de sintetizados | Mitigado |
| D-6 | Dispositivos físicos | Pruebas en iPhone, Android y televisor reales | **Pendiente, no sustituible** |

---

## D-1 · Voz guía cantada — BLOQUEANTE

El encargo pide, en el §3.8, *«preparar pistas de voz guía cuando exista
tecnología autorizada»*, y en el §6.2 una *«versión con voz guía si existe un
sistema adecuado»*. Ambos están condicionados, y la condición **no se cumple**.

Para generar una voz cantada hacen falta tres cosas, y no hay ninguna:

1. **Un motor de síntesis de canto** (del tipo NNSVS, Sinsy, un vocoder neuronal
   entrenado para canto). No está instalado y no hay forma de instalarlo con las
   herramientas del entorno.
2. **Un banco de voz con licencia que permita este uso.** Los bancos de voz
   suelen llevar restricciones específicas sobre uso comercial, religioso o
   redistribución; no se puede dar por bueno ninguno sin leer sus términos.
3. **Letra fonetizada y alineada**, que sí tendríamos: la partitura ya asigna
   una sílaba a cada nota.

Qué **no** se ha hecho, deliberadamente:

- No se ha usado ninguna grabación comercial ni extracción de vídeo. El encargo
  lo prohíbe expresamente y la prohibición se ha respetado.
- No se ha dejado una pista de oscilador tarareando la melodía y etiquetada como
  «voz guía». Sonaría a sintetizador barato y se presentaría como algo que no
  es. `studio/synth/instruments.py::voz_guia()` **lanza `NotImplementedError`**
  y remite a este documento. Hay una prueba que lo verifica
  (`studio/tests/studio_test.py`), de modo que nadie puede sustituirla por un
  sucedáneo sin que falle la suite.

Lo que sí hay en su lugar: una **pista melódica de piano** que dobla la melodía
exactamente donde iría la voz. Para cantar sobre ella cumple la función de guía
(marca la altura y el ritmo de cada sílaba); lo que no hace es cantar.

**Para desbloquearlo** hace falta una decisión de la persona responsable:
contratar un servicio de síntesis de canto cuyos términos permitan este uso, o
grabar una voz humana. Lo segundo es, además, lo que daría mejor resultado.

---

## D-2 · Melodía original del villancico — BLOQUEANTE

El §6 pide *«utilizar una fuente legítima de su melodía original»*. La melodía
de Salvador Bustamante Celi **está en dominio público** (falleció en 1935; con el
plazo de vida más setenta años del COESCCI, la protección venció hace años), de
modo que el obstáculo **no es legal, es de acceso**:

- `imslp.org` y `hymnary.org` estaban fuera de la lista de hosts permitidos del
  entorno. Se añadieron, y los hosts pasaron a responder (HTTP 200).
- Pero las páginas quedan **tras un desafío anti-bot por JavaScript**
  (Bunny Shield en Hymnary). Sortearlo con un navegador automatizado se
  consideró fuera de lugar y **no se intentó**.
- `www.bethsnotesplus.com` no se añadió a la lista.

Consecuencia directa: **la melodía del piloto es original del proyecto**, no una
transcripción de la de Bustamante Celi. Está etiquetado así en todas partes
—catálogo, ficha del reproductor, cabecera de la partitura y documento de
procedencia— y la prueba E2E comprueba que la advertencia aparece en pantalla.

**Para desbloquearlo** basta con una de estas tres:

1. Descargar a mano la partitura de IMSLP y dejarla en
   `studio/scores/fuentes/`, con su referencia.
2. Transcribir la melodía desde una edición impresa legítima (un cancionero
   lojano, el archivo del Museo de la Música de Loja, el Colegio de Artes
   Salvador Bustamante Celi).
3. Encargar la transcripción a alguien con formación musical.

Hecho eso, producir la versión con la melodía original es **editar una tabla**:
las notas del piloto viven en listas legibles en
`studio/scores/ya_viene_el_ninito.py` (`ESTROFA_1A` y siguientes), y el resto
del arreglo, la mezcla, la letra sincronizada y el MP3 se regeneran con un solo
comando. El trabajo de ingeniería ya está hecho; falta el dato musical.

---

## D-3 · Partitura y PDF — bloqueante con rodeo parcial

El §6.5 pide *«partitura y acordes cuando estén legalmente disponibles»*.

- **Acordes: entregados.** `catalogo/canciones/<id>/<id>.acordes.json` lleva la
  progresión completa con compás, pulso y segundo, y el reproductor la muestra
  sobre la letra.
- **Partitura en PDF y MusicXML: no entregadas.** No hay MuseScore, LilyPond ni
  `music21` en el entorno, y no hay forma de instalarlos aquí.

El rodeo parcial: la partitura **existe como dato estructurado** (notas, alturas,
duraciones, sílabas y cifrado en `studio/scores/*.json`). Convertirla a MusicXML
es un escritor de unas doscientas líneas, no un problema abierto; se dejó fuera
porque sin un motor de notación no se podría comprobar que el XML resultante
abre bien en ningún programa, y entregar un archivo sin verificar iría contra la
instrucción de no dar por terminado lo que no se ha comprobado.

---

## D-4 · Proveedores de IA musical — no evaluables aquí

El §3 pide *«investigar proveedores de IA musical compatibles, verificando
previamente sus API, costos, disponibilidad y términos de uso»*.

**No se ha integrado ninguno, y la verificación previa no se ha podido hacer.**
La red del entorno es restringida: sólo responden los hosts de su lista, que no
incluye ningún proveedor de generación musical. No se puede verificar una API
cuyos términos no se pueden leer, y el encargo pide verificarlos *antes*.

Lo que sí consta, para que la decisión se tome con datos y no con impresiones:

- El entorno **sí** tiene credencial inyectada para `api.deepseek.com`, que es un
  modelo de lenguaje, no de música. No sirve para esto.
- La generación musical por IA plantea, además de coste y disponibilidad, una
  cuestión que afecta de lleno a este proyecto: **a quién pertenece la salida y
  con qué licencia**. Varios servicios se reservan derechos sobre lo generado o
  restringen el uso comercial. Para una obra que debe poder usarse y
  redistribuirse con licencia abierta, eso puede ser incompatible.

Decisión tomada aquí: el estudio **no depende de ningún proveedor externo**. La
música se sintetiza desde la partitura con código propio y determinista, de modo
que su procedencia es verificable y su licencia es la que el proyecto decida.
Añadir un proveedor de IA como opción es posible más adelante; no es un
requisito para que esto funcione.

---

## D-5 · Bancos de sonido — mitigado

No hay sampler, soundfont ni biblioteca de instrumentos grabados (`timidity`,
`fluidsynth` y similares no están instalados).

Mitigación aplicada: los instrumentos se sintetizan con técnicas que reproducen
la **física** del instrumento en lugar de imitar su espectro de oídas:

- guitarra y cuerdas pulsadas por **Karplus-Strong** (modelo de cuerda);
- piano por **síntesis aditiva con inarmonicidad** (el parcial *n* cae en
  `n·f·√(1+B·n²)`, que es lo que distingue un piano de un órgano);
- campanas con **parciales inarmónicos** de campana afinada;
- percusión por ruido conformado y barrido de altura.

El resultado es honesto: suena a producción sintetizada bien hecha, no a
grabación acústica. Para el piloto es suficiente. Para una publicación formal,
lo que mejoraría el resultado no es un banco de sonido sino **grabar
instrumentos reales**, que además encaja con la identidad ecuatoriana que pide
el §6.

---

## D-6 · Dispositivos físicos — PENDIENTE, no sustituible

Esto no es una limitación del entorno que se pueda rodear: es que **no hay
dispositivos**. Las pruebas automatizadas se ejecutan en un Chromium real con
emulación de iPhone 13 y Pixel 7, lo que cubre maquetación, ausencia de
desbordamiento y área táctil, pero **no** cubre:

- Reproducción con la pantalla bloqueada y en segundo plano (iOS en particular).
- El comportamiento real de `AudioWorklet` en Safari de iPhone, que es la vía de
  la transposición sin alterar el tempo.
- La latencia real entre audio y letra en un dispositivo lento.
- El mando de un televisor (el foco por teclado está implementado y probado; el
  mando real no).
- Altavoces de teléfono, donde el balance de graves se oye muy distinto.

Qué hay que probar en dispositivo real está listado en
`karaoke/README.md`, sección «Pruebas pendientes en dispositivo físico».

---

## Lo que NO está bloqueado

Para que el cuadro quede completo, esto funciona y está verificado:

- Síntesis, mezcla y masterización deterministas → WAV de 24 bits y MP3.
- Letra sincronizada por frase y por palabra, derivada de la partitura.
- Cifrado de acordes.
- Cambio de tonalidad y de tempo de toda la pieza.
- Motor de karaoke completo y reutilizable, con sus pruebas.
- Transposición **sin alterar el tempo**, verificada funcionando en navegador.
- Verificación de integridad de cada pieza producida.
