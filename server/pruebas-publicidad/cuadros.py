"""
Unos cuadros de un anuncio de prueba, sin voz y sin dibujar el video entero:

    python -B -X utf8 server/pruebas-publicidad/cuadros.py <proyecto> <vertical|horizontal> <0.5,4,12> [salida.png] [dirección]

`<proyecto>` es uno de los inventados de esta carpeta (nevalta, surquito, rebaja, opinion, estreno) o la ruta de un anuncio con
`planos`, del que se lee su transcripción. Con un solo segundo sale ese cuadro entero; con varios, una hoja. Con `dirección`,
el mismo anuncio en otra.

En una compu nueva hace falta Node 22 con `npm ci` en la raíz (para nada más: lo de la plantilla lo instala solo la primera
vez, de su package-lock), FFmpeg en el PATH y Python 3.12 con `pip install numpy pillow`. La primera vez tarda un par de
minutos, porque dibuja los productos y los platós; después, unos 20 segundos.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "publicidad"
sys.path[:0] = [str(AQUI), str(SKILL / "scripts"), str(SKILL / "components"), str(SKILL.parent / "video-base" / "scripts")]
import hermit  # noqa: E402,F401 — dice qué paquete falta
import anuncio  # noqa: E402
import nuevo  # noqa: E402
import poner  # noqa: E402


def armar(proyecto: Path, formato: str, direccion: str | None = None) -> list[float]:
    """La edición del proyecto, sin sonido. Devuelve el segundo en que entra cada plano."""
    datos, marca = (json.loads((proyecto / f).read_text(encoding="utf-8")) for f in ("publicidad.json", "marca.json"))
    datos["direccion"] = direccion or datos["direccion"]
    segmentos = json.loads((proyecto / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, proyecto / "src")
    archivos = [[Path(next(iter(i.values()))) for _, i in anuncio.fotos_de(datos, p)] for p in datos["planos"]]
    r, (tempo, _) = anuncio.montar(datos, marca, archivos, proyecto, formato, segmentos[-1]["end"] + anuncio.COLA, segmentos)
    anuncio.guardar(proyecto, r, datos, None)
    print(f"· {r.c.dur:.1f} s a {tempo:g} golpes por minuto")
    return [e["f0"] / 30 for e in r.c.escenas]


def main() -> None:
    a = sys.argv[1:]
    if len(a) not in (3, 4, 5) or a[1] not in ("vertical", "horizontal"):
        sys.exit(__doc__)
    cual, formato, segundos = a[:3]
    if cual in poner.CUALES:
        proyecto = Path(tempfile.gettempdir()) / f"cuadros-publicidad-{cual}-{formato}"
        if not (proyecto / "node_modules" / "remotion").is_dir():
            shutil.rmtree(proyecto, ignore_errors=True)
            nuevo.crear(proyecto, formato == "vertical")
        poner.poner(cual, proyecto)
    else:
        proyecto = Path(cual).resolve()
    entran = armar(proyecto, formato, a[4] if len(a) > 4 else None)
    print("· planos en " + ", ".join(f"{t:.1f}" for t in entran))
    hoja = Path(a[3] if len(a) > 3 else proyecto / "cuadros.png").resolve()
    subprocess.run(["node", str(AQUI / "cuadros.cjs"), str(proyecto), str(hoja), segundos], check=True)
    print(f"listo: {hoja}")


if __name__ == "__main__":
    main()
