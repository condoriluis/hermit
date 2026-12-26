"""
Crea el proyecto de un collage, `reel-<nombre>` (el de la línea `Carpeta:` de Hermit):

    python -I -B -X utf8 <skill>/scripts/nuevo.py <nombre> [--formato vertical|horizontal]

El formato es el de la línea `Formato:` del mensaje (sin ella, vertical). Deja:

  package.json, src/, remotion.config.ts, tsconfig.json   la plantilla: Remotion dibuja src/edicion.json, que escribe
                                                        el director (hacer.py)
  public/assets/collage/                                tokens.css y fonts/, las de video-base que usa el estilo
  personaje/                                            los recortes del usuario, si los tiene en la skill (POSES.md)
  fuentes/voz/   fuentes/imagenes/   out/   revision/
  node_modules                                          un enlace al que comparten todos los proyectos (espacio.py)

Va en el directorio actual (Hermit lanza la card en `trabajo/reel-collage`, y su panel de etapas busca ahí la carpeta);
dentro de un proyecto, junto a él.
"""

import argparse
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
PERSONAJE = SKILL / "personaje"  # lo del usuario: no está en el repo (.gitignore)
TAMANOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}


def piezas(destino: Path) -> None:
    """tokens.css y las fuentes del estilo, en `public/assets/collage/`: hacer.py las pone al día en cada corrida."""
    casa = destino / "public" / "assets" / "collage"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL / "assets" / "tokens.css", casa)
    for archivo, _ in aspecto.FUENTES.values():
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(FUENTES / archivo, casa / "fonts")


def modulos(destino: Path) -> None:
    """node_modules: un enlace al que comparten todos los proyectos. La primera vez sale del de otro proyecto."""
    vecinos = [p for p in destino.parent.glob("*/node_modules") if p.parent != destino]
    enlazar_modulos(destino, "reel-collage", SKILL / "plantilla", vecinos)


def crear(destino: Path, formato: str = "vertical", con_modulos: bool = True) -> None:
    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__", "node_modules", "out"), dirs_exist_ok=True)
    e = destino / "src" / "edicion.json"
    d = json.loads(e.read_text(encoding="utf-8"))
    d["ancho"], d["alto"] = TAMANOS[formato]
    guardar_json(e, d, indent=None, salto=False)
    piezas(destino)
    if (PERSONAJE / "POSES.md").exists():
        shutil.copytree(PERSONAJE, destino / "personaje", ignore=shutil.ignore_patterns("*.md"), dirs_exist_ok=True)
    for c in ("fuentes/voz", "fuentes/imagenes", "out", "revision"):
        (destino / c).mkdir(parents=True, exist_ok=True)
    if con_modulos:
        modulos(destino)


def main() -> None:
    a = argparse.ArgumentParser(usage=__doc__)
    a.add_argument("nombre")
    a.add_argument("--formato", choices=TAMANOS, default="vertical")
    a = a.parse_args()
    # La carpeta viene absoluta en la línea `Carpeta:` de Hermit; un nombre suelto cae en el directorio actual, con `reel-`.
    pedido = Path(a.nombre)
    if pedido.is_absolute():
        destino = pedido
    else:
        casa = Path.cwd()
        # Dentro de un proyecto (tiene package.json), junto a él: si no, saldría un video dentro de otro.
        if (casa / "package.json").exists():
            casa = casa.parent
        destino = casa / (a.nombre if a.nombre.startswith("reel-") else f"reel-{a.nombre}")
    # La carpeta de las skills no es un lugar de trabajo: el proyecto quedaría donde Hermit no lo ve.
    if SKILL.parent in destino.resolve().parents or destino.resolve() == SKILL.parent:
        raise SystemExit(f"{destino} cae dentro de la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    if destino.exists():
        raise SystemExit(f"{destino} ya existe: usa otro nombre (puede ser de otra sesión haciendo el mismo video).")
    crear(destino, a.formato)
    print(f"listo ({a.formato}): {destino}\nSigue: fuentes/investigacion.md, guion.md, escenas.json, la voz (VOZ.md) y hacer.py")


if __name__ == "__main__":
    main()
