"""plano.py — las cuentas del mapa: el plano, la cámara y las formas.

El plano es Mercator medido en grados de longitud (`proyeccion.mercator`), con la y hacia el norte. Un mapa Mercator agranda lo
que está lejos del ecuador: por eso una comparación mueve la forma por la esfera (`movida`) y no por el plano.

La cámara es `(x, y, s, t)`: el punto del plano que queda en el centro del cuadro, los píxeles por grado y cuánto se
inclina, en radianes. `proyecta` da el píxel de un punto y es la misma cuenta que `proyecta` de `plantilla/src/mapa.ts`:
un test compara las dos.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: hacer.py importa este
from proyeccion import mercator  # noqa: E402

# A cuántos píxeles está el ojo del mapa: con menos, la inclinación deforma más.
OJO = 1900.0
RADIO = 6371.0088
Punto = tuple[float, float]
Camara = tuple[float, float, float, float]


def punto(lon: float, lat: float, cerca: float | None = None) -> Punto:
    """Un lugar en el plano; con `cerca`, contado por el lado que quede junto a esa x: cruzar los 180 grados no es un salto."""
    x = float(lon)
    if cerca is not None:
        x += 360 * round((cerca - x) / 360)
    return x, mercator(float(lat))


def latitud(y: float) -> float:
    return math.degrees(2 * math.atan(math.exp(math.radians(y))) - math.pi / 2)


def proyecta(cam: Camara, ancho: int, alto: int, p: Punto) -> Punto:
    x, y, s, t = cam
    dx, dy = (p[0] - x) * s, (y - p[1]) * s
    w = OJO / max(OJO * 0.2, OJO - dy * math.sin(t))
    return ancho / 2 + dx * w, alto / 2 + dy * math.cos(t) * w


def recuadro(ps: list[Punto]) -> tuple[float, float, float, float]:
    xs, ys = [p[0] for p in ps], [p[1] for p in ps]
    return min(xs), min(ys), max(xs), max(ys)


def encuadra(ps: list[Punto], caja: tuple[float, float, float, float], ancho: int, alto: int, t: float = 0.0,
             tope: float = 80.0, suelo: float = 4.2, baja: float | None = None) -> Camara:
    """La cámara que deja esos puntos dentro de `caja` (x, y, ancho y alto, en píxeles), sin acercarse más de `tope` ni
    alejarse más de `suelo` píxeles por grado. Lo que no llena el alto queda en medio o, con `baja`, a esa parte de lo que sobra
    (1, abajo del todo). Con el mapa inclinado el tamaño depende de dónde cae: se ajusta por vueltas."""
    x0, y0, x1, y1 = recuadro(ps)
    if len(ps) > 60:
        ps = [p for p in ps if p[0] in (x0, x1) or p[1] in (y0, y1)] + ps[::max(1, len(ps) // 60)]
    cx, cy, cw, ch = caja
    s = min(tope, max(suelo, min(cw / max(x1 - x0, 1e-6), ch / max(y1 - y0, 1e-6))))
    x, y = (x0 + x1) / 2, (y0 + y1) / 2
    for _ in range(24):
        a0, b0, a1, b1 = recuadro([proyecta((x, y, s, t), ancho, alto, p) for p in ps])
        s = min(tope, max(suelo, s * min(1.5, cw / max(a1 - a0, 1), ch / max(b1 - b0, 1))))
        x += ((a0 + a1) / 2 - cx - cw / 2) / s * 0.8
        medio = cy + ch / 2 if baja is None else cy + (b1 - b0) / 2 + max(0.0, ch - b1 + b0) * baja
        y -= ((b0 + b1) / 2 - medio) / s * 0.8
    return x, y, s, t


def vuelo(a: Camara, b: Camara, ancho: int):
    """El camino de una cámara a otra: `(cuánto cuesta, k → cámara)`. Se aleja lo justo para que se vea por dónde pasa y
    vuelve a acercarse (van Wijk y Nuij, «Smooth and efficient zooming and panning», 2003)."""
    b = (b[0] + 360 * round((a[0] - b[0]) / 360), *b[1:])
    r = 1.3
    w0, w1 = ancho / a[2], ancho / b[2]
    dx, dy = b[0] - a[0], b[1] - a[1]
    u1 = math.hypot(dx, dy)
    if u1 < max(w0, w1) * 1e-3:
        largo = abs(math.log(w1 / w0)) / r
        return largo, lambda k: (a[0] + dx * k, a[1] + dy * k, a[2] * (b[2] / a[2]) ** k, a[3] + (b[3] - a[3]) * k)
    b0 = (w1 * w1 - w0 * w0 + r ** 4 * u1 * u1) / (2 * w0 * r * r * u1)
    b1 = (w1 * w1 - w0 * w0 - r ** 4 * u1 * u1) / (2 * w1 * r * r * u1)
    r0, r1 = (math.log(math.sqrt(q * q + 1) - q) for q in (b0, b1))
    largo = (r1 - r0) / r

    def en(k: float) -> Camara:
        s = r * k * largo
        u = w0 / (r * r) * (math.cosh(r0) * math.tanh(s + r0) - math.sinh(r0)) / u1
        w = w0 * math.cosh(r0) / math.cosh(s + r0)
        return a[0] + dx * u, a[1] + dy * u, ancho / w, a[3] + (b[3] - a[3]) * k
    return largo, en


def arco(a: Punto, b: Punto, alza: float = 1 / 6, lado: int = 0, n: int = 32) -> list[Punto]:
    """Un tramo entre dos lugares, levantado `alza` de su largo. Pasa por los dos exactos. `lado`: 1 o −1; 0, hacia arriba."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    lado = lado or (1 if dx >= 0 else -1)
    mx, my = (a[0] + b[0]) / 2 - dy * lado * alza * 2, (a[1] + b[1]) / 2 + dx * lado * alza * 2
    fuera = []
    for i in range(n + 1):
        k = i / n
        fuera.append(((1 - k) ** 2 * a[0] + 2 * k * (1 - k) * mx + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * my + k * k * b[1]))
    return fuera


def suave(ps: list[Punto], n: int = 16) -> list[Punto]:
    """Una curva que pasa por cada punto (Catmull-Rom): una costa bordeada no hace esquinas."""
    if len(ps) < 3:
        return list(ps)
    q = [(2 * ps[0][0] - ps[1][0], 2 * ps[0][1] - ps[1][1]), *ps, (2 * ps[-1][0] - ps[-2][0], 2 * ps[-1][1] - ps[-2][1])]
    fuera = [ps[0]]
    for i in range(1, len(q) - 2):
        p0, p1, p2, p3 = q[i - 1:i + 3]
        for j in range(1, n + 1):
            k = j / n
            fuera.append(tuple(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * k + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * k * k
                                      + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * k ** 3) for c in (0, 1)))
        fuera[-1] = p2
    return fuera


def largos(ps: list[Punto]) -> list[float]:
    """Lo recorrido hasta cada punto de una línea."""
    fuera = [0.0]
    for a, b in zip(ps, ps[1:]):
        fuera.append(fuera[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    return fuera


def reparte(ps: list[Punto], n: int) -> list[Punto]:
    """La misma línea con `n` puntos a distancias iguales: así dos líneas de un frente se corresponden punto a punto."""
    ls = largos(ps)
    fuera, j = [], 0
    for i in range(n):
        meta = ls[-1] * i / (n - 1)
        while j < len(ls) - 2 and ls[j + 1] < meta:
            j += 1
        k = (meta - ls[j]) / max(ls[j + 1] - ls[j], 1e-12)
        fuera.append((ps[j][0] + (ps[j + 1][0] - ps[j][0]) * k, ps[j][1] + (ps[j + 1][1] - ps[j][1]) * k))
    return fuera


def kilometros(a: Punto, b: Punto) -> float:
    """La distancia entre dos (lon, lat), por la esfera."""
    f0, f1 = math.radians(a[1]), math.radians(b[1])
    h = math.sin((f1 - f0) / 2) ** 2 + math.cos(f0) * math.cos(f1) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    return 2 * RADIO * math.asin(min(1.0, math.sqrt(h)))


def area(anillo: list[Punto]) -> float:
    """Los kilómetros cuadrados de un anillo de (lon, lat), sin signo."""
    suma = 0.0
    for (x0, y0), (x1, y1) in zip(anillo, anillo[1:] + anillo[:1]):
        dx = (x1 - x0 + 180) % 360 - 180
        suma += math.radians(dx) * (2 + math.sin(math.radians(y0)) + math.sin(math.radians(y1)))
    return abs(suma) * RADIO * RADIO / 2


def centro(anillos: list[list[Punto]]) -> Punto:
    """El centro de unos anillos de (lon, lat), por la esfera: el promedio de sus puntos pesado por el largo de cada lado."""
    x = y = z = 0.0
    for r in anillos:
        for a, b in zip(r, r[1:] + r[:1]):
            lo, la = math.radians((a[0] + ((b[0] - a[0] + 180) % 360 - 180) / 2)), math.radians((a[1] + b[1]) / 2)
            w = kilometros(a, b)
            x, y, z = x + w * math.cos(la) * math.cos(lo), y + w * math.cos(la) * math.sin(lo), z + w * math.sin(la)
    return math.degrees(math.atan2(y, x)), math.degrees(math.atan2(z, math.hypot(x, y)))


def movida(anillo: list[Punto], de: Punto, a: Punto) -> list[Punto]:
    """Un anillo de (lon, lat) llevado de un centro a otro con su tamaño de verdad: cada punto queda a los mismos kilómetros
    y hacia el mismo rumbo."""
    fuera = []
    f0, f1 = math.radians(de[1]), math.radians(a[1])
    for lon, lat in anillo:
        l, f = math.radians(lon - de[0]), math.radians(lat)
        d = kilometros((lon, lat), de) / RADIO
        rumbo = math.atan2(math.sin(l) * math.cos(f), math.cos(f0) * math.sin(f) - math.sin(f0) * math.cos(f) * math.cos(l))
        lat2 = math.asin(max(-1.0, min(1.0, math.sin(f1) * math.cos(d) + math.cos(f1) * math.sin(d) * math.cos(rumbo))))
        lon2 = math.atan2(math.sin(rumbo) * math.sin(d) * math.cos(f1), math.cos(d) - math.sin(f1) * math.sin(lat2))
        fuera.append((a[0] + math.degrees(lon2), math.degrees(lat2)))
    return fuera


class Rejilla:
    """Una forma del plano en celdas: para saber cuánto cambia de una fecha a otra, a qué distancia y dónde cabe su nombre."""

    def __init__(self, caja: tuple[float, float, float, float], n: int = 150):
        self.x0, self.y0, x1, y1 = caja
        self.paso = max(x1 - self.x0, y1 - self.y0, 1e-6) / n
        self.w, self.h = int((x1 - self.x0) / self.paso) + 2, int((y1 - self.y0) / self.paso) + 2

    def celdas(self, anillos: list[list[Punto]]) -> set[int]:
        """Las celdas de adentro, con los huecos fuera (par e impar)."""
        cruces: dict[int, list[float]] = {}
        for r in anillos:
            for (xa, ya), (xb, yb) in zip(r, r[1:] + r[:1]):
                if ya == yb:
                    continue
                if ya > yb:
                    xa, ya, xb, yb = xb, yb, xa, ya
                for j in range(max(0, math.ceil((ya - self.y0) / self.paso - 0.5)), min(self.h - 1, math.ceil((yb - self.y0) / self.paso - 0.5) - 1) + 1):
                    y = self.y0 + (j + 0.5) * self.paso
                    cruces.setdefault(j, []).append(xa + (xb - xa) * (y - ya) / (yb - ya))
        fuera = set()
        for j, xs in cruces.items():
            xs.sort()
            for a, b in zip(xs[::2], xs[1::2]):
                i0, i1 = math.ceil((a - self.x0) / self.paso - 0.5), math.ceil((b - self.x0) / self.paso - 0.5)
                fuera.update(j * self.w + i for i in range(max(0, i0), min(self.w, i1)))
        return fuera

    def de(self, p: Punto) -> int:
        i = min(self.w - 1, max(0, int((p[0] - self.x0) / self.paso)))
        return min(self.h - 1, max(0, int((p[1] - self.y0) / self.paso))) * self.w + i

    def sitio(self, c: int) -> Punto:
        return self.x0 + (c % self.w + 0.5) * self.paso, self.y0 + (c // self.w + 0.5) * self.paso

    def lejos(self, desde: set[int]) -> list[float]:
        """La distancia de cada celda a la más cercana de `desde`, en grados del plano (de sobra: hasta un 8 % de más)."""
        w, h, inf = self.w, self.h, 1e9
        d = [inf] * (w * h)
        for c in desde:
            d[c] = 0.0
        r2 = math.sqrt(2)
        for filas, cols, ds in ((range(h), range(w), (-1, -w, -w - 1, -w + 1)), (range(h - 1, -1, -1), range(w - 1, -1, -1), (1, w, w + 1, w - 1))):
            for j in filas:
                for i in cols:
                    c = j * w + i
                    v = d[c]
                    if v == 0:
                        continue
                    for q in ds:
                        n = c + q
                        # Los vecinos de la otra punta de la fila no son vecinos.
                        if 0 <= n < w * h and abs(n % w - i) <= 1:
                            u = d[n] + (1 if abs(q) in (1, w) else r2)
                            if u < v:
                                v = u
                    d[c] = v
        return [v * self.paso for v in d]
