"""
Baja un video (YouTube, X, Instagram) y lo transcribe con WhisperX, con el Python de Hermit.

    python -B fuente.py <url> <carpeta>          p. ej. fuentes/tema  o  fuentes/estilo

Deja en <carpeta>: video.mp4 (hasta 1080p), video.info.json, voz.wav (16 kHz), transcripcion.json y
transcripcion.txt (con [m:ss] por segmento). Imprime título, canal, fecha y la transcripción.

Si otro vídeo ya bajó ese video de YouTube, lo enlaza de ahí en vez de bajarlo (y su transcripción, aunque el video
haya que bajarlo otra vez porque aquella copia quedó en 360p). Los vídeos de un lote bajan de YouTube de uno en uno.

Si YouTube pide "Sign in to confirm you're not a bot" (pasa desde octubre de 2026, y las cookies de Edge no se pueden
descifrar), lo vuelve a intentar con el cliente `web_embedded` de yt-dlp, que da 1080p (como el fuente.py de El Diff), y
si el video no deja insertarse, con `mweb`, que sin PO token solo da 360p: avisa.
"""

import glob
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from disco import guardar_json  # noqa: E402
from hermit import BANDERAS, MODELOS, PROCESOS, python_hermit, proceso, turno_youtube, wav16k  # noqa: E402

YOUTUBE = re.compile(r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|live/|embed/)|youtu\.be/)([\w-]{11})")
# Donde dejan sus fuentes los vídeos: los de las cards de Hermit (`<app>/trabajo/<card>/<vídeo>`, la app de PROCESOS).
PROYECTOS = [(PROCESOS.parents[1] / "trabajo").as_posix() + "/*/*/fuentes"]
# Lo que no sirve para sacar clips ni cuadros: el formato 18 (640x360) que da el cliente mweb.
MINIMO = 720
# Los clientes de YouTube con que se reintenta, en orden. Probar más acabó en 429 el 8 de octubre de 2026.
REINTENTOS = ("web_embedded", "mweb")


def altura(carpeta: Path) -> int:
    return json.loads((carpeta / "video.info.json").read_text(encoding="utf8")).get("height") or 0


def copias(vid: str, carpeta: Path) -> list[Path]:
    """Las carpetas de otros vídeos donde ya está ese video. yt-dlp escribe el `id` primero en su video.info.json, que
    pesa ~2 MB: basta con leer el principio."""
    vistas, halladas, marca = {carpeta}, [], f'{{"id": "{vid}"'.encode()
    for raiz in PROYECTOS:
        for info in glob.glob(f"{raiz}/*/video.info.json") + glob.glob(f"{raiz}/*/*/video.info.json"):
            d = Path(info).parent.resolve()
            if d in vistas:
                continue
            vistas.add(d)
            with open(info, "rb") as f:
                if f.read(len(marca)) == marca:
                    halladas.append(d)
    return halladas


def entera(transcripcion: Path) -> bool:
    """Si está y se puede leer: una escritura cortada pudo dejarla a medias."""
    if not transcripcion.exists():
        return False
    try:
        json.loads(transcripcion.read_text(encoding="utf8"))
    except ValueError:
        return False
    return True


def enlazar(origen: Path, carpeta: Path, archivos: tuple[str, ...]) -> None:
    """Un enlace duro no vuelve a ocupar los GB del video; si no se puede (otra unidad), una copia."""
    for a in archivos:
        try:
            os.link(origen / a, carpeta / a)
        except OSError:
            shutil.copy2(origen / a, carpeta / a)
    print(f"-- {', '.join(archivos)}: ya estaba en {origen} --")


# El progreso de la descarga para el estudio: yt-dlp suelta una línea `FUENTE ...` por plantilla y aquí se guarda el
# último estado en `_progreso.json` de la carpeta de la fuente (lo lee `avance()` de etapas.ts, como `_render.progreso`).
PLANTILLA = "FUENTE %(progress._percent_str)s %(progress._total_bytes_str)s %(progress.downloaded_bytes)s %(progress._speed_str)s %(progress._eta_str)s"
_PROGRESO = re.compile(r"FUENTE\s+([\d.]+)%\s+(\S+)\s+(\d+)\s+(\S+)\s+(\S+)")


def _progreso(carpeta: Path, datos: dict | None) -> None:
    """Escribe (o borra, con None) el `_progreso.json` que el estudio muestra mientras la fuente trabaja."""
    f = carpeta / "_progreso.json"
    if datos is None:
        f.unlink(missing_ok=True)
    else:
        guardar_json(f, datos, indent=None, salto=False)


def ytdlp(carpeta: Path, *args: str) -> int:
    """yt-dlp como módulo (el .exe de uv del Python de Hermit no arranca), con su salida en vivo: las líneas de la
    plantilla de progreso actualizan `_progreso.json`; el resto se imprime igual que antes."""
    cmd = [str(python_hermit()), *BANDERAS, "-m", "yt_dlp", "--newline", "--progress-template", PLANTILLA, *args]
    p = subprocess.Popen(cmd, cwd=carpeta, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, encoding="utf-8", errors="replace")
    ultimo = 0.0
    mb_max = 0.0
    for linea in p.stdout:
        m = _PROGRESO.match(linea)
        if m:
            ahora = time.time()
            if ahora - ultimo >= 0.5 or float(m.group(1)) >= 100:
                ultimo = ahora
                # En fragmentados (HLS) el total es N/A: se muestran los MB bajados; si se sabe, el total.
                total, bajados = m.group(2), max(mb_max, int(m.group(3)) / 1048576)
                mb_max = bajados
                detalle = (f"{total} · {m.group(4)} · quedan {m.group(5)}" if total not in ("N/A", "NA", "")
                           else f"{bajados:.0f} MB · {m.group(4)} · quedan {m.group(5)}")
                _progreso(carpeta, {"fase": "descargando", "porcentaje": float(m.group(1)), "detalle": detalle})
        else:
            print(linea, end="")
    return p.wait()


def bajar(url: str, carpeta: Path) -> None:
    formato = ["-f", "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b", "--merge-output-format",
               "mp4", "-o", "video.mp4", "--write-info-json"]
    with turno_youtube():
        _progreso(carpeta, {"fase": "descargando", "porcentaje": 0, "detalle": "Empezando"})
        r = ytdlp(carpeta, *formato, url)
        for cliente in REINTENTOS:
            if r == 0:
                _progreso(carpeta, None)
                return
            print(f"\n-- reintento con el cliente {cliente} de YouTube --")
            r = ytdlp(carpeta, "--extractor-args", f"youtube:player_client={cliente}", "-f", "bv*[height<=1080]+ba/b",
                      "--merge-output-format", "mp4", "-o", "video.mp4", "--write-info-json", url)
    _progreso(carpeta, None)
    if r:
        sys.exit("yt-dlp no pudo bajar el video (arriba dice por qué).")


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    url, carpeta = sys.argv[1], Path(sys.argv[2]).resolve()
    carpeta.mkdir(parents=True, exist_ok=True)
    video, t = carpeta / "video.mp4", carpeta / "transcripcion.json"
    if t.exists() and not entera(t):
        print("la transcripción de antes está dañada: se hace otra vez", flush=True)
        # Se quita, no se pisa: puede ser un enlace duro a la de otro vídeo.
        t.unlink()
    yt = YOUTUBE.search(url)
    otras = copias(yt.group(1), carpeta) if yt and not (video.exists() and t.exists()) else []
    if not video.exists():
        mejor = max((d for d in otras if (d / "video.mp4").exists()), key=altura, default=None)
        if mejor and altura(mejor) >= MINIMO:
            enlazar(mejor, carpeta, ("video.mp4", "video.info.json"))
        else:
            bajar(url, carpeta)
    info = json.loads((carpeta / "video.info.json").read_text(encoding="utf8"))
    print(f"{info.get('title')} | {info.get('channel') or info.get('uploader')} | {info.get('upload_date')} | {info.get('duration')} s")
    if yt and (info.get("height") or 0) < MINIMO:
        print(f"\nAVISO: el video quedó en {info.get('height')}p: YouTube frenó la descarga. Sirve para la transcripción, "
              "no para clips ni cuadros. Bórralo (video.mp4 y video.info.json) y vuelve a correr fuente.py cuando no haya "
              "otro lote bajando; si el original no tiene más resolución, déjalo.\n")

    voz = carpeta / "voz.wav"
    if not t.exists():
        hecha = next((d for d in otras if entera(d / "transcripcion.json") and (d / "voz.wav").exists()), None)
        if hecha:
            enlazar(hecha, carpeta, tuple(a for a in ("voz.wav", "transcripcion.json") if not (carpeta / a).exists()))
    if not voz.exists():
        wav16k(video, voz)
    if not t.exists():
        _progreso(carpeta, {"fase": "transcribiendo", "detalle": "Whisper palabra a palabra sobre la voz"})
        try:
            d = proceso("transcribir-ajeno.py", [str(voz)], {"modelos": str(MODELOS)})
        finally:
            _progreso(carpeta, None)
        guardar_json(t, d, salto=False)
    d = json.loads(t.read_text(encoding="utf8"))
    lineas = [f"[{int(s['start'] // 60)}:{s['start'] % 60:04.1f}] {s['text']}" for s in d["segmentos"]]
    (carpeta / "transcripcion.txt").write_text("\n".join(lineas), encoding="utf8")
    print(f"idioma: {d.get('idioma')}")
    print("\n".join(lineas))


main()
