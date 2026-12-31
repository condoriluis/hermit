"""mapa.py — el mapa de una historia: las costas y las fronteras de verdad (Natural Earth, dominio público), encuadradas
en sus lugares y ya en píxeles.

    m = Mapa(lugares, ancho, alto, caja)      caja: (x, y, w, h), donde tienen que caer los lugares
    m.tierra, m.paises                        los `d` de sus <path>
    m.punto(lon, lat)                         dónde cae un lugar

La proyección es Mercator, recortada a los 84 grados. El encuadre se cierra hasta `ABRE` grados de ancho: más cerca, las
costas a 1:50 000 000 ya se ven a pedazos. Si la ruta cruza el Pacífico, el mapa se centra ahí.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa el director
from mundo import pais_de, paises, seguido  # noqa: E402

ABRE = 14.0
TOPE = 84.0
# Una ciudad de la costa puede caer en el agua a esta escala: vale el país que esté a menos de tantos grados.
CERCA = 0.6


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
        suyos = {p.en: p for q in lugares if (p := pais_de(float(q["lon"]), float(q["lat"]), CERCA))}
        # El país del primer lugar, en español.
        self.pais = next(iter(suyos.values())).es if suyos else None
        tierra, resaltados = [], []
        for pais in paises():
            for poligono in pais.poligonos:
                trazos = [t for anillo in poligono for t in self._trazos(anillo)]
                if trazos:
                    (resaltados if pais.en in suyos else tierra).append("".join(trazos))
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
        anillo = seguido(anillo)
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
