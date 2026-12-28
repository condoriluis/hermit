"""
El video terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a mano
(`public/edicion.json`: sus letras, sus fotos, sus subtítulos y la entrada de cada escena) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Re-renderiza la composición «Politica» y le pega el sonido que dejó `hacer.py` (video-base/remate.py, que lo comprueba y
le devuelve la portada en vertical). Nada más: la voz, el material y los tiempos no se tocan.
"""

import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "scripts"))
from remate import rematar  # noqa: E402
from revisar import es_analisis  # noqa: E402

# Un análisis puede durar doce minutos: se dibuja por partes, como en `hacer.py`. Uno de antes, de una vez.
if es_analisis(Path.cwd()):
    rematar(Path.cwd(), "Politica", "politica-", cuadros=BASE / "cuadros_render.cjs", por_partes=True)
else:
    rematar(Path.cwd(), "Politica", "politica-", cuadros=SKILL / "scripts" / "cuadros_render.cjs")
