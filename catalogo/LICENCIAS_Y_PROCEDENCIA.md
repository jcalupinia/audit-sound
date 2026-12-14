# Licencias y procedencia del catálogo musical

Entregable §6.6 del encargo. Registra, pieza a pieza, de dónde viene cada
material y con qué derecho se usa. Lo que no se ha podido verificar se declara
como no verificado, no se presume.

## Marco legal aplicado

**Ecuador.** El Código Orgánico de la Economía Social de los Conocimientos,
Creatividad e Innovación (COESCCI, «Código Ingenios», 2016, con reformas hasta
el Registro Oficial 68 de 26-VI-2025) fija los derechos patrimoniales en la vida
del autor más setenta años. Vencido el plazo, la obra entra en dominio público y
puede usarse, adaptarse y redistribuirse libremente, con respeto a los derechos
morales de paternidad e integridad: hay que seguir citando al autor.

**Importante.** Que una obra esté en dominio público **no** pone en dominio
público las grabaciones de esa obra. Cada grabación tiene sus propios derechos
conexos, de productor y de intérprete. Por eso este proyecto produce sus propias
grabaciones y no usa ninguna ajena.

## Reglas que el proyecto se impone

1. **No se usan extracciones de YouTube ni grabaciones comerciales sin
   autorización.** Ninguna pista de este catálogo procede de una grabación
   ajena.
2. **Ninguna pista se publica con los derechos sin resolver.** No es una promesa:
   está implementado. `karaoke/engine/catalog.js` define un vocabulario cerrado
   de estados y `assertPlayable()` **rechaza** cargar cualquier pista cuyo estado
   no sea `dominio-publico`, `original-propio`, `licencia-abierta` o
   `autorizado`. El reproductor y el componente integrable llaman a esa barrera
   antes de tocar el audio, y hay pruebas que lo comprueban.
3. **Una referencia de estilo no es una fuente.** Cuando el encargo cita una
   versión concreta como referencia estética, se toma como eso y nada más: ni su
   grabación, ni sus arreglos particulares, ni sus voces se copian.
4. **Nada se marca como terminado sin verificarlo.** `studio/verificar.py`
   comprueba integridad de archivos y coherencia de la letra, y devuelve código
   de error si algo falla.

## Estados de derechos

| Estado | Significado | ¿Reproducible? |
|---|---|---|
| `dominio-publico` | Plazo de protección vencido | Sí |
| `original-propio` | Compuesto o arreglado por el proyecto | Sí |
| `licencia-abierta` | CC-BY, CC0 u otra, con atribución obligatoria | Sí |
| `autorizado` | Permiso expreso y documentado del titular | Sí |
| `pendiente` | Sin resolver | **No** |
| `protegido` | Protegido, sin permiso | **No** |

---

# Piezas

## 1 · «Ya viene el Niñito (ambientación Audit Sound)»

- **Id:** `ya-viene-el-ninito`
- **Colección:** Novena al Niño Jesús 2026
- **Estado de derechos:** `original-propio`
- **Licencia:** GPL-3.0-or-later (código) · CC BY-SA 4.0 (grabación y arreglo)
- **Producida:** 14 de diciembre de 2026
- **Reproducible desde cero:**
  `studio/producir.sh studio/scores/ya_viene_el_ninito.py ya-viene-el-ninito`

### Música — original del proyecto

**La melodía de esta pista es original de Audit Sound Music Studio. NO es una
transcripción de la melodía de Salvador Bustamante Celi.**

Esto merece explicación, porque la melodía de Bustamante Celi **sí podría
haberse usado**: el compositor lojano (Loja, 1 de marzo de 1876 – 1935) falleció
hace noventa y un años, de modo que su obra está en dominio público en Ecuador y
en la práctica totalidad del mundo. El obstáculo no fue legal sino de acceso:
las fuentes de partitura consultadas (IMSLP, Hymnary) quedan tras un desafío
anti-bot por JavaScript que no se intentó sortear, de modo que **no se obtuvo
ninguna transcripción fiable**. Reconstruir la melodía de memoria y presentarla
como la obra de Bustamante Celi habría sido afirmar algo no verificado sobre la
obra de un autor identificado, que es precisamente lo que no se debe hacer.

Así que la música se compuso. Lo que se escribió:

- Melodía original en 6/8, Re mayor, ámbito Re4–Mi5 (una novena), pensada para
  que una familia pueda cantarla sin esfuerzo.
- Armonización propia: I – V7 – vi – iii – IV en Re mayor.
- Arreglo propio: guitarras acústicas con rasgueo y contratiempo, piano, bajo
  cálido, cajón y shaker en patrón de 6/8, campanas en el estribillo.
- Mezcla y masterización propias.

Todo ello está en `studio/scores/ya_viene_el_ninito.py`, legible y editable.

**Referencia de estilo citada, no copiada.** El encargo menciona la versión de
Jorge Luis del Hierro y Mariela Condo en *El pesebre de mi tierra* como
referencia de identidad navideña ecuatoriana. Se ha tomado como eso: una
indicación de carácter general. Ni su grabación, ni sus arreglos particulares,
ni sus voces se han escuchado, analizado ni reproducido en esta producción.

### Letra — mixta, detallada frase a frase

El texto tradicional del villancico está en dominio público: se atribuye a
Fray Fernando de Jesús Larrea, OFM (Quito, 1700 – Cali, 3 de noviembre de 1773)
o a Salvador Bustamante Celi (1876–1935), y con cualquiera de las dos
atribuciones el plazo venció hace mucho.

Dicho eso, **no todas las frases de esta pista son tradicionales**, y conviene
saber cuál es cuál:

| Frase | Texto | Origen | Verificación |
|---|---|---|---|
| 1 | Ya viene el Niñito | Tradicional, dominio público | Confirmada: Hymnary titula el himno «Ya Viene el Niñito, Jugando Entre Flores» |
| 2 | jugando entre flores | Tradicional, dominio público | Confirmada por la misma fuente |
| 3 | y los pajarillos | Tradicional, dominio público | **Sin cotejar** contra edición impresa |
| 4 | le cantan amores | Tradicional, dominio público | **Sin cotejar** contra edición impresa |
| 5–8 | Duerme, Niño lindo / que la noche es clara / y en Loja los campos / te cantan el alba | **Original del proyecto** | n/a |
| 9–10 | Pastores y reyes / le traen sus amores | **Original del proyecto** | n/a |
| 11–14 | (repetición del estribillo) | **Original del proyecto** | n/a |

Las frases 3 y 4 proceden de la transmisión oral común y **su redacción exacta
no se ha podido cotejar contra una edición impresa en este entorno**. Son de
dominio público en cualquier caso; lo que no está verificado es que la redacción
coincida palabra por palabra con la fuente canónica. El detalle por frase
también consta, en código, en `studio/scores/ya_viene_el_ninito.py`
(campo `procedencia.letra.frases`).

### Verificación realizada

| Qué | Resultado |
|---|---|
| WAV maestro | 2 canales, 24 bits, 48 kHz, 54,579 s, 15,7 MB |
| Pico / sonoridad | −1,00 dBFS · −13,96 LUFS (aprox. BS.1770) |
| Factor de cresta | 12,3 dB (rango sano para producción acústica) |
| Continua | −4,9e-10 / 1,8e-9 (≈ −185 dBFS, bajo el bit menos significativo) |
| Recorte | 0 muestras a escala completa |
| MP3 | libmp3lame VBR q2, 48 kHz, 192 kbps, 54,624 s, decodifica entero sin errores |
| Afinación | 89 de 89 notas de la melodía verificadas por detección de altura, desviación < 55 cents |
| Letra | 14 frases, 38 palabras con tiempo propio, todas dentro de su frase |
| Sincronización | Derivada de la partitura: exacta por construcción, no estimada |
| Navegador real | 14 de 14 frases resaltan la frase correcta en Chromium |

### Qué falta en esta pieza

- **Voz guía cantada:** no entregada. Ver `studio/DEPENDENCIAS_EXTERNAS.md` (D-1).
- **Partitura en PDF y MusicXML:** no entregadas (D-3). Los acordes sí.
- **Melodía original de Bustamante Celi:** no incorporada (D-2).

---

## Dependencias de terceros del estudio

El estudio no usa bibliotecas de audio de terceros. Sólo:

| Componente | Uso | Licencia |
|---|---|---|
| NumPy | Cálculo numérico de la síntesis | BSD-3-Clause |
| ffmpeg / libmp3lame | Codificación del MP3 | LGPL (ffmpeg) · LGPL (LAME) |
| Python (`wave`, `json`, `struct`) | Escritura del WAV y datos | PSF |

El motor de karaoke (`karaoke/`) **no tiene ninguna dependencia**: es JavaScript
estándar, sin empaquetador ni biblioteca.

Las dependencias del resto de Audit Sound no cambian: este trabajo no añade
ninguna al motor C++ ni al frontend existente. Ver `NOTICE`.

## Cómo añadir una pieza al catálogo

1. Escribir la partitura en `studio/scores/<nombre>.py` (o un JSON equivalente).
2. Producir: `studio/producir.sh studio/scores/<nombre>.py <id-de-cancion>`.
3. Añadir la entrada a `catalogo/catalogo.json` con **todos** los campos de
   derechos. Si el estado no se resuelve, el motor no la reproducirá.
4. Documentar aquí su procedencia.
5. Ejecutar las pruebas: `node karaoke/tests/catalog_test.mjs` y
   `python3 studio/verificar.py catalogo/canciones/<id> <id>`.
