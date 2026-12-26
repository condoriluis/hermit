"""
Unos cuadros de un top de prueba, sin dibujar el video entero:

    python -B -X utf8 server/pruebas-video-top/cuadros.py <corta|larga> <vertical|horizontal> <12,16.5,30> [hoja.png] [mundo color]

Pone el top en una carpeta temporal (la misma mientras no se borre: `<temporal>/cuadros-top-<cual>-<formato>`), arma su edición
como `hacer.py` y saca esos segundos en una hoja. La primera vez instala lo de la plantilla, como cualquier top. Con `mundo` y
`color`, los mismos cuadros con otro aspecto.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "video-top"
sys.path[:0] = [str(AQUI), str(SKILL / "scripts"), str(SKILL / "components"), str(SKILL.parent / "video-base" / "scripts")]
import contar  # noqa: E402
import nuevo  # noqa: E402
import poner  # noqa: E402
import puestos  # noqa: E402
from aire import respirar  # noqa: E402
from momentos import tiempos_de_escenas  # noqa: E402
from ranking import FORMATOS, con_la_voz, fotos_de, revisar  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402


def armar(proyecto: Path, formato: str, aspecto: dict | None = None) -> list[float]:
    """La edición del proyecto, sin sonido. Devuelve el segundo en que entra cada momento."""
    leido, errores = revisar(proyecto, formato)
    if errores:
        sys.exit("✗ " + "\n  ".join(errores))
    datos = leido["datos"]
    datos["aspecto"] = aspecto or datos["aspecto"]
    segmentos = json.loads((proyecto / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
    segmentos, _ = respirar(datos["momentos"], segmentos)
    total = segmentos[-1]["end"] + puestos.COLA
    momentos = tiempos_de_escenas(datos["momentos"], segmentos, total, de="top.json")
    for aviso in [*leido["avisos"], *sum(con_la_voz(leido, momentos, total), [])]:
        print(f"· {aviso}")
    contar.piezas(proyecto, datos["aspecto"])
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, proyecto / "src")
    archivos = [[proyecto / i.get("foto", i.get("clip")) for i in fotos_de(datos, m)] for m in momentos]
    subs = grupos_de_lineas(palabras_tiempo(segmentos, 0.0), puestos.estilo_de_subtitulos(datos["aspecto"]), *FORMATOS[formato])
    c, _ = puestos.montar(momentos, archivos, proyecto, formato, datos, total, subs, leido["hechos"])
    puestos.guardar(proyecto, c, datos, None)
    return [m["t0"] for m in momentos]


def main() -> None:
    a = sys.argv[1:]
    if len(a) not in (3, 4, 6) or a[0] not in ("corta", "larga") or a[1] not in FORMATOS:
        sys.exit(__doc__)
    cual, formato, segundos = a[:3]
    proyecto = Path(tempfile.gettempdir()) / f"cuadros-top-{cual}-{formato}"
    if not (proyecto / "node_modules" / "remotion").is_dir():
        shutil.rmtree(proyecto, ignore_errors=True)
        nuevo.crear(proyecto, formato == "vertical")
    poner.poner(cual, proyecto)
    top = proyecto / "top.json"
    top.write_text(json.dumps({**json.loads(top.read_text(encoding="utf-8")), "formato": formato, "version": cual}, ensure_ascii=False), encoding="utf-8")
    armar(proyecto, formato, {"mundo": a[4], "color": a[5]} if len(a) == 6 else None)
    hoja = Path(a[3] if len(a) > 3 else proyecto / "cuadros.png").resolve()
    subprocess.run(["node", str(AQUI / "cuadros.cjs"), str(proyecto), str(hoja), segundos], check=True)
    print(f"listo: {hoja}")


if __name__ == "__main__":
    main()
