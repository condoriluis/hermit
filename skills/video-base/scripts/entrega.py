"""entrega.py — lo último de un `hacer.py` que dibuja su video y su portada con Remotion: el sonido pegado, la portada, la
comprobación y el proyecto limpio.

    con_sonido(PROYECTO, mudo, final)
    png = portada(PROYECTO, final, "mi-estilo", ia, {"propuesto": titulo, "fuente": "public/…/X.ttf", "color": color_de(css, "mi-marco", "aspecto=noche")})
    bien = comprobado(final, ancho, alto)
    limpiar(PROYECTO, "work/mallas")
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.append(str(BASE))  # al final: esto lo importan los estilos
from disco import guardar_json  # noqa: E402
from hermit import ffmpeg  # noqa: E402


def con_sonido(proyecto: Path, mudo: Path, final: Path) -> None:
    """`public/sonido.wav` pegado al video, que se pone en su sitio ya entero."""
    tmp = final.with_name(f"_{final.name}")
    ffmpeg("-i", str(mudo), "-i", str(Path(proyecto) / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
           "-ar", "48000", "-movflags", "+faststart", str(tmp))
    os.replace(tmp, final)


def color_de(css: str, marco: str, *lleva: str) -> str:
    """El `--letra` que la hoja del estilo le da a su marco con esos atributos `data-` (`aspecto=noche`, `claro`): el color
    con que se dibuja el título. Como en CSS, entre las reglas que le tocan manda la última."""
    color = ""
    for atributos, regla in re.findall(rf"^\.{marco}((?:\[data-[^\]]+\])*) \{{([^}}]*)\}}", css, re.M):
        if set(re.findall(r"\[data-([^\]]+)\]", atributos.replace('"', ""))) <= set(lleva) and (v := re.search(r"--letra: ([^;]+);", regla)):
            color = v[1]
    if not color:
        raise ValueError(f"la hoja del estilo no le da --letra a .{marco} ({', '.join(lleva)})")
    return color


def portada(proyecto: Path, video: Path, estilo: str, ia: Path | None, letrero: dict, vertical: bool) -> Path:
    """
    `portada.png` y su `portada.json` (PORTADA.md): la que hizo la IA si llegó; si no, la que dejó el usuario; si no, la que
    dibuja la composición «Portada» del estilo. `letrero` es lo que el Editor necesita para cambiarle el título: `propuesto`,
    `fuente` y `color`. En vertical es además el primer cuadro del video.
    """
    png, ficha = proyecto / "portada.png", proyecto / "portada.json"
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == estilo
    except (OSError, ValueError, AttributeError):
        nuestra = False
    if ia:
        shutil.copy2(ia, png)
    elif nuestra or not png.exists():
        tmp = proyecto / "out" / "_portada.mp4"
        subprocess.run(["node", str(BASE / "render.cjs"), str(tmp), "--id=Portada", "--muted", "--pixel-format=yuv420p", "--color-space=bt709", "--crf=4"], cwd=proyecto, check=True)
        ffmpeg("-i", str(tmp), "-frames:v", "1", "-update", "1", str(png))
        tmp.unlink(missing_ok=True)
    if ia or nuestra or not ficha.exists():
        guardar_json(ficha, {"version": 1, "de": estilo, **letrero})
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(png)], check=True)
    return png


def comprobado(video: Path, ancho: int, alto: int) -> bool:
    """Lo que dice `comprobar.mjs` del video terminado, en pantalla, y si pasa."""
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(video), "--tamano", f"{ancho}x{alto}"], capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    return not r.returncode and "✘" not in r.stdout


def limpiar(proyecto: Path, *mas: str) -> None:
    """El proyecto entregado se queda con lo suyo: el video, lo que lo hizo y lo que el Editor necesita. `mas`: lo que el
    estilo deja a medias por su lado, archivos o carpetas. `node_modules` es un enlace compartido: no se cruza."""
    for d in ("out/tmp", "out/partes", "revision/mezcla.wav", *mas):
        if (proyecto / d).is_dir():
            shutil.rmtree(proyecto / d, ignore_errors=True)
        else:
            (proyecto / d).unlink(missing_ok=True)
    for f in (proyecto / "out").glob("_*"):
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision", "portada"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "portada"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass
