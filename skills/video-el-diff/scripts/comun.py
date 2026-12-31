"""Lo que comparten los scripts: el Python de Hermit y sus procesos, FFmpeg y el espacio de los renders."""

import json
import os
import re
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

# El Python de Hermit, sus modelos, sus procesos, los turnos y FFmpeg son los de video-base (`hermit.py`), que sabe dónde
# los deja la app en cada computadora. Al final de la ruta: los scripts de esta skill ganan a los de igual nombre de la base.
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
from hermit import (BANDERAS, MODELOS, PROCESOS, encoder_video, ffmpeg, proceso, python_hermit, hermit,  # noqa: E402,F401
                   turno, turno_gpu, turno_youtube, wav16k)
from espacio import casa_de, comprobar_disco, enlazar_con_copias, es_union  # noqa: E402,F401


def ffmpeg_h264(armar, crf: int = 18, cwd=None) -> str:
    """
    FFmpeg con H.264 como `ffmpegH264` de ffmpeg.mjs: `armar(ajustes)` da los argumentos (sin
    `ffmpeg -y -v error`) con el codificador de esta computadora (`encoder_video` de video-base: el de hardware
    medido, o libx264). Si el de hardware falla (la tarjeta ocupada por otro render, sin memoria), se repite con
    libx264. Devuelve el nombre del encoder que lo hizo.
    """
    def correr(h264) -> subprocess.CompletedProcess:
        return subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", *armar(h264)], cwd=cwd,
                              capture_output=True, text=True, encoding="utf-8", errors="replace")

    h264 = encoder_video(crf)
    cod = "libx264" if "libx264" in h264 else "hardware"
    r = correr(h264)
    if r.returncode != 0 and cod != "libx264":
        ultima = (r.stderr.strip().splitlines() or [""])[-1][:200]
        print(f"El codificador de hardware no pudo ({ultima}): sigo con libx264.", file=sys.stderr)
        cod, h264 = "libx264", ["-c:v", "libx264", "-crf", str(crf), "-preset", "medium"]
        r = correr(h264)
    if r.returncode != 0:
        sys.stderr.write(r.stderr)
        raise subprocess.CalledProcessError(r.returncode, r.args, r.stdout, r.stderr)
    return cod


def turno_render():
    """
    Un render a la vez en la máquina. Dos a la vez se reparten el procesador y la tarjeta y tardan más que uno tras
    otro: el 19 de octubre, dos episodios renderizando juntos tardaron 20 min en lo que uno solo hace en 12.
    """
    return turno("render", "Esperando turno: otro episodio está renderizando.")


PLANTILLA = Path(__file__).resolve().parent.parent / "plantilla"


def marca(raiz: Path) -> dict:
    """
    La marca del noticiero (ver «La marca» en el SKILL): la de la carpeta de trabajo, que es la que el usuario cambia; si
    no hay, la que el episodio copió al crearse; si tampoco, la de la plantilla. Si el episodio nació con `--marca`, su
    copia lo dice en `marca` y manda `marcas/<marca>.json` de la carpeta de trabajo.
    """
    copia = raiz / "src" / "marca.json"
    elegida = json.loads(copia.read_text(encoding="utf8")).get("marca") if copia.exists() else None
    propia = raiz.parent / "marcas" / f"{elegida}.json" if elegida else raiz.parent / "marca.json"
    for f in (propia, copia, PLANTILLA / "src" / "marca.json"):
        if f.exists():
            return json.loads(f.read_text(encoding="utf8"))
    return {}


def _copias() -> Iterator[Path]:
    """
    Los node_modules de donde copiar en vez de bajar: los de otra huella de la carpeta compartida (un package.json que solo
    declaró lo que ya llegaba colgado) y los de los episodios viejos con su copia propia.
    """
    yield from casa_de("video-el-diff", PLANTILLA).parent.glob("*/node_modules")
    for d in (Path.cwd(), Path.cwd().parent):
        yield from (nm for nm in d.glob("*/node_modules") if not es_union(nm))


def enlazar_modulos(raiz: Path) -> None:
    """
    El `node_modules` del episodio, enlazado al que comparten todos (`espacio.py` de video-base), en
    %LOCALAPPDATA%/video-el-diff/modulos/<huella>. Cada copia pesaba 0.93 GB y el lote del 7 de octubre llevaba 27. Sin
    podar las cachés: otro episodio puede estar renderizando con ellas (las barre Hermit cuando nada trabaja).
    """
    enlazar_con_copias(raiz, "video-el-diff", PLANTILLA, _copias(), podar=False)


def sonoridad(archivo: Path) -> dict:
    """
    Sonoridad integrada (`lufs`) y pico real (`pico`, dBTP) con `ebur128`, la medida de las plataformas y la de
    `sonoridad` en ffmpeg.mjs de video-base. Mide lo mismo que `loudnorm` en una vigésima parte del tiempo: 1 s contra
    23 en los 6 min de un episodio (loudnorm sube todo a 192 kHz).
    """
    # -vn: sin él, FFmpeg también decodifica el video (un segundo de cada pasada, para nada).
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", str(archivo), "-vn", "-af", "ebur128=peak=true",
                        "-f", "null", "-"], capture_output=True, text=True, encoding="utf8", errors="replace")
    resumen = r.stderr[r.stderr.rfind("Summary:"):]
    i = re.search(r"I:\s+(-?[\d.]+|-inf) LUFS", resumen)
    tp = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", resumen)
    if r.returncode or not i or not tp:
        raise SystemExit(f"FFmpeg no pudo medir la sonoridad de {archivo}:\n{r.stderr[-2000:]}")
    return {"lufs": float(i[1]), "pico": float(tp[1])}  # float("-inf") vale: es el silencio


LUFS = -14
TOPE = -1.5  # dBTP, medido en el archivo final (ya en AAC)


def masterizar(audio: Path, salida: Path, retraso: int = 0) -> dict:
    """
    Deja el audio de `audio` a -14 LUFS con el pico real por debajo de -1.5 dBTP, medidos en el AAC 256k que escribe en
    `salida` (.m4a). `retraso`: muestras de silencio delante (la portada, que es el primer cuadro). Devuelve
    `{"lufs", "pico"}` medidos en el AAC.

    La mezcla trae picos de sobra (la voz a -19.4 LUFS llega con -3 dBTP): subirla 5 dB sin más los pasaba de 0. Por eso
    un limitador a 192 kHz (ve los picos entre muestras) recorta los picos con margen, y la ganancia, una sola para todo
    el audio (lineal), se ajusta hasta que lo limitado da -14. El AAC sube el pico unas décimas: si se pasa del tope, se
    baja el limitador y se codifica otra vez. Antes medía con loudnorm y codificaba el AAC en cada vuelta: en des-to, 6
    minutos; así, uno, casi todo el AAC (el codificador rápido de FFmpeg tarda 7 s, pero mete más ruido en los agudos).
    Se escribe a un temporal y se renombra al final: uno cortado no queda como bueno.
    """
    ganancia = LUFS - sonoridad(audio)["lufs"]
    limite = TOPE - 1.0
    limitado = salida.with_name(salida.stem + ".limitado.wav")
    temporal = salida.with_name(salida.stem + ".parcial" + salida.suffix)
    try:
        for _ in range(3):
            for _ in range(4):
                ffmpeg("-i", str(audio), "-vn", "-af", f"volume={ganancia:.2f}dB,aresample=192000,alimiter=limit="
                       f"{10 ** (limite / 20):.4f}:attack=1:release=60:level=false,aresample=48000", "-c:a", "pcm_f32le",
                       str(limitado))
                falta = LUFS - sonoridad(limitado)["lufs"]
                if abs(falta) <= 0.1:
                    break
                ganancia += falta  # el limitador se come algo de volumen: se sube lo que falte
            ffmpeg("-i", str(limitado), "-af", f"adelay=delays={retraso}S:all=1" if retraso else "anull", "-c:a", "aac",
                   "-b:a", "256k", str(temporal))
            hecho = sonoridad(temporal)
            if hecho["pico"] <= TOPE:
                break
            limite -= hecho["pico"] - TOPE + 0.1
    finally:
        limitado.unlink(missing_ok=True)
    reemplazar(temporal, salida)
    return hecho


def reemplazar(temporal: Path, destino: Path) -> None:
    """Pone `temporal` en lugar de `destino`. Si Hermit lo tiene abierto (lo sirve al panel), Windows no deja reemplazarlo,
    pero sí apartarlo y borrarlo después."""
    try:
        os.replace(temporal, destino)
    except PermissionError:
        viejo = destino.with_name(destino.name + ".viejo")
        viejo.unlink(missing_ok=True)
        os.replace(destino, viejo)
        os.replace(temporal, destino)
        try:
            viejo.unlink()
        except OSError:
            pass
