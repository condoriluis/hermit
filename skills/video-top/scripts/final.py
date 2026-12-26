"""
El top terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a mano
(`public/edicion.json`: sus subtítulos y la entrada de cada escena) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Re-renderiza la composición «Top» y le pega el sonido que dejó `hacer.py` (video-base/remate.py, que lo comprueba y le
devuelve la portada en vertical). Nada más: la voz, el material y los tiempos no se tocan.
"""

import json
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from remate import rematar  # noqa: E402

try:
    con_puestos = "mundo" in json.loads((Path.cwd() / "src" / "edicion.json").read_text(encoding="utf-8"))
except (OSError, ValueError):
    con_puestos = False
# Uno con `puestos` puede ser largo: se dibuja por partes. Uno de antes, como siempre.
rematar(Path.cwd(), "Top", "top-", cuadros=(BASE if con_puestos else SKILL / "scripts") / "cuadros_render.cjs", por_partes=con_puestos)
