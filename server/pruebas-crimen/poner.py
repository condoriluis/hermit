"""
Uno de los casos inventados de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-crimen/poner.py <corta|larga> <proyecto> [--solo-texto]

Las «fotos» se dibujan aquí con Pillow, el clip sale de ffmpeg y la voz es un tono con un corte por palabra: nada se descarga ni se
pide a un servicio. La transcripción es el propio guion, repartido a 2,7 palabras por segundo. Con `--solo-texto`, ni dibujos ni tono.
"""

import json
import math
import random
import shutil
import struct
import subprocess
import sys
import wave
from pathlib import Path

AQUI = Path(__file__).resolve().parent
VOZ, RITMO = 2.7, 24000


def frases(guion: str) -> list[str]:
    """Lo que se dice, por trozos de hasta doce palabras: los segmentos de la transcripción."""
    fuera: list[str] = []
    va: list[str] = []
    for w in " ".join(l.strip() for l in guion.splitlines() if l.strip() and not l.startswith("#")).split():
        va.append(w)
        if w[-1] in ".?!:" or len(va) == 12:
            fuera.append(" ".join(va))
            va = []
    return [*fuera, " ".join(va)] if va else fuera


def voz(proyecto: Path, guion: str, con_tono: bool) -> None:
    """La transcripción y, si va, un tono que se abre y se cierra en cada palabra, un poco más viejo que ella."""
    segmentos, t, golpes = [], 0.3, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.12 if f[-1] in ".?" else 0)
    if con_tono:
        muestras, largo = [0] * round((t + 1.2) * RITMO), round(0.27 * RITMO)
        for k, g in enumerate(golpes):
            for i in range(largo):
                muestras[round(g * RITMO) + i] = round(9000 * math.sin(math.pi * i / largo) * math.sin(2 * math.pi * (140 + 30 * math.sin(k * 0.9)) * i / RITMO))
        archivo = proyecto / "fuentes" / "voz" / "voz.wav"
        archivo.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(archivo), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RITMO)
            w.writeframes(struct.pack(f"<{len(muestras)}h", *muestras))
    (proyecto / "revision").mkdir(exist_ok=True)
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def dibujar(nombre: str, corre: int = 0):
    """Una «foto» del caso, por su nombre. `corre`: cuánto avanzó el tren."""
    from PIL import Image, ImageDraw, ImageFilter

    r = random.Random(nombre)
    im = Image.new("RGB", (1600, 1100), (52, 56, 66))
    d = ImageDraw.Draw(im)
    if nombre == "cuaderno":
        d.rectangle([0, 0, 1600, 1100], fill=(92, 68, 48))
        d.polygon([(180, 130), (790, 90), (800, 990), (210, 1010)], fill=(232, 222, 198))
        d.polygon([(810, 90), (1420, 130), (1390, 1010), (800, 990)], fill=(240, 231, 208))
        for lado in (250, 870):
            for k in range(17):
                y = 190 + k * 45
                largo = r.randint(300, 470)
                for x in range(lado, lado + largo, 16):
                    d.line([(x, y + r.randint(-9, 5)), (x + 13, y + r.randint(-5, 9))], fill=(62, 58, 82), width=4)
        d.polygon([(800, 90), (846, 96), (826, 300), (858, 470), (822, 700), (850, 990), (800, 990)], fill=(206, 192, 160))
    else:
        for y in range(760):
            d.line([(0, y), (1600, y)], fill=(30 + y // 14, 34 + y // 13, 46 + y // 12))
        d.rectangle([0, 760, 1600, 1100], fill=(64, 58, 54))
        if nombre == "taller":
            d.rectangle([260, 200, 1340, 860], fill=(104, 82, 66))
            d.rectangle([330, 380, 780, 740], fill=(244, 206, 128))
            for x in (480, 630):
                d.line([(x, 380), (x, 740)], fill=(60, 48, 40), width=12)
            d.rectangle([920, 380, 1190, 860], fill=(48, 38, 34))
            d.ellipse([1130, 620, 1156, 646], fill=(214, 178, 96))
            d.rectangle([300, 250, 1300, 330], fill=(40, 34, 32))
        else:  # vagon y tren
            x0 = 140 if nombre == "vagon" else 1500 - corre
            for k in range(1 if nombre == "vagon" else 3):
                x = x0 + k * 1000
                d.rectangle([x, 330, x + 960 + (330 if nombre == "vagon" else 0), 780], fill=(98, 54, 44))
                for j in range(12):
                    d.line([(x + 40 + j * 80, 330), (x + 40 + j * 80, 780)], fill=(80, 42, 36), width=5)
                d.rectangle([x + 380, 390, x + 600, 780], fill=(62, 34, 30))
                d.ellipse([x + 570, 560, x + 610, 600], fill=(206, 46, 40))
                for j in (150, 290, 690, 830):
                    d.ellipse([x + j - 60, 750, x + j + 60, 870], fill=(26, 24, 26))
                    d.ellipse([x + j - 22, 788, x + j + 22, 832], fill=(120, 116, 112))
            d.rectangle([0, 866, 1600, 884], fill=(140, 136, 130))
    ruido = Image.effect_noise(im.size, 30).convert("RGB")
    return Image.blend(im.filter(ImageFilter.GaussianBlur(1.4)), ruido, 0.09)


def imagenes(proyecto: Path, texto: str) -> None:
    casa = proyecto / "fuentes" / "evidencia"
    casa.mkdir(parents=True, exist_ok=True)
    for nombre in ("taller", "vagon", "cuaderno"):
        if f"{nombre}.jpg" in texto:
            dibujar(nombre).save(casa / f"{nombre}.jpg", quality=90)
    if "tren.mp4" in texto:
        cuadros = casa / "_cuadros"
        cuadros.mkdir(exist_ok=True)
        for k in range(180):
            dibujar("tren", k * 12).save(cuadros / f"{k:04d}.jpg", quality=85)
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-framerate", "30", "-i", str(cuadros / "%04d.jpg"), "-c:v", "libx264",
                        "-pix_fmt", "yuv420p", "-crf", "20", str(casa / "tren.mp4")], check=True)
        shutil.rmtree(cuadros)


def poner(cual: str, proyecto: Path, entera: bool = True) -> None:
    (proyecto / "fuentes").mkdir(parents=True, exist_ok=True)
    for f, donde in (("guion.md", "."), ("expediente.json", "."), ("investigacion.md", "fuentes")):
        shutil.copy2(AQUI / cual / f, proyecto / donde / f)
    voz(proyecto, (AQUI / cual / "guion.md").read_text(encoding="utf-8"), entera)
    if entera:
        imagenes(proyecto, (AQUI / cual / "investigacion.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("corta", "larga"):
        sys.exit(__doc__)
    poner(sys.argv[1], Path(sys.argv[2]).resolve(), "--solo-texto" not in sys.argv)
