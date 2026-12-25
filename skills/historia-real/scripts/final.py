"""
La historia terminada, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a
mano (`public/edicion.json`: las letras, los subtítulos, sus tramos y la entrada de cada momento) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Dibuja otra vez la composición «Historia», por partes, y le pega el sonido que dejó `hacer.py` (`remate.py` de video-base,
que lo comprueba y le devuelve la portada en vertical). La voz, el material y los tiempos no se tocan.
"""

import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from remate import rematar  # noqa: E402

rematar(Path.cwd(), "Historia", "historia-", cuadros=BASE / "cuadros_render.cjs", por_partes=True)
