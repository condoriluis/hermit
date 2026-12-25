"""partes.py — el render de un video largo, por partes de un minuto: ni la memoria de Chrome ni el disco crecen con lo que
dura.

    from partes import dibujar
    dibujar(raiz, salida, "Historia", cuadros=BASE / "cuadros_render.cjs")

Cada parte es un `render.cjs` con su tramo de cuadros: su Chrome y los cuadros sacados de sus clips se van con ella. Al
final se unen sin volver a comprimir. Si algo se corta a la mitad, las partes hechas quedan en `out/partes/` y la corrida
que sigue empieza en la que faltaba, siempre que la edición sea la misma. Un video corto se dibuja de una vez.
"""

import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.append(str(BASE))  # al final: esto lo importan los estilos
from espacio import comprobar_disco  # noqa: E402

PARTE_S = 60
# Cómo sale el video de los estilos del motor.
CALIDAD = ("--muted", "--concurrency=66%", "--crf=18", "--x264-preset=veryfast", "--pixel-format=yuv420p", "--color-space=bt709")


def tramos(duracion: int, fps: int, segundos: float = PARTE_S) -> list[tuple[int, int]]:
    """Los cuadros (desde, hasta), los dos dentro, de cada parte: iguales, y ninguna suelta de pocos segundos."""
    n = max(1, round(duracion / (segundos * fps)))
    cortes = [round(duracion * k / n) for k in range(n + 1)]
    return [(a, b - 1) for a, b in zip(cortes, cortes[1:]) if b > a]


def huella(raiz: Path) -> str:
    """Lo que decide cómo se ve: la composición, lo cambiado a mano y lo que hay en `public/`. Va por lo que dice cada
    archivo, no por su fecha: quien sigue un render cortado los vuelve a escribir. El sonido no se dibuja."""
    h = hashlib.sha1()
    for f in sorted([*(raiz / "src").rglob("*"), *(raiz / "public").rglob("*")]):
        if f.is_file() and f.suffix != ".wav":
            h.update(f.relative_to(raiz).as_posix().encode())
            if f == raiz / "src" / "edicion.json":
                # `audio` lleva la fecha del sonido.
                h.update(json.dumps({**json.loads(f.read_text(encoding="utf-8")), "audio": None, "sonido": None}).encode())
            else:
                h.update(str(f.stat().st_size).encode())
                with f.open("rb") as abierto:
                    while bloque := abierto.read(1 << 20):
                        h.update(bloque)
    return h.hexdigest()


def cuantos(video: Path) -> int:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets",
                        "-of", "csv=p=0", str(video)], capture_output=True, text=True)
    return int(r.stdout.strip().strip(",") or 0) if r.returncode == 0 else 0


def _render(raiz: Path, salida: Path, composicion: str, cuadros: Path | None, frames: tuple[int, int] | None = None) -> None:
    subprocess.run(["node", str(BASE / "render.cjs"), str(salida), f"--id={composicion}", *CALIDAD,
                    *([f"--frames={frames[0]}-{frames[1]}"] if frames else []),
                    *([f"--antes={cuadros}", '--props={"cuadros":true}'] if cuadros else [])], cwd=raiz, check=True)


def dibujar(raiz: Path, salida: Path, composicion: str, cuadros: Path | None = None, segundos: float = PARTE_S) -> Path:
    """La composición del proyecto en `salida`, sin sonido. `cuadros`: el script de los cuadros de los clips (`--antes`)."""
    raiz, salida = Path(raiz).resolve(), Path(salida)
    datos = json.loads((raiz / "src" / "edicion.json").read_text(encoding="utf-8"))
    casa = raiz / "out" / "partes"
    partes = tramos(datos["duracion"], datos["fps"], segundos)
    if len(partes) < 2:
        shutil.rmtree(casa, ignore_errors=True)
        _render(raiz, salida, composicion, cuadros)
        return salida
    firma = huella(raiz)
    marca = casa / "huella.txt"
    if not marca.exists() or marca.read_text(encoding="utf-8") != firma:
        shutil.rmtree(casa, ignore_errors=True)
        casa.mkdir(parents=True)
        marca.write_text(firma, encoding="utf-8")
    archivos = []
    for k, (a, b) in enumerate(partes):
        parte = casa / f"{k + 1:03d}.mp4"
        archivos.append(parte)
        if parte.exists() and cuantos(parte) == b - a + 1:
            print(f"parte {k + 1} de {len(partes)}: ya estaba hecha", flush=True)
            continue
        comprobar_disco(raiz)
        print(f"parte {k + 1} de {len(partes)}", flush=True)
        _render(raiz, parte, composicion, cuadros, (a, b))
    unir(archivos, salida, datos["duracion"])
    shutil.rmtree(casa, ignore_errors=True)
    return salida


def unir(archivos: list[Path], salida: Path, cuadros: int) -> None:
    """Las partes seguidas, sin recomprimir; falla si el video no trae exactamente sus cuadros."""
    lista = archivos[0].parent / "lista.txt"
    # Nombres sin carpeta: el concat de FFmpeg los busca junto a la lista.
    lista.write_text("".join(f"file '{a.name}'\n" for a in archivos), encoding="utf-8")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(salida)],
                   check=True)
    if (hay := cuantos(salida)) != cuadros:
        raise SystemExit(f"✗ Al unir las partes salieron {hay} cuadros y son {cuadros}: siguen en {lista.parent}.")
