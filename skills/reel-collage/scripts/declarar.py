"""
La línea de tiempo del reel para el Editor (`src/edicion.json`). La escribe `final.py` después de cada render, y se
puede correr sola desde la raíz del proyecto (no dibuja nada):

    python -B declarar.py

El MP4 de `out/` es la entrega, no la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de
server/recortes.ts; el contrato, en docs/agents/editor-declaracion.md).
"""

import json
import subprocess
import sys

from comun import PROYECTO, SKILL
from momentos import guardar  # de video-base: un JSON entero o nada
from pistas import a_public  # de video-base: el audio de la línea de tiempo, copiado a public/sonido/


def declarar() -> None:
    """
    Las escenas y la duración, leídas de `src/datos.ts` con `escribir.mjs` (la misma verdad que dibuja el render, sin
    duplicarla), y la voz.
    """
    r = subprocess.run(["node", str(SKILL / "scripts" / "escribir.mjs")], cwd=PROYECTO, capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del reel: " + (r.stderr.strip()[-400:] or "sin salida"))
    edicion = json.loads(r.stdout)
    edicion["titulo"] = PROYECTO.name.removeprefix("reel-")
    voz = PROYECTO / "public" / "voz.wav"
    if voz.exists():
        edicion["sonido"] = {"voz": {"src": a_public(voz, "voz", PROYECTO), "desde": 0, "hasta": edicion["duracion"], "volumen": 1.0}}
    guardar(PROYECTO / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} escenas" + (" y su voz" if "sonido" in edicion else ""))


if __name__ == "__main__":
    declarar()
