"""
El video de «Por dentro» terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo
a mano (`public/edicion.json`: los textos, los rótulos, los subtítulos y la entrada de cada momento).

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Dibuja otra vez la composición «Dentro», por partes, y le pega el sonido que dejó `hacer.py` (`remate.py` de video-base, que
lo comprueba y le devuelve la portada en vertical). La voz, los datos y los tiempos no se tocan.
"""

import json
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
from remate import rematar  # noqa: E402

# El mundo de un gigante va repartido entre varios navegadores, como en hacer.py.
edicion = Path.cwd() / "src" / "edicion.json"
gigante = edicion.exists() and json.loads(edicion.read_text(encoding="utf-8")).get("aspecto") == "gigante"
rematar(Path.cwd(), "Dentro", "dentro-", por_partes=True, calidad=("--navegadores=auto",) if gigante else ())
