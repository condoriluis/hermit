"""
Crea el proyecto de un video de mapas animados, en `<nombre>` (el de la línea `Carpeta:` de Hermit):

    python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]

Deja:

  package.json, src/, remotion.config.ts, tsconfig.json   la plantilla: Remotion dibuja src/edicion.json y
                                                        src/geometria.json, que escribe el director (hacer.py);
                                                        lo común de las capas, de video-base/capas/
  public/assets/mapas/                                   tokens.css y fonts/, las del estilo (de video-base)
  fuentes/voz/   fuentes/imagenes/   out/   revision/
  node_modules                                            un enlace al que comparten todos (espacio.py)

`--vertical` (el mensaje trae `Formato: vertical`): el cuadro de la edición es 1080x1920; sin él, 1920x1080. El `formato`
de momentos.json y `--formato` de hacer.py mandan igual: el director reescribe las medidas al armar.

Va en el directorio actual; dentro de un proyecto, junto a él.
"""

import json
import os
import shutil
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
# Los demás scripts de la skill buscan video-base por HERMIT_SKILLS: que sea la de esta copia.
os.environ.setdefault("HERMIT_SKILLS", str(SKILL.parent))
sys.path.append(str(SKILL / "components"))  # al final: hacer.py importa este
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import hechos  # noqa: E402
import letras  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import enlazar_modulos  # noqa: E402
from plantilla import comunes  # noqa: E402


def piezas(destino: Path) -> None:
    """tokens.css, el relieve y las fuentes del estilo, en `public/assets/mapas/`: hacer.py las pone al día en cada corrida."""
    casa = destino / "public" / "assets" / "mapas"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL / "assets" / "tokens.css", casa)
    for archivo in ("relieve.webp", "tinte.webp"):
        if not (casa / archivo).exists():
            shutil.copy2(SKILL / "assets" / "relieve" / archivo, casa)
    for archivo in letras.ARCHIVO.values():
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(letras.FUENTES / archivo, casa / "fonts")


def crear(destino: Path, vertical: bool = False, modulos: bool = True) -> None:
    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__", "node_modules", "out"))
    comunes(destino)
    # Un video nuevo no sale con una fecha o una cita que no esté en sus hechos: sin esta marca, solo se avisa.
    hechos.preparar(destino)
    if vertical:
        e = destino / "src" / "edicion.json"
        d = json.loads(e.read_text(encoding="utf-8"))
        d["ancho"], d["alto"] = 1080, 1920
        guardar_json(e, d, indent=None, salto=False)
    piezas(destino)
    for c in ("fuentes/voz", "fuentes/imagenes", "out", "revision"):
        (destino / c).mkdir(parents=True, exist_ok=True)
    if modulos:
        enlazar_modulos(destino, "mapas-animados", SKILL / "plantilla")


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--vertical"]
    if len(args) != 1 or args[0].startswith("--"):
        sys.exit(__doc__)
    aqui = Path.cwd()
    # Dentro de un proyecto (tiene package.json), junto a él: si no, saldría un video dentro de otro.
    if (aqui / "package.json").exists():
        aqui = aqui.parent
    destino = aqui / args[0]
    if destino.exists():
        sys.exit(f"{destino} ya existe: usa otro nombre (puede ser de otra sesión haciendo el mismo video).")
    crear(destino, "--vertical" in sys.argv)
    print(f"listo: {destino}\nSigue: mapa.json, guion.md, momentos.json, hacer.py --revisa, la voz (VOZ.md) y hacer.py")


if __name__ == "__main__":
    main()
