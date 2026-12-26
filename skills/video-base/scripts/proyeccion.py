"""proyeccion.py — lo que pide un mapa por el que viaja una cámara, sobre los datos de `mundo.py`.

    trazos()                   las costas y las fronteras, cada línea una sola vez
    mercator(lat)              la altura de una latitud en un mapa Mercator, en grados
    adelgaza(puntos, fino)     un trazo sin los puntos que no se notan
    desenrolla(trazo, q)       un trazo guardado por diferencias, en grados
"""
import gzip
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan otros
from mundo import DATOS, Punto  # noqa: E402


def desenrolla(a: list[int], q: int) -> list[Punto]:
    """Un trazo guardado como su primer punto y cuánto se mueve cada uno de los siguientes, en grados."""
    x, y = a[0], a[1]
    puntos = [(x / q, y / q)]
    for i in range(2, len(a), 2):
        x, y = x + a[i], y + a[i + 1]
        puntos.append((x / q, y / q))
    return puntos


@lru_cache(maxsize=1)
def trazos() -> tuple[list[list[Punto]], list[list[Punto]]]:
    """(las costas, las fronteras): cada línea una sola vez, que es como se dibujan. Una frontera es la que comparten dos
    países; la de un solo país es su costa."""
    d = json.loads(gzip.decompress(DATOS.read_bytes()))
    arcos = [desenrolla(a, d["q"]) for a in d["arcos"]]
    veces = [0] * len(arcos)
    for p in d["paises"]:
        for poligono in p["poligonos"]:
            for anillo in poligono:
                for i in anillo:
                    veces[i if i >= 0 else ~i] += 1
    return [a for a, n in zip(arcos, veces) if n == 1], [a for a, n in zip(arcos, veces) if n > 1]


def mercator(lat: float, tope: float = 84.0) -> float:
    """La altura de una latitud en un mapa Mercator, en grados de longitud del ecuador; pasado el `tope`, la del tope."""
    lat = max(-tope, min(tope, lat))
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


def adelgaza(ps: list[Punto], fino: float) -> list[Punto]:
    """El trazo sin los puntos que se apartan de él menos de `fino` (Douglas-Peucker). Sus dos puntas se quedan."""
    if len(ps) < 3:
        return list(ps)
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
        if peor > fino * fino:
            deja.add(lejos)
            pila += [(i, lejos), (lejos, j)]
    return [ps[k] for k in sorted(deja)]
