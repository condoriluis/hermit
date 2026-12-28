"""
Un cuadro de un collage, sin voz ni render del video: para mirar una escena antes de gastar.

    python -B -X utf8 <skill>/scripts/cuadro.py <proyecto> [--formato vertical|horizontal] --t 6[,12.5…] [--salida cuadro.png]

`<proyecto>` tiene `guion.md`, `escenas.json` y `fuentes/investigacion.md`. Con la voz ya transcrita usa sus tiempos
(`revision/transcripcion.json`); sin ella, los estima. Con varios segundos deja `cuadro-6.png`, `cuadro-12.5.png`… No toca el
proyecto: lo dibuja en una copia, en `<temporal>/hermit-collage/`, que la siguiente corrida reutiliza. `--copia` dice cuál usar.
"""

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
from hacer import edicion, opciones  # noqa: E402
from nuevo import crear, modulos  # noqa: E402


def main() -> None:
    args = sys.argv[1:]
    if not args or args[0].startswith("--"):
        sys.exit(__doc__)
    origen, op = Path(args[0]).resolve(), opciones(args[1:], ("formato", "t", "salida", "copia"), __doc__)
    if not op.get("t"):
        sys.exit(__doc__)
    try:
        segundos = [float(t) for t in op["t"].split(",")]
    except ValueError:
        sys.exit(__doc__)
    salida = Path(op.get("salida") or "cuadro.png").resolve()
    clave = f"{origen.name}-{hashlib.sha1(str(origen).encode()).hexdigest()[:6]}"
    copia = Path(op["copia"]).resolve() if op.get("copia") else Path(tempfile.gettempdir()) / "hermit-collage" / clave
    if not (copia / "package.json").exists():
        crear(copia, "vertical", con_modulos=False)
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, copia / "src" / f.name)
    for f in ("guion.md", "escenas.json", "fuentes", "personaje", "revision/transcripcion.json"):
        if (origen / f).is_dir():
            shutil.copytree(origen / f, copia / f, dirs_exist_ok=True)
        elif (origen / f).exists():
            (copia / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(origen / f, copia / f)
    if not (copia / "node_modules").exists():
        modulos(copia)
    hecho = edicion(copia, op.get("formato"))
    dur = json.loads((copia / "src" / "edicion.json").read_text(encoding="utf-8"))["duracion"]
    pedidos = [{"cuadro": min(dur - 1, max(0, round(t * 30))), "salida": str(salida if len(segundos) == 1 else salida.with_name(f"{salida.stem}-{t:g}{salida.suffix or '.png'}"))} for t in segundos]
    r = subprocess.run(["node", str(SKILL / "scripts" / "cuadro.cjs"), json.dumps(pedidos)], cwd=copia)
    if r.returncode:
        sys.exit(r.returncode)
    print(f"el video dura {hecho['total']:.1f} s; sus planos cambian en " + ", ".join(f"{t:.1f}" for t in hecho["cortes"]))


if __name__ == "__main__":
    main()
