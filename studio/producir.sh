#!/usr/bin/env bash
# Audit Sound Music Studio - Produccion completa de una pieza.
#
#   ./producir.sh <partitura.py-o-.json> <id-de-cancion> [opciones de render.py]
#
# Hace, en orden:
#   1. genera el JSON de partitura si se le pasa un generador .py
#   2. renderiza el WAV maestro de 24 bits, las letras sincronizadas (JSON+LRC)
#      y la hoja de acordes
#   3. codifica el MP3 con ffmpeg/libmp3lame
#   4. verifica el MP3 resultante y deja un informe
#
# No descarga nada ni usa grabaciones ajenas: todo sale de la partitura.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(cd "$AQUI/.." && pwd)"

if [ $# -lt 2 ]; then
  sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 2
fi

PARTITURA="$1"; shift
ID="$1"; shift
DESTINO="$RAIZ/catalogo/canciones/$ID"

if [[ "$PARTITURA" == *.py ]]; then
  echo "· generando partitura desde $PARTITURA"
  JSON="${PARTITURA%.py}.json"
  python3 "$PARTITURA" > "$JSON"
  PARTITURA="$JSON"
fi

echo "· renderizando a $DESTINO"
mkdir -p "$DESTINO"
python3 "$AQUI/synth/render.py" "$PARTITURA" -o "$DESTINO" "$@" > /dev/null

WAV="$DESTINO/$ID.wav"
MP3="$DESTINO/$ID.mp3"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "AVISO: no hay ffmpeg; el MP3 no se genera. El WAV maestro si esta en $WAV" >&2
  exit 0
fi

echo "· codificando MP3 (libmp3lame, VBR calidad 2, 48 kHz estereo)"
ffmpeg -y -hide_banner -loglevel error -i "$WAV" \
  -codec:a libmp3lame -q:a 2 -ar 48000 -ac 2 \
  -metadata title="$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['titulo'])" "$PARTITURA")" \
  -metadata artist="Audit Sound Music Studio" \
  -metadata album="Audit Sound - Karaoke Engine" \
  -metadata genre="Villancico" \
  -metadata comment="Produccion original. Ver LICENCIAS_Y_PROCEDENCIA.md" \
  "$MP3"

echo "· verificando el MP3"
python3 "$AQUI/verificar.py" "$DESTINO" "$ID"

echo
echo "Listo. Archivos en $DESTINO:"
ls -1sh "$DESTINO"
