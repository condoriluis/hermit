"""medir.py — cuánto dura la novela ya terminada, y qué le falta o le sobra. No genera ni cambia nada.

    python -I -B -X utf8 <skill>/scripts/medir.py out/<estilo>-<nombre>.mp4 [--dura <segundos>]

Mide el archivo, con su portada. Sin `--dura`, contra los 65 a 90 s de un corto; con ella, lo que pidió el usuario, más o
menos un 15 %. Si no cuadra, dice cuántos segundos faltan o sobran, cuántos clips son y qué escenas quedaron más cortas, y
sale con 1. Un clip nuevo gasta créditos: se propone al usuario y se espera su respuesta.
"""
import argparse
import math
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
import comun  # noqa: E402
from capitulos import rango  # noqa: E402
from monetizar import medir  # noqa: E402


def escenas(proyecto: Path) -> list[tuple[str, float]]:
    """Cuánto dejó el montaje de cada escena, según `revision/transcripcion.txt`."""
    try:
        texto = (proyecto / "revision" / "transcripcion.txt").read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return []
    return [(m[1], float(m[3]) - float(m[2])) for m in re.finditer(r"^(\S+).*? \((\d+\.\d)-(\d+\.\d) s, de ", texto, re.M)]


def informe(total: float, dura: tuple[float, float], hay: list[tuple[str, float]]) -> list[str]:
    """Lo que no cuadra, o nada."""
    s = round(total, 2)
    if dura[0] <= s <= dura[1]:
        return []
    va = f"dura {s:.1f} s y va de {dura[0]:.0f} a {dura[1]:.0f} s"
    if s > dura[1]:
        return [f"{va}: sobran {s - dura[1]:.1f} s.",
                "Se arregla sin gastar: quita la escena que menos cuenta, o acórtala, en el Editor o con el MCP `editor`."]
    faltan = dura[0] - s
    media = sum(d for _, d in hay) / len(hay) if hay else comun.CLIP
    clips = math.ceil(faltan / max(media, 1))
    fuera = [f"{va}: faltan {faltan:.1f} s, " + ("un clip más." if clips == 1 else f"unos {clips} clips más.")]
    if hay:
        cortas = sorted(hay, key=lambda x: x[1])[:3]
        fuera.append("Las escenas que menos dejaron: " + ", ".join(f"{n} ({d:.1f} s)" for n, d in cortas) + ".")
    fuera.append("Cada clip gasta créditos: dile al usuario cuánto falta y qué escena añadirías, y no pidas ninguno hasta que diga "
                 "que sí. No alargues con silencio ni con escenas repetidas.")
    return fuera


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("video", type=Path)
    p.add_argument("--dura", type=float, help="los segundos que pidió el usuario")
    a = p.parse_args()
    if not a.video.is_file():
        sys.exit(f"✗ No está {a.video}.")
    dura = rango({"dura": a.dura}, "corta")
    total = medir(a.video)
    if mal := informe(total, dura, escenas(a.video.resolve().parent.parent)):
        sys.exit(f"✗ {a.video.name} " + "\n  ".join(mal))
    print(f"✓ {a.video.name} dura {total:.1f} s: dentro de {dura[0]:.0f} a {dura[1]:.0f} s")


if __name__ == "__main__":
    main()
