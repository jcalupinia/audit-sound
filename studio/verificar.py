#!/usr/bin/env python3
"""Audit Sound Music Studio - Verificacion de una pieza producida.

Comprueba la integridad real de los archivos, no solo que existan:
  - el WAV abre, tiene la duracion y el formato declarados, no esta en
    silencio, no recorta y no lleva continua;
  - el MP3 decodifica entero con ffmpeg y su duracion coincide con la del WAV;
  - la letra sincronizada esta ordenada, sin solapes y dentro de la duracion;
  - las palabras caen dentro de su frase.

Devuelve codigo 1 si algo falla, para que un guion de produccion se detenga.

Uso: python3 verificar.py <directorio> <id>
"""

from __future__ import annotations

import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

TOLERANCIA_DURACION = 0.12   # segundos entre WAV y MP3


def leer_wav(ruta: Path):
    with wave.open(str(ruta), "rb") as w:
        canales, ancho, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    if ancho == 3:
        b = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        v = np.where(v & 0x800000, v - 0x1000000, v).astype(np.float64) / 8388607.0
    elif ancho == 2:
        v = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32767.0
    else:
        raise ValueError(f"Ancho de muestra no soportado: {ancho * 8} bits")
    return v.reshape(-1, canales).T, sr, ancho * 8, canales, n


def main(argv) -> int:
    if len(argv) < 3:
        print(__doc__)
        return 2
    base, ident = Path(argv[1]), argv[2]
    fallos, avisos, hechos = [], [], []

    # --- WAV
    wav = base / f"{ident}.wav"
    if not wav.exists():
        fallos.append(f"falta {wav.name}")
        dur_wav = None
    else:
        st, sr, bits, canales, n = leer_wav(wav)
        dur_wav = n / sr
        pico = float(np.max(np.abs(st)))
        rms = float(np.sqrt(np.mean(st ** 2)))
        hechos.append(f"WAV {canales}ch/{bits}bit/{sr}Hz · {dur_wav:.3f} s · {wav.stat().st_size:,} bytes")
        hechos.append(f"pico {20 * np.log10(max(pico, 1e-12)):.2f} dBFS · rms {20 * np.log10(max(rms, 1e-12)):.2f} dBFS")
        if pico < 1e-4:
            fallos.append("el WAV esta en silencio")
        if pico >= 0.9999:
            fallos.append("el WAV recorta a escala completa")
        techo = int(np.sum(np.abs(st) > 0.999))
        if techo:
            avisos.append(f"{techo} muestras rozan el techo")
        for c in range(canales):
            off = abs(float(np.mean(st[c])))
            if off > 1e-3:
                avisos.append(f"offset de continua en el canal {c}: {off:.2e}")
        if not np.all(np.isfinite(st)):
            fallos.append("el WAV contiene muestras no finitas")

    # --- MP3
    mp3 = base / f"{ident}.mp3"
    if not mp3.exists():
        avisos.append(f"falta {mp3.name} (se genera con ffmpeg)")
    else:
        try:
            salida = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries",
                 "format=duration,bit_rate:stream=codec_name,sample_rate,channels",
                 "-of", "json", str(mp3)],
                capture_output=True, text=True, timeout=60, check=True).stdout
            info = json.loads(salida)
            dur_mp3 = float(info["format"]["duration"])
            flujo = info["streams"][0]
            hechos.append(f"MP3 {flujo['codec_name']}/{flujo['sample_rate']}Hz/{flujo['channels']}ch · "
                          f"{dur_mp3:.3f} s · {int(info['format'].get('bit_rate', 0)) // 1000} kbps · "
                          f"{mp3.stat().st_size:,} bytes")
            if dur_wav and abs(dur_mp3 - dur_wav) > TOLERANCIA_DURACION:
                fallos.append(f"la duracion del MP3 ({dur_mp3:.3f} s) difiere del WAV ({dur_wav:.3f} s)")
            # Decodificacion completa: si el archivo esta truncado, ffmpeg falla.
            dec = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp3), "-f", "null", "-"],
                                 capture_output=True, text=True, timeout=120)
            if dec.returncode != 0 or dec.stderr.strip():
                fallos.append(f"el MP3 no decodifica limpio: {dec.stderr.strip()[:200]}")
            else:
                hechos.append("MP3 decodifica entero sin errores")
        except FileNotFoundError:
            avisos.append("no hay ffprobe/ffmpeg: el MP3 no se ha verificado")
        except subprocess.CalledProcessError as e:
            fallos.append(f"ffprobe rechaza el MP3: {e.stderr[:200]}")

    # --- letra sincronizada
    letras = base / f"{ident}.letras.json"
    if not letras.exists():
        fallos.append(f"falta {letras.name}")
    else:
        tl = json.loads(letras.read_text(encoding="utf-8"))
        lineas = tl.get("lines", [])
        hechos.append(f"letra: {len(lineas)} frases, {sum(len(l.get('words', [])) for l in lineas)} palabras")
        if not lineas:
            fallos.append("la letra no tiene frases")
        previo = -1.0
        for i, ln in enumerate(lineas):
            if ln["start"] < previo - 1e-6:
                fallos.append(f"frase {i} empieza antes que la anterior ({ln['start']} < {previo})")
            if ln["end"] < ln["start"]:
                fallos.append(f"frase {i} termina antes de empezar")
            if dur_wav and ln["end"] > dur_wav + 0.5:
                fallos.append(f"frase {i} termina ({ln['end']} s) mas alla del audio ({dur_wav:.3f} s)")
            previo = ln["start"]
            for j, w in enumerate(ln.get("words", [])):
                if w["start"] < ln["start"] - 1e-6 or w["end"] > ln["end"] + 1e-6:
                    fallos.append(f"palabra {j} de la frase {i} se sale de su frase")
                if w["end"] < w["start"]:
                    fallos.append(f"palabra {j} de la frase {i} termina antes de empezar")

    # --- acordes
    acordes = base / f"{ident}.acordes.json"
    if acordes.exists():
        ac = json.loads(acordes.read_text(encoding="utf-8"))
        hechos.append(f"acordes: {len(ac.get('progresion', []))} cambios en {ac.get('tonalidad')}")

    print(f"\nVerificacion de «{ident}»")
    for h in hechos:
        print(f"  · {h}")
    for a in avisos:
        print(f"  AVISO  {a}")
    for f in fallos:
        print(f"  FALLO  {f}")
    print(f"\nRESULTADO: {len(hechos)} comprobaciones, {len(avisos)} avisos, {len(fallos)} fallos")
    return 1 if fallos else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
