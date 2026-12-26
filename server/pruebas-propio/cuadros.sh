#!/usr/bin/env bash
# Los cinco temas con el mismo material, el mismo texto y el mismo momento, en los dos formatos, en dos hojas: <carpeta>/v.png y
# <carpeta>/h.png. Sin render.
#   bash server/pruebas-propio/cuadros.sh <carpeta fuera del repo> [segundos, 1.5,30]
# Los dibuja el navegador de Remotion, el mismo del render: en una máquina que nunca renderizó, Remotion lo baja la primera vez de
# `remotion.media`, y si la red no deja, falla ahí con ese nombre en el error.
set -eu
M=$(mkdir -p "$1" && cd "$1" && pwd)
T=${2:-1.5,30}
R=$(cd "$(dirname "$0")/../.." && pwd)
PY=$(command -v python3 || command -v python)
S=$R/skills/video-propio/scripts
[ -e "$M/material/muelle.mp4" ] || node "$R/server/pruebas-propio/material.mjs" "$M/material" viaje --prueba
for f in v h; do
  mkdir -p "$M/$f"
  for x in "viaje tarde" "familia dia" "evento noche" "producto dia" "deporte tarde"; do
    set -- $x
    d=$M/$1-$f
    [ -e "$d/plan.json" ] || "$PY" -B "$R/server/pruebas-propio/poner.py" valle "$d" --material "$M/material" --tema "$1" --luz "$2" $([ $f = h ] && echo --horizontal)
    (cd "$d" && "$PY" -I -B "$S/hacer.py" --arma && node "$S/cuadros.cjs" "$d/revision/cuadros" --t="$T" --escala=0.4)
    for c in "$d"/revision/cuadros/*.png; do cp "$c" "$M/$f/$(basename "$c" .png)-$1.png"; done
  done
  node "$R/skills/video-base/scripts/hoja.mjs" "$M/$f" "$M/$f.png"
done
