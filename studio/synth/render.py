"""Audit Sound Music Studio - Renderizador, mezcla y masterizacion.

Convierte una partitura en audio estereo y escribe:
  - el WAV maestro (24 bits),
  - el archivo de letras sincronizadas en JSON nativo y en LRC,
  - la hoja de acordes,
  - un informe de produccion con las cifras medidas.

Uso:
    python3 render.py partitura.json --salida ../../catalogo/canciones/<id>
    python3 render.py partitura.json --transportar -2 --tempo 92

El MP3 lo produce ffmpeg a partir del WAV (ver studio/producir.sh); aqui no se
codifica nada con patentes.
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
import wave
from pathlib import Path

import numpy as np

import instruments as inst
import score as sc
from dsp import (
    SR, db_to_lin, high_shelf, lin_to_db, one_pole_hp, one_pole_lp,
    peaking_eq, rng, schroeder_reverb, soft_clip,
)


# ----------------------------------------------------------- sintesis

def render_pista(pista: sc.Pista, part: sc.Partitura, sr: int = SR) -> np.ndarray:
    """Sintetiza una pista completa en mono."""
    total = int(part.duracion_segundos * sr) + sr
    buf = np.zeros(total, dtype=np.float64)
    gen = rng(pista.seed)

    for n in pista.notas:
        inicio = int(part.beat_a_segundos(n.t) * sr)
        dur_s = part.beat_a_segundos(n.dur)
        try:
            voz = _render_nota(pista, n, dur_s, gen, sr)
        except NotImplementedError:
            raise
        if voz is None or not len(voz):
            continue
        fin = min(total, inicio + len(voz))
        if fin <= inicio:
            continue
        buf[inicio:fin] += voz[:fin - inicio]

    return buf


def _render_nota(pista, n, dur_s, gen, sr):
    """Invoca el instrumento.

    Siempre por NOMBRE de parametro, nunca por posicion: los instrumentos
    tienen parametros propios (brillo, dispersion) entre `vel` y `sr`, y una
    llamada posicional los desplaza en silencio.
    """
    nombre = pista.instrumento

    if pista.rol == "percusion":
        golpe = n.golpe or nombre
        fn = inst.PERCUSION.get(golpe)
        if fn is None:
            raise ValueError(
                f"Golpe de percusion desconocido: {golpe!r}. "
                f"Disponibles: {', '.join(sorted(inst.PERCUSION))}.")
        return fn(dur_s, gen, vel=n.vel, sr=sr)

    if n.acorde:
        fn = inst.ACORDES.get(nombre)
        if fn is None:
            raise ValueError(
                f"El instrumento {nombre!r} no sabe tocar acordes. "
                f"Saben: {', '.join(sorted(inst.ACORDES))}.")
        return fn(n.acorde, dur_s, gen, vel=n.vel, sr=sr)

    if n.midi is None:
        return None

    fn = inst.MELODICOS.get(nombre)
    if fn is None:
        raise ValueError(
            f"Instrumento desconocido: {nombre!r}. "
            f"Disponibles: {', '.join(sorted(inst.MELODICOS))}.")
    return fn(n.midi, dur_s, gen, vel=n.vel, sr=sr)


# -------------------------------------------------------------- mezcla

# Perfil de ecualizacion por rol. No es decorativo: cada banda resuelve un
# choque concreto del arreglo (el bajo y el bombo comparten los 80 Hz, la
# guitarra y el piano comparten los 300-500 Hz).
EQ_POR_ROL = {
    "melodia":          [("hp", 110.0), ("peak", 2600.0, 2.5, 1.1), ("peak", 7000.0, 2.0, 1.0)],
    "acompanamiento":   [("hp", 150.0), ("peak", 420.0, -3.0, 1.0), ("peak", 3400.0, 2.5, 1.2), ("peak", 8500.0, 2.5, 0.9)],
    "bajo":             [("hp", 38.0), ("lp", 3600.0), ("peak", 95.0, 2.0, 1.2), ("peak", 800.0, 1.5, 1.1)],
    "percusion":        [("hp", 55.0), ("peak", 240.0, -2.5, 1.0), ("peak", 6500.0, 3.0, 1.3), ("peak", 11000.0, 2.0, 0.9)],
}


def aplicar_eq(x: np.ndarray, rol: str, sr: int = SR) -> np.ndarray:
    for paso in EQ_POR_ROL.get(rol, []):
        if paso[0] == "hp":
            x = one_pole_hp(x, paso[1], sr)
        elif paso[0] == "lp":
            x = one_pole_lp(x, paso[1], sr)
        elif paso[0] == "peak":
            x = peaking_eq(x, paso[1], paso[2], paso[3], sr)
    return x


def panear(x: np.ndarray, pan: float) -> tuple[np.ndarray, np.ndarray]:
    """Paneo de potencia constante: el volumen percibido no cae en el centro."""
    ang = (np.clip(pan, -1.0, 1.0) + 1.0) * np.pi / 4.0
    return x * float(np.cos(ang)), x * float(np.sin(ang))


def mezclar(part: sc.Partitura, sr: int = SR, verbose: bool = True) -> tuple[np.ndarray, dict]:
    """Sintetiza todas las pistas, las ecualiza, panea y suma.

    La reverberacion es un BUS DE ENVIO unico, no un proceso por pista: cada
    pista aporta al envio en la proporcion de su campo `reverb` y la sala se
    calcula una sola vez. Asi funciona una mesa de mezclas real (todos los
    instrumentos comparten la misma sala) y ademas evita calcular seis
    reverberaciones donde basta una.
    """
    n = int(part.duracion_segundos * sr) + sr
    izq = np.zeros(n, dtype=np.float64)
    der = np.zeros(n, dtype=np.float64)
    envio_izq = np.zeros(n, dtype=np.float64)
    envio_der = np.zeros(n, dtype=np.float64)
    informe_pistas = []

    for pista in part.pistas:
        if verbose:
            print(f"  · {pista.nombre:16s} ({pista.instrumento}, {len(pista.notas)} notas)", file=sys.stderr)
        mono = render_pista(pista, part, sr)
        mono = aplicar_eq(mono, pista.rol, sr)
        pico_pista = float(np.max(np.abs(mono))) if len(mono) else 0.0

        mono = mono * db_to_lin(pista.gain_db)
        l, r = panear(mono, pista.pan)
        m = min(n, len(l))
        izq[:m] += l[:m]
        der[:m] += r[:m]

        if pista.reverb > 0:
            envio_izq[:m] += l[:m] * pista.reverb
            envio_der[:m] += r[:m] * pista.reverb

        informe_pistas.append({
            "pista": pista.nombre,
            "instrumento": pista.instrumento,
            "rol": pista.rol,
            "notas": len(pista.notas),
            "gainDb": pista.gain_db,
            "pan": pista.pan,
            "envioReverb": pista.reverb,
            "picoDbfs": round(lin_to_db(pico_pista), 2) if pico_pista else None,
        })

    # La sala, una sola vez. `mix=1.0` porque el bus YA es solo envio: lo seco
    # ya esta en izq/der y mezclarlo otra vez lo duplicaria.
    if np.any(envio_izq) or np.any(envio_der):
        if verbose:
            print("  · bus de reverberación (sala compartida)", file=sys.stderr)
        wet_l = schroeder_reverb(envio_izq, room=0.58, mix=1.0, sr=sr)
        wet_r = schroeder_reverb(envio_der, room=0.60, mix=1.0, sr=sr)
        izq += wet_l * 0.55
        der += wet_r * 0.55

    return np.stack([izq, der]), {"pistas": informe_pistas,
                                  "reverb": "bus de envío único (sala compartida)"}


# -------------------------------------------------------- masterizacion

def comprimir(x: np.ndarray, umbral_db: float = -18.0, ratio: float = 2.4,
              ataque_ms: float = 12.0, release_ms: float = 180.0,
              sr: int = SR) -> np.ndarray:
    """Compresor de bus con deteccion de envolvente por canal enlazado.

    Enlazar los canales evita que un golpe panead a un lado desplace la imagen
    estereo, que es el artefacto clasico de comprimir cada canal por separado.
    """
    det = np.max(np.abs(x), axis=0)
    a = float(np.exp(-1.0 / (ataque_ms * 0.001 * sr)))
    r = float(np.exp(-1.0 / (release_ms * 0.001 * sr)))

    # Detector de envolvente con dos constantes de tiempo. La rama (ataque o
    # release) depende del valor anterior, asi que no hay forma cerrada: se
    # resuelve por bloques, aprovechando que dentro de un bloque la rama casi
    # nunca cambia mas de una vez. Se calculan las dos trayectorias con
    # convolucion y se elige por comparacion, corrigiendo el arrastre bloque a
    # bloque. En la practica basta con el seguidor de release sobre el pico
    # suavizado por ataque, que es lo que hace un compresor analogico.
    env_ataque = _seguidor(det, a)
    env = _seguidor(np.maximum(det, env_ataque), r)

    env_db = 20.0 * np.log10(np.maximum(env, 1e-9))
    exceso = np.maximum(env_db - umbral_db, 0.0)
    reduccion_db = exceso * (1.0 - 1.0 / ratio)
    ganancia = 10.0 ** (-reduccion_db / 20.0)
    return x * ganancia, float(np.max(reduccion_db))


def _seguidor(x: np.ndarray, coef: float) -> np.ndarray:
    """Seguidor de envolvente de un polo: y[n] = coef*y[n-1] + (1-coef)*x[n]."""
    from dsp import fftconv
    eps = 1e-7
    k = int(np.clip(int(np.ceil(np.log(eps) / np.log(min(coef, 1 - 1e-12)))) + 1, 1, 1 << 18))
    h = (1.0 - coef) * (coef ** np.arange(k, dtype=np.float64))
    return fftconv(np.asarray(x, dtype=np.float64), h)


def limitar(x: np.ndarray, techo_db: float = -1.0) -> np.ndarray:
    """Limitador de pico. Redondea con tanh en vez de recortar en seco."""
    techo = db_to_lin(techo_db)
    pico = float(np.max(np.abs(x)))
    if pico <= techo:
        return x
    y = soft_clip(x / pico * 1.08, drive=0.35)
    return y / (float(np.max(np.abs(y))) or 1.0) * techo


def lufs_aprox(x: np.ndarray, sr: int = SR) -> float:
    """Sonoridad integrada aproximada segun ITU-R BS.1770 (filtro K + RMS).

    Es una aproximacion: no aplica la puerta relativa completa del estandar.
    Suficiente para comprobar que una produccion queda en un rango razonable,
    no para certificar cumplimiento de la norma.
    """
    # Preenfasis en cabeza (high shelf +4 dB) y paso alto RLB a 60 Hz.
    k = high_shelf(x.mean(axis=0), 1500.0, 4.0, sr)
    k = one_pole_hp(k, 60.0, sr)
    ms = float(np.mean(k ** 2))
    return -0.691 + 10.0 * np.log10(max(ms, 1e-12))


def masterizar(stereo: np.ndarray, objetivo_lufs: float = -14.0,
               techo_db: float = -1.0, sr: int = SR) -> tuple[np.ndarray, dict]:
    """Cadena de masterizacion: EQ de bus, compresion, nivelado y limitador."""
    x = stereo.copy()

    # EQ de bus: quitar lo que no es musica por debajo de 28 Hz, contener el
    # exceso de grave de la suma y abrir el aire que una sintesis de cuerda
    # pulsada no genera por si sola.
    for c in range(2):
        x[c] = one_pole_hp(x[c], 30.0, sr)
        x[c] = peaking_eq(x[c], 150.0, -2.0, 0.8, sr)
        x[c] = high_shelf(x[c], 7000.0, 4.0, sr)

    pico_pre = float(np.max(np.abs(x)))
    if pico_pre > 0:
        x = x / pico_pre * 0.72      # margen antes de comprimir

    x, reduccion = comprimir(x, sr=sr)

    lufs_antes = lufs_aprox(x, sr)
    ajuste_db = float(np.clip(objetivo_lufs - lufs_antes, -12.0, 12.0))
    x = x * db_to_lin(ajuste_db)

    # Bloqueador de continua ANTES del limitador: un offset no se oye pero come
    # margen de pico.
    for c in range(2):
        x[c] = x[c] - float(np.mean(x[c]))

    x = limitar(x, techo_db)

    # La saturacion del limitador es no lineal y puede reintroducir una
    # pequena continua. Se quita otra vez y se reajusta la escala, en ese
    # orden: restar la media puede empujar una muestra por encima del techo,
    # asi que el reescalado va DESPUES y garantiza que el pico lo respeta.
    techo = db_to_lin(techo_db)
    for c in range(2):
        x[c] = x[c] - float(np.mean(x[c]))
    pico_final = float(np.max(np.abs(x)))
    if pico_final > techo:
        x = x * (techo / pico_final)

    informe = {
        "picoDbfs": round(lin_to_db(float(np.max(np.abs(x)))), 2),
        "lufsAprox": round(lufs_aprox(x, sr), 2),
        "offsetContinua": [round(float(np.mean(x[0])), 8), round(float(np.mean(x[1])), 8)],
        "objetivoLufs": objetivo_lufs,
        "reduccionCompresorDb": round(reduccion, 2),
        "ajusteNivelDb": round(ajuste_db, 2),
        "notaLufs": "Aproximacion BS.1770 sin puerta relativa; orientativa, no certificable.",
    }
    return x, informe


# ------------------------------------------------------------ escritura

def escribir_wav(ruta: Path, stereo: np.ndarray, sr: int = SR, bits: int = 24) -> dict:
    """Escribe un WAV PCM entrelazado. 24 bits por defecto (maestro)."""
    x = np.clip(stereo, -1.0, 1.0)
    inter = x.T.reshape(-1)

    ruta.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(ruta), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(bits // 8)
        w.setframerate(sr)
        if bits == 24:
            q = np.round(inter * 8388607.0).astype(np.int32)
            raw = bytearray()
            for v in q:
                raw += struct.pack("<i", int(v))[:3]
            w.writeframes(bytes(raw))
        elif bits == 16:
            w.writeframes(np.round(inter * 32767.0).astype("<i2").tobytes())
        else:
            raise ValueError("Solo 16 o 24 bits.")

    return {
        "ruta": str(ruta),
        "bytes": ruta.stat().st_size,
        "segundos": round(stereo.shape[1] / sr, 3),
        "sr": sr,
        "bits": bits,
        "canales": 2,
    }


def escribir_lrc(ruta: Path, timeline: dict, part: sc.Partitura) -> None:
    """Escribe la letra en LRC mejorado (con tiempos por palabra)."""
    def stamp(t):
        m, s = divmod(max(0.0, t), 60)
        return f"[{int(m):02d}:{s:05.2f}]"

    def stamp_w(t):
        m, s = divmod(max(0.0, t), 60)
        return f"<{int(m):02d}:{s:05.2f}>"

    out = [
        f"[ti:{part.titulo}]",
        f"[au:{part.meta.get('compositor', 'Audit Sound Music Studio')}]",
        f"[ar:{part.meta.get('interprete', 'Audit Sound Music Studio')}]",
        "[by:Audit Sound Music Studio - sincronizacion derivada de partitura]",
        "",
    ]
    for ln in timeline["lines"]:
        if ln.get("words"):
            cuerpo = " ".join(f"{stamp_w(w['start'])}{w['text']}" for w in ln["words"])
        else:
            cuerpo = ln["text"]
        out.append(f"{stamp(ln['start'])}{cuerpo}")
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text("\n".join(out) + "\n", encoding="utf-8")


# ----------------------------------------------------------------- CLI

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Renderiza una partitura de Audit Sound Music Studio.")
    ap.add_argument("partitura", help="Ruta del JSON de la partitura.")
    ap.add_argument("--salida", "-o", required=True, help="Directorio de salida.")
    ap.add_argument("--transportar", type=int, default=0, help="Semitonos de transposicion.")
    ap.add_argument("--tempo", type=float, default=None, help="Tempo en negras por minuto.")
    ap.add_argument("--lufs", type=float, default=-14.0, help="Sonoridad objetivo.")
    ap.add_argument("--bits", type=int, default=24, choices=(16, 24))
    ap.add_argument("--silencioso", action="store_true")
    args = ap.parse_args(argv)

    verbose = not args.silencioso
    part = sc.cargar(args.partitura)
    if args.transportar:
        part = part.transportar(args.transportar)
    if args.tempo:
        part = part.cambiar_tempo(args.tempo)

    if verbose:
        print(f"Partitura: {part.titulo}", file=sys.stderr)
        print(f"  tempo {part.tempo_bpm} bpm · compas {part.compas[0]}/{part.compas[1]} · "
              f"{part.tonalidad} · transposicion {part.transposicion:+d}", file=sys.stderr)
        print(f"  duracion {part.duracion_segundos:.2f} s · {len(part.pistas)} pistas", file=sys.stderr)

    stereo, informe_mezcla = mezclar(part, verbose=verbose)
    maestro, informe_master = masterizar(stereo, objetivo_lufs=args.lufs)

    salida = Path(args.salida)
    base = salida.name
    info_wav = escribir_wav(salida / f"{base}.wav", maestro, bits=args.bits)

    timeline = part.timeline_letras()
    (salida / f"{base}.letras.json").write_text(
        json.dumps(timeline, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    escribir_lrc(salida / f"{base}.lrc", timeline, part)

    acordes = part.cifrado_completo()
    (salida / f"{base}.acordes.json").write_text(
        json.dumps({"titulo": part.titulo, "tonalidad": part.tonalidad,
                    "compas": list(part.compas), "progresion": acordes},
                   ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    informe = {
        "titulo": part.titulo,
        "tempoBpm": part.tempo_bpm,
        "tonalidad": part.tonalidad,
        "transposicion": part.transposicion,
        "compas": list(part.compas),
        "audio": info_wav,
        "mezcla": informe_mezcla,
        "master": informe_master,
        "letras": {
            "frases": len(timeline["lines"]),
            "palabras": sum(len(l.get("words", [])) for l in timeline["lines"]),
            "metodoSincronizacion": "derivado-de-partitura (exacto, no estimado)",
            "primeraFrase": timeline["lines"][0]["start"] if timeline["lines"] else None,
            "ultimaFrase": timeline["lines"][-1]["end"] if timeline["lines"] else None,
        },
        "acordes": len(acordes),
        "determinista": True,
    }
    (salida / f"{base}.produccion.json").write_text(
        json.dumps(informe, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if verbose:
        print(f"\nWAV      {info_wav['ruta']} ({info_wav['bytes']:,} bytes, {info_wav['segundos']} s)", file=sys.stderr)
        print(f"Pico     {informe_master['picoDbfs']} dBFS", file=sys.stderr)
        print(f"Sonoridad{informe_master['lufsAprox']:>7} LUFS (aprox.)", file=sys.stderr)
        print(f"Letras   {informe['letras']['frases']} frases, {informe['letras']['palabras']} palabras", file=sys.stderr)
    print(json.dumps(informe, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
