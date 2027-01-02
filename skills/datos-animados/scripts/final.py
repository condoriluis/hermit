"""
El video de datos terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo
a mano (`public/edicion.json`: los textos, los nombres de una gráfica, la entrada de cada escena) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Re-renderiza la composición «Datos» y le pega el sonido que dejó `hacer.py` (video-base/remate.py, que lo comprueba y le
devuelve la portada en vertical). Nada más: la voz, los datos y los tiempos no se tocan.
"""

import json
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from plantilla import renombrar  # noqa: E402
from remate import rematar  # noqa: E402

renombrar(Path.cwd())
edicion = Path.cwd() / "src" / "edicion.json"
mundo = edicion.exists() and json.loads(edicion.read_text(encoding="utf-8")).get("mundo")
# La escena en 3D, repartida entre varios navegadores, como en `hacer.py`.
rematar(Path.cwd(), "Datos", "datos-", calidad=("--navegadores=auto",) if mundo else ())
