"""mapas.py — los sitios de un caso, ya en píxeles: el mapa de un país (las costas y fronteras de `mundo.py`), el de unas calles y la
planta de un lugar. Los dos últimos salen de los datos del proyecto: son un croquis, no se descarga ningún plano.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa el director
from mundo import paises, seguido  # noqa: E402

Punto = tuple[float, float]
Zona = tuple[float, float, float, float]
# Hasta cuántos grados de ancho se cierra: más cerca, las costas a 1:50 000 000 se ven a pedazos.
ABRE = 7.0


def _y(lat: float) -> float:
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(max(-84, min(84, lat))) / 2)))


class Paises:
    """El encuadre de unas paradas con `lon` y `lat`. `tierra`: el `d` de su <path>."""

    def __init__(self, paradas: list[dict], ancho: float, alto: float, zona: Zona):
        lons = [float(p["lon"]) for p in paradas]
        self.gira = max(lons) - min(lons) > 180  # por el lado corto, cruzando los 180 grados
        xs, ys = [self._lon(x) for x in lons], [_y(float(p["lat"])) for p in paradas]
        x, y, w, h = zona
        self.k = min(w / max(max(xs) - min(xs), ABRE * w / ancho), h / max(max(ys) - min(ys), ABRE * h / ancho))
        self.cx, self.cy, self.px, self.py = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, x + w / 2, y + h / 2
        self.tierra = "".join(t for pais in paises() for poligono in pais.poligonos for anillo in poligono for t in self._trazos(anillo, ancho, alto))

    def _lon(self, lon: float) -> float:
        return lon + 360 if self.gira and lon < 0 else lon

    def punto(self, p: dict) -> Punto:
        return self.px + (self._lon(float(p["lon"])) - self.cx) * self.k, self.py - (_y(float(p["lat"])) - self.cy) * self.k

    def _trazos(self, anillo: list[Punto], ancho: float, alto: float) -> list[str]:
        fuera, anillo = [], seguido(anillo)
        for vuelta in (-360, 0, 360):
            ps = [(self.px + (x + vuelta - self.cx) * self.k, self.py - (_y(y) - self.cy) * self.k) for x, y in anillo]
            if max(p[0] for p in ps) < -80 or min(p[0] for p in ps) > ancho + 80 or max(p[1] for p in ps) < -80 or min(p[1] for p in ps) > alto + 80:
                continue
            simples = [ps[0]]
            for p in ps[1:]:
                if abs(p[0] - simples[-1][0]) + abs(p[1] - simples[-1][1]) >= 1.5:
                    simples.append(p)
            if len(simples) > 2:
                fuera.append(camino(simples) + "Z")
        return fuera


class Calles:
    """Un croquis de calles: sus `x` e `y` van de 0 a 100 dentro de `zona`, a la misma escala en los dos ejes."""

    def __init__(self, zona: Zona):
        x, y, w, h = zona
        self.k = min(w, h) / 100
        self.x0, self.y0 = x + (w - 100 * self.k) / 2, y + (h - 100 * self.k) / 2

    def punto(self, p) -> Punto:
        x, y = (p["x"], p["y"]) if isinstance(p, dict) else p
        # Lo que se sale del croquis sigue hasta el borde del papel, sea este ancho o alto.
        lejos = lambda v: v - 1500 if v < -20 else v + 1500 if v > 120 else v
        return self.x0 + lejos(x) * self.k, self.y0 + lejos(y) * self.k


class Planta:
    """La planta de un lugar, de sus `salas` en metros a la `zona`."""

    def __init__(self, salas: list[dict], zona: Zona):
        x, y, w, h = zona
        x0, y0 = min(s["x"] for s in salas), min(s["y"] for s in salas)
        x1, y1 = max(s["x"] + s["ancho"] for s in salas), max(s["y"] + s["alto"] for s in salas)
        self.k = min(w / (x1 - x0), h / (y1 - y0))
        self.x0, self.y0 = x + (w - (x1 - x0) * self.k) / 2 - x0 * self.k, y + (h - (y1 - y0) * self.k) / 2 - y0 * self.k

    def punto(self, p) -> Punto:
        x, y = (p["x"], p["y"]) if isinstance(p, dict) else p
        return self.x0 + x * self.k, self.y0 + y * self.k


# Dónde va la planta dentro de su hoja, en cada formato.
ZONA_PLANTA = {"vertical": (90, 350, 900, 500), "horizontal": (110, 110, 1010, 690)}


def camino(ps: list[Punto]) -> str:
    return "M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in ps)


def tramo(a: Punto, b: Punto, curva: float = 0.12) -> str:
    """De una parada a la siguiente, algo curvo para que la ida no pise la vuelta."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    return f"M{a[0]:.0f} {a[1]:.0f}Q{(a[0] + b[0]) / 2 + dy * curva:.0f} {(a[1] + b[1]) / 2 - dx * curva:.0f} {b[0]:.0f} {b[1]:.0f}"
