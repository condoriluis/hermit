"""
El video de mapas terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo
a mano (`public/edicion.json`: los textos, los nombres del mapa, las fotos, los subtítulos y la entrada de cada momento).

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Dibuja otra vez la composición «Mapas», por partes, y le pega el sonido que dejó `hacer.py` (`remate.py` de video-base, que
lo comprueba y le devuelve la portada en vertical). La voz, los datos y los tiempos no se tocan.
"""

import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from remate import rematar  # noqa: E402

rematar(Path.cwd(), "Mapas", "mapas-", por_partes=True)
