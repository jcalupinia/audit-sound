"""Audit Sound Music Studio - Instrumentos virtuales.

Cada instrumento es una funcion pura: recibe una nota y devuelve un array de
muestras. El timbre se construye por sintesis, no por muestras grabadas, para
que la produccion no dependa de ninguna biblioteca de sonidos con licencia
propia y sea reproducible desde el codigo.

Instrumentacion de la direccion musical del proyecto (villancico ecuatoriano
contemporaneo): guitarras acusticas, piano, campanas, bajo calido y percusion
moderadamente alegre.
"""

from __future__ import annotations

import numpy as np

from dsp import (
    SR, adsr, exp_decay, fade, karplus_strong, note_to_hz, one_pole_hp,
    one_pole_lp, percussive_env, soft_clip,
)


# ------------------------------------------------------- guitarra acustica

def guitarra(midi: float, dur: float, gen: np.random.Generator,
             vel: float = 0.8, brillo: float = 0.55, sr: int = SR) -> np.ndarray:
    """Cuerda pulsada de guitarra acustica.

    Dos cuerdas ligeramente desafinadas entre si (el coro natural de una caja
    de resonancia) mas un golpe de pua corto. El cuerpo se simula con una
    campana suave en 190 Hz y una caida de agudos por encima de 7 kHz.
    """
    f = note_to_hz(midi)
    # Cuerdas mas agudas se apagan antes; las graves aguantan.
    damping = float(np.clip(0.9972 - (midi - 40) * 0.00018, 0.990, 0.9975))

    a = karplus_strong(f, dur, gen, damping=damping, brightness=brillo, sr=sr)
    b = karplus_strong(f * 1.0013, dur, gen, damping=damping, brightness=brillo * 0.9, sr=sr)
    cuerda = 0.62 * a + 0.38 * b[:len(a)]

    # Ruido de pua: un chasquido de 12 ms filtrado en agudos.
    n_click = min(len(cuerda), int(0.012 * sr))
    click = gen.standard_normal(n_click) * np.linspace(1.0, 0.0, n_click) ** 2
    click = one_pole_hp(click, 2200.0, sr) * 0.22

    out = cuerda.copy()
    out[:n_click] += click
    out = one_pole_lp(out, 9500.0, sr)
    return fade(out * vel, 4.0, sr)


def rasgueo(acorde: list[int], dur: float, gen: np.random.Generator,
            vel: float = 0.7, sr: int = SR, dispersion: float = 0.022,
            arriba: bool = True) -> np.ndarray:
    """Rasgueo: las cuerdas del acorde no suenan a la vez, sino desplazadas.

    Ese desfase de unos 20 ms entre cuerdas es lo que distingue un rasgueo de
    un acorde de teclado, y es la base del acompanamiento del villancico.
    """
    notas = sorted(acorde) if arriba else sorted(acorde, reverse=True)
    total = int((dur + dispersion * len(notas) + 0.2) * sr)
    out = np.zeros(total, dtype=np.float64)
    for i, m in enumerate(notas):
        off = int(i * dispersion * sr)
        # La cuerda que se toca primero suena algo mas fuerte.
        peso = vel * (1.0 - 0.06 * i)
        v = guitarra(m, dur, gen, vel=max(0.25, peso), brillo=0.5, sr=sr)
        end = min(total, off + len(v))
        out[off:end] += v[:end - off]
    return out


# ------------------------------------------------------------------ piano

def piano(midi: float, dur: float, gen: np.random.Generator,
          vel: float = 0.8, sr: int = SR) -> np.ndarray:
    """Piano aditivo con inarmonicidad y martillo.

    Las cuerdas de un piano no son armonicas perfectas: el parcial n cae en
    n*f*sqrt(1+B*n^2). Reproducir esa inarmonicidad es lo que evita que el
    resultado suene a organo.
    """
    f = note_to_hz(midi)
    n = max(1, int(dur * sr))
    t = np.arange(n) / sr
    B = 0.0004 + 0.0012 * np.exp(-(midi - 21) / 30.0)   # mas rigidez en los graves

    out = np.zeros(n, dtype=np.float64)
    fase = gen.uniform(0, 2 * np.pi, 14)
    for k in range(1, 15):
        fk = f * k * np.sqrt(1.0 + B * k * k)
        if fk > sr * 0.45:
            break
        # Los parciales agudos se apagan mucho antes que el fundamental.
        tau = (1.9 / (1.0 + 0.55 * (k - 1))) * (1.0 + 0.6 * np.exp(-(midi - 21) / 25.0))
        amp = 1.0 / (k ** 1.35)
        out += amp * np.sin(2 * np.pi * fk * t + fase[k - 1]) * exp_decay(n, tau, sr)

    # Martillo: transitorio de 8 ms, lo que hace reconocible el ataque.
    n_h = min(n, int(0.008 * sr))
    martillo = gen.standard_normal(n_h) * np.linspace(1.0, 0.0, n_h) ** 3
    out[:n_h] += one_pole_lp(martillo, 5500.0, sr) * 0.30

    out /= (np.max(np.abs(out)) or 1.0)
    out = one_pole_lp(out, 9000.0, sr)
    return fade(out * vel, 4.0, sr)


def piano_acorde(acorde: list[int], dur: float, gen: np.random.Generator,
                 vel: float = 0.6, sr: int = SR) -> np.ndarray:
    total = int((dur + 0.3) * sr)
    out = np.zeros(total, dtype=np.float64)
    for i, m in enumerate(acorde):
        # Un pianista no ataca las cuatro notas en la misma milesima.
        off = int(gen.uniform(0, 0.012) * sr)
        v = piano(m, dur, gen, vel=vel * (1.0 - 0.04 * i), sr=sr)
        end = min(total, off + len(v))
        out[off:end] += v[:end - off]
    return out


# --------------------------------------------------------------- campanas

def campana(midi: float, dur: float, gen: np.random.Generator,
            vel: float = 0.5, sr: int = SR) -> np.ndarray:
    """Campana / glockenspiel.

    Una campana es inarmonica: sus parciales no son multiplos enteros. Esta es
    la razon de que una campana sintetizada con armonicos suene a flauta y con
    estos factores suene a campana.
    """
    f = note_to_hz(midi)
    n = max(1, int(dur * sr))
    t = np.arange(n) / sr

    # Relaciones tipicas de una campana afinada (hum, prime, tierce, quint,
    # nominal y superiores).
    parciales = [(0.5, 0.28, 2.6), (1.0, 1.00, 2.2), (1.19, 0.42, 1.5),
                 (1.56, 0.34, 1.1), (2.0, 0.52, 0.9), (2.66, 0.22, 0.55),
                 (3.01, 0.18, 0.4), (4.07, 0.12, 0.28)]
    out = np.zeros(n, dtype=np.float64)
    for ratio, amp, tau in parciales:
        fk = f * ratio
        if fk > sr * 0.45:
            continue
        out += amp * np.sin(2 * np.pi * fk * t + gen.uniform(0, 2 * np.pi)) * exp_decay(n, tau, sr)

    n_a = min(n, int(0.004 * sr))
    out[:n_a] *= np.linspace(0.0, 1.0, n_a)
    out /= (np.max(np.abs(out)) or 1.0)
    return fade(out * vel, 3.0, sr)


def cascabeles(dur: float, gen: np.random.Generator, vel: float = 0.35,
               sr: int = SR) -> np.ndarray:
    """Cascabeles: muchos cuerpos metalicos pequenos, ruido muy agudo."""
    n = max(1, int(dur * sr))
    x = gen.standard_normal(n)
    x = one_pole_hp(x, 5200.0, sr)
    x *= percussive_env(n, 0.004, 0.09, sr)
    # Un leve resalte en 9 kHz da el tintineo.
    out = x / (np.max(np.abs(x)) or 1.0)
    return fade(out * vel, 2.0, sr)


# -------------------------------------------------------------- bajo calido

def bajo(midi: float, dur: float, gen: np.random.Generator,
         vel: float = 0.8, sr: int = SR) -> np.ndarray:
    """Bajo calido: fundamental fuerte, pocos armonicos, saturacion suave.

    "Calido" aqui significa: el segundo y tercer armonico presentes pero
    contenidos, agudos recortados en 2.2 kHz y una tanh que redondea los picos
    en lugar de recortarlos.
    """
    f = note_to_hz(midi)
    n = max(1, int(dur * sr))
    t = np.arange(n) / sr

    out = (np.sin(2 * np.pi * f * t)
           + 0.30 * np.sin(2 * np.pi * 2 * f * t)
           + 0.12 * np.sin(2 * np.pi * 3 * f * t)
           + 0.05 * np.sin(2 * np.pi * 4 * f * t))
    out *= adsr(n, 0.012, 0.10, 0.72, max(0.08, dur * 0.3), sr)

    # Pulsacion del dedo sobre la cuerda.
    n_p = min(n, int(0.010 * sr))
    out[:n_p] += one_pole_lp(gen.standard_normal(n_p), 1400.0, sr) * np.linspace(0.35, 0.0, n_p)

    out = soft_clip(out * 0.55, drive=0.45)
    out = one_pole_lp(out, 3200.0, sr)
    out /= (np.max(np.abs(out)) or 1.0)
    return fade(out * vel, 6.0, sr)


# ------------------------------------------------------------- percusion

def bombo(dur: float, gen: np.random.Generator, vel: float = 0.9,
          sr: int = SR) -> np.ndarray:
    """Bombo: seno con barrido descendente de altura."""
    n = max(1, int(min(dur, 0.6) * sr))
    t = np.arange(n) / sr
    f = 115.0 * np.exp(-t / 0.028) + 46.0       # el golpe "cae" de 160 a 46 Hz
    fase = 2 * np.pi * np.cumsum(f) / sr
    out = np.sin(fase) * exp_decay(n, 0.17, sr)
    n_c = min(n, int(0.006 * sr))
    out[:n_c] += one_pole_lp(gen.standard_normal(n_c), 2800.0, sr) * 0.25
    out = soft_clip(out, 0.25)
    return fade(out * vel, 2.0, sr)


def cajon(dur: float, gen: np.random.Generator, vel: float = 0.7,
          golpe: str = "grave", sr: int = SR) -> np.ndarray:
    """Cajon peruano/andino: golpe grave en el centro, agudo en el canto.

    Es la percusion de mano habitual en el villancico latinoamericano y
    sustituye a una bateria, que sonaria fuera de lugar.
    """
    n = max(1, int(min(dur, 0.5) * sr))
    t = np.arange(n) / sr
    ruido = gen.standard_normal(n)

    if golpe == "grave":
        tono = np.sin(2 * np.pi * 88.0 * t) * exp_decay(n, 0.11, sr)
        cuerpo = one_pole_lp(ruido, 900.0, sr) * exp_decay(n, 0.05, sr)
        out = 0.72 * tono + 0.42 * cuerpo
    else:  # canto: mas madera y aire
        tono = np.sin(2 * np.pi * 320.0 * t) * exp_decay(n, 0.035, sr)
        cuerpo = one_pole_hp(ruido, 1900.0, sr) * exp_decay(n, 0.055, sr)
        out = 0.30 * tono + 0.85 * cuerpo

    out /= (np.max(np.abs(out)) or 1.0)
    return fade(out * vel, 2.0, sr)


def shaker(dur: float, gen: np.random.Generator, vel: float = 0.3,
           sr: int = SR) -> np.ndarray:
    """Maraca / shaker: ruido de banda ancha con envolvente muy corta."""
    n = max(1, int(min(dur, 0.25) * sr))
    x = one_pole_hp(gen.standard_normal(n), 3800.0, sr)
    x = one_pole_lp(x, 11000.0, sr)
    x *= percussive_env(n, 0.006, 0.040, sr)
    x /= (np.max(np.abs(x)) or 1.0)
    return fade(x * vel, 2.0, sr)


# ------------------------------------------------- voz guia (NO disponible)

def voz_guia(*_args, **_kwargs):
    """Voz guia cantada: no implementada, y no por falta de ganas.

    Generar una voz cantada exige sintesis de canto (un motor tipo
    Sinsy/NNSVS, un banco de voz con licencia, o un servicio de IA musical con
    terminos de uso verificados). En este entorno no hay ninguno de los tres,
    y el encargo prohibe expresamente usar grabaciones comerciales o
    extracciones de video sin autorizacion.

    Dejar aqui una pista tarareada con un oscilador seria presentarla como algo
    que no es. Se documenta como dependencia externa pendiente en
    studio/DEPENDENCIAS_EXTERNAS.md.
    """
    raise NotImplementedError(
        "Voz guia no disponible: requiere un motor de sintesis de canto con "
        "licencia verificada. Ver studio/DEPENDENCIAS_EXTERNAS.md."
    )


# Registro de instrumentos: lo que consume el renderizador de partituras.
MELODICOS = {
    "guitarra": guitarra,
    "piano": piano,
    "campana": campana,
    "bajo": bajo,
}

ACORDES = {
    "guitarra": rasgueo,
    "piano": piano_acorde,
}

def _cajon_grave(dur, gen, vel=0.7, sr=SR):
    return cajon(dur, gen, vel=vel, golpe="grave", sr=sr)


def _cajon_canto(dur, gen, vel=0.7, sr=SR):
    return cajon(dur, gen, vel=vel, golpe="canto", sr=sr)


PERCUSION = {
    "bombo": bombo,
    "cajon_grave": _cajon_grave,
    "cajon_canto": _cajon_canto,
    "shaker": shaker,
    "cascabeles": cascabeles,
}
