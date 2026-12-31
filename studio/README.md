# Audit Sound · Music Studio

Módulo de preparación, producción y exportación musical. Produce los materiales
que consume el Karaoke Engine: audio, letra sincronizada, acordes y partitura.

Es independiente del motor de karaoke. Se comunican sólo a través del catálogo.

**Dependencias:** Python 3 y `numpy`. Para MP3, `ffmpeg` con `libmp3lame`. Nada más.

---

> **Consola de grabación con equipo físico:** el diseño de una consola tipo
> Pro Tools —instrumentos, micrófonos e interfaz de audio reales— está en
> [`DISENO_CONSOLA_ESTUDIO.md`](DISENO_CONSOLA_ESTUDIO.md). Es un programa
> nativo aparte, todavía sin construir; este módulo no graba audio de entrada.

## 1 · Qué hace y qué no

| § del encargo | Función | Estado |
|---|---|---|
| 3.1 | Importar audio, MIDI y MusicXML | **Parcial**: importa partitura propia en JSON; MIDI/MusicXML sin biblioteca disponible (ver `DEPENDENCIAS_EXTERNAS.md` D-3) |
| 3.2 | Crear y editar arreglos instrumentales originales | **Sí**: `synth/score.py` + un generador por obra |
| 3.3 | Instrumentos virtuales y sintetizadores | **Sí**: 10 instrumentos sintetizados, `synth/instruments.py` |
| 3.4 | Ajustar tempo, tonalidad y estructura | **Sí**: `--tempo`, `--transportar`, secciones en la partitura |
| 3.5 | Mezclar y masterizar | **Sí**: `synth/render.py` (EQ por rol, paneo, reverberación de envío, compresión de bus, limitador, LUFS objetivo) |
| 3.6 | Exportar WAV, MP3 y formato editable | **Sí**: WAV 24 bits, MP3 192 kbps, y la partitura JSON *es* el formato editable |
| 3.7 | Generar versiones instrumentales para karaoke | **Sí**: es la salida por defecto |
| 3.8 | Preparar voz guía | **No**: ningún sistema de síntesis vocal autorizado disponible aquí (D-1, bloqueante) |
| 3.9 | Partituras y acordes de guitarra | **Parcial**: cifrado de acordes sí (`.acordes.json`); partitura grabada no (D-3) |
| 3.10 | Registrar procedencia, licencias y derechos | **Sí**: `meta.procedencia` y `meta.derechos` en cada partitura, volcados al catálogo |

Lo que falta no se puede resolver con las herramientas de este entorno. Está
documentado pieza por pieza, con su bloqueo y su alternativa, en
[`DEPENDENCIAS_EXTERNAS.md`](DEPENDENCIAS_EXTERNAS.md).

---

## 2 · Cómo producir una pieza

```bash
./studio/producir.sh studio/scores/ya_viene_el_ninito.py ya-viene-el-ninito
```

El guion hace cuatro cosas, en orden:

1. Ejecuta el generador de partitura → `studio/scores/<obra>.json`
2. Renderiza → `catalogo/canciones/<id>/<id>.wav` + `.letras.json` + `.lrc` + `.acordes.json`
3. Codifica el MP3 con `ffmpeg` (192 kbps VBR, 48 kHz estéreo, con metadatos)
4. Verifica el resultado con `verificar.py` y **falla si algo no cuadra**

Opciones útiles: `--transportar -2` (semitonos), `--tempo 108`, `--lufs -15`,
`--bits 16`.

Para renderizar sin empaquetar:

```bash
python3 studio/synth/render.py studio/scores/ya_viene_el_ninito.json \
        --salida /tmp/prueba --transportar 3
```

### La sincronización sale gratis

El renderizador escribe el audio y la letra **desde la misma partitura**. El
segundo en que suena la sílaba «Ya» es el mismo que lleva la palabra «Ya» en el
`.lrc`. No hay estimación, alineamiento forzado ni detección de ataques: no
puede desincronizarse porque ambas salidas son la misma cuenta.

Esto es lo que hace que el criterio de aceptación §10.2 («la letra está
realmente sincronizada») sea comprobable y no aproximado.

---

## 3 · Estructura

```
studio/
├── synth/
│   ├── dsp.py           Primitivas: envolventes, filtros, reverb, Karplus-Strong
│   ├── instruments.py   Guitarra, piano, bajo, campanas, percusión…
│   ├── score.py         Modelo de partitura: Nota, Pista, Partitura
│   └── render.py        Render, mezcla, masterización, exportación, CLI
├── scores/
│   └── ya_viene_el_ninito.py   Generador de la obra piloto
├── tests/
│   └── studio_test.py   101 aserciones
├── producir.sh          Cadena completa de producción
├── verificar.py         Verificación del resultado
└── DEPENDENCIAS_EXTERNAS.md
```

### El modelo de partitura

Una partitura es JSON. Unidades: `tempoBpm` son negras por minuto, y `t` y `dur`
se miden en **negras**, no en segundos — así transponer o cambiar el tempo no
toca ni una nota.

```json
{
  "id": "mi-obra", "titulo": "Mi obra", "tempoBpm": 114,
  "compas": "6/8", "tonalidad": "Re mayor",
  "secciones": [{"nombre": "Estrofa 1", "t": 0}],
  "acordes": [{"t": 0, "cifrado": "D", "notas": ["re3","fa#3","la3"]}],
  "pistas": [{
    "id": "guitarra-1", "instrumento": "guitarra", "rol": "armonia",
    "ganancia": -7.5, "pan": -0.52,
    "notas": [{"t": 0, "dur": 0.5, "nota": "la4", "vel": 0.8,
               "silaba": "Ya", "corte": true}]
  }],
  "meta": {"derechos": {}, "procedencia": {}}
}
```

El campo `silaba` es lo que enlaza música y letra; `corte: true` marca el final
de una palabra, de modo que un melisma (varias notas sobre una sílaba) se
agrupa bien en la letra.

### Síntesis

Nada de muestras ni bancos de sonido: todo se sintetiza, así que no hay
problema de licencia de instrumento (D-5). Cuerda pulsada por Karplus-Strong;
piano y campanas por síntesis aditiva con parciales inarmónicos
(`n·f·√(1+B·n²)` para el piano, parciales de campana afinada para las
campanillas); percusión por envolventes y ruido filtrado.

Todo está vectorizado con numpy: los filtros recursivos se aplican por
convolución FFT de su respuesta al impulso truncada, y la línea de retardo de
Karplus-Strong avanza por filas. Las pruebas comprueban que esto coincide con
la implementación recursiva de referencia (el peine y el paso todo es
**bit a bit idénticos**; el resto, a 1e-9).

---

## 4 · Pruebas

```bash
python3 studio/tests/studio_test.py        # 101 aserciones
python3 studio/verificar.py catalogo/canciones/ya-viene-el-ninito ya-viene-el-ninito
```

`verificar.py` comprueba el resultado real, no el código: formato y duración
del WAV, ausencia de silencio y de recorte, continua, decodificación completa
del MP3, orden y solapamiento de las frases, y que cada palabra caiga dentro de
su frase. Devuelve 1 si algo falla, por lo que sirve en CI.

Medido sobre el archivo publicado: pico −1,00 dBFS, RMS −13,34 dBFS, factor de
cresta 12,34 dB, 0 muestras a fondo de escala, continua −4,9e-10 / 1,8e-9
(≈ −185 dBFS, por debajo del bit menos significativo de 24 bits) y correlación
L/R 0,956. Y las 89 notas de la melodía afinan dentro de 55 cents de lo escrito.

La producción es **determinista**: volver a ejecutar `producir.sh` sobre la misma
partitura da un WAV byte a byte idéntico. La CI lo comprueba, de modo que el
audio publicado no puede quedarse atrás respecto de la partitura.

---

## 5 · Derechos

El estudio produce música **original**. No transcribe grabaciones, no extrae
audio de vídeos y no usa muestras de terceros. Cada partitura registra, frase a
frase, de dónde viene su letra y con qué estado de derechos se publica; eso se
vuelca al catálogo, y el motor de karaoke **se niega a reproducir** lo que no
tenga los derechos resueltos.

Ver [`../catalogo/LICENCIAS_Y_PROCEDENCIA.md`](../catalogo/LICENCIAS_Y_PROCEDENCIA.md).
