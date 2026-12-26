"""
Uno de los dos tops inventados de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-video-top/poner.py <corta|larga> <proyecto> [--solo-texto]

Los faros y los puentes se dibujan aquí con Pillow; la voz (un tono con un corte por palabra), su transcripción y la música
son las de `pruebas-historia-real/poner.py`: nada se descarga ni se pide a un servicio. Con `--solo-texto`, solo lo escrito.
"""
import importlib.util
import json
import math
import random
import shutil
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
_ficha = importlib.util.spec_from_file_location("poner_historia", AQUI.parent / "pruebas-historia-real" / "poner.py")
historia = importlib.util.module_from_spec(_ficha)
_ficha.loader.exec_module(historia)

W, H = 1600, 1200


class _Grande:
    """Un `ImageDraw` que dibuja lo mismo `k` veces más grande: las fotos que se miran con lupa necesitan más píxeles."""

    def __init__(self, d, k: float):
        self.d, self.k = d, k

    def __getattr__(self, que: str):
        def dibuja(sitio, *args, **kw):
            plano = [v for p in sitio for v in (p if isinstance(p, tuple) else (p,))]
            if "width" in kw:
                kw["width"] = round(kw["width"] * self.k)
            return getattr(self.d, que)([v * self.k for v in plano], *args, **kw)
        return dibuja


# Las que salen en un `detalle`.
CON_LUPA = {"dos-bahias": 2.6, "molle": 2.7}


def _cielo(arriba, abajo, hasta=H, k=1.0):
    from PIL import Image, ImageDraw

    im = Image.new("RGB", (round(W * k), round(H * k)), abajo)
    d = _Grande(ImageDraw.Draw(im), k) if k != 1 else ImageDraw.Draw(im)
    for y in range(hasta):
        d.line([(0, y), (W, y)], fill=tuple(round(a + (b - a) * y / hasta) for a, b in zip(arriba, abajo)), width=1 if k == 1 else 2)
    return im, d


def _mar(d, y0, tono, r, hasta=H):
    d.rectangle([0, y0, W, hasta], fill=tono)
    for _ in range(170):
        x, y = r.randint(-60, W), r.randint(y0 + 6, hasta)
        largo = 20 + (y - y0) // 3
        d.line([(x, y), (x + largo, y)], fill=tuple(min(255, v + r.randint(14, 44)) for v in tono), width=3)


def _faro(d, x, suelo, alto, ancho, tono, franjas=None, cabeza=(178, 44, 38)):
    """Un faro: la torre que se angosta, sus franjas, la baranda, la linterna y su techo."""
    arriba = suelo - alto * 0.8
    medio = lambda k: ancho * (1 - 0.42 * k) / 2
    n = 9
    for k in range(n):
        a, b = k / n, (k + 1) / n
        ya, yb = suelo - (suelo - arriba) * a, suelo - (suelo - arriba) * b
        c = franjas if franjas and k % 2 else tono
        d.polygon([(x - medio(a), ya), (x + medio(a), ya), (x + medio(b), yb), (x - medio(b), yb)], fill=c)
        d.polygon([(x + medio(a) * 0.3, ya), (x + medio(a), ya), (x + medio(b), yb), (x + medio(b) * 0.3, yb)], fill=tuple(round(v * 0.82) for v in c))
    for k in (0.2, 0.45, 0.7):
        y = suelo - (suelo - arriba) * k
        d.rectangle([x - ancho * 0.06, y - ancho * 0.12, x + ancho * 0.06, y + ancho * 0.12], fill=(36, 40, 50))
    g = medio(1) * 1.5
    d.rectangle([x - g, arriba - alto * 0.02, x + g, arriba + alto * 0.012], fill=(40, 42, 50))
    for k in range(9):
        bx = x - g + 2 * g * k / 8
        d.line([(bx, arriba - alto * 0.075), (bx, arriba)], fill=(236, 236, 230), width=max(3, round(ancho * 0.03)))
    d.line([(x - g, arriba - alto * 0.075), (x + g, arriba - alto * 0.075)], fill=(236, 236, 230), width=max(4, round(ancho * 0.045)))
    lin = medio(1) * 0.86
    d.rectangle([x - lin, arriba - alto * 0.15, x + lin, arriba - alto * 0.02], fill=(255, 226, 130))
    d.line([(x, arriba - alto * 0.15), (x, arriba - alto * 0.02)], fill=(60, 60, 66), width=5)
    d.pieslice([x - lin * 1.2, arriba - alto * 0.23, x + lin * 1.2, arriba - alto * 0.07], 180, 360, fill=cabeza)


def _puente(d, tipo, y, tono, mece=0.0):
    if tipo == "arcos":
        d.rectangle([0, y, W, y + 70], fill=tono)
        d.rectangle([0, y + 70, W, y + 470], fill=tuple(round(v * 0.9) for v in tono))
        for fila in range(9):
            yy = y + 70 + fila * 45
            d.line([(0, yy), (W, yy)], fill=tuple(round(v * 0.66) for v in tono), width=4)
            for x in range(-(fila % 2) * 45, W, 90):
                claro = 0.8 + ((x // 45 * 7 + fila * 5) % 9) * 0.03
                d.rectangle([x + 3, yy + 3, x + 86, yy + 42], fill=tuple(round(v * claro) for v in tono))
        for k in range(3):
            cx = W * (k + 0.5) / 3
            d.pieslice([cx - 224, y + 70, cx + 224, y + 580], 180, 360, fill=tuple(round(v * 0.45) for v in tono))
            d.rectangle([cx - 224, y + 324, cx + 224, y + 470], fill=tuple(round(v * 0.45) for v in tono))
            d.pieslice([cx - 210, y + 90, cx + 210, y + 560], 180, 360, fill=(146, 176, 190))
            d.rectangle([cx - 210, y + 324, cx + 210, y + 470], fill=(146, 176, 190))
            for a in range(11):
                g = math.pi * (a / 10)
                c, s = math.cos(g), math.sin(g)
                d.line([(cx - c * 210, y + 324 - s * 234), (cx - c * 258, y + 324 - s * 282)], fill=tuple(round(v * 0.6) for v in tono), width=5)
        # La piedra del centro, con su estrella.
        cx, cy = W / 2, y + 62
        d.polygon([(cx - 52, y + 6), (cx + 52, y + 6), (cx + 34, y + 116), (cx - 34, y + 116)], fill=tuple(min(255, v + 34) for v in tono))
        p = [(cx + (30 if j % 2 == 0 else 13) * math.sin(j * math.pi / 5), cy - (30 if j % 2 == 0 else 13) * math.cos(j * math.pi / 5)) for j in range(10)]
        d.polygon(p, fill=(92, 60, 34))
    elif tipo == "tren":
        for k in range(6):
            x = 60 + k * 300
            d.polygon([(x, y + 50), (x + 46, y + 50), (x + 70, H), (x - 24, H)], fill=tono)
            d.line([(x + 23, y + 50), (x + 323, y + 330)], fill=tono, width=16)
            d.line([(x + 323, y + 50), (x + 23, y + 330)], fill=tono, width=16)
        d.rectangle([0, y, W, y + 56], fill=tuple(round(v * 0.8) for v in tono))
        d.rectangle([0, y, W, y + 9], fill=tuple(min(255, round(v * 1.9)) for v in tono))
        for x in range(20, W, 46):
            d.ellipse([x, y + 28, x + 9, y + 37], fill=tuple(min(255, round(v * 1.7)) for v in tono))
        for k in range(5):
            d.rounded_rectangle([260 + k * 200, y - 92, 444 + k * 200, y - 8], 14, fill=(168, 52, 40) if k else (44, 48, 56))
            for j in range(3):
                d.rectangle([282 + k * 200 + j * 52, y - 72, 316 + k * 200 + j * 52, y - 40], fill=(250, 226, 160))
    elif tipo == "colgante":
        for x in (400, 1200):
            d.rectangle([x - 26, y - 470, x + 26, y + 330], fill=tono)
            d.rectangle([x + 6, y - 470, x + 26, y + 330], fill=tuple(round(v * 0.62) for v in tono))
            d.rectangle([x - 60, y - 470, x + 60, y - 440], fill=tono)
            for z in range(y - 380, y + 300, 110):
                d.rectangle([x - 44, z, x + 44, z + 16], fill=tuple(round(v * 0.8) for v in tono))
        curva = lambda x: y - 450 + 430 * (1 - ((x - 800) / 400) ** 2) if 400 <= x <= 1200 else y - 450 + 450 * min(1, (400 - x if x < 400 else x - 1200) / 400)
        # El tablero que mece el viento, entre las dos torres.
        baja = lambda x: y + mece * max(0.0, 1 - ((x - 800) / 400) ** 2)
        for x in range(0, W, 40):
            d.line([(x, curva(x)), (x, baja(x))], fill=tono, width=4)
        d.line([(x, curva(x)) for x in range(0, W + 1, 10)], fill=tono, width=13)
        orilla = [(x, baja(x)) for x in range(0, W + 1, 20)]
        d.polygon([*orilla, *((x, b + 30) for x, b in reversed(orilla))], fill=tuple(round(v * 0.7) for v in tono))
    else:  # tablas
        roto = tipo == "roto"
        for k in range(32):
            x = k * 50
            yy = y + 130 * (1 - ((x - 800) / 800) ** 2)
            if not (roto and 9 <= k <= 21):
                d.polygon([(x + 3, yy), (x + 45, yy), (x + 52, yy + 40), (x - 4, yy + 40)], fill=(150 - k % 3 * 14, 104 - k % 3 * 10, 62))
            d.line([(x, yy - 130), (x, yy)], fill=(72, 60, 48), width=5)
        for dy in (-130, 0):
            d.line([(x, y + dy + 130 * (1 - ((x - 800) / 800) ** 2)) for x in range(0, W + 1, 20)], fill=(72, 60, 48), width=9)


def _cerros(d, r, base, tono, alto=260):
    p = [(0, H)]
    x = -80
    while x < W + 160:
        p += [(x, base - r.randint(0, alto // 4)), (x + 130, base - r.randint(alto // 2, alto))]
        x += 260
    # Tres filas, de lejos a cerca, y cada cerro con su cara al sol y su cara en sombra.
    for fila, (sube, k) in enumerate(((110, 1.12), (0, 0.86), (-90, 0.62))):
        t = tuple(min(255, round(v * k)) for v in tono)
        corre = fila * 97
        q = [(a + corre - 97, b - sube) for a, b in p[1:]]
        d.polygon([(-200, H), *q, (W + 200, H)], fill=t)
        for (ax, ay), (bx, by) in zip(q, q[1:]):
            if by > ay:  # la bajada, en sombra
                d.polygon([(ax, ay), (bx, by), (bx, H), (ax - 26, H), (ax - 12, (ay + by) / 2 + 40)], fill=tuple(round(v * 0.74) for v in t))


def dibujar(nombre: str):
    """Una «foto», por su nombre."""
    from PIL import Image, ImageFilter

    r = random.Random(sum(map(ord, nombre)))
    if nombre == "cormoran":
        im, d = _cielo((96, 168, 214), (222, 236, 236), 860)
        _mar(d, 820, (44, 112, 146), r)
        d.polygon([(520, 1200), (640, 900), (980, 880), (1120, 1200)], fill=(92, 84, 76))
        _faro(d, 800, 910, 720, 190, (240, 238, 230), (196, 52, 44))
    elif nombre == "ceniza":
        im, d = _cielo((150, 158, 168), (208, 210, 210), 900)
        _cerros(d, r, 880, (128, 138, 142))
        d.rectangle([0, 900, W, H], fill=(96, 98, 92))
        _faro(d, 860, 940, 760, 200, (112, 116, 122), (152, 156, 160), (54, 58, 66))
        velo = Image.new("RGB", im.size, (214, 218, 220))
        mascara = Image.new("L", im.size, 0)
        from PIL import ImageDraw

        m = ImageDraw.Draw(mascara)
        for _ in range(26):
            x, y = r.randint(-200, W), r.randint(520, 1100)
            m.ellipse([x, y, x + r.randint(400, 800), y + r.randint(50, 130)], fill=r.randint(70, 150))
        im.paste(velo, (0, 0), mascara.filter(ImageFilter.GaussianBlur(34)))
    elif nombre in ("dos-bahias", "andamio"):
        viejo = nombre == "andamio"
        im, d = _cielo((206, 190, 160), (232, 220, 196), 900) if viejo else _cielo((78, 140, 198), (244, 214, 178), 900, CON_LUPA[nombre])
        _mar(d, 860, (142, 130, 108) if viejo else (38, 98, 128), r)
        d.polygon([(380, 1200), (520, 960), (1080, 960), (1220, 1200)], fill=(112, 98, 76) if viejo else (104, 116, 70))
        if viejo:
            for k in range(5):
                a, b = 980 - k * 150, 980 - (k + 1) * 150
                for x in (650, 800, 950):
                    d.line([(x, a), (x, b)], fill=(84, 62, 40), width=18)
                d.line([(640, b), (960, b)], fill=(84, 62, 40), width=16)
                d.line([(650, a), (800, b)], fill=(104, 80, 54), width=10)
                d.line([(950, a), (800, b)], fill=(104, 80, 54), width=10)
        else:
            _faro(d, 800, 980, 795, 230, (170, 78, 52), None, (44, 52, 62))
    elif nombre == "lobera":
        im, d = _cielo((58, 70, 96), (150, 160, 172), 820)
        _mar(d, 760, (52, 78, 92), r)
        _faro(d, 780, 980, 800, 220, (228, 224, 212), (52, 66, 92), (34, 40, 54))
        for x in range(280, 1300, 90):
            d.ellipse([x, 930 + r.randint(-30, 30), x + 170, 1080], fill=(74, 72, 70))
    elif nombre == "olas":
        im, d = _cielo((74, 88, 112), (168, 176, 182), 620)
        for fila in range(5):
            y, tono = 540 + fila * 130, (40 + fila * 8, 84 + fila * 6, 104 + fila * 6)
            p = [(x, y + 58 * math.sin(x / (120 + fila * 22) + fila * 1.7)) for x in range(-20, W + 40, 20)]
            d.polygon([*p, (W + 40, H), (-20, H)], fill=tono)
            d.line(p, fill=(226, 236, 238), width=12)
    elif nombre == "vela-alta":
        im, d = _cielo((22, 32, 74), (232, 132, 92), 880)
        _mar(d, 860, (36, 44, 82), r)
        d.polygon([(800, 220), (1600, 60), (1600, 330)], fill=(250, 214, 148))
        d.polygon([(480, 1200), (640, 990), (980, 990), (1140, 1200)], fill=(26, 26, 44))
        _faro(d, 800, 1000, 900, 210, (244, 240, 232), None, (206, 58, 46))
    elif nombre in ("arrayan", "arrayan-roto"):
        im, d = _cielo((150, 128, 92), (222, 200, 156), 800) if nombre != "arrayan" else _cielo((38, 118, 188), (206, 226, 222), 800)
        _cerros(d, r, 760, (150, 134, 106) if nombre != "arrayan" else (176, 116, 66), 420)
        d.polygon([(0, 520), (260, 560), (420, 1200), (0, 1200)], fill=(120, 92, 66))
        d.polygon([(1600, 520), (1340, 560), (1180, 1200), (1600, 1200)], fill=(120, 92, 66))
        _puente(d, "tablas" if nombre == "arrayan" else "roto", 500, None)
    elif nombre == "molle":
        im, d = _cielo((52, 126, 176), (206, 226, 214), 700, CON_LUPA[nombre])
        _cerros(d, r, 560, (82, 122, 66), 300)
        d.rectangle([0, 930, W, H], fill=(44, 98, 112))
        _puente(d, "arcos", 460, (204, 172, 126))
    elif nombre == "quilla":
        im, d = _cielo((226, 118, 62), (252, 214, 146), 900)
        _cerros(d, r, 900, (170, 84, 52), 520)
        _puente(d, "tren", 520, (48, 44, 56))
    elif nombre == "camino":
        # El camino viejo: baja en vueltas al fondo del cañón, con una mula en una de ellas.
        im, d = _cielo((196, 132, 84), (244, 212, 160), 700)
        _cerros(d, r, 640, (178, 104, 66), 420)
        d.polygon([(0, 430), (500, 520), (900, 700), (1600, 600), (1600, 1200), (0, 1200)], fill=(134, 76, 46))
        vueltas = [(80, 470), (1180, 640), (300, 770), (1330, 890), (220, 1030), (1500, 1190)]
        for a, b in zip(vueltas, vueltas[1:]):
            d.line([a, b], fill=(112, 70, 48), width=46)
            d.line([(a[0], a[1] - 9), (b[0], b[1] - 9)], fill=(232, 200, 156), width=28)
        for x, y in vueltas[1:-1]:
            d.ellipse([x - 26, y - 32, x + 26, y + 16], fill=(232, 200, 156))
        d.ellipse([690, 756, 800, 806], fill=(66, 46, 36))
        for x in (704, 724, 766, 786):
            d.line([(x, 790), (x, 836)], fill=(66, 46, 36), width=9)
        d.polygon([(786, 772), (824, 728), (846, 744), (806, 794)], fill=(66, 46, 36))
        historia._persona(d, 890, 852, 116)
    elif nombre in ("condor", "balsa"):
        im, d = _cielo((30, 104, 180), (198, 226, 232), 860)
        _cerros(d, r, 800, (62, 108, 92), 380)
        _mar(d, 820, (20, 78, 112), r)
        if nombre == "condor":
            _puente(d, "colgante", 760, (206, 48, 32))
        else:
            d.polygon([(560, 960), (1080, 960), (1040, 1030), (600, 1030)], fill=(122, 86, 54))
            d.rectangle([800, 760, 816, 960], fill=(84, 60, 40))
            for k in range(4):
                historia._persona(d, 640 + k * 100, 960, 130)
    else:
        raise SystemExit(f"no sé dibujar {nombre}")
    from PIL import ImageEnhance

    ruido = Image.effect_noise(im.size, 26).convert("RGB")
    im = Image.blend(im.filter(ImageFilter.GaussianBlur(0.8)), ruido, 0.04)
    return ImageEnhance.Contrast(im).enhance(1.12).filter(ImageFilter.UnsharpMask(2, 90, 2))


def _clip(casa: Path, nombre: str) -> None:
    """El mar que se mueve, con su faro o con un puente que mece el viento: diez segundos."""
    from PIL import ImageDraw

    fondo, _ = _cielo((40, 60, 112), (236, 158, 116), 760)
    if nombre == "mar.mp4":
        _faro(ImageDraw.Draw(fondo), 860, 780, 460, 110, (238, 234, 224), None)
    cuadros = casa / "_cuadros"
    cuadros.mkdir(exist_ok=True)
    for k in range(300):
        im = fondo.copy()
        d = ImageDraw.Draw(im)
        if nombre != "mar.mp4":
            _puente(d, "colgante", 600, (188, 62, 40), 26 * math.sin(k / 16))
        for fila in range(5):
            y, tono = 720 + fila * 100, (30 + fila * 7, 58 + fila * 9, 92 + fila * 9)
            p = [(x, y + 20 * math.sin(x / (130 - fila * 12) + fila * 1.9 + k / (14 + fila))) for x in range(-20, W + 40, 20)]
            d.polygon([*p, (W + 40, H), (-20, H)], fill=tono)
            d.line(p, fill=tuple(v + 50 for v in tono), width=5)
        im.crop((0, 150, 1600, 1050)).save(cuadros / f"{k:04d}.jpg", quality=90)
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-framerate", "30", "-i", str(cuadros / "%04d.jpg"), "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-crf", "20", str(casa / nombre)], check=True)
    shutil.rmtree(cuadros)


def poner(cual: str, proyecto: Path, entera: bool = True) -> None:
    origen = AQUI / cual
    (proyecto / "fuentes" / "imagenes").mkdir(parents=True, exist_ok=True)
    (proyecto / "public").mkdir(exist_ok=True)
    for f, a in (("guion.md", "guion.md"), ("top.json", "top.json"), ("investigacion.md", "fuentes/investigacion.md")):
        shutil.copy2(origen / f, proyecto / a)
    texto = (origen / "investigacion.md").read_text(encoding="utf-8")
    historia.voz(proyecto, (origen / "guion.md").read_text(encoding="utf-8"), entera)
    casa = proyecto / "fuentes" / "imagenes"
    for f in dict.fromkeys(x.split(" ")[0] for x in texto.split("- Imagen: fuentes/imagenes/")[1:]):
        if not entera:
            (casa / f).write_bytes(b"dibujo")
        elif f.endswith(".png"):
            dibujar(f[:-4]).save(casa / f)
        else:
            _clip(casa, f)
    if entera:
        historia.musica(proyecto)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("corta", "larga"):
        sys.exit(__doc__)
    poner(sys.argv[1], Path(sys.argv[2]).resolve(), "--solo-texto" not in sys.argv)
