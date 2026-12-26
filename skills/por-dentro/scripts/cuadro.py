"""
Un cuadro del objeto, sin voz, sin guion y sin dibujar el video: para mirar el modelo antes de contar nada con él.

    python -I -B -X utf8 <skill>/scripts/cuadro.py <objeto.json> --salida <x.png> [--estado <una vista del banco>]
        [--formato vertical|horizontal] [--segundo 0] [--aspecto estudio|lamina|cristal] [--escenario noche] [--escala 1]

`--estado`, `--formato` y `--segundo` admiten varios, con comas: salen todos en una sola corrida, con su nombre detrás
(`x-corte-vertical-0.png`) y juntos en una hoja (`x.png`). El segundo es el de la `vida` que lleva el `banco` del objeto.
"""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from disco import guardar_json  # noqa: E402
from espacio import enlazar_modulos  # noqa: E402
from hermit import ffmpeg  # noqa: E402
from momentos import opcion  # noqa: E402
from plantilla import comunes  # noqa: E402


NODE = ("node", "--experimental-strip-types", "--no-warnings")


def mesa(objeto: Path) -> Path:
    """Un proyecto de paso con la plantilla de ahora y ese objeto: el mismo cada vez, para no empaquetar de cero."""
    casa = Path(tempfile.gettempdir()) / "hermit-por-dentro-banco"
    (casa / "public").mkdir(parents=True, exist_ok=True)
    shutil.rmtree(casa / "src", ignore_errors=True)
    shutil.copytree(SKILL / "plantilla" / "src", casa / "src")
    for f in (SKILL / "plantilla").glob("*.*"):
        if f.is_file():
            shutil.copy2(f, casa)
    comunes(casa, otra_vez=True)
    enlazar_modulos(casa, "por-dentro", SKILL / "plantilla")
    shutil.copyfile(objeto, casa / "objeto.json")
    subprocess.run([*NODE, str(SKILL / "scripts" / "mallar.mjs"), str(casa)], check=True)
    return casa


def main() -> None:
    args = sys.argv[1:]
    salida = opcion(args, "--salida")
    de = lambda o, si_no: (opcion(args, o) or si_no).split(",")
    estados, formatos, segundos = de("--estado", "entero"), de("--formato", "vertical"), de("--segundo", "0")
    escenario = de("--escenario", "noche")[0]
    aspecto, escala = de("--aspecto", "estudio"), float(de("--escala", "1")[0])
    if len(args) != 1 or not salida:
        sys.exit(__doc__)
    objeto, salida = Path(args[0]).resolve(), Path(salida).resolve()
    if not objeto.is_file():
        sys.exit(f"✗ No está {objeto}")
    casa = mesa(objeto)
    pedidos = []
    for f in formatos:
        for a in aspecto:
            for e in estados:
                for s in segundos:
                    pedidos.append({"id": f"Banco{f.capitalize()}", "props": {"estado": e, "aspecto": a, "escenario": escenario},
                                    "segundo": float(s), "escala": escala, "salida": str(salida.with_name(f"{salida.stem}-{a}-{e}-{f}-{s}.png"))})
    uno = len(pedidos) == 1
    if uno:
        pedidos[0]["salida"] = str(salida)
    salida.parent.mkdir(parents=True, exist_ok=True)
    lista = casa / f"pedidos-{os.getpid()}.json"
    guardar_json(lista, pedidos)
    try:
        subprocess.run(["node", str(SKILL / "scripts" / "cuadro.cjs"), str(casa), str(lista)], check=True)
    finally:
        lista.unlink()
    if not uno:
        entradas = [x for p in pedidos for x in ("-i", p["salida"])]
        alto = 960 if formatos == ["vertical"] else 720
        n = len(pedidos)
        cols = min(n, 6)
        filas = -(-n // cols)
        cajas = "".join(f"[{i}:v]scale=-2:{alto}[v{i}];" for i in range(n))
        # Cada formato mide distinto: se ponen en filas del mismo alto.
        if len(formatos) == 1 and filas > 1 and n % cols == 0:
            pasos = cajas + "".join("".join(f"[v{r * cols + c}]" for c in range(cols)) + f"hstack={cols}[f{r}];" for r in range(filas)) + "".join(f"[f{r}]" for r in range(filas)) + f"vstack={filas}"
        else:
            pasos = cajas + "".join(f"[v{i}]" for i in range(n)) + f"hstack={n}"
        ffmpeg(*entradas, "-filter_complex", pasos, "-frames:v", "1", "-update", "1", str(salida))
        print(f"listo: {salida}")


if __name__ == "__main__":
    main()
