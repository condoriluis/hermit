"""letras.py — los tres aspectos del estilo, sus letras y cuánto ocupa un texto, sin navegador (los anchos de `anchos.json`).

Lo que `--revisa` mide aquí es lo que se dibuja: el director usa las mismas cuentas. Cada aspecto lleva la letra de los
títulos, la de los nombres del mapa (`rotulo`) y la de lo que se lee (`texto`). Los colores están en `assets/tokens.css`.
"""
import json
from functools import cache
from pathlib import Path

FUENTES = Path(__file__).resolve().parents[2] / "video-base" / "assets" / "fonts"
ASPECTOS = {
    "atlas": {"titulo": "playfair", "rotulo": "newsreader", "texto": "newsreader", "mayus": False},
    "noche": {"titulo": "figtree", "rotulo": "figtree", "texto": "figtree", "mayus": False},
    "cartel": {"titulo": "anton", "rotulo": "inter-700", "texto": "inter-700", "mayus": True},
}
# El nombre de cada una en `EM` de declaracion.py, para la caja del Editor, y su archivo.
EM = {"playfair": "Playfair Display negrita", "newsreader": "Newsreader mixta", "figtree": "Figtree", "anton": "Anton",
      "inter-700": "Inter mixta"}
ARCHIVO = {"playfair": "PlayfairDisplay-Bold.ttf", "newsreader": "Newsreader-Bold.ttf", "figtree": "Figtree-Bold.ttf",
           "anton": "Anton-Regular.ttf", "inter-700": "Inter-SemiBold.ttf"}
MINIMA = 0.72


@cache
def _tabla(fuente: str) -> tuple[dict[str, float], float]:
    d = json.loads((FUENTES / "anchos.json").read_text(encoding="utf-8"))
    f = d["fuentes"][fuente]
    return dict(zip(d["caracteres"], f["anchos"])), f["otro"]


def mide(texto: str, tam: float, fuente: str) -> float:
    anchos, otro = _tabla(fuente)
    return sum(anchos.get(c, otro) for c in texto) * tam


def parte(texto: str, ancho: float, tam: float, fuente: str) -> list[str]:
    fuera, va = [], ""
    for w in texto.split():
        if va and mide(f"{va} {w}", tam, fuente) > ancho:
            fuera.append(va)
            va = w
        else:
            va = f"{va} {w}".strip()
    return [*fuera, va] if va else fuera


def cabe(texto: str, ancho: float, tam: int, fuente: str, renglones: int, minima: float = MINIMA) -> tuple[int, list[str], bool]:
    """La letra más grande (de `tam` a su `minima`) con que el texto entra en el hueco, sus renglones y si entró."""
    t = tam
    while True:
        r = parte(texto, ancho, t, fuente)
        bien = len(r) <= renglones and all(mide(x, t, fuente) <= ancho for x in r)
        if bien or t - 2 < tam * minima:
            return t, r, bien
        t -= 2


class Mesa:
    """Dónde va cada cosa en cada formato, en píxeles. En vertical todo queda entre 220 y 1440 de alto y a la izquierda de
    920: lo demás lo tapan las redes. Un hueco es `(x, ancho, letra, renglones)`; `minima` 1 no se achica: ya es lo más
    chico que se lee en un teléfono."""

    def __init__(self, vertical: bool):
        self.v = v = vertical
        self.ancho, self.alto = (1080, 1920) if v else (1920, 1080)
        self.titulo = (80, 840, 74, 2) if v else (96, 1040, 66, 2)
        self.y_titulo = 226 if v else 54
        self.nota = (80, 840, 40, 2) if v else (96, 760, 36, 2)
        self.piso_nota = 1200 if v else 846
        # La fuente, bien lejos de los subtítulos: pegada a ellos se leería como un renglón más.
        self.fuente = (80, 840, 29, 2) if v else (96, 1728, 27, 1)
        self.piso_fuente = 1304 if v else 1026
        self.subtitulo = (80, 840, 58, 1) if v else (310, 1300, 54, 1)
        self.y_subtitulo = 1368 if v else 882
        self.texto = (80, 840, 104, 5) if v else (240, 1440, 118, 3)
        self.rotulo = 42 if v else 40
        self.nombre = 54 if v else 48
        # El contador del año y su línea de tiempo.
        self.reloj = {"x": 80, "y": 480, "tam": 62, "derecha": False, "pista": [80, 500, 480]} if v else \
            {"x": 1824, "y": 118, "tam": 72, "derecha": True, "pista": [1424, 142, 400]}
        self.ancho_fecha = 840 if v else 620
        # De aquí para abajo una ruta se apaga: no pasa por detrás de la fuente ni de los subtítulos.
        self.piso_mapa = 1216 if v else 862
        # Dónde se puede escribir un nombre del mapa, y dónde cae lo que la cámara encuadra.
        self.libre = (80, 226, 840, 970) if v else (96, 60, 1728, 780)

    def foco(self, reloj: bool, titulo: bool, tipo: str = "", nota: bool = False) -> tuple[int, int, int, int]:
        """Dónde cae lo que la cámara encuadra. En vertical, un territorio llega casi a los bordes, que ahí solo tapan mapa;
        los lugares no, que su nombre se tiene que leer, ni quien viaja."""
        if self.v:
            arriba = 610 if reloj else 440 if titulo else 330
            abajo = 1150 if tipo == "ruta" else 1090 if nota else 1190
            x, w = {"territorio": (40, 1000), "comparacion": (40, 1000), "lugares": (110, 780), "flujo": (120, 800)}.get(tipo, (150, 700))
            return x, arriba, w, abajo - arriba
        arriba = 300 if reloj or titulo else 170
        return 260, arriba, 1400, 820 - arriba

    def tarjeta(self, foto: bool) -> dict:
        """La tarjeta de un lugar o de una foto: su caja, los huecos de sus textos y dónde queda su lugar en el mapa."""
        if self.v:
            return {"x": 80, "w": 840, "piso": 1188, "aire": 36, "nombre": (768, 62, 1), "cuando": (768, 36, 1), "texto": (768, 40, 3),
                    "foto": (840, 420) if foto else None, "pin": (500, 520 if foto else 700)}
        return {"x": 1080, "w": 744, "medio": 480, "aire": 36, "nombre": (672, 58, 1), "cuando": (672, 36, 1), "texto": (672, 40, 4),
                "foto": (744, 400) if foto else None, "pin": (560, 500)}

    def lamina(self) -> dict:
        """Una foto o un documento, a lo grande: su marco y su pie."""
        if self.v:
            return {"x": 80, "w": 840, "piso": 1188, "aire": 24, "foto": (792, 540), "pie": (792, 38, 2), "pin": (500, 480)}
        return {"x": 900, "w": 924, "medio": 470, "aire": 24, "foto": (876, 560), "pie": (876, 38, 2), "pin": (460, 500)}
