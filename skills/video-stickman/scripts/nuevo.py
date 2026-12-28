"""
Crea el proyecto de un short en la carpeta `<carpeta>` (la de la línea `Carpeta:` de Hermit, o
`stickman-<tema>` fuera de Hermit): copia la plantilla de Remotion + Three.js y enlaza node_modules
al que comparten todos los videos del estilo (espacio.py de video-base). Deja una voz muda para que
la plantilla se pueda ver en Remotion Studio antes de que llegue la del usuario. La plantilla es el
punto de partida limpio; el short terminado de referencia está en `../ejemplo/` dentro de la skill.

    python -B nuevo.py <carpeta> [--formato vertical|horizontal]

`<carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit (el proyecto no depende del directorio
donde se corra); un nombre suelto cae en el directorio actual. `--formato horizontal` deja
`formato: "horizontal"` en la ficha (1920×1080): la cámara, los subtítulos y la portada se componen para ese cuadro.

El proyecto nace marcado (`hechos.preparar`): `plan.py` para si le faltan fuentes, planos o lugares. Uno de antes no.
"""

import os
import shutil
import sys
import wave
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
# Los scripts del proyecto (alinear.py, acelerar.py) buscan video-base por HERMIT_SKILLS.
os.environ.setdefault("HERMIT_SKILLS", str(SKILL.parent))


def main() -> None:
    args = sys.argv[1:]
    formato = "vertical"
    if "--formato" in args:
        i = args.index("--formato")
        formato = args[i + 1] if i + 1 < len(args) else ""
        if formato not in ("vertical", "horizontal"):
            sys.exit(f"--formato es vertical u horizontal, no «{formato}».")
        del args[i:i + 2]
    if len(args) != 1 or args[0].startswith("-"):
        sys.exit(__doc__)
    pedido = Path(args[0])
    if pedido.is_absolute():
        destino, base = pedido, pedido.parent
    else:
        base = Path.cwd()
        if (base / "package.json").exists():
            base = base.parent
        destino = base / args[0]
    if SKILL.parent in destino.resolve().parents or destino.resolve() == SKILL.parent:
        sys.exit(f"{destino} cae dentro de la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    if destino.exists():
        sys.exit(f"{destino} ya existe: usa otro nombre.")

    sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
    from espacio import enlazar_modulos
    from hechos import preparar
    from hermit import calentar_vectores

    shutil.copytree(SKILL / "plantilla", destino, ignore=shutil.ignore_patterns("__pycache__"))
    calentar_vectores()
    preparar(destino)
    if formato == "horizontal":
        ficha = destino / "src" / "ficha.ts"
        inicio = "export const FICHA: Ficha = {\n"
        texto = ficha.read_text(encoding="utf-8")
        if inicio not in texto:
            sys.exit("la plantilla cambió: no encuentro dónde va `formato` en src/ficha.ts")
        ficha.write_text(texto.replace(inicio, f'{inicio}  formato: "horizontal",\n', 1), encoding="utf-8", newline="\n")
    for d in ("fuentes/voz", "fuentes/adjuntas", "revision", "out"):
        (destino / d).mkdir(parents=True, exist_ok=True)
    # Voz muda: el video se puede previsualizar antes de que llegue la del usuario o la generada.
    with wave.open(str(destino / "public" / "voz.wav"), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes(b"\x00\x00" * 2 * 48000 * 2)

    vecinos = list(base.glob("*/node_modules"))
    enlazar_modulos(destino, "video-stickman", SKILL / "plantilla", [p for p in vecinos if p.parent != destino])
    print(f"listo ({formato}): {destino}")


main()
