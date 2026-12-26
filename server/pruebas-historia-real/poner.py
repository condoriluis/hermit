"""
Una de las historias inventadas de esta carpeta, puesta en un proyecto recién creado:

    python -B -X utf8 server/pruebas-historia-real/poner.py <corta|larga> <proyecto> [--solo-texto]

Las «fotos» se dibujan aquí con Pillow, el clip y la música salen de ffmpeg y la voz es un tono con un corte por palabra:
nada se descarga ni se pide a un servicio. Con `--solo-texto`, ni dibujos, ni tono, ni música. La transcripción es el propio guion, repartido a 2,7 palabras por segundo.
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
    """La transcripción y, si va, un tono que se abre y se cierra en cada palabra, un poco más viejo que ella."""
    segmentos, t, golpes = [], 0.3, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.12 if f[-1] in ".?" else 0)
    (proyecto / "revision").mkdir(exist_ok=True)
    if con_tono:
        tono(proyecto / "fuentes" / "voz" / "voz.wav", golpes, t + 0.9)
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def tono(archivo: Path, golpes: list[float], total: float) -> None:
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


def _papel(semilla: int, cielo: tuple[int, int, int], suelo: tuple[int, int, int], w=1600, h=1200):
    """Un fondo con su luz: el cielo, el horizonte y el suelo, sobre los que dibuja cada escena."""
    from PIL import Image, ImageDraw

    im = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(im)
    for y in range(h):
        k = y / h
        c = cielo if k < 0.62 else suelo
        luz = 0.72 + 0.5 * k if k < 0.62 else 1.05 - 0.6 * (k - 0.62) / 0.38
        d.line([(0, y), (w, y)], fill=tuple(min(255, round(v * luz)) for v in c))
    return im, d, random.Random(semilla)


def _fabrica(d, r, x, y, w, h, luz, tono=(74, 66, 60)):
    n = max(2, w // 190)
    paso = w / n
    for k in range(n):
        a = x + k * paso
        d.polygon([(a, y), (a, y - 70), (a + paso, y)], fill=tuple(v - 16 for v in tono))
    d.rectangle([x, y, x + w, y + h], fill=tono)
    for fila in range(max(1, h // 105)):
        for c in range(w // 74):
            vx, vy = x + 18 + c * 74, y + 26 + fila * 105
            encendida = r.random() < luz
            d.rectangle([vx, vy, vx + 44, vy + 66], fill=(236, 214, 160) if encendida else (38, 36, 38))
            d.line([(vx + 22, vy), (vx + 22, vy + 66)], fill=tono, width=4)
    d.rectangle([x + w - 150, y - 330, x + w - 95, y], fill=tuple(v - 22 for v in tono))


def _radio(d, x, y, w, tono=(126, 74, 42)):
    h = w * 0.62
    d.rounded_rectangle([x, y, x + w, y + h], w * 0.09, fill=tono)
    d.rounded_rectangle([x + w * 0.07, y + h * 0.12, x + w * 0.6, y + h * 0.86], w * 0.04, fill=(196, 170, 120))
    for k in range(7):
        yy = y + h * (0.2 + 0.09 * k)
        d.line([(x + w * 0.1, yy), (x + w * 0.57, yy)], fill=(120, 96, 62), width=max(2, int(w * 0.012)))
    for k in (0.3, 0.7):
        d.ellipse([x + w * 0.7, y + h * k - w * 0.08, x + w * 0.86, y + h * k + w * 0.08], fill=(230, 212, 176))


def _persona(d, x, suelo, h, tono=(34, 31, 32)):
    d.ellipse([x - h * 0.075, suelo - h, x + h * 0.075, suelo - h * 0.84], fill=tono)
    d.rounded_rectangle([x - h * 0.13, suelo - h * 0.83, x + h * 0.13, suelo - h * 0.4], h * 0.06, fill=tono)
    d.rectangle([x - h * 0.1, suelo - h * 0.45, x - h * 0.015, suelo], fill=tono)
    d.rectangle([x + h * 0.015, suelo - h * 0.45, x + h * 0.1, suelo], fill=tono)


def _dirigible(d, x, y, w, tono=(206, 200, 186)):
    h = w * 0.2
    d.polygon([(x + w * 0.86, y + h * 0.5), (x + w * 1.02, y - h * 0.15), (x + w * 1.0, y + h * 1.15)], fill=tuple(v - 60 for v in tono))
    d.ellipse([x, y, x + w, y + h], fill=tono)
    for k in range(1, 5):
        d.arc([x + w * 0.02 * k, y + h * 0.1 * k, x + w * (1 - 0.02 * k), y + h * (1 - 0.1 * k)], 0, 180, fill=tuple(v - 34 for v in tono), width=5)
    d.rounded_rectangle([x + w * 0.38, y + h * 1.0, x + w * 0.58, y + h * 1.24], h * 0.08, fill=(60, 52, 48))


def dibujar(nombre: str):
    """Una «foto» de archivo, por su nombre."""
    from PIL import Image, ImageFilter

    noche = nombre in ("vacia", "restos")
    interior = nombre in ("taller", "oficina", "reloj", "bodega", "vitrina", "sala")
    cielo = (96, 100, 112) if noche else (112, 92, 74) if interior else (196, 190, 176)
    suelo = (62, 56, 52) if noche or interior else (138, 126, 104)
    if nombre == "parque":
        cielo, suelo = (132, 184, 214), (96, 142, 74)
    im, d, r = _papel(sum(map(ord, nombre)), cielo, suelo)
    if nombre in ("fabrica", "planta", "vacia"):
        _fabrica(d, r, 120 if nombre != "planta" else -40, 430, 1330 if nombre != "planta" else 1700, 380, {"fabrica": 0.25, "planta": 0.9, "vacia": 0.0}[nombre])
        if nombre != "vacia":
            for k in range(26 if nombre == "planta" else 13):
                _persona(d, 80 + k * (58 if nombre == "planta" else 112) + r.randint(-18, 18), 1010 + r.randint(0, 90), 200 + r.randint(-14, 24))
    elif nombre in ("taller", "reloj", "oficina"):
        d.rectangle([0, 800, 1600, 1200], fill=(72, 48, 34))
        d.polygon([(1040, 90), (1420, 90), (1420, 560), (1040, 560)], fill=(236, 220, 178))
        d.line([(1230, 90), (1230, 560)], fill=(80, 62, 48), width=16)
        if nombre == "taller":
            for k in range(3):
                _radio(d, 90 + k * 330, 570 + (k % 2) * 60, 290)
        elif nombre == "reloj":
            for k, (x, y, s) in enumerate(((330, 470, 300), (760, 700, 170), (1130, 860, 120))):
                d.ellipse([x - s, y - s, x + s, y + s], fill=(120, 86, 48))
                d.ellipse([x - s * 0.86, y - s * 0.86, x + s * 0.86, y + s * 0.86], fill=(238, 228, 204))
                for a in range(12):
                    c, z = math.cos(a * math.pi / 6), math.sin(a * math.pi / 6)
                    d.line([(x + c * s * 0.7, y + z * s * 0.7), (x + c * s * 0.8, y + z * s * 0.8)], fill=(40, 32, 28), width=9)
                d.line([(x, y), (x + s * 0.5, y - s * 0.3)], fill=(30, 26, 24), width=13)
                d.line([(x, y), (x - s * 0.12, y - s * 0.64)], fill=(30, 26, 24), width=9)
        else:
            d.rectangle([160, 620, 930, 1100], fill=(94, 62, 42))
            for k in range(3):
                d.rectangle([200, 660 + k * 145, 890, 780 + k * 145], fill=(112, 76, 52))
                d.rectangle([500, 706 + k * 145, 590, 724 + k * 145], fill=(214, 180, 110))
            d.polygon([(330, 560), (700, 540), (720, 640), (350, 656)], fill=(238, 230, 210))
        _persona(d, 1290, 1120, 640)
    elif nombre in ("vitrina", "bodega"):
        for fila in range(4):
            d.rectangle([60, 300 + fila * 230, 1540, 316 + fila * 230], fill=(58, 44, 36))
            for k in range(6):
                if nombre == "bodega" or r.random() < 0.8:
                    _radio(d, 90 + k * 242, 160 + fila * 230, 208, (92, 74, 64) if nombre == "bodega" else (142, 80, 44))
    elif nombre in ("galpon", "dirigible", "restos"):
        d.rectangle([0, 760, 1600, 1200], fill=(92, 108, 116) if not noche else (48, 54, 62))
        if nombre == "galpon":
            d.polygon([(240, 760), (240, 440), (760, 250), (1280, 440), (1280, 760)], fill=(98, 74, 56))
            d.rectangle([480, 470, 1040, 760], fill=(34, 28, 26))
            for k in range(9):
                _persona(d, 300 + k * 120, 850 + r.randint(0, 30), 170)
        elif nombre == "dirigible":
            _dirigible(d, 180, 260, 1220)
            for k in range(24):
                _persona(d, 40 + k * 68, 1130 + r.randint(0, 50), 190 + r.randint(-20, 20))
        else:
            for k in range(11):
                x = 160 + k * 124
                d.arc([x, 420 + abs(k - 5) * 34, x + 250, 1040], 180, 360, fill=(30, 28, 30), width=15)
            d.line([(170, 800), (1540, 760)], fill=(30, 28, 30), width=15)
            _persona(d, 250, 1110, 320)
            _persona(d, 390, 1120, 300)
    elif nombre == "parque":
        for k in range(9):
            x, y = 90 + k * 180, 700 + r.randint(-40, 60)
            d.rectangle([x - 12, y - 60, x + 12, y + 130], fill=(92, 66, 44))
            d.ellipse([x - 110, y - 270, x + 110, y - 20], fill=(58 + r.randint(0, 30), 118 + r.randint(0, 30), 60))
        d.polygon([(620, 1200), (980, 1200), (850, 760), (770, 760)], fill=(214, 198, 160))
    else:  # sala y vuelo: el fondo de un clip
        if nombre == "sala":
            _radio(d, 480, 420, 640)
            d.rectangle([300, 820, 1300, 880], fill=(70, 46, 32))
        else:
            d.rectangle([0, 860, 1600, 1200], fill=(88, 108, 116))
    ruido = Image.effect_noise(im.size, 34).convert("RGB")
    return Image.blend(im.filter(ImageFilter.GaussianBlur(1.6)), ruido, 0.12)


def imagenes(proyecto: Path, momentos: dict) -> None:
    casa = proyecto / "fuentes" / "imagenes"
    casa.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(momentos)
    for nombre in ("fabrica", "taller", "planta", "oficina", "vitrina", "bodega", "vacia", "restos", "reloj", "galpon", "dirigible", "parque"):
        if f"{nombre}.jpg" in texto:
            dibujar(nombre).save(casa / f"{nombre}.jpg", quality=90)
    for nombre in ("sala", "vuelo"):
        if f"{nombre}.mp4" not in texto:
            continue
        fondo = dibujar(nombre)
        cuadros = casa / "_cuadros"
        cuadros.mkdir(exist_ok=True)
        from PIL import ImageDraw

        for k in range(210):
            im = fondo.copy()
            d = ImageDraw.Draw(im)
            if nombre == "vuelo":
                _dirigible(d, 1300 - k * 6, 300 + round(18 * math.sin(k / 18)), 760)
                for j in range(24):
                    _persona(d, 40 + j * 68, 1140 + (j * 37) % 50, 190 + (j * 23) % 40)
            else:
                for j in range(3):
                    s = 120 + j * 110 + (k * 4) % 110
                    d.arc([800 - s * 2, 300 - s, 800 + s * 2, 300 + s], 200, 340, fill=(236, 210, 150), width=8)
            im.save(cuadros / f"{k:04d}.jpg", quality=88)
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-framerate", "30", "-i", str(cuadros / "%04d.jpg"), "-c:v", "libx264",
                        "-pix_fmt", "yuv420p", "-crf", "20", str(casa / f"{nombre}.mp4")], check=True)
        shutil.rmtree(cuadros)


def musica(proyecto: Path) -> None:
    """Una cama de tres tonos graves que respira: para oír si la música deja paso a la voz."""
    onda = "0.16*sin(2*PI*110*t)*(0.6+0.4*sin(2*PI*0.11*t))+0.12*sin(2*PI*164.8*t)*(0.6+0.4*sin(2*PI*0.07*t))+0.1*sin(2*PI*220*t)"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", f"aevalsrc='{onda}':s=48000:d=40", "-b:a", "128k",
                    str(proyecto / "public" / "musica.mp3")], check=True)


def poner(cual: str, proyecto: Path, entera: bool = True) -> None:
    origen = AQUI / cual
    (proyecto / "fuentes").mkdir(parents=True, exist_ok=True)
    (proyecto / "public").mkdir(exist_ok=True)
    guion = (origen / "guion.md").read_text(encoding="utf-8")
    momentos = json.loads((origen / "momentos.json").read_text(encoding="utf-8"))
    shutil.copy2(origen / "guion.md", proyecto / "guion.md")
    shutil.copy2(origen / "momentos.json", proyecto / "momentos.json")
    shutil.copy2(origen / "investigacion.md", proyecto / "fuentes" / "investigacion.md")
    voz(proyecto, guion, entera)
    if entera:
        imagenes(proyecto, momentos)
        musica(proyecto)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("corta", "larga"):
        sys.exit(__doc__)
    poner(sys.argv[1], Path(sys.argv[2]).resolve(), "--solo-texto" not in sys.argv)
