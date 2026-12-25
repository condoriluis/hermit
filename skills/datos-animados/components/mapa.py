"""mapa.py — los países de la forma `mapa`, del mapa del mundo de video-base (`assets/mapa/LEEME.md`: Natural Earth, dominio
público), con sus contornos ya puestos en el plano.

La proyección es Equal Earth, que conserva las áreas: en un mapa por valor, inflar el norte engaña. El corte cae en el
Pacífico, para que Rusia salga entera. Sin la Antártida, que en un mapa así solo quita sitio.
"""
import math
import sys
from functools import cache
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
import mundo  # noqa: E402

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
    """El trazo sin los puntos que no se notan (Douglas-Peucker)."""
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


def _nudos(anillos: list[list]) -> set:
    """Los puntos donde se juntan más de dos trazos. Entre dos nudos, una frontera es la misma para los dos países."""
    vecinos: dict = {}
    for r in anillos:
        for a, b in zip(r, r[1:]):
            if a == b:
                continue
            vecinos.setdefault(a, set()).add(b)
            vecinos.setdefault(b, set()).add(a)
    return {p for p, v in vecinos.items() if len(v) != 2}


def _anillo(r: list, nudos: set) -> list[tuple[float, float]]:
    """Un anillo en el plano. Se simplifica de nudo a nudo y siempre en el mismo sentido: dos vecinos pierden los mismos
    puntos y su frontera no se abre. La longitud va seguida: el que cruza el corte no vuelve al otro lado del mapa."""
    r = [p for i, p in enumerate(r) if p != r[i - 1]]  # también quita el último, que repite al primero
    cortes = [i for i, p in enumerate(r) if p in nudos] or [r.index(min(r))]
    r = r[cortes[0]:] + r[:cortes[0]] + [r[cortes[0]]]
    cortes = [i - cortes[0] for i in cortes] + [len(r) - 1]
    fino = [r[0]]
    for i, j in zip(cortes, cortes[1:]):
        t = r[i:j + 1]
        # Una isla o un enclave no tiene nudos: se parte también en su punto más lejano, que es el mismo para los dos.
        lejos = max(range(len(t)), key=lambda k: ((t[k][0] - t[0][0]) ** 2 + (t[k][1] - t[0][1]) ** 2, t[k])) if t[0] == t[-1] else 0
        for q in ([t[:lejos + 1], t[lejos:]] if lejos else [t]):
            fino += _simple(q)[1:] if q[0] <= q[-1] else _simple(q[::-1])[::-1][1:]
    fino = mundo.seguido(fino)
    corre = (fino[0][0] - CENTRO + 180) % 360 - 180 - fino[0][0]
    return [plano(x + corre, y) for x, y in fino]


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
    todos = mundo.paises()
    nudos = _nudos([r for p in todos for pol in p.poligonos for r in pol])
    fuera = {}
    for n, p in enumerate(todos):
        if p.iso == "AQ":
            continue
        trozos = [[_anillo(r, nudos) for r in pol] for pol in p.poligonos]
        grande = max((t[0] for t in trozos), key=lambda r: abs(_area(r)))
        xs, ys = [x for x, _ in grande], [y for _, y in grande]
        b = [min(xs), min(ys), max(xs), max(ys)]
        a = _area(grande)
        c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
        if abs(a) > 0.5:
            pares = [(u, v, u[0] * v[1] - v[0] * u[1]) for u, v in zip(grande, grande[1:] + grande[:1])]
            c = [sum((u[k] + v[k]) * z for u, v, z in pares) / (6 * a) for k in (0, 1)]
        if max(b[2] - b[0], b[3] - b[1]) < 4:
            fuera[p.iso or f"_{n}"] = {"c": _r(c), "b": _r([c[0] - 20, c[1] - 20, c[0] + 20, c[1] + 20])}
            continue
        d = "".join(_trazo(r) for t in trozos if abs(_area(t[0])) > 0.4 for r in t)
        fuera[p.iso or f"_{n}"] = {"d": d, "c": _r(c), "b": _r(b)}
    return fuera


def _r(v: list[float]) -> list[float]:
    return [round(x, 1) for x in v]
