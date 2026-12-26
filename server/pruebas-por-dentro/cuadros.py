"""
Unos cuadros de un video de prueba, sin dibujarlo entero:

    python -B -X utf8 server/pruebas-por-dentro/cuadros.py <candado|corazon> <vertical|horizontal> <12,16.5,30|pasos> [hoja.png] [aspecto] [escenario]

Pone el video en una carpeta temporal (la misma mientras no se borre: `<temporal>/cuadros-dentro-<cual>-<formato>`), arma su
edición como `hacer.py` y saca esos segundos en una hoja. La primera vez instala lo de la plantilla, como cualquier video.
Con `pasos`, dice cuándo entra cada uno y saca un cuadro al final de cada uno, cuando todo ha llegado a su sitio. El aspecto y
el escenario son los mismos cuadros, vestidos de otra manera.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "por-dentro"
sys.path[:0] = [str(AQUI), str(SKILL / "scripts"), str(SKILL / "components"), str(SKILL.parent / "video-base" / "scripts")]
import declaracion  # noqa: E402
import director  # noqa: E402
import hacer  # noqa: E402
import montaje  # noqa: E402
import nuevo  # noqa: E402
import plantilla  # noqa: E402
import poner  # noqa: E402
from momentos import tiempos_de_escenas  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

COLA = 2.8  # lo que `hacer.py` deja tras la voz, con el corte de su tono


def armar(proyecto: Path, formato: str, aspecto: str | None = None, escenario: str | None = None) -> list[dict]:
    """La edición del proyecto, sin sonido. Devuelve sus pasos, con su tiempo."""
    leido, malos = montaje.revisar(proyecto, formato)
    if any(malos.values()):
        sys.exit("✗ " + "\n  ".join(f"{a}: {x}" for a, xs in malos.items() for x in xs))
    leido |= {k: v for k, v in (("aspecto", aspecto), ("escenario", escenario)) if v}
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, proyecto / "src")
    plantilla.comunes(proyecto, otra_vez=True)
    cajas = hacer.preparar(proyecto, leido)
    segmentos = json.loads((proyecto / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
    total = segmentos[-1]["end"] + COLA
    escenas = tiempos_de_escenas([{k: p[k] for k in ("palabra", "vez") if k in p} for p in leido["planos"]], segmentos, total, de="momentos.json")
    for x in montaje.ritmo(leido["momentos"], leido["planos"], [e["t1"] - e["t0"] for e in escenas]):
        print(f"· {x}")
    hecho = director.componer(leido, cajas, escenas, palabras_tiempo(segmentos, 0.0), total, proyecto / "public")
    for x in hecho.fallos:
        print(f"· {x}")
    declaracion.escribir(proyecto / "src" / "edicion.json", hecho.edicion)
    return [{**p, **e} for p, e in zip(leido["planos"], escenas)]


def main() -> None:
    a = sys.argv[1:]
    if not 3 <= len(a) <= 6 or a[0] not in ("candado", "corazon") or a[1] not in montaje.FORMATOS:
        sys.exit(__doc__)
    cual, formato, segundos = a[:3]
    proyecto = Path(tempfile.gettempdir()) / f"cuadros-dentro-{cual}-{formato}"
    if not (proyecto / "node_modules" / "remotion").is_dir():
        shutil.rmtree(proyecto, ignore_errors=True)
        nuevo.crear(proyecto, formato == "vertical")
    poner.poner(cual, proyecto)
    pasos = armar(proyecto, formato, *a[4:])
    if segundos == "pasos":
        for p in pasos:
            print(f"{p['t0']:6.1f} a {p['t1']:.1f}  {p['momento'] + 1}.{p['paso']} {p['palabra']}")
        segundos = ",".join(f"{p['t1'] - 0.25:.2f}" for p in pasos)
    hoja = Path(a[3] if len(a) > 3 else proyecto / "cuadros.png").resolve()
    subprocess.run(["node", str(AQUI / "cuadros.cjs"), str(proyecto), str(hoja), segundos], check=True)
    print(f"listo: {hoja}")


if __name__ == "__main__":
    main()
