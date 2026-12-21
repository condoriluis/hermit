"""
El documental terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a
mano (`public/edicion.json`) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Es `terminar.py`, que ya re-renderiza la composición «Documental» —que lee la edición en vivo—, masteriza el sonido a
−14 LUFS con el pico bajo −2 dBTP, lo comprueba y le devuelve la portada en vertical. Nada más: la grabación, el material
y los tiempos son de `hacer.py`.
"""

import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
PY = [sys.executable, "-I", "-B", "-X", "utf8"]
sys.exit(subprocess.run(PY + [str(SKILL / "scripts" / "terminar.py"), str(Path.cwd())], cwd=Path.cwd()).returncode)
