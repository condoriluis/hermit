"""mapa.py — el mapa de una historia: las costas y las fronteras de verdad (Natural Earth, dominio público), encuadradas
en sus lugares y ya en píxeles.

    m = Mapa(lugares, ancho, alto, caja)      caja: (x, y, w, h), donde tienen que caer los lugares
    m.tierra, m.paises                        los `d` de sus <path>
    m.punto(lon, lat)                         dónde cae un lugar

La proyección es Mercator, recortada a los 84 grados. El encuadre se cierra hasta `ABRE` grados de ancho: más cerca, las
costas a 1:50 000 000 ya se ven a pedazos. Si la ruta cruza el Pacífico, el mapa se centra ahí.
"""
import gzip
import json
import math
from functools import lru_cache
from pathlib import Path

DATOS = Path(__file__).resolve().parent.parent / "assets" / "mapa" / "mundo.json.gz"
ABRE = 14.0
TOPE = 84.0


@lru_cache(maxsize=1)
def mundo() -> list[tuple[str, list[list[list[tuple[float, float]]]]]]:
    """Cada país con sus polígonos (un anillo de afuera y sus huecos), en grados."""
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

    def anillo(indices):
        fuera = []
        for i in indices:
            tramo = arcos[i] if i >= 0 else arcos[~i][::-1]
            fuera += tramo[1:] if fuera else tramo
        return fuera

    return [(nombre, [[anillo(r) for r in poligono] for poligono in polis]) for nombre, polis in d["paises"]]


def dentro(lon: float, lat: float, anillo: list[tuple[float, float]]) -> bool:
    si = False
    for (x0, y0), (x1, y1) in zip(anillo, anillo[1:] + anillo[:1]):
        if (y0 > lat) != (y1 > lat) and lon < (x1 - x0) * (lat - y0) / (y1 - y0) + x0:
            si = not si
    return si


def pais_de(lon: float, lat: float) -> str | None:
    """El país de un lugar, o None en el mar (o en una costa que a esta escala no llega)."""
    for nombre, polis in mundo():
        if any(dentro(lon, lat, p[0]) and not any(dentro(lon, lat, h) for h in p[1:]) for p in polis):
            return nombre
    return None


def _y(lat: float) -> float:
    lat = max(-TOPE, min(TOPE, lat))
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


class Mapa:
    def __init__(self, lugares: list[dict], ancho: int, alto: int, caja: tuple[float, float, float, float]):
        self.ancho, self.alto = ancho, alto
        lons = [float(p["lon"]) for p in lugares]
        # Por el lado corto: si van más de media vuelta aparte, los del oeste se cuentan pasados los 180 grados.
        self.gira = max(lons) - min(lons) > 180
        xs = [self._lon(x) for x in lons]
        ys = [_y(float(p["lat"])) for p in lugares]
        x, y, w, h = caja
        self.escala = min(w / max(max(xs) - min(xs), ABRE * w / ancho), h / max(max(ys) - min(ys), ABRE * h / ancho))
        self.cx, self.cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        self.px, self.py = x + w / 2, y + h / 2
        paises = {pais_de(float(p["lon"]), float(p["lat"])) for p in lugares} - {None}
        tierra, resaltados = [], []
        for nombre, polis in mundo():
            for poligono in polis:
                trazos = [t for anillo in poligono for t in self._trazos(anillo)]
                if trazos:
                    (resaltados if nombre in paises else tierra).append("".join(trazos))
        self.tierra, self.paises = "".join(tierra), "".join(resaltados)

    def _lon(self, lon: float) -> float:
        return lon + 360 if self.gira and lon < 0 else lon

    def punto(self, lon: float, lat: float) -> tuple[float, float]:
        return (self.px + (self._lon(lon) - self.cx) * self.escala, self.py - (_y(lat) - self.cy) * self.escala)

    def _trazos(self, anillo: list[tuple[float, float]]) -> list[str]:
        """El anillo en píxeles, si toca el cuadro (con su margen, que la cámara se mueve): los puntos a menos de 1,5 px
        del anterior sobran."""
        margen = self.ancho * 0.15
        fuera = []
        # Un anillo que cruza los 180 grados se cuenta seguido; si no, cruzaría el mapa entero con una raya.
        seguido, suma = [anillo[0]], 0
        for (x0, _), (x1, y1) in zip(anillo, anillo[1:]):
            suma += 360 if x1 - x0 < -180 else -360 if x1 - x0 > 180 else 0
            seguido.append((x1 + suma, y1))
        anillo = seguido if suma == 0 else anillo
        # La vuelta entera a cada lado: el mundo sigue al pasar los 180 grados.
        lados = [[(self.px + (x + v - self.cx) * self.escala, self.py - (_y(y) - self.cy) * self.escala) for x, y in anillo]
                 for v in (-360, 0, 360)]
        for puntos in lados:
            xs, ys = [p[0] for p in puntos], [p[1] for p in puntos]
            if max(xs) < -margen or min(xs) > self.ancho + margen or max(ys) < -margen or min(ys) > self.alto + margen:
                continue
            simples = [puntos[0]]
            for p in puntos[1:]:
                if abs(p[0] - simples[-1][0]) + abs(p[1] - simples[-1][1]) >= 1.5:
                    simples.append(p)
            if len(simples) > 2:
                fuera.append("M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in simples) + "Z")
        return fuera


def curva(a: tuple[float, float], b: tuple[float, float]) -> str:
    """El tramo de una ruta entre dos lugares: un arco que se levanta un sexto de su largo."""
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    dx, dy = b[0] - a[0], b[1] - a[1]
    lado = 1 if dx >= 0 else -1
    return f"M{a[0]:.0f} {a[1]:.0f}Q{mx + dy * lado / 6:.0f} {my - dx * lado / 6:.0f} {b[0]:.0f} {b[1]:.0f}"
