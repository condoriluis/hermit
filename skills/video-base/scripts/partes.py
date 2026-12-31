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


def fallo(video: Path, cuadros: int, fps: int) -> str:
    """Qué tiene mal `video`, o nada: han de ser `cuadros`, y el k ha de estar en k/fps, desde 0. Contarlos no basta: uno
    codificado a otros fps trae los mismos, con unos perdidos y otros de más."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time", "-of", "csv=p=0",
                        str(video)], capture_output=True, text=True)
    try:
        # Con cuadros B, los paquetes no vienen en el orden en que se ven.
        tiempos = sorted(float(t) for x in r.stdout.split() if (t := x.strip(",")))
    except ValueError:
        return "hay cuadros sin su tiempo"
    if r.returncode or not tiempos:
        return "no se puede leer"
    if len(tiempos) != cuadros:
        return f"salieron {len(tiempos)} cuadros y son {cuadros}"
    # Una décima de cuadro: lo que redondea la base de tiempo del MP4 queda muy por debajo.
    corrido = next((k for k, t in enumerate(tiempos) if abs(t * fps - k) > 0.1), None)
    return "" if corrido is None else f"el cuadro {corrido} está en {tiempos[corrido]:.3f} s y va en {corrido / fps:.3f} s"


def _render(raiz: Path, salida: Path, composicion: str, cuadros: Path | None, frames: tuple[int, int] | None = None,
            calidad: tuple[str, ...] = ()) -> None:
    subprocess.run(["node", str(BASE / "render.cjs"), str(salida), f"--id={composicion}", *CALIDAD, *calidad,
                    *([f"--frames={frames[0]}-{frames[1]}"] if frames else []),
                    *([f"--antes={cuadros}", '--props={"cuadros":true}'] if cuadros else [])], cwd=raiz, check=True)


def dibujar(raiz: Path, salida: Path, composicion: str, cuadros: Path | None = None, segundos: float = PARTE_S,
            calidad: tuple[str, ...] = ()) -> Path:
    """La composición del proyecto en `salida`, sin sonido. `cuadros`: el script de los cuadros de los clips (`--antes`).
    `calidad`: opciones de `render.cjs` que van detrás de `CALIDAD` y le ganan, para el estilo que pesa de otra manera."""
    raiz, salida = Path(raiz).resolve(), Path(salida)
    datos = json.loads((raiz / "src" / "edicion.json").read_text(encoding="utf-8"))
    propia = {"calidad": calidad} if calidad else {}
    casa = raiz / "out" / "partes"
    partes = tramos(datos["duracion"], datos["fps"], segundos)
    if len(partes) < 2:
        shutil.rmtree(casa, ignore_errors=True)
        _render(raiz, salida, composicion, cuadros, **propia)
        return salida
    # Con otra calidad, las partes hechas no se pueden unir a las nuevas.
    firma = huella(raiz) + "".join(calidad)
    marca = casa / "huella.txt"
    if not marca.exists() or marca.read_text(encoding="utf-8") != firma:
        shutil.rmtree(casa, ignore_errors=True)
        casa.mkdir(parents=True)
        marca.write_text(firma, encoding="utf-8")
    archivos = []
    for k, (a, b) in enumerate(partes):
        parte = casa / f"{k + 1:03d}.mp4"
        archivos.append(parte)
        if parte.exists() and not fallo(parte, b - a + 1, datos["fps"]):
            print(f"parte {k + 1} de {len(partes)}: ya estaba hecha", flush=True)
            continue
        comprobar_disco(raiz)
        print(f"parte {k + 1} de {len(partes)}", flush=True)
        _render(raiz, parte, composicion, cuadros, (a, b), **propia)
        if mal := fallo(parte, b - a + 1, datos["fps"]):
            raise SystemExit(f"✗ La parte {k + 1} de {len(partes)} salió mal: {mal}. Está en {parte}.")
    unir(archivos, salida, datos["duracion"], datos["fps"])
    shutil.rmtree(casa, ignore_errors=True)
    return salida


def unir(archivos: list[Path], salida: Path, cuadros: int, fps: int) -> None:
    """Las partes seguidas, sin recomprimir; falla si el video no trae exactamente sus cuadros, cada uno en su instante."""
    lista = archivos[0].parent / "lista.txt"
    # Nombres sin carpeta: el concat de FFmpeg los busca junto a la lista.
    lista.write_text("".join(f"file '{a.name}'\n" for a in archivos), encoding="utf-8")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lista), "-c", "copy", str(salida)],
                   check=True)
    if mal := fallo(salida, cuadros, fps):
        salida.unlink(missing_ok=True)
        raise SystemExit(f"✗ El video unido salió mal: {mal}. Las partes siguen en {lista.parent}.")
