"""
Unos cuadros de un video de prueba, sin dibujarlo entero:

    python -B -X utf8 server/pruebas-mapas-animados/cuadros.py <vuelta|roma> <vertical|horizontal> <12,16.5,30|momentos> [hoja.png] [aspecto]

Pone el video en una carpeta temporal (la misma mientras no se borre: `<temporal>/cuadros-mapas-<cual>-<formato>`), arma su
edición como `hacer.py` y saca esos segundos en una hoja. La primera vez instala lo de la plantilla, como cualquier video.
Con `momentos`, dice cuándo entra cada uno y saca un cuadro a su mitad; con `portada`, la portada. El aspecto es `atlas`,
`noche` o `cartel`: los mismos cuadros, vestidos de otra manera.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parents[1] / "skills" / "mapas-animados"
sys.path[:0] = [str(AQUI), str(SKILL / "scripts"), str(SKILL / "components"), str(SKILL.parent / "video-base" / "scripts")]
import declaracion  # noqa: E402
import director  # noqa: E402
import hacer  # noqa: E402
import letras  # noqa: E402
import montaje  # noqa: E402
import nuevo  # noqa: E402
import plantilla  # noqa: E402
import poner  # noqa: E402
from momentos import tiempos_de_escenas  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

COLA = 2.8  # lo que `hacer.py` deja tras la voz, con el corte de su tono


def armar(proyecto: Path, formato: str) -> list[dict]:
    """La edición del proyecto, sin sonido. Devuelve sus momentos, con su tiempo."""
    leido, malos = montaje.revisar(proyecto, formato)
    if any(malos.values()):
        sys.exit("✗ " + "\n  ".join(f"{a}: {x}" for a, xs in malos.items() for x in xs))
    hacer.piezas(proyecto)
    for f in (SKILL / "plantilla" / "src").glob("*.ts*"):
        shutil.copy2(f, proyecto / "src")
    plantilla.comunes(proyecto, otra_vez=True)
    segmentos = json.loads((proyecto / "revision" / "transcripcion.json").read_text(encoding="utf-8"))
    total = segmentos[-1]["end"] + COLA
    momentos = leido["momentos"]
    escenas = tiempos_de_escenas([{k: m[k] for k in ("palabra", "vez") if k in m} for m in momentos], segmentos, total, de="momentos.json")
    fotos = {k: hacer.servir(proyecto, proyecto / m["foto"]) for k, m in enumerate(momentos) if m.get("foto")}
    hecho = director.componer(leido, escenas, palabras_tiempo(segmentos, 0.0), total, fotos)
    for x in [*leido["avisos"], *hecho.fallos]:
        print(f"· {x}")
    declaracion.escribir(proyecto / "src" / "geometria.json", hecho.geometria)
    declaracion.escribir(proyecto / "src" / "edicion.json", hecho.edicion)
    return hecho.edicion["escenas"]


def main() -> None:
    a = sys.argv[1:]
    if not 3 <= len(a) <= 5 or a[0] not in ("vuelta", "roma") or a[1] not in montaje.FORMATOS or len(a) == 5 and a[4] not in letras.ASPECTOS:
        sys.exit(__doc__)
    cual, formato, segundos = a[:3]
    proyecto = Path(tempfile.gettempdir()) / f"cuadros-mapas-{cual}-{formato}"
    if not (proyecto / "node_modules" / "remotion").is_dir():
        shutil.rmtree(proyecto, ignore_errors=True)
        nuevo.crear(proyecto, formato == "vertical")
    poner.poner(cual, proyecto)
    if len(a) == 5:
        f = proyecto / "momentos.json"
        f.write_text(json.dumps({**json.loads(f.read_text(encoding="utf-8")), "aspecto": a[4]}, ensure_ascii=False), encoding="utf-8")
    momentos = armar(proyecto, formato)
    if segundos == "momentos":
        for m in momentos:
            print(f"{m['f0'] / 30:6.1f} a {m['f1'] / 30:.1f}  {m['nombre']}")
        segundos = ",".join(f"{(m['f0'] + m['f1']) / 60:.2f}" for m in momentos)
    hoja = Path(a[3] if len(a) > 3 else proyecto / "cuadros.png").resolve()
    subprocess.run(["node", str(AQUI / "cuadros.cjs"), str(proyecto), str(hoja), segundos], check=True)
    print(f"listo: {hoja}")


if __name__ == "__main__":
    main()
