"""mapa.py — los países de la forma `mapa`, del mapa del mundo de video-base (`assets/mapa/LEEME.md`: Natural Earth, dominio
público), con sus contornos ya puestos en el plano.

La proyección es Equal Earth, que conserva las áreas: en un mapa por valor, inflar el norte engaña. El corte cae en el
Pacífico, para que Rusia salga entera. Sin la Antártida, que en un mapa así solo quita sitio.
"""
import gzip
import json
import math
from functools import cache
from pathlib import Path

MUNDO = Path(__file__).resolve().parent.parent.parent / "video-base" / "assets" / "mapa" / "mundo.json.gz"
ANCHO = 2000
CENTRO = 11  # la longitud del centro: el corte queda en 169° oeste
NORTE = 83.7  # lo más al norte que hay tierra
# Lo que un trazo se puede apartar del suyo, en grados: un tercio de píxel con el mundo entero.
FINO = 0.06
A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796
RAIZ3 = math.sqrt(3)


def _equal_earth(lon: float, lat: float) -> tuple[float, float]:
    t = math.asin(RAIZ3 / 2 * math.sin(math.radians(lat)))
    t2 = t * t
    t6 = t2 ** 3
    x = 2 * RAIZ3 * math.radians(lon) * math.cos(t) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1))
    return x, t * (A4 * t6 * t2 + A3 * t6 + A2 * t2 + A1)


ESCALA = ANCHO / (2 * _equal_earth(180, 0)[0])
ARRIBA = _equal_earth(0, NORTE)[1]


def plano(lon: float, lat: float) -> tuple[float, float]:
    """Un punto en el plano, con la longitud ya contada desde el centro."""
    x, y = _equal_earth(lon, lat)
    return ANCHO / 2 + x * ESCALA, (ARRIBA - y) * ESCALA


def _simple(ps: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """El trazo sin los puntos que no se notan (Douglas-Peucker). Se hace en cada trazo entero, antes de unirlos: así dos
    vecinos pierden los mismos y su frontera no se abre."""
    deja, pila = {0, len(ps) - 1}, [(0, len(ps) - 1)]
    while pila:
        i, j = pila.pop()
        (ax, ay), (bx, by) = ps[i], ps[j]
        dx, dy = bx - ax, by - ay
        largo2, peor, lejos = dx * dx + dy * dy, 0.0, -1
        for k in range(i + 1, j):
            px, py = ps[k][0] - ax, ps[k][1] - ay
            u = min(1.0, max(0.0, (px * dx + py * dy) / largo2)) if largo2 else 0.0
            d = (px - u * dx) ** 2 + (py - u * dy) ** 2
            if d > peor:
                peor, lejos = d, k
        if peor > FINO * FINO:
            deja.add(lejos)
            pila += [(i, lejos), (lejos, j)]
    return [ps[k] for k in sorted(deja)]


def _anillo(indices: list[int], arcos: list) -> list[tuple[float, float]]:
    """Un anillo en el plano. La longitud se cuenta seguida: el que cruza el corte no vuelve al otro lado del mapa."""
    grados: list[tuple[float, float]] = []
    for i in indices:
        a = arcos[i] if i >= 0 else arcos[~i][::-1]
        grados += a[1:] if grados else a
    lon = (grados[0][0] - CENTRO + 180) % 360 - 180
    seguidos, antes = [], grados[0][0]
    for x, y in grados:
        lon += (x - antes + 180) % 360 - 180
        antes = x
        seguidos.append((lon, y))
    return [plano(*p) for p in seguidos]


def _area(r: list) -> float:
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1])) / 2


def _trazo(r: list) -> str:
    ps = [f"{x:.1f},{y:.1f}".replace(".0", "") for x, y in r]
    ps = [p for i, p in enumerate(ps) if p != ps[i - 1]]
    return f"M{'L'.join(ps)}Z" if len(ps) > 2 else ""


@cache
def paises() -> dict:
    """{código: {d, c, b}}: el contorno, el centro y el recuadro de su trozo más grande (Francia se encuadra en Europa y no en
    la Guayana). El que no llega a verse (Malta) va sin `d`, con su sitio. Los que no tienen código llevan una clave que
    ninguna fila puede tener: se dibujan como tierra sin dato."""
    doc = json.loads(gzip.decompress(MUNDO.read_bytes()))
    arcos = []
    for a in doc["arcos"]:
        x, y, ps = 0, 0, []
        for dx, dy in zip(a[::2], a[1::2]):
            x, y = x + dx, y + dy
            ps.append((x / doc["q"], y / doc["q"]))
        arcos.append(_simple(ps))
    fuera = {}
    for n, p in enumerate(doc["paises"]):
        if p["iso"] == "AQ":
            continue
        trozos = [[_anillo(r, arcos) for r in pol] for pol in p["poligonos"]]
        grande = max((t[0] for t in trozos), key=lambda r: abs(_area(r)))
        xs, ys = [x for x, _ in grande], [y for _, y in grande]
        b = [min(xs), min(ys), max(xs), max(ys)]
        a = _area(grande)
        c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
        if abs(a) > 0.5:
            pares = [(u, v, u[0] * v[1] - v[0] * u[1]) for u, v in zip(grande, grande[1:] + grande[:1])]
            c = [sum((u[k] + v[k]) * z for u, v, z in pares) / (6 * a) for k in (0, 1)]
        if max(b[2] - b[0], b[3] - b[1]) < 4:
            fuera[p["iso"] or f"_{n}"] = {"c": _r(c), "b": _r([c[0] - 20, c[1] - 20, c[0] + 20, c[1] + 20])}
            continue
        d = "".join(_trazo(r) for t in trozos if abs(_area(t[0])) > 0.4 for r in t)
        fuera[p["iso"] or f"_{n}"] = {"d": d, "c": _r(c), "b": _r(b)}
    return fuera


def _r(v: list[float]) -> list[float]:
    return [round(x, 1) for x in v]
