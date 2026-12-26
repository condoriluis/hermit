"""
El relato terminado, otra vez, sin agente: es lo que corre el «Renderizar» del Editor cuando el usuario cambió algo a
mano (`public/edicion.json`: sus subtítulos, la entrada de cada escena y lo que cambió de las capas del estilo en
`capas`, las palabras y el tramo de la tarjeta y de cada línea) y quiere el MP4 al día.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Re-renderiza la composición «Reddit» y le pega el sonido que dejó `hacer.py` (video-base/remate.py, que lo comprueba y le
devuelve la portada en vertical); la plantilla funde `capas` al dibujar. Nada más: la voz y el material no se tocan.
"""

import json
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from remate import rematar  # noqa: E402



def por_partes(proyecto: Path) -> bool:
    """Las historias con su mundo se dibujan de minuto en minuto: la larga no cabe de una vez."""
    try:
        return json.loads((proyecto / "src" / "edicion.json").read_text(encoding="utf-8")).get("mundo") is True
    except (OSError, ValueError, AttributeError):
        return False


rematar(Path.cwd(), "Reddit", "reddit-", cuadros=SKILL / "scripts" / "cuadros_render.cjs", por_partes=por_partes(Path.cwd()))
