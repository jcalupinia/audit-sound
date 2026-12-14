"""Audit Sound Music Studio - Primitivas de sintesis y proceso de senal.

Todo el modulo es determinista: el unico azar procede de un generador con
semilla explicita, de modo que renderizar dos veces la misma partitura produce
bit a bit el mismo WAV. Eso es lo que permite verificar una produccion y
auditarla despues.

No depende de ninguna libreria de audio: solo numpy. El encoding a MP3 lo hace
ffmpeg, fuera de este modulo.
"""

from __future__ import annotations

import numpy as np

SR = 48000  # frecuencia de muestreo de trabajo


# --------------------------------------------------------------- utilidades

def rng(seed: int) -> np.random.Generator:
    """Generador con semilla. Toda fuente de ruido del estudio pasa por aqui."""
    return np.random.default_rng(seed)


def db_to_lin(db: float) -> float:
    return float(10.0 ** (db / 20.0))


def lin_to_db(x: float) -> float:
    return float(20.0 * np.log10(max(abs(x), 1e-12)))


def note_to_hz(midi: float) -> float:
    """MIDI 69 = La4 = 440 Hz."""
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


_PITCH_CLASS = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}
_SOLFEO = {"do": 0, "re": 2, "mi": 4, "fa": 5, "sol": 7, "la": 9, "si": 11}


def parse_note(name: str) -> int:
    """Convierte 'D4', 'F#4', 'Bb3', 're4' o 'fa#4' a numero MIDI.

    Acepta notacion anglosajona y solfeo latino, porque la partitura de una
    obra ecuatoriana se escribe con la segunda y los motores con la primera.
    """
    s = str(name).strip().lower().replace("♯", "#").replace("♭", "b")
    for sol, pc in sorted(_SOLFEO.items(), key=lambda kv: -len(kv[0])):
        if s.startswith(sol):
            rest = s[len(sol):]
            base = pc
            break
    else:
        if not s or s[0] not in _PITCH_CLASS:
            raise ValueError(f"Nota no reconocida: {name!r}")
        base = _PITCH_CLASS[s[0]]
        rest = s[1:]

    while rest and rest[0] in "#b":
        base += 1 if rest[0] == "#" else -1
        rest = rest[1:]

    if not rest:
        raise ValueError(f"Nota sin octava: {name!r}")
    octave = int(rest)
    return base + 12 * (octave + 1)


# ----------------------------------------------------------------- envolventes

def adsr(n: int, attack: float, decay: float, sustain: float, release: float,
         sr: int = SR) -> np.ndarray:
    """Envolvente ADSR de n muestras. Los tiempos en segundos."""
    a = max(1, int(attack * sr))
    d = max(1, int(decay * sr))
    r = max(1, int(release * sr))
    s = max(0, n - a - d - r)

    env = np.concatenate([
        np.linspace(0.0, 1.0, a, endpoint=False),
        np.linspace(1.0, sustain, d, endpoint=False),
        np.full(s, sustain),
        np.linspace(sustain, 0.0, r),
    ])
    return _fit(env, n)


def exp_decay(n: int, tau: float, sr: int = SR) -> np.ndarray:
    """Caida exponencial con constante de tiempo tau (segundos)."""
    t = np.arange(n) / sr
    return np.exp(-t / max(tau, 1e-4))


def percussive_env(n: int, attack: float, tau: float, sr: int = SR) -> np.ndarray:
    """Ataque corto + caida exponencial. Para cuerdas pulsadas y percusion."""
    a = max(1, int(attack * sr))
    env = exp_decay(n, tau, sr)
    env[:a] *= np.linspace(0.0, 1.0, a)
    return env


def fade(x: np.ndarray, ms: float = 5.0, sr: int = SR) -> np.ndarray:
    """Suaviza los extremos para que ninguna nota empiece ni acabe con un click."""
    n = min(len(x) // 2, max(1, int(ms * sr / 1000)))
    if n < 2:
        return x
    ramp = np.linspace(0.0, 1.0, n)
    y = x.copy()
    y[:n] *= ramp
    y[-n:] *= ramp[::-1]
    return y


def _fit(x: np.ndarray, n: int) -> np.ndarray:
    if len(x) == n:
        return x
    if len(x) > n:
        return x[:n]
    return np.concatenate([x, np.full(n - len(x), x[-1] if len(x) else 0.0)])


# ----------------------------------------------------------------- filtros

def one_pole_lp(x: np.ndarray, cutoff: float, sr: int = SR) -> np.ndarray:
    """Paso bajo de un polo. Barato y suficiente para dar calidez."""
    if cutoff >= sr / 2:
        return x
    a = float(np.exp(-2.0 * np.pi * cutoff / sr))
    # Recurrencia y[n] = (1-a)x[n] + a*y[n-1], vectorizada con lfilter manual.
    return _recursive(x, 1.0 - a, a)


def one_pole_hp(x: np.ndarray, cutoff: float, sr: int = SR) -> np.ndarray:
    """Paso alto de un polo: la senal menos su propia parte grave."""
    return x - one_pole_lp(x, cutoff, sr)


def fftconv(x: np.ndarray, h: np.ndarray) -> np.ndarray:
    """Convolucion por FFT, recortada a la longitud de x.

    Un filtro IIR estable equivale a un FIR con su respuesta al impulso
    truncada donde deja de importar. Convolucionar por FFT cuesta
    O(n log n) frente al O(n) de un bucle de Python que, a 48 kHz y varios
    minutos de audio, son decenas de millones de iteraciones interpretadas.
    """
    n = len(x) + len(h) - 1
    size = 1 << (int(n - 1).bit_length())
    X = np.fft.rfft(x, size)
    H = np.fft.rfft(h, size)
    return np.fft.irfft(X * H, size)[:len(x)]


def _onepole_ir(b0: float, a1: float, eps: float = 1e-9) -> np.ndarray:
    """Respuesta al impulso de y[n] = b0*x[n] + a1*y[n-1], truncada en eps."""
    if a1 <= 0.0:
        return np.array([b0], dtype=np.float64)
    k = int(np.ceil(np.log(eps) / np.log(min(a1, 1 - 1e-12)))) + 1
    k = int(np.clip(k, 1, 1 << 17))
    return b0 * (a1 ** np.arange(k, dtype=np.float64))


def _recursive(x: np.ndarray, b0: float, a1: float) -> np.ndarray:
    """y[n] = b0*x[n] + a1*y[n-1], resuelto por convolucion."""
    xs = np.asarray(x, dtype=np.float64)
    h = _onepole_ir(b0, a1)
    if len(h) == 1:
        return xs * h[0]
    return fftconv(xs, h)


def _biquad_ir(b: tuple, a: tuple, eps: float = 1e-9) -> np.ndarray:
    """Respuesta al impulso de un biquad, truncada donde cae por debajo de eps.

    La longitud se deduce del radio de los polos: r = sqrt(a2).
    """
    b0, b1, b2 = b
    a1, a2 = a
    r = float(np.sqrt(abs(a2))) if abs(a2) > 0 else 0.0
    if r >= 1.0 - 1e-9:
        k = 1 << 16
    else:
        k = int(np.ceil(np.log(eps) / np.log(max(r, 1e-6)))) + 8
    k = int(np.clip(k, 8, 1 << 16))

    h = np.empty(k, dtype=np.float64)
    z1 = z2 = 0.0
    for i in range(k):
        xi = 1.0 if i == 0 else 0.0
        out = b0 * xi + z1
        z1 = b1 * xi - a1 * out + z2
        z2 = b2 * xi - a2 * out
        h[i] = out
    return h


def biquad(x: np.ndarray, b: tuple, a: tuple) -> np.ndarray:
    """Biquad resuelto por convolucion con su respuesta al impulso."""
    return fftconv(np.asarray(x, dtype=np.float64), _biquad_ir(b, a))


def peaking_eq(x: np.ndarray, freq: float, gain_db: float, q: float = 0.9,
               sr: int = SR) -> np.ndarray:
    """Campana de ecualizacion. Formulas del Audio EQ Cookbook."""
    if abs(gain_db) < 1e-3:
        return x
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * freq / sr
    alpha = np.sin(w0) / (2.0 * q)
    cw = np.cos(w0)
    b0 = 1 + alpha * A
    b1 = -2 * cw
    b2 = 1 - alpha * A
    a0 = 1 + alpha / A
    a1 = -2 * cw
    a2 = 1 - alpha / A
    return biquad(x, (b0 / a0, b1 / a0, b2 / a0), (a1 / a0, a2 / a0))


def high_shelf(x: np.ndarray, freq: float, gain_db: float, sr: int = SR) -> np.ndarray:
    """Estante de agudos, para abrir o cerrar el brillo de un bus."""
    if abs(gain_db) < 1e-3:
        return x
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * freq / sr
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / 2.0 * np.sqrt((A + 1 / A) * (1 / 0.9 - 1) + 2)
    sq = 2.0 * np.sqrt(A) * alpha
    b0 = A * ((A + 1) + (A - 1) * cw + sq)
    b1 = -2 * A * ((A - 1) + (A + 1) * cw)
    b2 = A * ((A + 1) + (A - 1) * cw - sq)
    a0 = (A + 1) - (A - 1) * cw + sq
    a1 = 2 * ((A - 1) - (A + 1) * cw)
    a2 = (A + 1) - (A - 1) * cw - sq
    return biquad(x, (b0 / a0, b1 / a0, b2 / a0), (a1 / a0, a2 / a0))


# ------------------------------------------------------------- saturacion

def soft_clip(x: np.ndarray, drive: float = 1.0) -> np.ndarray:
    """Saturacion suave por tangente hiperbolica. Da cuerpo sin distorsionar."""
    if drive <= 0:
        return x
    return np.tanh(x * (1.0 + drive)) / np.tanh(1.0 + drive)


# ------------------------------------------------------------------ reverb

def _bloques(x: np.ndarray, d: int) -> tuple[np.ndarray, int]:
    """Reparte x en filas de d muestras, rellenando la ultima."""
    filas = int(np.ceil(len(x) / d))
    pad = filas * d - len(x)
    y = np.concatenate([x, np.zeros(pad)]) if pad else x.copy()
    return y.reshape(filas, d), filas


def _comb(x: np.ndarray, d: int, g: float) -> np.ndarray:
    """Peine con realimentacion: y[i] = x[i] + g*y[i-d]."""
    filas, n = _bloques(x, d)
    out = np.empty_like(filas)
    out[0] = filas[0]
    for r in range(1, n):
        out[r] = filas[r] + g * out[r - 1]
    return out.reshape(-1)[:len(x)]


def _allpass(x: np.ndarray, d: int, g: float) -> np.ndarray:
    """Paso-todo: y[i] = -g*x[i] + x[i-d] + g*y[i-d]."""
    filas, n = _bloques(x, d)
    out = np.empty_like(filas)
    out[0] = -g * filas[0]
    for r in range(1, n):
        out[r] = -g * filas[r] + filas[r - 1] + g * out[r - 1]
    return out.reshape(-1)[:len(x)]


def schroeder_reverb(x: np.ndarray, room: float = 0.6, mix: float = 0.22,
                     sr: int = SR, seed: int = 7) -> np.ndarray:
    """Reverberacion Schroeder: cuatro peines en paralelo y dos paso-todo.

    No pretende competir con una convolucion; da el aire que necesita una
    grabacion acustica para no sonar a maqueta seca.
    """
    if mix <= 0:
        return x

    # Retardos primos entre si para que las resonancias no se alineen.
    comb_ms = np.array([29.7, 37.1, 41.1, 43.7])
    comb_gain = 0.78 * np.clip(room, 0.05, 0.95)

    cola = int(0.4 * sr)
    src = np.concatenate([np.asarray(x, dtype=np.float64), np.zeros(cola)])
    wet = np.zeros(len(src), dtype=np.float64)

    # Peine con realimentacion: buf[i] = src[i] + g*buf[i-d]. Cada bloque de d
    # muestras depende solo del bloque anterior, asi que se resuelve por filas.
    for ms in comb_ms:
        d = max(1, int(ms * sr / 1000))
        wet += _comb(src, d, comb_gain) * 0.25

    # Paso-todo de Schroeder, dispersa los ecos sin colorear el espectro.
    for ms, g in ((5.0, 0.7), (1.7, 0.7)):
        d = max(1, int(ms * sr / 1000))
        wet = _allpass(wet, d, g)

    wet = one_pole_lp(wet, 5200.0, sr)   # la sala absorbe los agudos
    wet = wet[:len(x)]

    peak = np.max(np.abs(wet)) or 1.0
    wet = wet / peak * (np.max(np.abs(x)) or 1.0)
    return (1.0 - mix) * x + mix * wet


# --------------------------------------------------------- cuerda pulsada

def karplus_strong(freq: float, dur: float, gen: np.random.Generator,
                   damping: float = 0.996, brightness: float = 0.5,
                   sr: int = SR) -> np.ndarray:
    """Cuerda pulsada (Karplus-Strong extendido).

    Es el metodo correcto para una guitarra acustica: el timbre nace de la
    fisica de la cuerda, no de apilar armonicos a mano, y por eso el ataque y
    la caida suenan a pulsacion real.
    """
    n = max(2, int(round(sr / max(freq, 20.0))))
    total = max(n + 1, int(dur * sr))

    # Excitacion: ruido filtrado. Menos brillo = pulsacion con yema; mas = una.
    exc = gen.standard_normal(n)
    if brightness < 1.0:
        k = max(1, int((1.0 - brightness) * 6))
        kernel = np.ones(k) / k
        exc = np.convolve(exc, kernel, mode="same")
    exc /= (np.max(np.abs(exc)) or 1.0)

    # Filtro de bucle de dos puntos: promediar = perder agudos en cada vuelta,
    # que es exactamente como se apaga una cuerda.
    #
    # La recurrencia buf[i] = g*(buf[i-n] + buf[i-n+1])/2 solo mira una vuelta
    # atras, asi que si se dispone el buffer en filas de n muestras, cada fila
    # depende unicamente de la anterior y se calcula de una vez. Son total/n
    # iteraciones en lugar de total: con una cuerda de 440 Hz, 880 en vez de
    # 96000.
    filas = int(np.ceil(total / n))
    buf = np.zeros((filas + 1, n), dtype=np.float64)
    buf[0, :] = exc
    g = damping * 0.5
    for r in range(1, filas + 1):
        prev = buf[r - 1]
        # Columnas 0..n-2: dependen solo de la fila anterior.
        buf[r, :n - 1] = g * (prev[:n - 1] + prev[1:])
        # Columna n-1: su vecina "i-n+1" es la columna 0 de ESTA fila.
        buf[r, n - 1] = g * (prev[n - 1] + buf[r, 0])

    return fade(buf.reshape(-1)[:total], 3.0, sr)
