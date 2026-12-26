"""
Uno de los videos de mapas de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-mapas-animados/poner.py <vuelta|roma> <proyecto> [--solo-texto]

Los hechos son de verdad, con su fuente. La imagen se dibuja aquí con Pillow y la voz es un tono con un corte por palabra:
nada se descarga ni se pide a un servicio. Con `--solo-texto`, ni tono ni dibujo fino. La transcripción es el propio
guion, repartido a 2,7 palabras por segundo.
"""

import json
import math
import shutil
import struct
import sys
import wave
from pathlib import Path

AQUI = Path(__file__).resolve().parent
VOZ = 2.7
RITMO = 48000


def frases(guion: str) -> list[str]:
    """Lo que se dice, por trozos de hasta doce palabras: los segmentos de la transcripción."""
    dicho = " ".join(l.strip() for l in guion.splitlines() if l.strip() and not l.startswith("#"))
    fuera: list[str] = []
    va: list[str] = []
    for w in dicho.split():
        va.append(w)
        if w[-1] in ".?!:" or len(va) == 12:
            fuera.append(" ".join(va))
            va = []
    return [*fuera, " ".join(va)] if va else fuera


def voz(proyecto: Path, guion: str, con_tono: bool) -> None:
    segmentos, t, golpes = [], 0.3, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.12 if f[-1] in ".?" else 0)
    (proyecto / "revision").mkdir(exist_ok=True)
    if con_tono:
        tono(proyecto / "fuentes" / "voz" / "voz.wav", golpes, t + 0.9)
    # Después del tono: `segmentos_de` solo la reusa si es más nueva que la voz.
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def tono(archivo: Path, golpes: list[float], total: float) -> None:
    """Una nota que se abre y se cierra en cada palabra."""
    muestras = [0] * round(total * RITMO)
    largo = round(0.27 * RITMO)
    for k, g in enumerate(golpes):
        nota = 150 + 35 * math.sin(k * 0.9)
        for i in range(largo):
            j = round(g * RITMO) + i
            if j < len(muestras):
                muestras[j] = round(9000 * math.sin(math.pi * i / largo) * math.sin(2 * math.pi * nota * i / RITMO))
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes(struct.pack(f"<{len(muestras)}h", *muestras))


def nao(archivo: Path) -> None:
    """Una nave de tres palos al atardecer."""
    from PIL import Image, ImageDraw

    w, h = 1600, 1200
    im = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(im)
    for y in range(h):
        k = y / h
        d.line([(0, y), (w, y)], fill=(round(236 - 60 * k), round(196 - 70 * k), round(140 - 20 * k)) if k < 0.68 else (round(60 - 40 * (k - 0.68)), 92, 104))
    d.ellipse([1080, 560, 1320, 800], fill=(252, 226, 160))
    d.rectangle([0, 816, w, h], fill=(52, 88, 100))
    casco = (62, 42, 30)
    d.polygon([(420, 760), (480, 900), (1090, 900), (1190, 690), (1080, 690), (1050, 780), (640, 790), (600, 700), (430, 690)], fill=casco)
    for x, alto, ancho in ((560, 360, 170), (780, 210, 250), (990, 380, 160)):
        d.rectangle([x - 7, alto - 50, x + 7, 790], fill=casco)
        for n, (y0, y1) in enumerate(((alto, alto + 150), (alto + 170, alto + 360))):
            a = ancho * (0.7 if n == 0 else 1)
            d.polygon([(x - a * 0.5, y0), (x + a * 0.5, y0), (x + a * 0.62, y1), (x + 20, y1 - 26), (x - a * 0.52, y1)], fill=(246, 234, 206) if n else (238, 222, 190))
        d.polygon([(x, alto - 50), (x + 70, alto - 34), (x, alto - 16)], fill=(166, 52, 38))
    for k in range(60):
        x, y = (k * 271) % w, 850 + (k * 97) % 340
        d.line([(x, y), (x + 90 + k, y)], fill=(108, 142, 146), width=4)
    archivo.parent.mkdir(parents=True, exist_ok=True)
    im.save(archivo, quality=88)


def poner(cual: str, proyecto: Path, solo_texto: bool = False) -> None:
    for f in (AQUI / cual).glob("*.*"):
        shutil.copyfile(f, proyecto / f.name)
    for f in json.loads((AQUI / cual / "mapa.json").read_text(encoding="utf-8")).get("imagenes", {}):
        if solo_texto:
            # `--revisa` solo mira que el archivo esté.
            (proyecto / f).parent.mkdir(parents=True, exist_ok=True)
            (proyecto / f).write_bytes(b"dibujo")
        else:
            nao(proyecto / f)
    voz(proyecto, (AQUI / cual / "guion.md").read_text(encoding="utf-8"), not solo_texto)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--solo-texto"]
    poner(args[0], Path(args[1]).resolve(), "--solo-texto" in sys.argv)
