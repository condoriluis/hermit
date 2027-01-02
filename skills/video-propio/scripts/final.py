"""
El video terminado, otra vez, sin agente: es lo que corren el «Renderizar» y el «Exportar MP4» del Editor cuando la
composición cambió y el MP4 quedó viejo.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto, como lo llama Hermit)

Es `terminar.py`: dibuja otra vez `src/montaje.json` con su sonido y sus subtítulos, lo masteriza a −14 LUFS, lo
comprueba y le devuelve la portada en vertical. Nada más: el material, la voz y los tiempos son de `hacer.py`.

Un video con voz de antes de que los subtítulos fueran parte de la composición los puede llevar quemados en el MP4, y su
montaje no los tiene: dibujarlo otra vez los borraría, así que ese MP4 no se toca. «Exportar MP4» sigue con él, como
siempre; «Renderizar» dice qué hacer.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
import hermit  # noqa: E402,F401 — con Ctrl+C, un renglón y nada a medias

PY = [sys.executable, "-I", "-B", "-X", "utf8"]


def con_subtitulos_quemados(raiz: Path) -> bool:
    """Si el MP4 de este proyecto puede llevar subtítulos que su montaje no conoce: tiene voz, ya está hecho y `hacer.py`
    no dejó el bloque `subtitulos` (hoy lo deja siempre que hay voz, aunque vaya sin líneas)."""
    montaje = raiz / "src" / "montaje.json"
    if not montaje.exists() or not (raiz / "out" / "final.mp4").exists():
        return False
    datos = json.loads(montaje.read_text(encoding="utf-8"))
    return "subtitulos" not in datos and bool((datos.get("sonido") or {}).get("voz"))


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    raiz = Path.cwd()
    if con_subtitulos_quemados(raiz):
        print("Este video es de antes y puede llevar los subtítulos quemados en el MP4: queda como está. Para tenerlos "
              "dentro de la composición, pide al agente que corra hacer.py otra vez.", flush=True)
        return 0 if os.environ.get("HERMIT_RENDER") == "editor" else 1
    return subprocess.run(PY + [str(SKILL / "scripts" / "terminar.py"), str(raiz)], cwd=raiz).returncode


if __name__ == "__main__":
    sys.exit(main())
