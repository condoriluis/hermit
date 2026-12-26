"""comun.py — lo que comparten los scripts de las novelas: dónde está `video-base` y cómo se lee un proyecto."""
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.append(str(BASE))

# De la carpeta de la card al elenco de una novela de antes, que no tiene `elenco.json`.
ELENCO_DE = {"frutinovela": "frutas", "devnovela": "herramientas"}
# Lo que dura un clip de Flow, y lo que tarda en empezar a hablar.
CLIP, ARRANQUE = 8.0, 0.4


def leer_json(archivo: Path, si_no):
    """Lo que dice el archivo, o `si_no` si no está o está roto."""
    try:
        return json.loads(archivo.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return si_no


def elenco_de(proyecto: Path) -> dict:
    """`elenco.json` del proyecto; en uno de antes, el de la carpeta de su card."""
    datos = leer_json(proyecto / "elenco.json", {})
    datos = datos if isinstance(datos, dict) else {}
    suyo = ELENCO_DE.get(proyecto.resolve().parent.name)
    return datos if datos.get("elenco") or not suyo else {**datos, "elenco": suyo}


def linea_de(proyecto: Path, escena: str) -> str:
    """Lo que se dice en una escena: su guion, su voz fija o, si no queda ninguno, lo que se oyó al montarla."""
    try:
        if texto := (proyecto / "dialogos" / f"{escena}.txt").read_text(encoding="utf-8-sig").strip():
            return " ".join(texto.split())
    except (OSError, UnicodeDecodeError):
        pass
    lineas = leer_json(proyecto / "voces" / f"{escena}.json", [])
    if not lineas:
        oido = leer_json(proyecto / "revision" / "transcripcion-clips.json", {})
        lineas = [{"texto": s.get("text")} for s in (oido.get(escena) or {}).get("segmentos") or []]
    return " ".join(str(x.get("texto") or "").strip() for x in lineas if isinstance(x, dict)).strip()


def mundos() -> list[str]:
    """Los mundos de MUNDOS.md, por su id."""
    return re.findall(r"^## `([\w-]+)`", (SKILL / "MUNDOS.md").read_text(encoding="utf-8"), re.M)
