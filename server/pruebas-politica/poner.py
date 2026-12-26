"""
Uno de los análisis inventados de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-politica/poner.py <corta|larga> <proyecto> [--aspecto <diseno>/<color>] [--solo-texto]

Las «fotos» se dibujan aquí con Pillow, la música sale de ffmpeg y la voz es un tono con un corte por palabra: nada se
descarga ni se pide a un servicio. Con `--solo-texto`, ni dibujos, ni tono, ni música. La transcripción es el propio guion,
repartido a 2,7 palabras por segundo.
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
FUENTES = AQUI.parents[1] / "skills" / "video-base" / "assets" / "fonts"
VOZ = 2.7
RITMO = 48000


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
    segmentos, t, golpes = [], 0.2, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.08 if f[-1] in ".?" else 0)
    (proyecto / "revision").mkdir(exist_ok=True)
    if con_tono:
        tono(proyecto / "fuentes" / "voz" / "voz.wav", golpes, t + 0.9)
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def tono(archivo: Path, golpes: list[float], total: float) -> None:
    muestras, largo = [0] * round(total * RITMO), round(0.27 * RITMO)
    for k, g in enumerate(golpes):
        nota = 140 + 30 * math.sin(k * 0.8)
        for i in range(largo):
            if (j := round(g * RITMO) + i) < len(muestras):
                muestras[j] = round(9000 * math.sin(math.pi * i / largo) * math.sin(2 * math.pi * nota * i / RITMO))
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes(struct.pack(f"<{len(muestras)}h", *muestras))


def _luz(im, arriba, abajo, y0, y1):
    from PIL import ImageDraw

    d = ImageDraw.Draw(im)
    for y in range(y0, y1):
        k = (y - y0) / max(1, y1 - y0)
        d.line([(0, y), (im.width, y)], fill=tuple(round(a + (b - a) * k) for a, b in zip(arriba, abajo)))
    return d


def dibujar(nombre: str):
    """Una «foto» de la prueba, por su nombre."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont

    r = random.Random(sum(map(ord, nombre)))
    if nombre == "informe":
        im = Image.new("RGB", (1240, 1600), (246, 243, 234))
        d = ImageDraw.Draw(im)
        letra = lambda t, f="Newsreader-Bold.ttf": ImageFont.truetype(str(FUENTES / f), t)
        tinta = (38, 38, 42)
        d.text((150, 120), "TRIBUNAL DE CUENTAS", font=letra(46), fill=tinta)
        d.text((150, 186), "Informe 8. Contrato 77 y sus anexos", font=letra(32), fill=tinta)
        d.line([(150, 246), (1090, 246)], fill=tinta, width=5)
        cuerpo = letra(34)
        renglones = ["Documento inventado para una prueba. El equipo revisó", "los tres anexos del contrato 77, sus fechas de firma y los",
                     "informes que cada uno debía llevar.", "", "", "Ninguno de los tres cambios incluyó un presupuesto", "comparado con el de otras empresas.", "", "",
                     "El segundo anexo se firmó antes de que terminara el", "plazo para recibir observaciones. El tercero lleva la firma", "que pide la ley y su memoria económica.", "",
                     "Se recomienda que todo cambio de más de 10 millones", "vaya con, al menos, dos ofertas y un informe del costo."]
        for n, x in enumerate(renglones):
            d.text((150, 330 + n * 62 + (50 if n >= 5 else 0)), x, font=cuerpo, fill=tinta)
        d.text((1010, 1500), "61", font=letra(34), fill=tinta)
        return Image.blend(im, Image.effect_noise(im.size, 18).convert("RGB"), 0.06).filter(ImageFilter.GaussianBlur(0.5))
    im = Image.new("RGB", (1800, 1500))
    if nombre == "comedor":
        d = _luz(im, (226, 206, 172), (196, 168, 130), 0, 760)
        _luz(im, (150, 116, 84), (92, 68, 50), 760, 1500)
        for k in range(3):
            d.rectangle([110 + k * 590, 110, 510 + k * 590, 560], fill=(250, 240, 214))
            d.rectangle([110 + k * 590, 320, 510 + k * 590, 336], fill=(150, 118, 86))
            d.rectangle([302 + k * 590, 110, 318 + k * 590, 560], fill=(150, 118, 86))
        for fila, (y, s) in enumerate(((820, 0.7), (1000, 0.95), (1240, 1.3))):
            d.rectangle([60 - fila * 60, y, 1740 + fila * 60, y + 34 * s], fill=(206, 176, 132))
            for x in range(3 - (fila == 2)):
                cx = 330 + x * (590 if fila < 2 else 1100)
                d.rectangle([cx - 8 * s, y + 34 * s, cx + 8 * s, y + 200 * s], fill=(112, 84, 60))
                d.ellipse([cx - 90 * s, y - 34 * s, cx + 90 * s, y + 12 * s], fill=(240, 238, 230))
                d.ellipse([cx - 58 * s, y - 26 * s, cx + 58 * s, y + 2 * s], fill=(212, 210, 202))
    else:
        d = _luz(im, (150, 176, 196), (222, 222, 210), 0, 700)
        _luz(im, (96, 128, 140), (44, 70, 84), 700, 1500)
        d.polygon([(0, 700), (260, 560), (560, 640), (820, 590), (1180, 660), (1500, 570), (1800, 660), (1800, 710), (0, 710)], fill=(96, 112, 104))
        for _ in range(130):
            x, y = r.randint(0, 1800), r.randint(730, 1490)
            d.line([(x, y), (x + r.randint(40, 170), y)], fill=(150, 178, 186) if r.random() < 0.5 else (66, 96, 110), width=3)
        if nombre == "canal-ahora":
            for k in range(9):
                s = 0.35 + k * 0.12
                x, y = 120 + k * k * 21, 690 + k * 46
                d.rectangle([x, y - 330 * s, x + 74 * s, y + 80 * s], fill=(158, 152, 142))
                d.rectangle([x + 50 * s, y - 330 * s, x + 74 * s, y + 80 * s], fill=(118, 112, 104))
                d.rectangle([x - 34 * s, y - 372 * s, x + 108 * s, y - 322 * s], fill=(182, 176, 164))
                for j in range(4):
                    d.line([(x + (8 + j * 18) * s, y - 372 * s), (x + (8 + j * 18) * s, y - 420 * s)], fill=(120, 84, 60), width=4)
        if nombre == "ferri":
            d.polygon([(330, 880), (1500, 880), (1420, 1050), (430, 1050)], fill=(196, 74, 56))
            d.rectangle([420, 740, 1400, 880], fill=(238, 236, 228))
            d.rectangle([620, 620, 1160, 740], fill=(224, 222, 214))
            for k in range(11):
                d.rectangle([450 + k * 86, 780, 506 + k * 86, 830], fill=(72, 92, 104))
            d.rectangle([980, 500, 1070, 620], fill=(56, 74, 88))
    ruido = Image.effect_noise(im.size, 30).convert("RGB")
    return Image.blend(im.filter(ImageFilter.GaussianBlur(1.4)), ruido, 0.09)


def poner(cual: str, proyecto: Path, entera: bool = True, aspecto: str | None = None) -> None:
    origen = AQUI / cual
    for c in ("fuentes/imagenes", "public"):
        (proyecto / c).mkdir(parents=True, exist_ok=True)
    guion = (origen / "guion.md").read_text(encoding="utf-8")
    datos = json.loads((origen / "montaje.json").read_text(encoding="utf-8"))
    if aspecto:
        datos["aspecto"] = dict(zip(("diseno", "color"), aspecto.split("/")))
    (proyecto / "montaje.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.copy2(origen / "guion.md", proyecto / "guion.md")
    shutil.copy2(origen / "investigacion.md", proyecto / "fuentes" / "investigacion.md")
    voz(proyecto, guion, entera)
    if entera:
        for nombre in ("comedor", "canal-antes", "canal-ahora", "ferri", "informe"):
            if f"{nombre}.jpg" in json.dumps(datos):
                dibujar(nombre).save(proyecto / "fuentes" / "imagenes" / f"{nombre}.jpg", quality=90)
        onda = "0.15*sin(2*PI*98*t)*(0.6+0.4*sin(2*PI*0.13*t))+0.1*sin(2*PI*147*t)*(0.6+0.4*sin(2*PI*0.09*t))"
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", f"aevalsrc='{onda}':s=48000:d=40", "-b:a", "128k",
                        str(proyecto / "public" / "musica.mp3")], check=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    otro = args[args.index("--aspecto") + 1] if "--aspecto" in args[:-1] else None
    if len(args) < 2 or args[0] not in ("corta", "larga"):
        sys.exit(__doc__)
    poner(args[0], Path(args[1]).resolve(), "--solo-texto" not in args, otro)
