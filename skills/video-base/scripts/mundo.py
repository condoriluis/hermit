"""mundo.py — el mapa del mundo de `../assets/mapa/` (su LEEME.md dice de dónde sale), en grados y listo para dibujar.

    for p in paises():  p.iso, p.es, p.en, p.poligonos    cada polígono: el anillo de afuera y sus huecos, de (lon, lat)
    pais_de(lon, lat, cerca)                              el país de un lugar, o None en el mar
    seguido(anillo)                                       un anillo que cruza los 180 grados, contado sin el salto
"""
import gzip
import json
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


@lru_cache(maxsize=1)
def paises() -> list[Pais]:
    d = json.loads(gzip.decompress(DATOS.read_bytes()))
    q = d["q"]
    arcos = []
    for a in d["arcos"]:
        x, y = a[0], a[1]
        puntos = [(x / q, y / q)]
        for i in range(2, len(a), 2):
            x, y = x + a[i], y + a[i + 1]
            puntos.append((x / q, y / q))
        arcos.append(puntos)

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


@lru_cache(maxsize=1)
def _cajas() -> list[tuple[Pais, list[tuple[float, float, float, float, list[list[Punto]]]]]]:
    """Cada polígono con el rectángulo que lo encierra: fuera de él no hay que recorrer sus miles de puntos."""
    def caja(p: list[list[Punto]]) -> tuple:
        xs, ys = zip(*p[0])
        return min(xs), min(ys), max(xs), max(ys), p
    return [(pais, [caja(p) for p in pais.poligonos]) for pais in paises()]


def pais_de(lon: float, lat: float, cerca: float = 0.0) -> Pais | None:
    """El país de un lugar, o None en el mar. A esta escala una ciudad de la costa puede caer en el agua: con `cerca`, el
    primer país que haya a menos de esos grados."""
    for pais, poligonos in _cajas():
        if any(x0 <= lon <= x1 and y0 <= lat <= y1 and dentro(lon, lat, p[0]) and not any(dentro(lon, lat, h) for h in p[1:]) for x0, y0, x1, y1, p in poligonos):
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
