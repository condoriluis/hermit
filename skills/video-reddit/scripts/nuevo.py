"""
Crea el proyecto de una Historia narrada en `<nombre>`:

    python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical | --horizontal] [--larga]

Deja:
  - plantilla Remotion (package.json, src/, remotion.config.ts, tsconfig.json).
  - public/assets/reddit/ con tokens.css y fonts/.
  - node_modules enlazado al compartido.
  - fuentes/, work/, out/, revision/.
  - `--larga`: la versión de 8 a 12 minutos, con capítulos. Sin ella, la corta, de 65 a 90 segundos.
  - fuentes/historia.md, guion.md y escenas.json por llenar (`hacer.py --revisa` dice lo que falta). Sin `post.json`: esa
    tarjeta es solo de un hilo real que pasó el usuario.
"""
import json
import os
import shutil
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
os.environ.setdefault("HERMIT_SKILLS", str(SKILL.parent))
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from disco import guardar_json  # noqa: E402
from espacio import enlazar_modulos  # noqa: E402


def modulos(destino: Path) -> None:
    """Enlace a node_modules compartido entre proyectos Remotion."""
    vecinos = [p for p in destino.parent.glob("*/node_modules") if p.parent != destino]
    enlazar_modulos(destino, "video-reddit", SKILL / "plantilla", vecinos)


def crear(destino: Path, vertical: bool = True, larga: bool = False) -> None:
    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__", "node_modules"))

    e = destino / "src" / "edicion.json"
    d = json.loads(e.read_text(encoding="utf-8"))
    d["ancho"], d["alto"] = (1080, 1920) if vertical else (1920, 1080)
    d["mundo"] = True  # esta historia lleva personajes y lugares propios: `hacer.py` los pide y el render va por partes
    guardar_json(e, d, indent=2, salto=False)

    reddit_assets = destino / "public" / "assets" / "reddit"
    shutil.copytree(SKILL / "assets" / "fonts", reddit_assets / "fonts", dirs_exist_ok=True)
    shutil.copy(SKILL / "assets" / "tokens.css", reddit_assets / "tokens.css")

    for sub in ("fuentes/tema", "fuentes/voz", "public", "work", "out", "revision"):
        (destino / sub).mkdir(parents=True, exist_ok=True)

    guardar_json(destino / "escenas.json", {"mundo": {"personajes": {}}, "formato": "vertical" if vertical else "horizontal",
                                           "version": "larga" if larga else "corta", "origen": "", "tono": "", "portada_titulo": "",
                                           "gancho": "", "cierre": "", "escenas": []}, indent=2, salto=True)
    for nombre in ("guion.md", "fuentes/historia.md"):
        (destino / nombre).write_text("", encoding="utf-8")

    modulos(destino)


def main() -> None:
    args = [a for a in sys.argv[1:] if a not in ("--vertical", "--horizontal", "--larga")]
    vertical = "--horizontal" not in sys.argv
    if len(args) != 1 or args[0].startswith("-"):
        sys.exit(__doc__)
    nombre = args[0]
    aqui = Path.cwd()
    if (aqui / "package.json").exists():
        aqui = aqui.parent
    destino = aqui / nombre
    if destino.exists():
        sys.exit(f"{destino} ya existe: usa otro nombre.")
    crear(destino, vertical, "--larga" in sys.argv)
    print(f"✓ Listo: {destino}\nSigue: fuentes/historia.md, guion.md, escenas.json, la voz en fuentes/voz/, y hacer.py")


if __name__ == "__main__":
    main()

