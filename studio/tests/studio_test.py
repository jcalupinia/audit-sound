#!/usr/bin/env python3
"""Pruebas del Audit Sound Music Studio.

Cubren lo que debe ser cierto para que una produccion sea fiable:
  - el determinismo (dos renderizados identicos dan el mismo audio),
  - la correspondencia entre partitura y audio (las notas suenan afinadas),
  - la correspondencia entre partitura y letra (la sincronizacion es exacta),
  - las transformaciones de tonalidad y tempo,
  - que la cadena de masterizacion no recorta ni deja continua,
  - que la voz guia esta bloqueada en lugar de simulada.

Uso: python3 studio/tests/studio_test.py        (desde la raiz del repositorio)
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parent / "synth"))

import dsp                      # noqa: E402
import instruments as inst      # noqa: E402
import render as R              # noqa: E402
import score as sc              # noqa: E402

PASS = FAIL = 0


def ok(cond, msg):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  OK  {msg}")
    else:
        FAIL += 1
        print(f"  FAIL {msg}")


def cerca(a, b, tol=1e-6):
    return abs(a - b) <= tol


# ------------------------------------------------------- notas y frecuencias

ok(dsp.parse_note("A4") == 69, "parse_note A4 = 69 (La4)")
ok(dsp.parse_note("C-1") == 0, "parse_note C-1 = 0 (MIDI mas grave)")
ok(dsp.parse_note("D4") == 62, "parse_note D4 = 62")
ok(dsp.parse_note("F#4") == 66, "parse_note F#4 = 66")
ok(dsp.parse_note("Gb4") == 66, "parse_note Gb4 = 66 (enarmonico de F#4)")
ok(dsp.parse_note("re4") == 62, "parse_note acepta solfeo: re4 = 62")
ok(dsp.parse_note("fa#4") == 66, "parse_note acepta solfeo con alteracion: fa#4 = 66")
ok(dsp.parse_note("SOL3") == 55, "parse_note no distingue mayusculas")
ok(cerca(dsp.note_to_hz(69), 440.0), "note_to_hz(69) = 440 Hz")
ok(cerca(dsp.note_to_hz(81), 880.0, 1e-9), "una octava arriba dobla la frecuencia")

for malo in ("H4", "D", "", "xyz"):
    try:
        dsp.parse_note(malo)
        ok(False, f"parse_note({malo!r}) deberia fallar")
    except ValueError:
        ok(True, f"parse_note rechaza {malo!r}")

# --------------------------------------------------------------- determinismo

a = dsp.karplus_strong(220.0, 0.5, dsp.rng(7))
b = dsp.karplus_strong(220.0, 0.5, dsp.rng(7))
ok(np.array_equal(a, b), "la cuerda pulsada es identica bit a bit con la misma semilla")
c = dsp.karplus_strong(220.0, 0.5, dsp.rng(8))
ok(not np.array_equal(a, c), "con otra semilla el resultado cambia (hay azar de verdad)")

for nombre, fn in (("piano", lambda g: inst.piano(62, 0.6, g)),
                   ("campana", lambda g: inst.campana(86, 0.8, g)),
                   ("bajo", lambda g: inst.bajo(38, 0.5, g)),
                   ("bombo", lambda g: inst.bombo(0.3, g)),
                   ("cajon", lambda g: inst.cajon(0.25, g)),
                   ("shaker", lambda g: inst.shaker(0.2, g)),
                   ("guitarra", lambda g: inst.guitarra(55, 0.6, g))):
    x1, x2 = fn(dsp.rng(3)), fn(dsp.rng(3))
    ok(np.array_equal(x1, x2), f"{nombre}: determinista")
    ok(bool(np.all(np.isfinite(x1))), f"{nombre}: sin NaN ni infinitos")
    ok(float(np.max(np.abs(x1))) > 1e-3, f"{nombre}: produce senal audible")
    ok(float(np.max(np.abs(x1))) <= 1.0001, f"{nombre}: no excede la escala completa")

# --------------------------------------- afinacion real de los instrumentos


def altura(x, sr=dsp.SR, fmin=60, fmax=2000):
    """Fundamental por autocorrelacion."""
    y = x[: int(0.4 * sr)]
    y = y - y.mean()
    w = y * np.hanning(len(y))
    ac = np.correlate(w, w, mode="full")[len(w) - 1:]
    lo, hi = int(sr / fmax), int(sr / fmin)
    return sr / (lo + int(np.argmax(ac[lo:hi])))


for midi in (40, 52, 62, 69, 76):
    f_esp = dsp.note_to_hz(midi)
    for nombre, x in (("guitarra", inst.guitarra(midi, 1.0, dsp.rng(11))),
                      ("piano", inst.piano(midi, 1.0, dsp.rng(12)))):
        f_med = altura(x)
        cents = min(abs(1200 * np.log2(f_med / (f_esp * m))) for m in (0.5, 1.0, 2.0))
        ok(cents < 30, f"{nombre} MIDI {midi}: afinada ({cents:.1f} cents de desviacion)")

# ----------------------------------------------------------- partitura

PART = {
    "titulo": "Prueba", "tempoBpm": 120, "compas": [6, 8], "tonalidad": "Re mayor",
    "letras": ["Ya viene el Ninito", "jugando entre flores"],
    "pistas": [
        {"nombre": "mel", "instrumento": "piano", "rol": "melodia", "notas": [
            {"t": 0.0, "dur": 0.5, "nota": "D4", "silaba": "Ya", "linea": 0, "corte": True},
            {"t": 0.5, "dur": 0.5, "nota": "F#4", "silaba": "vie", "linea": 0},
            {"t": 1.0, "dur": 0.5, "nota": "A4", "silaba": "ne", "linea": 0, "corte": True},
            {"t": 1.5, "dur": 1.5, "nota": "G4", "silaba": "el", "linea": 0, "corte": True},
            {"t": 3.0, "dur": 0.5, "nota": "A4", "silaba": "ju", "linea": 1},
            {"t": 3.5, "dur": 1.0, "nota": "B4", "silaba": "gan", "linea": 1},
            {"t": 4.5, "dur": 0.5, "nota": "A4", "silaba": "do", "linea": 1, "corte": True},
        ]},
        {"nombre": "gui", "instrumento": "guitarra", "rol": "acompanamiento", "notas": [
            {"t": 0.0, "dur": 1.4, "acorde": ["D3", "A3", "D4", "F#4"], "cifrado": "Re"},
            {"t": 1.5, "dur": 1.4, "acorde": ["A2", "E3", "G3", "C#4"], "cifrado": "La7"},
        ]},
        {"nombre": "perc", "instrumento": "cajon", "rol": "percusion", "notas": [
            {"t": 0.0, "dur": 0.4, "golpe": "bombo", "vel": 0.8},
            {"t": 1.5, "dur": 0.3, "golpe": "cajon_canto", "vel": 0.5},
        ]},
    ],
}
part = sc.desde_dict(PART)

ok(part.tempo_bpm == 120, "la partitura lee el tempo")
ok(part.compas == (6, 8), "la partitura lee el compas")
ok(len(part.pistas) == 3, "la partitura lee las tres pistas")
ok(cerca(part.beat_a_segundos(2.0), 1.0), "a 120 bpm, 2 negras = 1 segundo")
ok(cerca(part.duracion_beats, 5.0), "la duracion en negras es la del final de la ultima nota")

# --- la letra sale de la propia partitura: sincronizacion exacta
tl = part.timeline_letras()
ok(len(tl["lines"]) == 2, "timeline_letras devuelve una frase por numero de linea")
ok(tl["lines"][0]["text"] == "Ya viene el Ninito", "la frase usa el texto declarado en `letras`")
ok(cerca(tl["lines"][0]["start"], 0.0), "la frase 0 empieza en el segundo de su primera nota")
ok(cerca(tl["lines"][0]["end"], 1.5), "la frase 0 acaba al final de su ultima nota")
ok(cerca(tl["lines"][1]["start"], 1.5), "la frase 1 empieza donde dice su primera nota")

palabras = tl["lines"][0]["words"]
ok([w["text"] for w in palabras] == ["Ya", "viene", "el"],
   f"las silabas se agrupan en palabras: {[w['text'] for w in palabras]}")
ok(cerca(palabras[1]["start"], 0.25), "la palabra 'viene' empieza con su primera silaba (0.25 s)")
ok(cerca(palabras[1]["end"], 0.75), "la palabra 'viene' acaba con su ultima silaba (0.75 s)")
ok(cerca(palabras[0]["end"], 0.25), "una silaba que es palabra entera se cierra sola")

# Cada palabra debe caer dentro de su frase: lo que comprueba el reproductor.
for i, ln in enumerate(tl["lines"]):
    dentro = all(ln["start"] - 1e-9 <= w["start"] and w["end"] <= ln["end"] + 1e-9 for w in ln["words"])
    ok(dentro, f"todas las palabras de la frase {i} caen dentro de su frase")

ok(tl["lines"][0].get("chords") is not None, "la frase lleva los acordes que suenan en ella")
ok(tl["meta"]["syncMethod"] == "derivado-de-partitura", "la letra declara como se sincronizo")

# --- acordes
prog = part.cifrado_completo()
ok(len(prog) == 2, "el cifrado completo recoge los dos acordes")
ok(prog[0]["acorde"] == "Re" and prog[0]["compas"] == 1, "el primer acorde es Re en el compas 1")
ok(prog[1]["compas"] == 1, "el segundo acorde cae en el mismo compas de 6/8 (dos pulsos por compas)")

# --- transposicion
t2 = part.transportar(2)
ok([n.midi for n in t2.pistas[0].notas][:3] == [64, 68, 71], "transportar +2 sube toda la melodia")
ok(t2.pistas[1].notas[0].acorde == [52, 59, 64, 68], "transportar +2 sube tambien los acordes")
ok(all(n.midi is None for n in t2.pistas[2].notas), "transportar no toca la percusion")
ok([n.midi for n in part.pistas[0].notas][:3] == [62, 66, 69], "transportar no modifica la partitura original")
ok(t2.transposicion == 2, "la transposicion queda registrada")
ok(part.transportar(-12).pistas[0].notas[0].midi == 50, "transportar -12 baja una octava")

# --- tempo
t3 = part.cambiar_tempo(60)
ok(t3.tempo_bpm == 60, "cambiar_tempo fija el nuevo tempo")
ok(cerca(t3.beat_a_segundos(1.0), 1.0), "a 60 bpm una negra dura un segundo")
ok(cerca(t3.timeline_letras()["lines"][1]["start"], 3.0), "al cambiar el tempo la letra se reajusta sola")
ok(part.tempo_bpm == 120, "cambiar_tempo no modifica la partitura original")

# --------------------------------------------------- mezcla y masterizacion

stereo, inf = R.mezclar(part, verbose=False)
ok(stereo.shape[0] == 2, "la mezcla es estereo")
ok(bool(np.all(np.isfinite(stereo))), "la mezcla no contiene NaN ni infinitos")
ok(len(inf["pistas"]) == 3, "el informe de mezcla cubre las tres pistas")

maestro, mi = R.masterizar(stereo)
ok(bool(np.all(np.isfinite(maestro))), "el master no contiene NaN ni infinitos")
ok(float(np.max(np.abs(maestro))) <= 10 ** (-1.0 / 20) + 1e-6,
   f"el master respeta el techo de -1 dBFS (pico {mi['picoDbfs']} dBFS)")
# El umbral es 1e-7 (unos -140 dBFS): por debajo de la resolucion de 24 bits,
# o sea, continua inexistente en la practica.
ok(abs(float(np.mean(maestro[0]))) < 1e-7,
   f"el master no lleva offset de continua en el canal izquierdo ({np.mean(maestro[0]):.2e})")
ok(abs(float(np.mean(maestro[1]))) < 1e-7,
   f"el master no lleva offset de continua en el canal derecho ({np.mean(maestro[1]):.2e})")
ok(int(np.sum(np.abs(maestro) > 0.9999)) == 0, "el master no recorta a escala completa")

# El paneo debe conservar potencia: una senal centrada no suena mas floja.
l, r = R.panear(np.ones(100), 0.0)
ok(cerca(float(l[0] ** 2 + r[0] ** 2), 1.0, 1e-9), "el paneo central conserva la potencia")
l, r = R.panear(np.ones(100), -1.0)
ok(cerca(float(l[0]), 1.0, 1e-9) and cerca(float(r[0]), 0.0, 1e-9), "el paneo a la izquierda silencia el canal derecho")

# El limitador no debe alterar una senal que ya cabe.
bajo_techo = np.full((2, 1000), 0.3)
ok(np.array_equal(R.limitar(bajo_techo, -1.0), bajo_techo), "el limitador no toca lo que ya esta por debajo del techo")
alto = np.full((2, 1000), 1.8)
ok(float(np.max(np.abs(R.limitar(alto, -1.0)))) <= 10 ** (-1.0 / 20) + 1e-9, "el limitador baja lo que se pasa")

# ------------------------------------------- determinismo de extremo a extremo

m1, _ = R.masterizar(R.mezclar(part, verbose=False)[0])
m2, _ = R.masterizar(R.mezclar(part, verbose=False)[0])
ok(np.array_equal(m1, m2), "dos renderizados de la misma partitura dan un master identico bit a bit")

# -------------------------------------------------- voz guia NO simulada

try:
    inst.voz_guia(62, 1.0)
    ok(False, "voz_guia deberia estar bloqueada")
except NotImplementedError as e:
    ok("DEPENDENCIAS_EXTERNAS" in str(e),
       "voz_guia esta bloqueada y remite a la nota de dependencias externas")

# --------------------------------------------- errores claros, no silenciosos

mala = sc.desde_dict({"pistas": [{"nombre": "x", "instrumento": "trombon", "rol": "melodia",
                                  "notas": [{"t": 0, "dur": 1, "nota": "D4"}]}]})
try:
    R.render_pista(mala.pistas[0], mala)
    ok(False, "un instrumento inexistente deberia fallar")
except ValueError as e:
    ok("trombon" in str(e) and "Disponibles" in str(e),
       "un instrumento inexistente da un error que nombra los disponibles")

malp = sc.desde_dict({"pistas": [{"nombre": "x", "instrumento": "cajon", "rol": "percusion",
                                  "notas": [{"t": 0, "dur": 1, "golpe": "timbal"}]}]})
try:
    R.render_pista(malp.pistas[0], malp)
    ok(False, "un golpe inexistente deberia fallar")
except ValueError as e:
    ok("timbal" in str(e), "un golpe inexistente da un error que lo nombra")

print(f"\nRESULTADO: {PASS} OK, {FAIL} FAIL")
sys.exit(1 if FAIL else 0)
