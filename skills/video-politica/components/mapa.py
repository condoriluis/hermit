"""mapa.py — el mapa de una escena: las costas y las fronteras de verdad (Natural Earth, dominio público), encuadradas en sus
lugares y ya en píxeles de su ventana.

    m = Mapa(lugares, ancho, alto)            la ventana, en px; los lugares caen en su 70 % del centro
    Mapa(lugares, ancho, alto, hoja)          `hoja` (dx, dy, ancho, alto): la ventana va dentro de una hoja más grande, y todo sale
                                              en los píxeles de la hoja
    m.tierra, m.suyos                         los `d` de sus <path>: el mundo y los países de los lugares
    m.punto(lon, lat)                         dónde cae un lugar, dentro de la ventana

La proyección es Mercator. El encuadre se cierra hasta `ABRE` grados de ancho: más cerca, las costas de esta escala se ven a
pedazos. Si los lugares están a los dos lados del Pacífico, el mapa se centra ahí.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa el director
from mundo import pais_de, paises, seguido  # noqa: E402

ABRE = 13.0
TOPE = 84.0
# Una ciudad de la costa puede caer en el agua a esta escala: vale el país que esté a menos de tantos grados.
CERCA = 0.6
CENTRO = 0.7


def _y(lat: float) -> float:
    lat = max(-TOPE, min(TOPE, lat))
    return math.degrees(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)))


class Mapa:
    def __init__(self, lugares: list[dict], ancho: float, alto: float, hoja: tuple[float, float, float, float] | None = None):
        self.ancho, self.alto = ancho, alto
        self.dx, self.dy, self.hw, self.hh = hoja or (0, 0, ancho, alto)
        lons = [float(p["lon"]) for p in lugares]
        self.gira = max(lons) - min(lons) > 180
        xs, ys = [self._lon(x) for x in lons], [_y(float(p["lat"])) for p in lugares]
        self.escala = min(ancho * CENTRO / max(max(xs) - min(xs), ABRE * CENTRO), alto * CENTRO / max(max(ys) - min(ys), ABRE * CENTRO * alto / ancho))
        self.cx, self.cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        nombres = {p.en for q in lugares if (p := pais_de(float(q["lon"]), float(q["lat"]), CERCA))}
        tierra, suyos = [], []
        for pais in paises():
            for poligono in pais.poligonos:
                if trazos := [t for anillo in poligono for t in self._trazos(anillo)]:
                    (suyos if pais.en in nombres else tierra).append("".join(trazos))
        self.tierra, self.suyos = "".join(tierra), "".join(suyos)

    def _lon(self, lon: float) -> float:
        return lon + 360 if self.gira and lon < 0 else lon

    def _px(self, lon: float, lat: float) -> tuple[float, float]:
        return self.dx + self.ancho / 2 + (lon - self.cx) * self.escala, self.dy + self.alto / 2 - (_y(lat) - self.cy) * self.escala

    def punto(self, lon: float, lat: float) -> tuple[float, float]:
        return self._px(self._lon(lon), lat)

    def _trazos(self, anillo: list[tuple[float, float]]) -> list[str]:
        """El anillo en píxeles si toca la ventana, contando las vueltas del mundo a cada lado; los puntos a menos de 1,5 px
        del anterior sobran."""
        margen, fuera, anillo = self.hw * 0.12, [], seguido(anillo)
        for vuelta in (-360, 0, 360):
            puntos = [self._px(x + vuelta, y) for x, y in anillo]
            xs, ys = [p[0] for p in puntos], [p[1] for p in puntos]
            if max(xs) < -margen or min(xs) > self.hw + margen or max(ys) < -margen or min(ys) > self.hh + margen:
                continue
            simples = [puntos[0]]
            for p in puntos[1:]:
                if abs(p[0] - simples[-1][0]) + abs(p[1] - simples[-1][1]) >= 1.5:
                    simples.append(p)
            if len(simples) > 2:
                fuera.append("M" + "L".join(f"{x:.0f} {y:.0f}" for x, y in simples) + "Z")
        return fuera
