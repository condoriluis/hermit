"""
Uno de los dos proyectos inventados de esta carpeta, puesto en un proyecto recién creado de «Video con tu material»:

    python -B -X utf8 server/pruebas-propio/poner.py <valle|lampara> <carpeta> --material <carpeta de material.mjs> [--horizontal]
                                                     [--tema <tema> --luz <luz>]

`--tema` y `--luz` cambian los del plan: el mismo material en otro tema, para compararlos. No renderiza: después, desde
la carpeta, `hacer.py`.
"""

import json
import shutil
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "video-propio"


def main() -> None:
    args = sys.argv[1:]

    def opcion(nombre: str) -> str | None:
        if nombre not in args:
            return None
        i = args.index(nombre)
        valor = args[i + 1]
        del args[i:i + 2]
        return valor

    material, tema, luz = opcion("--material"), opcion("--tema"), opcion("--luz")
    horizontal = "--horizontal" in args
    args = [a for a in args if a != "--horizontal"]
    if len(args) != 2 or args[0] not in ("valle", "lampara") or not material:
        sys.exit(__doc__)
    cual, destino = args[0], Path(args[1]).resolve()
    destino.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", str(SKILL / "scripts" / "nuevo.py"), destino.name,
                    *(["--horizontal"] if horizontal else [])], cwd=destino.parent, check=True)
    plan = json.loads((AQUI / cual / "plan.json").read_text(encoding="utf-8"))
    plan.update({k: v for k, v in (("tema", tema), ("luz", luz)) if v})
    (destino / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    shutil.copy2(AQUI / cual / "contado.md", destino / "fuentes" / "contado.md")
    for f in sorted({x["archivo"] for e in plan["escenas"] for x in e.get("fotos", [e])}):
        shutil.copy2(Path(material) / Path(f).name, destino / f)


if __name__ == "__main__":
    main()
