"""Partitura del piloto: «Ya viene el Niñito» - ambientacion Audit Sound.

QUE ES Y QUE NO ES ESTA PIEZA
-----------------------------
LETRA: tradicional, de dominio publico. Los autores a quienes se atribuye
  murieron en 1773 (Fray Fernando de Jesus Larrea, OFM) y en 1935 (Salvador
  Bustamante Celi); con el plazo de vida mas 70 anos del COESCCI, el texto
  esta fuera de proteccion. La primera frase esta confirmada contra el titulo
  que publica Hymnary ("Ya Viene el Niñito, Jugando Entre Flores"); el resto
  del cuarteto procede de la transmision oral comun y NO se ha podido cotejar
  contra una edicion impresa en este entorno. El estribillo es texto propio
  escrito para el proyecto. Cada frase lleva su estado en `procedencia`.

MUSICA: enteramente original de Audit Sound Music Studio. NO es una
  transcripcion de la melodia de Salvador Bustamante Celi. Esa melodia esta en
  dominio publico y podria usarse, pero su transcripcion autorizada no fue
  accesible en este entorno (IMSLP y Hymnary quedaron tras un desafio
  anti-bot). Ver studio/DEPENDENCIAS_EXTERNAS.md.

  No se ha copiado la grabacion, los arreglos ni las voces de la version de
  Jorge Luis del Hierro y Mariela Condo, citada en el encargo unicamente como
  referencia de estilo general.

DIRECCION MUSICAL: identidad navidena ecuatoriana contemporanea - guitarras
  acusticas, piano, campanas, bajo calido, percusion de cajon moderadamente
  alegre, compas de 6/8, melodia de ambito reducido (una novena) para que una
  familia pueda cantarla.

Genera el JSON de partitura:
    python3 ya_viene_el_ninito.py > ya_viene_el_ninito.json
"""

from __future__ import annotations

import json
import sys

# ------------------------------------------------------------- parametros

TEMPO = 114.0            # negras por minuto -> negra con puntillo ~76
COMPAS = (6, 8)
BAR = 3.0                # un compas de 6/8 = 3 negras
E = 0.5                  # una corchea
TONALIDAD = "Re mayor"

# ------------------------------------------------------------------ letra
# (silaba, nota, duracion en negras). `None` en la nota = silencio.
# Melodia original; ambito Re4 - Mi5 (una novena), canturreable sin esfuerzo.

ESTROFA_1A = [  # "Ya viene el Niñito"
    ("Ya", "A4", E), ("vie", "D5", E), ("ne", "D5", E),
    ("el", "E5", E), ("Ni", "D5", E), ("ñi", "B4", E),
    ("to", "A4", 1.5),
]
ESTROFA_1B = [  # "jugando entre flores"
    ("ju", "A4", E), ("gan", "B4", E), ("do", "C#5", E),
    ("en", "D5", E), ("tre", "B4", E), ("flo", "A4", E),
    ("res", "F#4", 1.5),
]
ESTROFA_1C = [  # "y los pajarillos"
    ("y", "F#4", E), ("los", "G4", E), ("pa", "A4", E),
    ("ja", "B4", E), ("ri", "A4", E), ("llos", "G4", E),
    ("", None, 1.5),
]
ESTROFA_1D = [  # "le cantan amores"
    ("le", "G4", E), ("can", "A4", E), ("tan", "B4", E),
    ("a", "A4", E), ("mo", "F#4", E), ("res", "E4", E),
    ("", None, 1.5),
]

ESTRIBILLO_A = [  # "Duerme, Niño lindo"  (texto propio)
    ("Duer", "D5", 1.0), ("me", "C#5", E),
    ("Ni", "B4", E), ("ño", "A4", E), ("lin", "B4", E),
    ("do", "A4", 1.5),
]
ESTRIBILLO_B = [  # "que la noche es clara"  (texto propio)
    ("que", "A4", E), ("la", "B4", E), ("no", "D5", E),
    ("che", "D5", E), ("es", "C#5", E), ("cla", "B4", E),
    ("ra", "A4", 1.5),
]
ESTRIBILLO_C = [  # "y en Loja los campos"  (texto propio)
    ("y en", "B4", E), ("Lo", "D5", E), ("ja", "E5", E),
    ("los", "D5", E), ("cam", "B4", E), ("pos", "A4", E),
    ("", None, 1.5),
]
ESTRIBILLO_D = [  # "te cantan el alba"  (texto propio)
    ("te", "A4", E), ("can", "B4", E), ("tan", "A4", E),
    ("el", "F#4", E), ("al", "E4", E), ("ba", "D4", 1.0),
    ("", None, 1.0),
]

ESTROFA_2A = [  # "Pastores y reyes"  (texto propio)
    ("Pas", "A4", E), ("to", "D5", E), ("res", "D5", E),
    ("y", "E5", E), ("re", "D5", E), ("yes", "B4", E),
    ("", None, 1.5),
]
ESTROFA_2B = [  # "le traen sus amores"  (texto propio)
    ("le", "A4", E), ("tra", "B4", E), ("en", "C#5", E),
    ("sus", "D5", E), ("a", "B4", E), ("mo", "A4", E),
    ("res", "F#4", 1.5),
]

FRASES = [
    ("Ya viene el Niñito",   ESTROFA_1A,   "tradicional-confirmada"),
    ("jugando entre flores", ESTROFA_1B,   "tradicional-confirmada"),
    ("y los pajarillos",     ESTROFA_1C,   "tradicional-sin-cotejar"),
    ("le cantan amores",     ESTROFA_1D,   "tradicional-sin-cotejar"),
    ("Duerme, Niño lindo",   ESTRIBILLO_A, "propia"),
    ("que la noche es clara",ESTRIBILLO_B, "propia"),
    ("y en Loja los campos", ESTRIBILLO_C, "propia"),
    ("te cantan el alba",    ESTRIBILLO_D, "propia"),
    ("Pastores y reyes",     ESTROFA_2A,   "propia"),
    ("le traen sus amores",  ESTROFA_2B,   "propia"),
    ("Duerme, Niño lindo",   ESTRIBILLO_A, "propia"),
    ("que la noche es clara",ESTRIBILLO_B, "propia"),
    ("y en Loja los campos", ESTRIBILLO_C, "propia"),
    ("te cantan el alba",    ESTRIBILLO_D, "propia"),
]

# ---------------------------------------------------------------- acordes

ACORDES = {
    "Re":   ["D3", "A3", "D4", "F#4"],
    "Sol":  ["G2", "D3", "G3", "B3"],
    "La7":  ["A2", "E3", "G3", "C#4"],
    "Sim":  ["B2", "F#3", "B3", "D4"],
    "Mim":  ["E3", "B3", "E4", "G4"],
}
# Un acorde por pulso de negra con puntillo (dos por compas).
PROGRESION = [
    # intro (2 compases)
    "Re", "Re", "La7", "Sol",
    # estrofa 1 (4 compases)
    "Re", "Re", "La7", "La7", "Re", "Sim", "Mim", "La7",
    # estrofa 1 continuacion (4 compases)
    "Sol", "Re", "Mim", "La7", "Re", "Sim", "La7", "Re",
    # estribillo (4 compases)
    "Sol", "Re", "Sim", "La7", "Sol", "La7", "Re", "Re",
    # estribillo continuacion (4 compases)
    "Sim", "Mim", "La7", "La7", "Sol", "Re", "La7", "Re",
    # estrofa 2 (4 compases)
    "Re", "Re", "La7", "La7", "Re", "Sim", "Mim", "La7",
    # estribillo (4 compases)
    "Sol", "Re", "Sim", "La7", "Sol", "La7", "Re", "Re",
    # estribillo final (4 compases)
    "Sim", "Mim", "La7", "La7", "Sol", "Re", "La7", "Re",
    # coda (2 compases)
    "Sol", "Re", "La7", "Re",
]
RAIZ_BAJO = {"Re": "D2", "Sol": "G1", "La7": "A1", "Sim": "B1", "Mim": "E2"}
QUINTA_BAJO = {"Re": "A2", "Sol": "D2", "La7": "E2", "Sim": "F#2", "Mim": "B1"}

INTRO_BARS = 2
# Donde empieza cada frase, en compases desde el principio.
INICIO_FRASES = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28]
TOTAL_BARS = 32


def construir() -> dict:
    melodia, acomp_gui, acomp_piano, bajo, perc = [], [], [], [], []

    # --- melodia: cada frase arranca en su compas, con anacrusa de una corchea
    for idx, (texto, frase, _origen) in enumerate(FRASES):
        inicio = INICIO_FRASES[idx] * BAR - E     # la primera silaba es anacrusa
        t = inicio
        for silaba, nota, dur in frase:
            if nota is None:
                t += dur
                continue
            melodia.append({
                "t": round(t, 4), "dur": round(dur, 4), "nota": nota,
                "vel": 0.82, "silaba": silaba, "linea": idx,
                "corte": _es_fin_de_palabra(frase, silaba, t, inicio),
            })
            t += dur

    # --- acompanamiento: rasgueo de guitarra y acordes de piano por pulso
    for i, nombre in enumerate(PROGRESION):
        t = i * (BAR / 2.0)        # dos pulsos por compas
        if t >= TOTAL_BARS * BAR:
            break
        compas_idx = int(t // BAR)
        notas_acorde = ACORDES[nombre]

        acomp_gui.append({
            "t": round(t, 4), "dur": 1.4, "acorde": notas_acorde,
            "vel": 0.60 if i % 2 == 0 else 0.48, "cifrado": nombre,
        })
        # Contratiempo: el rasgueo de vuelta en la cuarta corchea del pulso.
        acomp_gui.append({
            "t": round(t + 1.0, 4), "dur": 0.55,
            "acorde": list(reversed(notas_acorde)), "vel": 0.30,
        })

        # El piano entra a partir de la estrofa, no en la intro.
        if compas_idx >= INTRO_BARS:
            acomp_piano.append({
                "t": round(t, 4), "dur": 1.4, "acorde": notas_acorde[1:],
                "vel": 0.34, "cifrado": nombre,
            })

        # --- bajo: raiz en el pulso, quinta en la segunda mitad
        bajo.append({"t": round(t, 4), "dur": 0.9, "nota": RAIZ_BAJO[nombre], "vel": 0.80})
        bajo.append({"t": round(t + 1.0, 4), "dur": 0.45, "nota": QUINTA_BAJO[nombre], "vel": 0.52})

    # --- percusion: patron de 6/8 con cajon
    for b in range(INTRO_BARS, TOTAL_BARS):
        base = b * BAR
        # Bombo en las dos cabezas de pulso.
        perc.append({"t": round(base, 4), "dur": 0.5, "golpe": "bombo", "vel": 0.80})
        perc.append({"t": round(base + 1.5, 4), "dur": 0.5, "golpe": "bombo", "vel": 0.62})
        # Canto del cajon en las corcheas 3 y 6: es lo que da el balanceo del 6/8.
        perc.append({"t": round(base + 1.0, 4), "dur": 0.3, "golpe": "cajon_canto", "vel": 0.52})
        perc.append({"t": round(base + 2.5, 4), "dur": 0.3, "golpe": "cajon_canto", "vel": 0.58})
        # Shaker en todas las corcheas, acentuando las cabezas.
        for k in range(6):
            perc.append({
                "t": round(base + k * E, 4), "dur": 0.22, "golpe": "shaker",
                "vel": 0.30 if k % 3 == 0 else 0.17,
            })

    # --- campanas: refuerzan el estribillo y la coda, no toda la pieza
    campanas = []
    for b in list(range(10, 18)) + list(range(22, 32)):
        base = b * BAR
        campanas.append({"t": round(base, 4), "dur": 2.2, "nota": "D6", "vel": 0.26})
        if b % 2 == 1:
            campanas.append({"t": round(base + 1.5, 4), "dur": 1.6, "nota": "A5", "vel": 0.20})
    # Dos campanadas de apertura en la intro.
    campanas.insert(0, {"t": 0.0, "dur": 2.6, "nota": "D6", "vel": 0.30})
    campanas.insert(1, {"t": 1.5, "dur": 2.0, "nota": "F#6", "vel": 0.22})

    secciones = [
        {"nombre": "intro",       "inicio": 0.0,  "fin": INTRO_BARS * BAR},
        {"nombre": "estrofa-1",   "inicio": 2 * BAR,  "fin": 10 * BAR},
        {"nombre": "estribillo",  "inicio": 10 * BAR, "fin": 18 * BAR},
        {"nombre": "estrofa-2",   "inicio": 18 * BAR, "fin": 22 * BAR},
        {"nombre": "estribillo-final", "inicio": 22 * BAR, "fin": 30 * BAR},
        {"nombre": "coda",        "inicio": 30 * BAR, "fin": TOTAL_BARS * BAR},
    ]

    return {
        "titulo": "Ya viene el Niñito (ambientación Audit Sound)",
        "tempoBpm": TEMPO,
        "compas": list(COMPAS),
        "tonalidad": TONALIDAD,
        "colaSegundos": 3.0,
        "letras": [f[0] for f in FRASES],
        "secciones": secciones,
        "meta": {
            "compositor": "Audit Sound Music Studio (música original)",
            "interprete": "Audit Sound Music Studio (síntesis)",
            "arreglista": "Audit Sound Music Studio",
            "procedencia": {
                "letra": {
                    "estado": "dominio-publico",
                    "atribuida_a": [
                        "Fray Fernando de Jesús Larrea, OFM (Quito 1700 - Cali 1773)",
                        "Salvador Bustamante Celi (Loja 1876 - 1935)",
                    ],
                    "frases": [{"texto": f[0], "origen": f[2]} for f in FRASES],
                },
                "musica": {
                    "estado": "original-propio",
                    "nota": "Melodía y arreglo originales. NO es transcripción de la melodía de Bustamante Celi.",
                },
                "referencia_de_estilo_no_copiada": "Jorge Luis del Hierro / Mariela Condo, «El pesebre de mi tierra»",
            },
            "letras": {"artist": "Audit Sound Music Studio"},
        },
        "pistas": [
            {"nombre": "melodia-guia", "instrumento": "piano", "rol": "melodia",
             "gainDb": -6.5, "pan": 0.0, "reverb": 0.18, "seed": 101, "notas": melodia},
            {"nombre": "guitarra-1", "instrumento": "guitarra", "rol": "acompanamiento",
             "gainDb": -7.5, "pan": -0.52, "reverb": 0.22, "seed": 202, "notas": acomp_gui},
            {"nombre": "piano-acordes", "instrumento": "piano", "rol": "acompanamiento",
             "gainDb": -13.0, "pan": 0.40, "reverb": 0.24, "seed": 303, "notas": acomp_piano},
            {"nombre": "bajo", "instrumento": "bajo", "rol": "bajo",
             "gainDb": -12.5, "pan": 0.0, "reverb": 0.05, "seed": 404, "notas": bajo},
            {"nombre": "percusion", "instrumento": "cajon", "rol": "percusion",
             "gainDb": -11.5, "pan": 0.18, "reverb": 0.14, "seed": 505, "notas": perc},
            {"nombre": "campanas", "instrumento": "campana", "rol": "melodia",
             "gainDb": -13.5, "pan": 0.58, "reverb": 0.34, "seed": 606, "notas": campanas},
        ],
    }


def _es_fin_de_palabra(frase, silaba, t, inicio):
    """Marca la ultima silaba de cada palabra para agrupar el resaltado."""
    # Reconstruimos las posiciones para saber si la siguiente silaba empieza
    # palabra nueva. Las palabras se separan por el criterio de la tabla: una
    # silaba que ya es palabra entera, o la ultima de un grupo.
    pos = 0.0
    seq = []
    for s, n, d in frase:
        seq.append((s, n, round(inicio + pos, 4)))
        pos += d
    idx = next((i for i, (s, n, tt) in enumerate(seq) if s == silaba and abs(tt - t) < 1e-6), None)
    if idx is None:
        return True
    return idx + 1 >= len(seq) or seq[idx + 1][0] in CORTES_ANTES or seq[idx][0] in CORTES_DESPUES


# Silabas que son palabra entera: la siguiente silaba abre palabra nueva.
CORTES_DESPUES = {"Ya", "el", "y", "los", "le", "que", "la", "sus", "y en", "te", "en", "tre", "do"}
CORTES_ANTES: set[str] = set()


if __name__ == "__main__":
    json.dump(construir(), sys.stdout, ensure_ascii=False, indent=1)
    sys.stdout.write("\n")
