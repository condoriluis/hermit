"""mundo.py — el mapa del mundo de `../assets/mapa/` (su LEEME.md dice de dónde sale), en grados y listo para dibujar.

    for p in paises():  p.iso, p.es, p.en, p.poligonos    cada polígono: el anillo de afuera y sus huecos, de (lon, lat)
    pais_de(lon, lat, cerca)                              el país de un lugar, o None en el mar
    seguido(anillo)                                       un anillo que cruza los 180 grados, contado sin el salto
    trazos()                                              las costas y las fronteras, cada línea una sola vez
    mercator(lat)                                         la altura de una latitud en un mapa Mercator, en grados
    adelgaza(puntos, fino)                                un trazo sin los puntos que no se notan
"""
import gzip
import json
import math
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

DATOS = Path(__file__).resolve().parent.parent / "assets" / "mapa" / "mundo.json.gz"
Punto = tuple[float, float]


class Pais(NamedTuple):
    iso: str | None
    es: str
    en: str
    poligonos: list[list[list[Punto]]]


def desenrolla(a: list[int], q: int) -> list[Punto]:
    """Un trazo guardado como su primer punto y cuánto se mueve cada uno de los siguientes, en grados."""
    x, y = a[0], a[1]
    puntos = [(x / q, y / q)]
    for i in range(2, len(a), 2):
        x, y = x + a[i], y + a[i + 1]
        puntos.append((x / q, y / q))
    return puntos


@lru_cache(maxsize=1)
def _leido() -> tuple[dict, list[list[Punto]]]:
    d = json.loads(gzip.decompress(DATOS.read_bytes()))
    return d, [desenrolla(a, d["q"]) for a in d["arcos"]]


@lru_cache(maxsize=1)
def paises() -> list[Pais]:
    d, arcos = _leido()

    def anillo(indices: list[int]) -> list[Punto]:
        fuera = []
        for i in indices:
            tramo = arcos[i] if i >= 0 else arcos[~i][::-1]
            fuera += tramo[1:] if fuera else tramo
        return fuera

    return [Pais(p["iso"], p["es"], p["en"], [[anillo(r) for r in poligono] for poligono in p["poligonos"]]) for p in d["paises"]]


def dentro(lon: float, lat: float, anillo: list[Punto]) -> bool:
    si = False
    for (x0, y0), (x1, y1) in zip(anillo, anillo[1:] + anillo[:1]):
        if (y0 > lat) != (y1 > lat) and lon < (x1 - x0) * (lat - y0) / (y1 - y0) + x0:
            si = not si
    return si


def pais_de(lon: float, lat: float, cerca: float = 0.0) -> Pais | None:
    """El país de un lugar, o None en el mar. A esta escala una ciudad de la costa puede caer en el agua: con `cerca`, el
    primer país que haya a menos de esos grados."""
    for pais in paises():
        if any(dentro(lon, lat, p[0]) and not any(dentro(lon, lat, h) for h in p[1:]) for p in pais.poligonos):
            return pais
    for k in range(1, 5):
        for x, y in ((0, 1), (1, 0), (0, -1), (-1, 0), (0.7, 0.7), (0.7, -0.7), (-0.7, -0.7), (-0.7, 0.7)) if cerca else ():
            if pais := pais_de(lon + x * cerca * k / 4, lat + y * cerca * k / 4):
                return pais
    return None


def seguido(anillo: list[Punto]) -> list[Punto]:
    """Un anillo que cruza los 180 grados, sin el salto: si no, su trazo cruza el mapa entero con una raya. El que da la
    vuelta al polo (la Antártida) se queda como está."""
    fuera, suma = [anillo[0]], 0
    for (x0, _), (x1, y1) in zip(anillo, anillo[1:]):
        suma += 360 if x1 - x0 < -180 else -360 if x1 - x0 > 180 else 0
        fuera.append((x1 + suma, y1))
    return fuera if suma == 0 else anillo


@lru_cache(maxsize=1)
def trazos() -> tuple[list[list[Punto]], list[list[Punto]]]:
    """(las costas, las fronteras): cada línea una sola vez, que es como se dibujan. Una frontera es la que comparten dos
    países; la de un solo país es su costa."""
    d, arcos = _leido()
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
