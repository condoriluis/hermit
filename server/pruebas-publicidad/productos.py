"""productos.py — los productos inventados de los anuncios de prueba, fotografiados en el estudio del estilo (`estudio.py`): una
botella térmica en tres colores y una caja de verduras. No existen: ni la marca, ni la forma, ni el sello.

    botella("verde", ancho=900).save("botella.png")        # recortada, con su transparencia
"""
import sys
from dataclasses import replace
from functools import cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "skills" / "publicidad" / "components"))
import estudio as es  # noqa: E402

LETRAS = AQUI.parents[1] / "skills" / "video-base" / "assets" / "fonts"
COLORES = {"verde": "#12564a", "arena": "#cdb592", "grafito": "#2b2f36"}
VENTANAS = [((-1.0, 0.25, 0.75), 0.26, 1.6, 2.8), ((1.0, 0.15, 0.30), 0.14, 1.5, 2.2), ((0.0, 1.0, 0.4), 0.7, 0.4, 1.4)]


def montana(d: ImageDraw.ImageDraw, x: float, y: float, a: float, color) -> None:
    """El signo de Nevalta: dos cumbres separadas por un hilo de aire, en un cuadro de lado `a` con el centro en `x, y`."""
    p = lambda u, v: (x + u * a / 2, y + v * a / 2)
    d.polygon([p(-1, .6), p(-.22, -.72), p(.18, -.04), p(-.2, .6)], fill=color)
    d.polygon([p(-.02, .6), p(.5, -.26), p(1, .6)], fill=color)


def sello(lado: int = 1400) -> np.ndarray:
    """Lo grabado en la botella: 1 donde se ve el acero."""
    im = Image.new("L", (lado, lado), 0)
    capa = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    montana(ImageDraw.Draw(capa), lado / 2, lado * .30, lado * .40, (255, 255, 255, 255))
    im.paste(capa.getchannel("A"))
    d, f = ImageDraw.Draw(im), ImageFont.truetype(str(LETRAS / "Figtree-Bold.ttf"), round(lado * .165))
    ancho = sum(f.getlength(c) + lado * .022 for c in "nevalta") - lado * .022
    x = (lado - ancho) / 2
    for c in "nevalta":
        d.text((x, lado * .58), c, font=f, fill=255)
        x += f.getlength(c) + lado * .022
    return np.asarray(im, np.float32) / 255


def _tramo(r, y, r0, y0, r1, y1, canto):
    """Un cono truncado de torno, con el canto redondo."""
    ym, h = (y0 + y1) / 2, (y1 - y0) / 2
    radio = r0 + (r1 - r0) * np.clip((y - y0) / (y1 - y0), 0, 1)
    a, b = r - radio + canto, np.abs(y - ym) - h + canto
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - canto


def _gotas(p):
    """Lo que se condensa en un acero frío: gotas de tres tamaños, cada una en su casilla. Devuelve cuánto se levantan."""
    u, v = np.arctan2(p[:, 0], p[:, 2]) * .150, p[:, 1]
    alto = np.zeros(len(p), np.float32)
    for lado, hay, chata in ((.0076, .34, .5), (.0150, .34, .5), (.0290, .26, .42)):
        i, j = np.floor(u / lado), np.floor(v / lado)
        azar = lambda k: np.modf(np.abs(np.sin(i * 127.1 + j * 311.7 + k * 74.7 + lado * 9e3)) * 43758.5)[0]
        radio = lado * (.10 + .22 * azar(1) ** 1.6)
        x, y = u - (i + .5 + (azar(2) - .5) * .62) * lado, v - (j + .5 + (azar(3) - .5) * .62) * lado
        y = np.where(y > 0, y * .82, y)  # pesa: más gorda abajo
        q = 1 - (x * x + y * y) / (radio * radio)
        alto = np.maximum(alto, np.where((azar(4) < hay) & (q > 0), radio * chata * np.sqrt(np.maximum(q, 0)), 0))
    return alto


def _cubo(x, y, z, lado, gira, inclina):
    """Un cubo de hielo: caras algo hundidas, cantos gastados."""
    a, b = (np.cos(gira), np.sin(gira)), (np.cos(inclina), np.sin(inclina))
    centro = np.array([x, y, z], np.float32)

    def d(p):
        q = p - centro
        q = np.stack([a[0] * q[:, 0] - a[1] * q[:, 2], q[:, 1], a[1] * q[:, 0] + a[0] * q[:, 2]], 1)
        q = np.stack([b[0] * q[:, 0] - b[1] * q[:, 1], b[1] * q[:, 0] + b[0] * q[:, 1], q[:, 2]], 1)
        n = np.abs(q) - lado * .36
        return (np.sqrt((np.maximum(n, 0) ** 2).sum(1)) + np.minimum(n.max(1), 0) - lado * .14) * .9

    def color(p):
        q = (p - centro) / lado
        nube = np.exp(-(q * q).sum(1) * 5) * (.5 + .5 * np.sin(q[:, 0] * 19 + 4 * np.sin(q[:, 1] * 13)))
        hondo, claro = es.lineal("#8fbccb"), es.lineal("#f4fbfd")
        k = np.clip(.35 + .5 * nube + .35 * q[:, 1], 0, 1)[:, None]
        return hondo * (1 - k) + claro * k
    onda = lambda p: .0016 * np.sin(p[:, 0] * 90 + 2 * np.sin(p[:, 1] * 70)) * np.sin(p[:, 2] * 80 + p[:, 1] * 60)
    return es.cosa(d, color, .30, 34, propia=.16, relieve=onda, fino=.002)


def partes_de_botella(color: str, como: str = "") -> list[es.Cosa]:
    """
    Un cuerpo pintado al polvo, el cuello de acero, la tapa estriada y su asa. Mide 1 de alto y pisa en y = 0. `como`: `helada`
    (con gotas), `abierta` (sin tapa y con hielo hasta arriba) o `corte` (un cuarto quitado: se ven las dos paredes).
    """
    base, marca = es.lineal(COLORES[color]), sello()
    acero = np.array([.60, .60, .59], np.float32)

    def cuerpo(r, y, _):
        sube = np.clip((y - .600) / .125, 0, 1)
        radio = .150 - .062 * sube * sube * (3 - 2 * sube)
        a, b = (r - radio) * .86 + .026, np.abs(y - .366) - .366 + .026
        return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - .026

    def pintura(p):
        giro = np.arctan2(p[:, 0], p[:, 2])
        u, v = giro * .150 / .19 + .5, 1 - (p[:, 1] - .27) / .19
        dentro = (u > 0) & (u < 1) & (v > 0) & (v < 1) & (p[:, 2] > 0)
        n = marca.shape[0]
        k = np.zeros(len(p), np.float32)
        k[dentro] = marca[np.clip((v[dentro] * n).astype(int), 0, n - 1), np.clip((u[dentro] * n).astype(int), 0, n - 1)]
        abajo = (p[:, 1] < .030).astype(np.float32)
        k = np.maximum(k, abajo)
        return base * (1 - k[:, None]) + acero * k[:, None]

    def polvo(p):
        q = p * 900
        return 0.00004 * (np.sin(q[:, 0] + 1.7 * np.sin(q[:, 1] * .7)) * np.sin(q[:, 1] * 1.13 + 1.3 * np.sin(q[:, 2])) * np.sin(q[:, 2] * .91))

    cepillo = lambda p: 0.00010 * np.sin(p[:, 1] * 2300)
    estrias = lambda r, y, g: _tramo(r + .0030 * np.cos(g * 44) * (np.abs(y - .855) < .058), y, .101, .775, .099, .935, .014)

    def asa(p):
        q = p - np.array([0, .925, 0], np.float32)
        x, y = q[:, 0], q[:, 1]
        a = np.where(y > 0, np.abs(np.hypot(x * .92, y * 1.05) - .078), np.abs(np.abs(x) * .92 - .078))
        return np.maximum(np.hypot(np.maximum(a - .011, 0), np.maximum(np.abs(q[:, 2]) - .024, 0)) - .007, -y - .012)

    mojada = como in ("helada", "abierta")
    lustre = (lambda p: .07 + .38 * (_gotas(p) > 0)) if mojada else .07
    entero = es.torneado(cuerpo)
    acero_de = lambda f, relieve=cepillo: es.cosa(f, "#d6d4cf", .85, 26, metal=True, relieve=relieve)
    cuello = [acero_de(es.torneado(lambda r, y, _: _tramo(r, y, .086, .72, .086, .785, .006)))]
    if como == "corte":
        quita = lambda p: np.minimum(p[:, 0], p[:, 2])  # falta el cuarto de delante a la derecha
        pared = lambda de, a: lambda p: np.maximum(np.maximum(np.maximum(entero(p) + de, -(entero(p) + a)), quita(p)), p[:, 1] - .735)
        dentro = lambda p: np.maximum(np.maximum(entero(p) + .046, p[:, 1] - .60), np.minimum(p[:, 0], p[:, 2] + .030))
        borde = lambda p: pintura(p) * (entero(p) > -.002)[:, None] + es.lineal("#c9ccce") * (entero(p) <= -.002)[:, None]
        en_el_vaso = lambda c: replace(c, lejos=lambda p: np.maximum(c.lejos(p), entero(p) + .048))
        hielos = [en_el_vaso(_cubo(x, y, -.012, .066, g, i)) for x, y, g, i in ((.034, .565, .5, .4), (.056, .488, -.4, .9), (.030, .412, .9, .2), (.058, .336, .2, .6), (.032, .262, -.7, 1.1), (.057, .188, .6, .3), (.030, .116, .1, .8))]
        cuerpos = [es.cosa(pared(0, .013), borde, .10, 9), es.cosa(pared(.034, .045), "#c98a5e", .55, 20, metal=True, propia=.16),
                   es.cosa(dentro, "#5f9db0", .25, 40, propia=.10), *hielos]
    else:
        cuerpos = [es.cosa(entero, pintura, lustre, 16 if mojada else 7, relieve=_gotas if mojada else polvo, fino=.0004 if mojada else .003)]
    if como == "abierta":
        hueca = lambda p: np.maximum(es.torneado(lambda r, y, _: _tramo(r, y, .086, .72, .086, .800, .006))(p), -es.cilindro((0, .80, 0), .074, .07, .004)(p))
        return [*cuerpos, acero_de(hueca), _cubo(-.026, .800, .020, .066, .5, .35), _cubo(.034, .806, .012, .062, -.3, .8), _cubo(.004, .845, -.004, .066, 1.0, .5)]
    return [
        *cuerpos, *cuello,
        es.cosa(es.torneado(estrias), "#1b1d1f", .07, 12),
        acero_de(es.torneado(lambda r, y, _: _tramo(r, y, .0905, .925, .0905, .943, .005)), None),
        es.cosa(asa, "#1b1d1f", .08, 14),
    ]


def hielo(_: str, ancho: int = 400) -> Image.Image:
    """Un cubo suelto."""
    cam = es.Camara((0, .5, 4.0), (0, 0, 0), ancho, ancho, escala=ancho * 9)
    luz = es.Luz(desde=(-2.0, 3.0, 2.6), fuerza=1.7, ancha=.3, relleno=.7, ventanas=VENTANAS)
    im = Image.fromarray((np.clip(es.foto([_cubo(0, 0, 0, .066, .6, .4)], cam, luz, alfa=True), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    return im.crop(im.getchannel("A").getbbox())


def botella(color: str = "verde", ancho: int = 860) -> Image.Image:
    """La foto de producto, recortada al ras: `verde`, `arena`, `grafito` o, en verde, `helada`, `abierta` y `corte`."""
    color, como = (color, "") if color in COLORES else ("verde", color)
    alto = round(ancho * 2.6)
    cam = es.Camara((0, .85, 5.4), (0, .5, 0), ancho, alto, escala=ancho * 2.38)
    luz = es.Luz(desde=(-2.6, 2.6, 2.6), fuerza=1.9, ancha=.3, relleno=.42, ventanas=VENTANAS)
    im = Image.fromarray((np.clip(es.foto(partes_de_botella(color, como), cam, luz, alfa=True), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    return im.crop(im.getchannel("A").getbbox())


def logo(ancho: int = 1500) -> Image.Image:
    """El logo inventado: el signo y el nombre, en claro y sin fondo."""
    im = Image.new("RGBA", (ancho, round(ancho * .30)), (0, 0, 0, 0))
    d, f = ImageDraw.Draw(im), ImageFont.truetype(str(LETRAS / "Figtree-Bold.ttf"), round(ancho * .205))
    montana(d, ancho * .13, im.height * .54, ancho * .24, "#e8542c")
    d.text((ancho * .29, im.height * .5), "nevalta", font=f, fill="#f3d9b1", anchor="lm")
    return im.crop(im.getchannel("A").getbbox())


# ---------- La caja de Surquito ----------

def brote(d: ImageDraw.ImageDraw, x: float, y: float, a: float, color) -> None:
    """El signo de Surquito: dos hojas que salen de un surco."""
    p = lambda u, v: (x + u * a / 2, y + v * a / 2)
    curva = lambda *q: [p((1 - t) ** 2 * q[0][0] + 2 * t * (1 - t) * q[1][0] + t * t * q[2][0], (1 - t) ** 2 * q[0][1] + 2 * t * (1 - t) * q[1][1] + t * t * q[2][1]) for t in np.linspace(0, 1, 24)]
    d.polygon(curva((-.06, .3), (-1.0, .25), (-.86, -.72)) + curva((-.86, -.72), (-.02, -.6), (-.06, .3)), fill=color)
    d.polygon(curva((.06, .3), (.02, -.75), (.86, -1.0)) + curva((.86, -1.0), (1.06, .2), (.06, .3)), fill=color)
    d.line(curva((-.9, .78), (0, .38), (.9, .78)), fill=color, width=max(1, round(a * .10)), joint="curve")


def _rotulo(ancho: int = 2000, alto: int = 440) -> np.ndarray:
    im = Image.new("L", (ancho, alto), 0)
    d, f = ImageDraw.Draw(im), ImageFont.truetype(str(LETRAS / "Figtree-Bold.ttf"), round(alto * .72))
    todo = alto * .80 + f.getlength("surquito")
    x = (ancho - todo) / 2
    brote(d, x + alto * .30, alto * .52, alto * .62, 255)
    d.text((x + alto * .80, alto * .47), "surquito", font=f, fill=255, anchor="lm")
    return np.asarray(im, np.float32) / 255


def _huerto():
    """Cómo se hace cada verdura: `tomate`, `zanahoria` y `lechuga`."""
    F = np.float32

    def tomate(x, y, z, r, rojo="#d62a14"):
        c = np.array([x, y, z], F)

        def d(p):
            q = p - c
            giro = np.arctan2(q[:, 0], q[:, 2])
            hondo = np.exp(-(np.hypot(q[:, 0], q[:, 2]) / (r * .42)) ** 2) * (q[:, 1] > 0) * r * .22
            return (np.sqrt(q[:, 0] ** 2 + (q[:, 1] * 1.13) ** 2 + q[:, 2] ** 2) - r * (1 + .025 * np.cos(giro * 5)) + hondo) * .82

        def estrella(p):
            q = p - c - np.array([0, r * .74, 0], F)
            ro, giro = np.hypot(q[:, 0], q[:, 2]), np.arctan2(q[:, 0], q[:, 2])
            largo = r * (.16 + .42 * np.abs(np.cos(giro * 2.5)) ** 2)
            tallo = np.maximum(ro - .010, np.abs(q[:, 1] - r * .16) - r * .24)
            return np.minimum(np.maximum(ro - largo, np.abs(q[:, 1] - .10 * r + ro * ro * 2.0 / r * .34) - .006) * .55, tallo)
        return [es.cosa(es.cerca(d, c, r * 1.1), rojo, .05, 26), es.cosa(es.cerca(estrella, c + [0, r * .9, 0], r * .75), "#3d7a2c", .03, 9)]

    def zanahoria(x, z, lado, largo=.52, inclina=.30):
        s, k = np.sin(inclina * lado), np.cos(inclina * lado)
        punta = np.array([x, .56, z], F)

        def d(p):
            q = p - punta
            y, a = k * q[:, 1] + s * q[:, 0], k * q[:, 0] - s * q[:, 1]
            r = .072 * np.clip(1 + y / largo * .82, .1, 1) + .0011 * np.sin(y * 210 + 2 * np.sin(y * 47))
            return np.maximum(np.hypot(a, q[:, 2]) - r, np.abs(y + largo / 2 - .01) - largo / 2) * .72 - .006

        def mata(p):
            q = p - punta
            y, a = k * q[:, 1] + s * q[:, 0], k * q[:, 0] - s * q[:, 1]
            fuera = np.full(len(p), 9.0, F)
            for g in range(13):
                abre = .16 + .30 * ((g * 7) % 13) / 13
                ax, az, hasta = abre * np.sin(g * 2.4), abre * np.cos(g * 2.4), .19 + .10 * ((g * 5) % 13) / 13
                t = np.clip(y, 0, hasta)
                hoja = np.clip((t - hasta * .42) / (hasta * .30), 0, 1)
                grueso = .0050 + .0150 * hoja * (1 + .5 * np.sin(t * 260 + g * 2) * np.sin(np.arctan2(a - ax * t, q[:, 2] - az * t) * 3 + g))
                fuera = np.minimum(fuera, np.sqrt((a - ax * t * (1 + 2 * t)) ** 2 + (y - t) ** 2 + (q[:, 2] - az * t) ** 2) - grueso)
            return fuera * .55
        return [es.cosa(es.cerca(d, punta - [0, largo / 2, 0], largo * .62), "#ee7a1c", .03, 12), es.cosa(es.cerca(mata, punta + [.05 * -lado, .16, 0], .27), "#5aa53c", .02, 8)]

    def lechuga(x, y, z, r):
        c = np.array([x, y, z], F)

        def d(p):
            q = p - c
            n = np.sqrt((q ** 2).sum(1)) + 1e-6
            giro, alto = np.arctan2(q[:, 0], q[:, 2]), q[:, 1] / n
            calma = np.sqrt(np.clip(1 - alto * alto, 0, 1))  # arriba no se arremolina
            capas = np.abs(np.sin(giro * 3.5 + 5 * alto + .8 * np.sin(giro * 9 + alto * 11))) * calma
            riza = .030 * calma * np.sin(giro * 23 + 9 * alto) * np.sin(alto * 21 + 4 * np.sin(giro * 5))
            return (n - r * (.80 + .22 * capas) - riza * r * 3) * .34

        def verde(p):
            q = p - c
            n = np.sqrt((q ** 2).sum(1))
            k = np.clip((n / r - .72) / .34, 0, 1)[:, None]
            return es.lineal("#d9e88f") * (1 - k) + es.lineal("#5da334") * k
        return [es.cosa(es.cerca(d, c, r * 1.16), verde, .03, 9)]
    return tomate, zanahoria, lechuga


def caja_de_verduras(desde: str = "", ancho: int = 1700) -> Image.Image:
    """Una caja de madera con la verdura asomando, recortada. `lado`: vista desde arriba y de costado."""
    rotulo, F = _rotulo(), np.float32
    tomate, zanahoria, lechuga = _huerto()
    clara, honda, tinta = es.lineal("#dcb27a"), es.lineal("#a9733f"), es.lineal("#1d5a35")

    def madera(p):
        v = .5 + .5 * np.sin(p[:, 1] * 95 + 2.3 * np.sin(p[:, 0] * 5 + p[:, 1] * 31) + p[:, 2] * 60)
        color = clara + (honda - clara) * (v ** 5 * .55)[:, None]
        u, w = p[:, 0] / .92 + .5, 1 - (p[:, 1] - .195) / .20
        frente = (u > 0) & (u < 1) & (w > 0) & (w < 1) & (p[:, 2] > .33)
        k = np.zeros(len(p), F)
        k[frente] = rotulo[(w[frente] * (rotulo.shape[0] - 1)).astype(int), (u[frente] * (rotulo.shape[1] - 1)).astype(int)]
        return color * (1 - k[:, None]) + tinta * k[:, None]

    tabla = lambda y: es.cosa(es.caja((0, y, .36), (.62, .085, .018), .007), madera, .02, 8)
    fondo_ = lambda y: es.cosa(es.caja((0, y, -.36), (.62, .085, .018), .007), madera, .02, 8)
    lado = lambda x, y: es.cosa(es.caja((x, y, 0), (.018, .085, .35), .007), madera, .02, 8)
    poste = lambda x, z: es.cosa(es.caja((x, .24, z), (.030, .24, .030), .006), madera, .02, 8)
    cosas = [tabla(.10), tabla(.29), fondo_(.10), fondo_(.29), *[lado(x, y) for x in (-.62, .62) for y in (.10, .29)], *[poste(x, z) for x in (-.585, .585) for z in (-.32, .32)],
             es.cosa(es.caja((0, .20, 0), (.60, .16, .33), .01), "#3b2412"),
             *lechuga(-.33, .47, .04, .235), *lechuga(.36, .47, -.12, .21), *zanahoria(.02, -.12, -1), *zanahoria(.13, -.05, 1), *zanahoria(-.06, .02, -1, inclina=.12),
             *tomate(.10, .425, .20, .105), *tomate(.32, .43, .17, .112), *tomate(.505, .41, .15, .092), *tomate(-.09, .40, .23, .088, "#e2492a"), *tomate(-.50, .40, .24, .085, "#f0a11e")]
    cam = es.Camara((1.75, 1.55, 4.75) if desde == "lado" else (.0, 1.15, 5.2), (0, .42, 0), ancho, round(ancho * .92), escala=ancho * (.64 if desde == "lado" else .70))
    luz = es.Luz(desde=(-2.6, 3.4, 3.0), fuerza=1.65, ancha=.22, relleno=.56, ventanas=VENTANAS)
    im = Image.fromarray((np.clip(es.foto(cosas, cam, luz, alfa=True), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")
    return im.crop(im.getchannel("A").getbbox())


@cache
def _verdura(cual: str, lado: int) -> Image.Image:
    """Una verdura sola, para una fila de la app."""
    tomate, zanahoria, lechuga = _huerto()
    cosas, escala, alto = {"tomate": (tomate(0, .12, 0, .115), 3.2, .12), "zanahoria": (zanahoria(0, 0, 1), 1.25, .47), "lechuga": (lechuga(0, .2, 0, .2), 1.9, .2),
                           "amarillo": (tomate(0, .12, 0, .115, "#f0a11e"), 3.2, .12)}[cual]
    cam = es.Camara((0, alto + .5, 4.2), (0, alto, 0), lado, lado, escala=lado * escala)
    luz = es.Luz(desde=(-2.6, 3.4, 3.0), fuerza=1.65, ancha=.22, relleno=.6, ventanas=VENTANAS)
    return Image.fromarray((np.clip(es.foto(cosas, cam, luz, alfa=True), 0, 1) * 255 + .5).astype(np.uint8), "RGBA")


def pantalla(cual: str, ancho: int = 1080) -> Image.Image:
    """Una pantalla de la app inventada: `inicio`, `elegir`, `huerta`, `camino` u `otra`."""
    W, H, verde, tinta, gris, crema, linea = 1080, 2286, "#1f6b3f", "#15301f", "#6d7a70", "#f6f4ec", "#e4e6da"
    im = Image.new("RGB", (W, H), crema)
    d = ImageDraw.Draw(im)
    f = lambda t: ImageFont.truetype(str(LETRAS / "Figtree-Bold.ttf"), t)
    ficha = lambda x0, y0, x1, y1, color="#ffffff", r=44: d.rounded_rectangle((x0, y0, x1, y1), r, fill=color)
    dice = lambda x, y, t, tam, color=tinta, ancla="lm": d.text((x, y), t, font=f(tam), fill=color, anchor=ancla)

    def pega(foto, x, y, lado):
        k = lado / max(foto.size)
        foto = foto.resize((round(foto.width * k), round(foto.height * k)), Image.LANCZOS)
        im.paste(foto, (round(x - foto.width / 2), round(y - foto.height / 2)), foto)

    def boton(y, texto):
        ficha(60, y, W - 60, y + 156, verde, 78)
        dice(W / 2, y + 76, texto, 60, "#ffffff", "mm")

    def mapa(y0, y1):
        d.rectangle((0, y0, W, y1), fill="#dfe8cf")
        for k in range(9):
            y = y0 + (y1 - y0) * k / 8
            d.polygon([(-40, y), (W * .55, y - 130), (W * .55, y - 60), (-40, y + 90)], fill="#cfdeb6" if k % 2 else "#d6e4c1")
        d.polygon([(W * .60, y0), (W * .74, y0), (W * .60, y1), (W * .42, y1)], fill="#b9d9e6")
        return lambda q, color, g: d.line(q, fill=color, width=g, joint="curve")

    if cual == "inicio":
        brote(d, 110, 178, 100, verde)
        dice(184, 170, "surquito", 74, verde)
        dice(60, 344, "¿Qué llevamos", 92)
        dice(60, 446, "el jueves?", 92)
        ficha(60, 560, W - 60, 1390, "#e3edd6", 60)
        pega(caja_de_verduras("", 900 if ancho > 400 else 200), W / 2, 950, 820)
        dice(W / 2, 1310, "Caja de temporada", 58, tinta, "mm")
        for k, (v, n) in enumerate((("tomate", "Tomate"), ("zanahoria", "Zanahoria"), ("lechuga", "Lechuga"))):
            x = 60 + k * 330
            ficha(x, 1450, x + 300, 1840)
            pega(_verdura(v, 300), x + 150, 1600, 230)
            dice(x + 150, 1780, n, 46, tinta, "mm")
        boton(1930, "Elegir mi caja")
    elif cual == "elegir":
        dice(60, 190, "Mi caja", 96)
        dice(60, 288, "Quita lo que no comes", 50, gris)
        for k, (v, n, q, c) in enumerate((("tomate", "Tomate rosa", "1 kg", 2), ("zanahoria", "Zanahoria", "1 manojo", 1), ("lechuga", "Lechuga", "1 pieza", 1), ("amarillo", "Tomate pera", "500 g", 0))):
            y = 380 + k * 368
            ficha(60, y, W - 60, y + 336)
            pega(_verdura(v, 300), 218, y + 168, 250)
            dice(372, y + 118, n, 53, tinta if c else gris)
            dice(372, y + 204, q, 48, gris)
            for x, t, lleno in ((768, "-", c > 0), (960, "+", True)):
                d.ellipse((x - 52, y + 116, x + 52, y + 220), fill=verde if lleno else linea)
                d.line((x - 22, y + 168, x + 22, y + 168), fill="#ffffff", width=9)
                if t == "+":
                    d.line((x, y + 146, x, y + 190), fill="#ffffff", width=9)
            dice(864, y + 166, str(c), 62, tinta, "mm")
        boton(1930, "Seguir")
    elif cual == "huerta":
        traza = mapa(0, 1180)
        traza([(180, 1010), (330, 820), (300, 640), (520, 480), (800, 330)], "#ffffff", 34)
        traza([(180, 1010), (330, 820), (300, 640), (520, 480), (800, 330)], verde, 18)
        for x, y, c in ((180, 1010, "#e2572a"), (800, 330, verde)):
            d.ellipse((x - 62, y - 62, x + 62, y + 62), fill="#ffffff")
            d.ellipse((x - 42, y - 42, x + 42, y + 42), fill=c)
        ficha(560, 560, 960, 730, "#ffffff", 40)
        dice(760, 642, "a 14 km", 72, tinta, "mm")
        ficha(0, 1120, W, H + 60, crema, 70)
        dice(60, 1262, "Huerta La Loma", 88)
        dice(60, 1366, "Cultiva: Ana Peralta", 54, gris)
        for k, (v, n, q) in enumerate((("tomate", "Tomate rosa", "cortado hoy a las 7:10"), ("lechuga", "Lechuga", "cortada hoy a las 7:40"))):
            y = 1450 + k * 236
            ficha(60, y, W - 60, y + 210)
            pega(_verdura(v, 300), 180, y + 105, 170)
            dice(310, y + 70, n, 56)
            dice(310, y + 144, q, 46, gris)
        boton(1960, "Me la quedo")
    elif cual == "otra":
        dice(60, 190, "¿Otro día?", 96)
        dice(60, 288, "Tu caja te espera", 50, gris)
        for k, (n, q, ya) in enumerate((("Jueves 14", "No estoy", False), ("Viernes 15", "De 17:00 a 19:00", True), ("Sábado 16", "De 10:00 a 12:00", False))):
            y = 400 + k * 330
            ficha(60, y, W - 60, y + 290, verde if ya else "#ffffff")
            dice(130, y + 112, n, 76, "#ffffff" if ya else gris if k == 0 else tinta)
            dice(130, y + 204, q, 50, "#dcebdc" if ya else gris)
            d.ellipse((860, y + 95, 960, y + 195), fill="#ffffff" if ya else crema, outline=None if ya else linea, width=8)
            if ya:
                d.line((886, y + 146, 904, y + 164, 936, y + 124), fill=verde, width=12)
        pega(caja_de_verduras("", 900 if ancho > 400 else 200), W / 2, 1640, 560)
        boton(1960, "Pasar al viernes")
    else:
        traza = mapa(0, 1180)
        ruta = [(250, 300), (330, 520), (560, 600), (620, 800), (830, 960)]
        traza(ruta, "#ffffff", 34)
        traza(ruta[:4], verde, 18)
        d.ellipse((770, 900, 890, 1020), fill="#ffffff")
        d.polygon([(830, 922), (872, 958), (788, 958)], fill="#e2572a")
        d.rectangle((802, 956, 858, 996), fill="#e2572a")
        d.ellipse((540, 710, 700, 870), fill=verde)
        d.rounded_rectangle((574, 758, 632, 812), 8, fill="#ffffff")
        d.polygon([(638, 772), (660, 772), (672, 792), (672, 812), (638, 812)], fill="#ffffff")
        for x in (596, 652):
            d.ellipse((x - 13, 800, x + 13, 826), fill="#ffffff", outline=verde, width=6)
        ficha(0, 1120, W, H + 60, crema, 70)
        dice(60, 1262, "Tu caja va en camino", 80)
        for k, (n, q, ya) in enumerate((("Cosechada", "hoy, 7:10", True), ("En camino", "a 3 calles", True), ("En tu puerta", "18:40", False))):
            y = 1440 + k * 196
            if k < 2:
                d.line((112, y, 112, y + 196), fill=verde if k == 0 else linea, width=12)
            d.ellipse((74, y - 38, 150, y + 38), fill=verde if ya else crema, outline=verde if ya else "#b7bfb2", width=10)
            if ya:
                d.line((94, y + 2, 108, y + 16, 132, y - 14), fill="#ffffff", width=9)
            dice(206, y, n, 60, tinta if ya else gris)
            dice(W - 60, y, q, 54, gris, "rm")
        boton(1990, "Avísame al llegar")
    d.rounded_rectangle((W / 2 - 150, 44, W / 2 + 150, 124), 40, fill="#0c0d10")
    return im.resize((ancho, round(H * ancho / W)), Image.LANCZOS) if ancho != W else im


def logo_surquito(ancho: int = 1500) -> Image.Image:
    im = Image.new("RGBA", (ancho, round(ancho * .30)), (0, 0, 0, 0))
    d, f = ImageDraw.Draw(im), ImageFont.truetype(str(LETRAS / "Figtree-Bold.ttf"), round(ancho * .19))
    brote(d, ancho * .11, im.height * .52, ancho * .17, "#1f6b3f")
    d.text((ancho * .23, im.height * .46), "surquito", font=f, fill="#1f6b3f", anchor="lm")
    return im.crop(im.getchannel("A").getbbox())


PIEZAS = {"botella": botella, "hielo": hielo, "caja": caja_de_verduras, "app": pantalla}
