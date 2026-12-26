"""
Crea el proyecto de un video de «Política sin filtro», en `<nombre>` (el de la línea `Carpeta:` de Hermit):

    python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--vertical]

El video no nace de una grabación: la voz se genera después (VOZ.md) y el montaje lo declara `montaje.json`.
Deja:

  package.json, src/, remotion.config.ts, tsconfig.json   la plantilla: Remotion dibuja src/edicion.json, que
                                                        escribe el director (hacer.py)
  public/assets/politica/                               las piezas del estilo: analisis.css y fonts/ (y tokens.css, la de antes)
  fuentes/voz/   fuentes/imagenes/                       la voz y las imágenes del análisis
  fuentes/material/   public/material/                   lo que se baja de los bancos y los enlaces para el render
  public/   work/   out/   revision/
  node_modules                                            un enlace al que comparten todos los proyectos (espacio.py)

El proyecto nace pidiendo sus hechos (`hechos.preparar`): sin `fuentes/investigacion.md` no hay video.

`--vertical` (el mensaje trae `Formato: vertical`): el cuadro de la edición es 1080x1920; sin él, 1920x1080. El
`formato` de montaje.json y `--formato` de hacer.py mandan igual: el director reescribe las medidas al armar.

Va en el directorio actual (Hermit lanza la card en `trabajo/video-politica`, y su panel de etapas busca ahí la
carpeta); dentro de un proyecto, junto a él.
"""

import json
import shutil
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
# Los demás scripts de la skill buscan video-base por HERMIT_SKILLS: que sea la de esta copia.
import os
os.environ.setdefault("HERMIT_SKILLS", str(SKILL.parent))
sys.path.append(str(SKILL / "components"))  # al final: hacer.py importa este
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import hechos  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import enlazar_modulos  # noqa: E402


FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"


def piezas(destino: Path) -> None:
    """analisis.css y las fuentes de los diseños, en `public/assets/politica/`: hacer.py las pone al día en cada corrida."""
    casa = destino / "public" / "assets" / "politica"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL / "assets" / "analisis.css", casa)
    for archivo, *_ in aspecto.FUENTES.values():
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(FUENTES / archivo, casa / "fonts")


def modulos(destino: Path) -> None:
    """node_modules: un enlace al que comparten todos los proyectos. La primera vez sale del de otro proyecto viejo."""
    vecinos = [p for p in destino.parent.glob("*/node_modules") if p.parent != destino]
    enlazar_modulos(destino, "video-politica", SKILL / "plantilla", vecinos)


def crear(destino: Path, vertical: bool = False) -> None:
    """La plantilla, las fuentes del estilo, las carpetas y node_modules. En vertical, el cuadro de 1080x1920."""
    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__", "node_modules"))
    if vertical:
        e = destino / "src" / "edicion.json"
        d = json.loads(e.read_text(encoding="utf-8"))
        d["ancho"], d["alto"] = 1080, 1920
        guardar_json(e, d, indent=None, salto=False)
    pol = destino / "public" / "assets" / "politica"
    shutil.copytree(SKILL / "assets" / "fonts", pol / "fonts")
    shutil.copy(SKILL / "assets" / "tokens.css", pol)
    piezas(destino)
    hechos.preparar(destino)
    for d in ("fuentes/voz", "fuentes/imagenes", "fuentes/material", "public/material", "work", "out", "revision"):
        (destino / d).mkdir(parents=True, exist_ok=True)
    modulos(destino)


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--vertical"]
    vertical = "--vertical" in sys.argv
    if len(args) != 1:
        sys.exit(__doc__)
    nombre = args[0]
    aqui = Path.cwd()
    # Dentro de un proyecto (tiene package.json), junto a él: si no, saldría un video dentro de otro.
    if (aqui / "package.json").exists():
        aqui = aqui.parent
    destino = aqui / nombre
    if destino.exists():
        sys.exit(f"{destino} ya existe: usa otro nombre (puede ser de otra sesión haciendo el mismo video).")
    crear(destino, vertical)
    print(f"listo: {destino}\nSigue: fuentes/investigacion.md, guion.md, montaje.json, la voz (VOZ.md) y hacer.py")


if __name__ == "__main__":
    main()
