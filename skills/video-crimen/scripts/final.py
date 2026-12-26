"""
El caso terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a mano
(`public/edicion.json`: sus subtítulos y la entrada de cada escena) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Re-renderiza la composición «Crimen» y le pega el sonido que dejó `hacer.py` (video-base/remate.py, que lo comprueba y le
devuelve la portada en vertical). Un caso con `expediente.json` se dibuja por partes de un minuto. Nada más: la voz, el
material y los tiempos no se tocan.
"""

import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from remate import rematar  # noqa: E402

if (Path.cwd() / "expediente.json").exists():
    rematar(Path.cwd(), "Crimen", "crimen-", cuadros=SKILL.parent / "video-base" / "scripts" / "cuadros_render.cjs", por_partes=True)
else:
    rematar(Path.cwd(), "Crimen", "crimen-", cuadros=SKILL / "scripts" / "cuadros_render.cjs")
