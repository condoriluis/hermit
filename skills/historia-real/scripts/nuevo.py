"""
Crea el proyecto de una historia real, en `<nombre>` (el de la línea `Carpeta:` de Hermit):

    python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]

La voz se genera después (VOZ.md) y lo que se ve lo declara `momentos.json`. Deja:

  package.json, src/, remotion.config.ts, tsconfig.json   la plantilla: Remotion dibuja src/edicion.json, que escribe
                                                        el director (hacer.py)
  public/assets/historia/                               tokens.css y fonts/, las de video-base que usa el estilo
  fuentes/voz/   fuentes/imagenes/                       la voz y las imágenes de la historia
  out/   revision/
  node_modules                                          un enlace al que comparten todos los proyectos (espacio.py)

`--vertical` (el mensaje trae `Formato: vertical`): el cuadro es 1080x1920; sin él, 1920x1080. El `formato` de
momentos.json y `--formato` de hacer.py mandan igual: el director reescribe las medidas al armar.

Va en el directorio actual (Hermit lanza la card en `trabajo/historia-real`, y su panel de etapas busca ahí la carpeta);
dentro de un proyecto, junto a él.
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
import aspecto  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import enlazar_modulos  # noqa: E402

FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"


def piezas(destino: Path) -> None:
    """tokens.css y las fuentes del estilo, en `public/assets/historia/`: hacer.py las pone al día en cada corrida."""
    casa = destino / "public" / "assets" / "historia"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    for css in ("tokens.css", "comic.css"):
        shutil.copy2(SKILL / "assets" / css, casa)
    for archivo in [*(f for f, _ in aspecto.FUENTES.values()), "LilitaOne-Regular.ttf"]:
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(FUENTES / archivo, casa / "fonts")


def modulos(destino: Path) -> None:
    """node_modules: un enlace al que comparten todos los proyectos. La primera vez sale del de otro proyecto."""
    vecinos = [p for p in destino.parent.glob("*/node_modules") if p.parent != destino]
    enlazar_modulos(destino, "historia-real", SKILL / "plantilla", vecinos)


def crear(destino: Path, vertical: bool = False, con_modulos: bool = True) -> None:
    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__", "node_modules", "out"))
    e = destino / "src" / "edicion.json"
    d = json.loads(e.read_text(encoding="utf-8"))
    d["ancho"], d["alto"] = (1080, 1920) if vertical else (1920, 1080)
    guardar_json(e, d, indent=None, salto=False)
    piezas(destino)
    for c in ("fuentes/voz", "fuentes/imagenes", "fuentes/dibujos", "out", "revision"):
        (destino / c).mkdir(parents=True, exist_ok=True)
    if con_modulos:
        modulos(destino)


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
    print(f"listo: {destino}\nSigue: fuentes/investigacion.md, guion.md, momentos.json, la voz (VOZ.md) y hacer.py")


if __name__ == "__main__":
    main()
