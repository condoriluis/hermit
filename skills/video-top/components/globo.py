"""globo.py — el lugar de un puesto en el globo: gira hasta él y se acerca. Las costas son las de Natural Earth
(`video-base/assets/mapa`, dominio público), proyectadas aquí como se ven desde el espacio.

    g = Globo(lon, lat, radio)        en un cuadro de 2·radio, con el lugar en el centro
    g.giro(18)                        los trazos de cada cuadro del giro, gruesos: pasan volando
    g.tierra, g.pais, g.red           los de la llegada: las costas, el país del lugar y los meridianos
    g.nombre                          el país, o None en el mar
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa el director
from mundo import pais_de, paises  # noqa: E402

# Una ciudad de la costa puede caer en el agua a esta escala: vale el país que esté a menos de tantos grados.
CERCA = 0.6
# Desde dónde gira, en grados al oeste del lugar.
VUELTA = 130


class Globo:
    def __init__(self, lon: float, lat: float, radio: float):
        self.lon, self.lat, self.r = float(lon), float(lat), radio
        # La cámara no se pone encima de un polo: el globo se vería de punta.
        self.mira = max(-62.0, min(62.0, self.lat))
        suyo = pais_de(self.lon, self.lat, CERCA)
        self.nombre = suyo.es if suyo else None
        tierra, propio = [], []
        for p in paises():
            for poligono in p.poligonos:
                if d := self._trazo(poligono[0], self.lon, 1.9):
                    (propio if suyo and p.en == suyo.en else tierra).append(d)
        self.tierra, self.pais = "".join(tierra), "".join(propio)
        self.red = "".join(self._linea([(x, y) for y in range(-90, 91, 6)]) for x in range(-180, 180, 30)) + "".join(
            self._linea([(x, y) for x in range(-180, 181, 6)]) for y in range(-60, 61, 30))

    def punto(self, lon: float, lat: float, centro: float | None = None) -> tuple[float, float, float]:
        """Dónde cae, y su hondura: de este lado del globo si es 0 o más."""
        a, b = math.radians(lon - (self.lon if centro is None else centro)), math.radians(lat)
        c = math.radians(self.mira)
        x = math.cos(b) * math.sin(a)
        y = math.cos(c) * math.sin(b) - math.sin(c) * math.cos(b) * math.cos(a)
        z = math.sin(c) * math.sin(b) + math.cos(c) * math.cos(b) * math.cos(a)
        return self.r + self.r * x, self.r - self.r * y, z

    def _trazo(self, anillo: list, centro: float, junta: float) -> str:
        """Un anillo, en píxeles; lo que queda detrás del globo se pega a su borde. Los puntos a menos de `junta` px sobran."""
        fuera: list[tuple[float, float]] = []
        se_ve = False
        for lon, lat in anillo:
            x, y, z = self.punto(lon, lat, centro)
            if z < 0:
                dx, dy = x - self.r, y - self.r
                k = self.r / (math.hypot(dx, dy) or 1)
                x, y = self.r + dx * k, self.r + dy * k
            else:
                se_ve = True
            if not fuera or abs(x - fuera[-1][0]) + abs(y - fuera[-1][1]) >= junta:
                fuera.append((x, y))
        if not se_ve or len(fuera) < 3:
            return ""
        return "M" + "L".join(f"{x:.0f} {y:.0f}" if junta > 2 else f"{x:.1f} {y:.1f}" for x, y in fuera) + "Z"

    def _linea(self, puntos: list) -> str:
        d, sigue = "", False
        for lon, lat in puntos:
            x, y, z = self.punto(lon, lat)
            d += f"{'L' if sigue else 'M'}{x:.0f} {y:.0f}" if z >= 0 else ""
            sigue = z >= 0
        return d

    def giro(self, cuadros: int) -> list[str]:
        """Los del giro, de lejos a cerca y frenando; solo las tierras grandes."""
        fuera = []
        for k in range(cuadros):
            falta = (1 - k / cuadros) ** 2.4
            centro = self.lon - VUELTA * falta
            fuera.append("".join(self._trazo(poligono[0], centro, self.r / 60) for p in paises() for poligono in p.poligonos
                                 if len(poligono[0]) > 40))
        return fuera
