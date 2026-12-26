"""letras.py — las letras de cada aspecto y cuánto ocupa un texto, sin navegador (los anchos de `anchos.json`).

Lo que `--revisa` mide aquí es lo que se dibuja: el director usa las mismas cuentas. Los colores están en `assets/tokens.css`.
"""
import json
from functools import cache
from pathlib import Path

FUENTES = Path(__file__).resolve().parents[2] / "video-base" / "assets" / "fonts"
ASPECTOS = {
    "estudio": {"titulo": "archivo", "texto": "archivo"},
    "lamina": {"titulo": "bodoni", "texto": "newsreader"},
    "cristal": {"titulo": "figtree", "texto": "figtree"},
}
# El nombre de cada una en `EM` de declaracion.py, para la caja del Editor, y su archivo.
EM = {"archivo": "Archivo mixta", "bodoni": "Bodoni Moda mixta", "newsreader": "Newsreader mixta", "figtree": "Figtree"}
ARCHIVO = {"archivo": "Archivo-Bold.ttf", "bodoni": "BodoniModa-Bold.ttf", "newsreader": "Newsreader-Bold.ttf", "figtree": "Figtree-Bold.ttf"}
MINIMA = 0.75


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
    """Dónde va cada cosa en cada formato, en píxeles. En vertical el texto queda entre 220 y 1440 de alto y a la izquierda de
    920: lo demás lo tapan las redes. Un hueco es `(x, ancho, letra, renglones)`. En horizontal, el título y la nota van en una
    columna a la izquierda y el objeto, a su lado."""

    def __init__(self, vertical: bool):
        self.v = v = vertical
        self.ancho, self.alto = (1080, 1920) if v else (1920, 1080)
        self.titulo = (80, 840, 86, 2) if v else (96, 600, 78, 4)
        self.y_titulo = 226 if v else 150
        self.nota = (80, 840, 44, 2) if v else (96, 560, 40, 5)
        self.piso_nota = 1330
        self.fuente = (80, 840, 30, 1) if v else (96, 1500, 28, 1)
        self.y_fuente = 1448 if v else 990
        self.subtitulo = (80, 840, 58, 1) if v else (310, 1300, 54, 1)
        self.y_subtitulo = 1366 if v else 886
        self.texto = (80, 840, 118, 4) if v else (110, 800, 124, 4)
        self.y_texto = 250 if v else 250
        self.rotulo = (330, 44, 3) if v else (380, 42, 3)
        self.franja = [60, 1352, 900, 138] if v else [90, 868, 1740, 170]
        # Dónde se puede escribir un rótulo.
        self.libre = (64, 226, 856, 1104) if v else (64, 54, 1792, 806)

    def hueco(self, arriba: float, abajo: float, columna: bool, nombres: bool, lado: int = 1, entero: bool = False, abierto: bool = False, hondo: float = 0.0) -> dict:
        """Dónde cae el objeto, en partes del cuadro: entre lo escrito arriba y abajo, con aire a los lados si lleva rótulos.
        `hondo`: hasta qué parte de su alto llega lo que se enseña por dentro, que no puede quedar bajo el subtítulo."""
        if self.v:
            y0, y1 = (max(arriba, 200) + 28) / self.alto, abajo / self.alto
            # El objeto entero llega hasta abajo: el subtítulo va sobre su parte tranquila y no deja medio cuadro vacío.
            if entero and abajo >= 1320:
                fin = 1560 if nombres else 1690
                y1 = (fin if not hondo else min(fin, max(1340, y0 * self.alto + (1335 - y0 * self.alto) / hondo))) / self.alto
            elif nombres:
                # De cerca, un nombre necesita aire encima o debajo de lo suyo.
                y0, y1 = y0 + 50 / self.alto, y1 - 80 / self.alto
            x0, x1 = (0.07, 0.93) if not nombres else (0.15, 0.83)
        else:
            y0, y1 = (0.04, 0.955) if entero and not abierto else (0.05, 0.81)
            if nombres and not entero:
                y0, y1 = 0.09, 0.76
            x0, x1 = (0.36, 0.97) if columna else (0.06, 0.94)
            if nombres:
                x0, x1 = (x0 + 0.13, x1 - 0.13) if columna else (0.2, 0.8)
            elif not columna:
                # Sin nada escrito al lado, el objeto se va un poco a un lado, y el plano siguiente, al otro.
                x0, x1 = (0.04, 0.8) if lado < 0 else (0.2, 0.96)
        return {"x": round(x0, 4), "y": round(y0, 4), "w": round(x1 - x0, 4), "h": round(y1 - y0, 4)}
