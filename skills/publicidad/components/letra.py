"""letra.py — los textos de un anuncio: a qué tamaño entran en su hueco, por dónde se parten y con qué movimiento llegan.

    t = Letra("Bodoni Moda", junta=-0.01, alto=1.04, archivo=None)      # `archivo`: la letra de la marca, si la dio
    tam, renglones = t.entra("Fría desde ayer", ancho=880, tam=118, hasta=3)

Un renglón se parte donde la frase respira: nunca deja colgando un «de», un «tu» o un «the».
"""
import sys
from functools import cache
from itertools import combinations
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa el director
from medidas import mide  # noqa: E402

# Lo que no puede cerrar un renglón: une con lo que viene.
UNEN = set("a al ante con contra de del desde e el en entre hacia hasta la las lo los mi mis o para por que se según sin sobre su sus te tu tus un una y ya ni no más muy es son"
           " the an of to in on at for with your my our and or is are no".split())
MINIMO = 0.5  # cuánto puede bajar una letra antes de decir que no cabe


@cache
def _de_archivo(archivo: str):
    from PIL import ImageFont

    return ImageFont.truetype(archivo, 200)


class Letra:
    def __init__(self, fuente: tuple[str, float], junta: float = 0.0, alto: float = 1.1, mayus: bool = False, archivo: str | None = None):
        """`fuente`: su nombre en `anchos.json` y lo que ocupa cada carácter, en em."""
        self.nombre, self.em, self.junta, self.alto, self.mayus, self.archivo = *fuente, junta, alto, mayus, archivo

    def ancho(self, texto: str, tam: float) -> float:
        texto = texto.upper() if self.mayus else texto
        if self.archivo:
            return _de_archivo(self.archivo).getlength(texto) / 200 * tam + self.junta * tam * len(texto)
        return mide(texto, tam, self.nombre, self.junta)

    def parte(self, texto: str, n: int) -> list[str]:
        """El texto en `n` renglones parejos, cortado donde respira."""
        ps = texto.split()
        n = min(n, len(ps))
        if n <= 1:
            return [" ".join(ps)]
        mejor, cual = 1e9, None
        for cortes in combinations(range(1, len(ps)), n - 1):
            filas = [" ".join(ps[a:b]) for a, b in zip((0, *cortes), (*cortes, len(ps)))]
            anchos = [self.ancho(f, 100) for f in filas]
            mal = max(anchos)
            for f in filas[:-1]:
                w = f.split()[-1]
                mal += 170 if w.lower() in UNEN else -140 if w[-1] in ".!?…" else -50 if w[-1] in ",;:" else 0
            mal += 60 if len(filas[-1]) <= 3 else 0
            if mal < mejor:
                mejor, cual = mal, filas
        return cual

    def entra(self, texto: str, ancho: float, tam: float, hasta: int = 3, alto: float = 1e9) -> tuple[int, list[str]]:
        """La letra más grande con que entra, y sus renglones. Un salto escrito (`\\n`) se respeta."""
        if "\n" in texto:
            opciones = [[f.strip() for f in texto.split("\n") if f.strip()]]
        else:
            opciones = [self.parte(texto, n) for n in range(1, hasta + 1) if n <= max(1, len(texto.split()))] if len(texto.split()) <= 16 else [self._corrido(texto, ancho, tam, hasta)]
        mejor, cual = 0, opciones[0]
        for filas in opciones:
            t = min(tam, ancho / max(1e-6, max(self.ancho(f, 1000) for f in filas)) * 1000, alto / (len(filas) * self.alto))
            if t > mejor * 1.06:  # un renglón más solo si la letra crece de verdad
                mejor, cual = t, filas
        return int(mejor), cual

    def _corrido(self, texto: str, ancho: float, tam: float, hasta: int) -> list[str]:
        """Un texto largo (una cita): renglones llenos, a la letra más grande con que caben en `hasta`."""
        while True:
            filas, va = [], ""
            for w in texto.split():
                if va and self.ancho(f"{va} {w}", tam) > ancho:
                    filas.append(va)
                    va = w
                else:
                    va = f"{va} {w}".strip()
            filas.append(va)
            if len(filas) <= hasta or tam < 24:
                return filas
            tam *= 0.95
