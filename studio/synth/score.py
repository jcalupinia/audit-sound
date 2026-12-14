"""Audit Sound Music Studio - Modelo de partitura.

Una partitura es un JSON con pistas, notas y silabas. De ella salen DOS cosas
a la vez:

  1. el audio (render.py sintetiza cada nota en su instante exacto), y
  2. el archivo de letras sincronizadas (cada silaba ya conoce su segundo).

Que ambas salidas vengan de la misma fuente es lo que hace que la
sincronizacion sea EXACTA POR CONSTRUCCION, no estimada. No hay deteccion de
onsets, no hay alineamiento forzado, no hay ajuste a oido: el segundo en que
suena la nota de "Ya" es, por definicion, el segundo que lleva la palabra "Ya"
en el LRC.

Unidades
--------
  tempoBpm   negras por minuto
  t, dur     en negras (0.5 = corchea, 1.5 = negra con puntillo)
  compas     [numerador, denominador] solo informativo/para barras de compas
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

from dsp import parse_note


@dataclass
class Nota:
    t: float                  # inicio, en negras desde el principio
    dur: float                # duracion, en negras
    midi: int | None = None   # altura; None para percusion
    vel: float = 0.8
    silaba: str | None = None # texto cantado en esta nota
    linea: int | None = None  # a que frase de la letra pertenece
    corte: bool = False       # True = ultima silaba de una palabra
    acorde: list[int] | None = None   # para pistas de acordes
    golpe: str | None = None  # para percusion: nombre del golpe
    cifrado: str | None = None  # acorde escrito, p. ej. "Re" o "La7"


@dataclass
class Pista:
    nombre: str
    instrumento: str
    rol: str = "acompanamiento"   # melodia | acompanamiento | bajo | percusion
    gain_db: float = -6.0
    pan: float = 0.0              # -1 izquierda, +1 derecha
    reverb: float = 0.18
    seed: int = 1
    notas: list[Nota] = field(default_factory=list)


@dataclass
class Partitura:
    titulo: str = "Sin titulo"
    tempo_bpm: float = 100.0
    compas: tuple[int, int] = (4, 4)
    tonalidad: str = "Do mayor"
    transposicion: int = 0         # semitonos aplicados a todo lo melodico
    cola_segundos: float = 2.5     # silencio final para que decaiga la reverb
    pistas: list[Pista] = field(default_factory=list)
    letras: list[str] = field(default_factory=list)   # texto de cada frase
    secciones: list[dict] = field(default_factory=list)
    meta: dict = field(default_factory=dict)

    # ------------------------------------------------------------ tiempos

    def beat_a_segundos(self, beats: float) -> float:
        """Convierte una posicion en negras a segundos."""
        return float(beats) * 60.0 / float(self.tempo_bpm)

    @property
    def duracion_beats(self) -> float:
        fin = 0.0
        for p in self.pistas:
            for n in p.notas:
                fin = max(fin, n.t + n.dur)
        return fin

    @property
    def duracion_segundos(self) -> float:
        return self.beat_a_segundos(self.duracion_beats) + self.cola_segundos

    # --------------------------------------------------- transformaciones

    def transportar(self, semitonos: int) -> "Partitura":
        """Cambia de tonalidad. §3.4 del encargo: ajustar la tonalidad.

        Afecta a toda nota con altura, incluidos los acordes; la percusion
        queda intacta. No reescribe la partitura original: devuelve otra.
        """
        import copy
        nueva = copy.deepcopy(self)
        nueva.transposicion = self.transposicion + semitonos
        for p in nueva.pistas:
            if p.rol == "percusion":
                continue
            for n in p.notas:
                if n.midi is not None:
                    n.midi += semitonos
                if n.acorde:
                    n.acorde = [m + semitonos for m in n.acorde]
        return nueva

    def cambiar_tempo(self, bpm: float) -> "Partitura":
        """Cambia el tempo. Los tiempos en negras no cambian; los segundos si."""
        import copy
        nueva = copy.deepcopy(self)
        nueva.tempo_bpm = float(bpm)
        return nueva

    # --------------------------------------------------- letra sincronizada

    def timeline_letras(self) -> dict:
        """Genera el modelo de letras sincronizadas desde las propias notas.

        Recorre la pista melodica, agrupa las silabas por frase y por palabra,
        y devuelve exactamente la estructura que consume
        karaoke/engine/lyrics.js (formato JSON nativo).
        """
        melodia = next((p for p in self.pistas if p.rol == "melodia"), None)
        if melodia is None:
            return {"meta": self._meta_letras(), "lines": []}

        # Agrupar notas con silaba por numero de frase.
        por_linea: dict[int, list[Nota]] = {}
        for n in melodia.notas:
            if n.silaba is None or n.linea is None:
                continue
            por_linea.setdefault(n.linea, []).append(n)

        lines = []
        for idx in sorted(por_linea):
            notas = sorted(por_linea[idx], key=lambda x: x.t)
            if not notas:
                continue

            # Unir silabas en palabras: una palabra termina en la nota marcada
            # con `corte`. Asi un melisma (varias notas por silaba) o una
            # palabra repartida en varias notas conserva un solo resaltado.
            palabras = []
            acc_texto: list[str] = []
            acc_inicio: float | None = None
            for n in notas:
                if acc_inicio is None:
                    acc_inicio = n.t
                acc_texto.append(n.silaba)
                if n.corte:
                    palabras.append({
                        "start": round(self.beat_a_segundos(acc_inicio), 3),
                        "end": round(self.beat_a_segundos(n.t + n.dur), 3),
                        "text": "".join(acc_texto),
                    })
                    acc_texto, acc_inicio = [], None
            if acc_texto and acc_inicio is not None:
                ultima = notas[-1]
                palabras.append({
                    "start": round(self.beat_a_segundos(acc_inicio), 3),
                    "end": round(self.beat_a_segundos(ultima.t + ultima.dur), 3),
                    "text": "".join(acc_texto),
                })

            texto = " ".join(p["text"] for p in palabras)
            linea = {
                "start": round(self.beat_a_segundos(notas[0].t), 3),
                "end": round(self.beat_a_segundos(notas[-1].t + notas[-1].dur), 3),
                "text": self.letras[idx] if idx < len(self.letras) else texto,
                "words": palabras,
            }
            seccion = self._seccion_en(notas[0].t)
            if seccion:
                linea["section"] = seccion
            cifrados = self._cifrados_en(notas[0].t, notas[-1].t + notas[-1].dur)
            if cifrados:
                linea["chords"] = cifrados
            lines.append(linea)

        return {"meta": self._meta_letras(), "lines": lines}

    def _meta_letras(self) -> dict:
        m = {
            "title": self.titulo,
            "tempoBpm": self.tempo_bpm,
            "key": self.tonalidad,
            "generatedBy": "Audit Sound Music Studio",
            "syncMethod": "derivado-de-partitura",
        }
        m.update(self.meta.get("letras", {}))
        return m

    def _seccion_en(self, beat: float) -> str | None:
        for s in self.secciones:
            if s.get("inicio", 0) <= beat < s.get("fin", 1e9):
                return s.get("nombre")
        return None

    def _cifrados_en(self, desde: float, hasta: float) -> list[dict]:
        """Acordes escritos que suenan dentro de una frase, para mostrarlos."""
        out = []
        for p in self.pistas:
            if p.rol != "acompanamiento":
                continue
            for n in p.notas:
                if n.cifrado and desde - 1e-6 <= n.t < hasta:
                    out.append({"t": round(self.beat_a_segundos(n.t), 3), "acorde": n.cifrado})
        # Un mismo acorde declarado por dos pistas no se repite.
        vistos = set()
        unicos = []
        for c in sorted(out, key=lambda x: x["t"]):
            clave = (c["t"], c["acorde"])
            if clave in vistos:
                continue
            vistos.add(clave)
            unicos.append(c)
        return unicos

    def cifrado_completo(self) -> list[dict]:
        """Toda la progresion de acordes con su compas, para la hoja de acordes."""
        beats_compas = self.compas[0] * (4.0 / self.compas[1])
        out = []
        for p in self.pistas:
            if p.rol != "acompanamiento":
                continue
            for n in p.notas:
                if not n.cifrado:
                    continue
                out.append({
                    "compas": int(n.t // beats_compas) + 1,
                    "beat": round(n.t % beats_compas, 3),
                    "segundo": round(self.beat_a_segundos(n.t), 3),
                    "acorde": n.cifrado,
                })
        vistos = set()
        unicos = []
        for c in sorted(out, key=lambda x: x["segundo"]):
            if (c["segundo"], c["acorde"]) in vistos:
                continue
            vistos.add((c["segundo"], c["acorde"]))
            unicos.append(c)
        return unicos


# ------------------------------------------------------------- carga JSON

def _nota_desde_json(d: dict) -> Nota:
    midi = d.get("midi")
    if midi is None and d.get("nota"):
        midi = parse_note(d["nota"])
    acorde = d.get("acorde")
    if acorde and isinstance(acorde[0], str):
        acorde = [parse_note(x) for x in acorde]
    return Nota(
        t=float(d["t"]),
        dur=float(d.get("dur", 1.0)),
        midi=midi,
        vel=float(d.get("vel", 0.8)),
        silaba=d.get("silaba"),
        linea=d.get("linea"),
        corte=bool(d.get("corte", False)),
        acorde=acorde,
        golpe=d.get("golpe"),
        cifrado=d.get("cifrado"),
    )


def cargar(ruta: str | Path) -> Partitura:
    data = json.loads(Path(ruta).read_text(encoding="utf-8"))
    return desde_dict(data)


def desde_dict(data: dict) -> Partitura:
    pistas = []
    for pd in data.get("pistas", []):
        pistas.append(Pista(
            nombre=pd["nombre"],
            instrumento=pd["instrumento"],
            rol=pd.get("rol", "acompanamiento"),
            gain_db=float(pd.get("gainDb", -6.0)),
            pan=float(pd.get("pan", 0.0)),
            reverb=float(pd.get("reverb", 0.18)),
            seed=int(pd.get("seed", 1)),
            notas=[_nota_desde_json(n) for n in pd.get("notas", [])],
        ))
    compas = data.get("compas", [4, 4])
    return Partitura(
        titulo=data.get("titulo", "Sin titulo"),
        tempo_bpm=float(data.get("tempoBpm", 100.0)),
        compas=(int(compas[0]), int(compas[1])),
        tonalidad=data.get("tonalidad", "Do mayor"),
        transposicion=int(data.get("transposicion", 0)),
        cola_segundos=float(data.get("colaSegundos", 2.5)),
        pistas=pistas,
        letras=data.get("letras", []),
        secciones=data.get("secciones", []),
        meta=data.get("meta", {}),
    )
