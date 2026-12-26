"""
Unos cuadros de un análisis de prueba, sin dibujar el video entero:

    python -B -X utf8 server/pruebas-politica/cuadros.py <corta|larga> <vertical|horizontal> <12,16.5,30|escenas> [hoja.png] [diseno/color]

Pone el análisis en una carpeta temporal (la misma mientras no se borre: `<temporal>/cuadros-politica-<cual>-<formato>`), arma su
edición como `hacer.py` y saca esos segundos en una hoja. La primera vez instala lo de la plantilla, como cualquier video. Con
`escenas`, dice cuándo entra cada escena y saca un cuadro a su mitad. Con `diseno/color`, los mismos cuadros con otro aspecto.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "video-politica"
sys.path[:0] = [str(AQUI), str(SKILL / "scripts"), str(SKILL / "components"), str(SKILL.parent / "video-base" / "scripts")]
import analisis  # noqa: E402
import analizar  # noqa: E402
import nuevo  # noqa: E402
import poner  # noqa: E402
from revisar import FORMATOS, archivos_de, revisar, ritmo_de_la_voz, tratamiento_de  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402


def armar(proyecto: Path, formato: str) -> list[dict]:
    """La edición del proyecto, sin sonido. Devuelve sus escenas, con su tiempo."""
    leido, errores = revisar(proyecto, formato)
    if errores:
        sys.exit("✗ " + "\n  ".join(errores))
    analizar.piezas(proyecto)
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, proyecto / "src")
    segmentos = json.loads((proyecto / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
    total = segmentos[-1]["end"] + 0.9
    escenas = analizar.con_tiempos(leido["escenas"], segmentos, total)
    for aviso in sum(map(list, ritmo_de_la_voz(escenas, leido, total)), []):
        print(f"· {aviso}")
    analisis.armar(escenas, [[proyecto / i["foto"] for i in archivos_de(e)] for e in escenas], proyecto, leido, total,
                   analisis.lineas_de(palabras_tiempo(segmentos, 0.0), formato, leido["datos"]["aspecto"]))
    return escenas


def main() -> None:
    a = sys.argv[1:]
    if not 3 <= len(a) <= 5 or a[0] not in ("corta", "larga") or a[1] not in FORMATOS:
        sys.exit(__doc__)
    cual, formato, segundos = a[:3]
    proyecto = Path(tempfile.gettempdir()) / f"cuadros-politica-{cual}-{formato}"
    if not (proyecto / "node_modules" / "remotion").is_dir():
        shutil.rmtree(proyecto, ignore_errors=True)
        nuevo.crear(proyecto, formato == "vertical")
    poner.poner(cual, proyecto, True, a[4] if len(a) == 5 else None)
    escenas = armar(proyecto, formato)
    if segundos == "escenas":
        for e in escenas:
            print(f"{e['t0']:6.1f} a {e['t1']:.1f}  {tratamiento_de(e)}")
        segundos = ",".join(f"{(e['t0'] + e['t1']) / 2:.2f}" for e in escenas)
    hoja = Path(a[3] if len(a) > 3 else proyecto / "cuadros.png").resolve()
    subprocess.run(["node", str(AQUI / "cuadros.cjs"), str(proyecto), str(hoja), segundos], check=True)
    print(f"listo: {hoja}")


if __name__ == "__main__":
    main()
